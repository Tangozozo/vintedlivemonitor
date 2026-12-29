'use strict';

const { clamp, normalize, priceOf, photoOf } = require('./utils');

const GUNPLA_GRADES = [
  ['MGEX', /\bmgex\b|master grade extreme/],
  ['PG', /\bpg\b|perfect grade/],
  ['MG', /\bmg\b|master grade/],
  ['RG', /\brg\b|real grade/],
  ['HG', /\bhg(?:uc|ac|ce|fc|ibo|twfm)?\b|high grade/],
  ['RE/100', /\bre\s*\/?\s*100\b/],
  ['FM', /\bfull mechanics?\b|\bfm\b/],
  ['SD', /\bsd(?:cs|ex)?\b|super deformed/]
];

const GUNPLA_SUITS = [
  'rx-78', 'msn-04', 'zaku', 'sazabi', 'sinanju', 'unicorn', 'banshee', 'phenex',
  'nu gundam', 'hi-nu', 'wing zero', 'deathscythe', 'barbatos', 'aerial', 'lfrith',
  'freedom', 'strike', 'justice', 'exia', 'tallgeese', 'gelgoog', 'gouf', 'dom'
];

const GUNPLA_REJECTED = [
  'deja monte', 'déjà monté', 'monte', 'monté', 'assemble', 'assemblé',
  'built', 'painted', 'peint', 'custom', 'customise', 'kitbash', 'bootleg', 'contrefacon'
];

const GUNPLA_RARE = [
  'p-bandai', 'pbandai', 'premium bandai', 'gundam base', 'limited', 'limitee',
  'limitée', 'exclusive', 'titanium finish', 'clear color', 'event limited', 'ver.ka'
];

const MH_CHARACTERS = [
  'draculaura', 'frankie stein', 'clawdeen wolf', 'cleo de nile', 'lagoona blue',
  'ghoulia yelps', 'abbey bominable', 'spectra vondergeist', 'toralei stripe',
  'catty noir', 'operetta', 'rochelle goyle', 'robecca steam', 'venus mcflytrap',
  'jinafire', 'skelita', 'twyla', 'howleen', 'nefera', 'wydowna', 'honey swamp',
  'deuce gorgon', 'heath burns', 'clawdia', 'river styxx'
];

const MH_COLLECTIONS = [
  'dawn of the dance', 'schools out', 'dead tired', 'sweet 1600', 'scaris',
  'freak du chic', 'haunt couture', 'skullector', 'frightfully tall',
  'reel drama', 'first wave', 'basic', 'boo york', '13 wishes'
];

const MH_DEFECTS = [
  'cheveux coupe', 'cheveux coupé', 'hair cut', 'repaint', 'repeint',
  'articulation lache', 'articulation lâche', 'loose joints', 'nue', 'nude', 'sans vetement', 'manque'
];

const LOT_KEYWORDS = ['lot', 'lots', 'collection', 'debarras', 'débarras', 'vrac', 'ensemble', 'carton', 'grenier', 'cave', 'pack'];
const LOT_REJECTED = ['unite', 'unité', 'piece seule', 'pièce seule', 'individuel', 'detail'];

const LIMITED_KEYWORDS = [
  'p-bandai', 'pbandai', 'premium bandai', 'gundam base', 'skullector', 'haunt couture',
  'limited', 'edition limitee', 'édition limitée', 'numerotee', 'numérotée', 'exclusive', 'collector'
];

// Pré-normalisation statique et cache regex borné (O(1) à chaud)
const REGEX_CACHE = new Map();
const MAX_REGEX_CACHE = 512;

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesTerm(text, term, { allowNegation = true } = {}) {
  const normTerm = normalize(term);
  if (!normTerm) return false;
  const cacheKey = `${allowNegation ? '1' : '0'}:${normTerm}`;
  let re = REGEX_CACHE.get(cacheKey);
  if (!re) {
    const escaped = escapeRegex(normTerm);
    const pattern = allowNegation
      ? `(?<!\\b(?:non|jamais|pas|sans|ni|not|never)\\s+)\\b${escaped}\\b`
      : `\\b${escaped}\\b`;
    re = new RegExp(pattern);
    if (REGEX_CACHE.size >= MAX_REGEX_CACHE) {
      REGEX_CACHE.delete(REGEX_CACHE.keys().next().value);
    }
    REGEX_CACHE.set(cacheKey, re);
  }
  return re.test(text);
}

function applySynonyms(text, synonyms = {}) {
  if (!synonyms || typeof synonyms !== 'object') return text;
  let result = text;
  for (const [abbr, target] of Object.entries(synonyms)) {
    const normAbbr = normalize(abbr);
    const normTarget = normalize(target);
    if (!normAbbr || !normTarget) continue;
    const cacheKey = `syn:${normAbbr}`;
    let re = REGEX_CACHE.get(cacheKey);
    if (!re) {
      re = new RegExp(`\\b${escapeRegex(normAbbr)}\\b`, 'g');
      if (REGEX_CACHE.size >= MAX_REGEX_CACHE) {
        REGEX_CACHE.delete(REGEX_CACHE.keys().next().value);
      }
      REGEX_CACHE.set(cacheKey, re);
    }
    result = result.replace(re, normTarget);
  }
  return result;
}

function normalizeListing(raw, sourceId = 'vinted') {
  const id = String(raw?.id ?? raw?.item_id ?? '').trim();
  const title = String(raw?.title || '').trim();
  const description = String(raw?.description || '').trim();
  const price = priceOf(raw);
  const brand = String(raw?.brand_title || raw?.brand?.title || raw?.brand || '').trim();
  const size = String(raw?.size_title || raw?.size || '').trim();
  const condition = String(raw?.status || raw?.condition || '').trim();
  const country = String(raw?.country_title || raw?.user?.country_title || raw?.country || '').trim();
  const seller = String(raw?.user?.login || raw?.seller || raw?.user_login || '').trim();
  const photo = photoOf(raw);
  const url = raw?.url && String(raw.url).startsWith('http')
    ? String(raw.url)
    : (id ? `https://www.vinted.fr/items/${id}` : 'https://www.vinted.fr/');

  return {
    id,
    title,
    description,
    price,
    currency: raw?.price?.currency_code || raw?.currency || 'EUR',
    brand,
    size,
    condition,
    country,
    seller,
    photo,
    url,
    source: raw?._source || sourceId,
    receivedAt: Number(raw?.receivedAt) || Date.now(),
    referencePrice: Number.isFinite(Number(raw?.referencePrice)) ? Number(raw.referencePrice) : null,
    comparableCount: Number(raw?.comparableCount) || 0,
    referenceSource: raw?.referenceSource || null
  };
}

function checkCommonFilters(item, profile) {
  const text = applySynonyms(normalize(`${item.title} ${item.description} ${item.brand}`), profile.synonyms);
  if (profile.blockedSellers?.length && item.seller) {
    const sellerNorm = normalize(item.seller);
    if (profile.blockedSellers.includes(sellerNorm)) {
      return { pass: false, reason: `Vendeur bloqué (${item.seller})` };
    }
  }
  const excluded = (profile.excludeKeywords || []).find(word => matchesTerm(text, word));
  if (excluded) {
    return { pass: false, reason: `Mot-clé exclu (${excluded})` };
  }
  if (!Number.isFinite(item.price)) {
    return { pass: false, reason: 'Prix absent ou invalide' };
  }
  const effectivePrice = profile.maxPriceIncludesBuyerFee
    ? item.price + item.price * Number(profile.fees?.buyerFeeRate ?? 0.05) + Number(profile.fees?.buyerFeeFixed ?? 0.7)
    : item.price;
  if (item.price < (profile.minPrice ?? 0) || effectivePrice > (profile.maxPrice ?? 10000)) {
    return { pass: false, reason: profile.maxPriceIncludesBuyerFee ? `Prix + frais acheteur hors plage (${effectivePrice.toFixed(2)} €)` : `Prix hors plage (${item.price} €)` };
  }
  if (profile.brands?.length) {
    const brandNorm = normalize(item.brand);
    if (brandNorm && !profile.brands.some(b => brandNorm.includes(b) || text.includes(b))) {
      return { pass: false, reason: `Marque non conforme (${item.brand})` };
    }
  }
  if (profile.sizes?.length && item.size) {
    const sizeNorm = normalize(item.size);
    if (!profile.sizes.some(s => sizeNorm.includes(s))) {
      return { pass: false, reason: `Taille non conforme (${item.size})` };
    }
  }
  if (profile.conditions?.length && item.condition) {
    const condNorm = normalize(item.condition);
    if (!profile.conditions.some(c => condNorm.includes(c))) {
      return { pass: false, reason: `État non conforme (${item.condition})` };
    }
  }
  if (profile.countries?.length && item.country) {
    const countryNorm = normalize(item.country);
    if (!profile.countries.some(c => countryNorm.includes(c))) {
      return { pass: false, reason: `Pays filtré (${item.country})` };
    }
  }
  return { pass: true, text };
}

function scoreBreakdownPush(breakdown, label, points) {
  if (points !== 0) breakdown.push({ label, points });
}

function classifyGunpla(item, text) {
  const grade = GUNPLA_GRADES.find(([, re]) => re.test(text))?.[0] || null;
  const refMatch = text.match(/\b([a-z]{2,4}-\d{2,3}[a-z]?)\b/i);
  const reference = refMatch ? refMatch[1].toUpperCase() : null;
  const suit = GUNPLA_SUITS.find(s => text.includes(normalize(s))) || null;
  const isPBandai = ['p-bandai', 'pbandai', 'premium bandai'].some(w => text.includes(w));
  const isRare = GUNPLA_RARE.some(w => text.includes(normalize(w)));
  const sealed = ['scelle', 'scellé', 'sous blister', 'misb', 'neuf en boite', 'jamais ouverte'].some(w => text.includes(normalize(w)));
  const built = ['monte', 'monté', 'montee', 'montés', 'montees', 'assemble', 'assemblé', 'built'].some(w => matchesTerm(text, w));
  const painted = ['peint', 'peinte', 'painted'].some(w => matchesTerm(text, w));
  const customized = ['custom', 'customise', 'kitbash'].some(w => matchesTerm(text, w));
  const rejectedBy = GUNPLA_REJECTED.find(w => matchesTerm(text, w)) || null;
  const relevant = ['bandai', 'gunpla', 'gundam'].some(w => text.includes(w));

  const breakdown = [];
  scoreBreakdownPush(breakdown, 'Correspondance Gunpla/Bandai', relevant ? 28 : 0);
  scoreBreakdownPush(breakdown, `Grade détecté (${grade || 'aucun'})`, grade ? 14 : 0);
  scoreBreakdownPush(breakdown, `Référence / Mobile Suit`, (suit || reference) ? 12 : 0);
  scoreBreakdownPush(breakdown, 'Édition P-Bandai / Limitée', isPBandai ? 22 : (isRare ? 15 : 0));
  scoreBreakdownPush(breakdown, 'Kit scellé / neuf en boîte', sealed ? 14 : 0);
  if (rejectedBy) scoreBreakdownPush(breakdown, `Rejet (${rejectedBy})`, -60);

  const tags = [grade, reference || suit, isPBandai && 'P-Bandai', !isPBandai && isRare && 'Édition limitée', sealed && 'Scellé'].filter(Boolean);
  const uncertainReasons = [];
  if (relevant && !grade) uncertainReasons.push('Grade Gunpla non précisé');
  if (relevant && !sealed && !built && !item.condition) uncertainReasons.push('État du kit non précisé');

  return {
    relevant,
    rejected: Boolean(rejectedBy),
    rejectedReason: rejectedBy ? `Kit non vierge ou exclu (${rejectedBy})` : null,
    breakdown,
    tags,
    uncertainReasons,
    attributes: { grade, reference, suit, isPBandai, isRare, sealed, built, painted, customized },
    comparableQuery: [isPBandai ? 'p-bandai' : '', grade, suit || reference, 'gunpla'].filter(Boolean).join(' ')
  };
}

function classifyMonsterHigh(item, text) {
  const character = MH_CHARACTERS.find(c => text.includes(normalize(c))) || null;
  const collection = MH_COLLECTIONS.find(c => text.includes(normalize(c))) || null;
  const generation = /\bg1\b|first wave|2010|2011|2012/.test(text)
    ? 'G1'
    : /\bg2\b|2016|2017/.test(text)
      ? 'G2'
      : /\bg3\b|2022|2023|2024|2025|2026/.test(text)
        ? 'G3'
        : null;
  const boxed = ['nrfb', 'never removed from box', 'en boite', 'en boîte', 'sous blister', 'scelle', 'scellé'].some(w => text.includes(normalize(w)));
  const complete = ['complete', 'complet', 'avec accessoires', 'chaussures incluses', 'tenue'].some(w => text.includes(normalize(w)));
  const defect = MH_DEFECTS.find(w => matchesTerm(text, w, { allowNegation: false })) || null;
  const relevant = text.includes('monster high') || Boolean(character);

  const breakdown = [];
  scoreBreakdownPush(breakdown, 'Correspondance Monster High', relevant ? 26 : 0);
  scoreBreakdownPush(breakdown, `Personnage (${character || 'inconnu'})`, character ? 20 : 0);
  scoreBreakdownPush(breakdown, `Collection (${collection || 'non précisée'})`, collection ? 14 : 0);
  scoreBreakdownPush(breakdown, `Génération (${generation || 'inconnue'})`, generation === 'G1' ? 18 : (generation ? 8 : 0));
  scoreBreakdownPush(breakdown, 'En boîte / NRFB', boxed ? 15 : 0);
  scoreBreakdownPush(breakdown, 'Complète / accessoires', complete ? 9 : 0);
  if (defect) scoreBreakdownPush(breakdown, `Défaut mentionné (${defect})`, -22);

  const tags = [character, collection, generation, boxed && 'En boîte', complete && 'Complète', defect && `Défaut: ${defect}`].filter(Boolean);
  const uncertainReasons = [];
  if (relevant && !generation) uncertainReasons.push('Génération (G1/G2/G3) non précisée');
  if (relevant && !character) uncertainReasons.push('Personnage non identifié');
  if (relevant && !boxed && !complete && !defect) uncertainReasons.push('Complétude non précisée');

  return {
    relevant,
    rejected: false,
    rejectedReason: null,
    breakdown,
    tags,
    uncertainReasons,
    attributes: { character, collection, generation, boxed, complete, defect },
    comparableQuery: ['monster high', character, generation, collection].filter(Boolean).join(' ')
  };
}

function classifyLots(item, text) {
  const isLot = LOT_KEYWORDS.some(w => text.includes(normalize(w)));
  const isUnit = LOT_REJECTED.some(w => text.includes(normalize(w)));
  const breakdown = [];
  scoreBreakdownPush(breakdown, 'Lot / débarras identifié', isLot ? 42 : 0);
  scoreBreakdownPush(breakdown, 'Description détaillée', item.description.length > 25 ? 14 : 0);
  if (isUnit) scoreBreakdownPush(breakdown, 'Vente à l’unité suspectée', -45);

  const uncertainReasons = [];
  if (isLot && item.description.length < 15) uncertainReasons.push('Contenu exact du lot peu détaillé');

  return {
    relevant: isLot,
    rejected: isUnit,
    rejectedReason: isUnit ? 'Vente à l’unité exclue du profil Lots' : null,
    breakdown,
    tags: [isLot && 'Lot / Débarras'].filter(Boolean),
    uncertainReasons,
    attributes: { isLot, isUnit },
    comparableQuery: ''
  };
}

function classifyLimited(item, text) {
  const matches = LIMITED_KEYWORDS.filter(w => text.includes(normalize(w)));
  const isNumbered = /\/\d{2,5}\b|num[eé]rot/.test(text);
  const breakdown = [];
  scoreBreakdownPush(breakdown, 'Mots-clés édition limitée', matches.length ? Math.min(48, 24 + matches.length * 12) : 0);
  scoreBreakdownPush(breakdown, 'Édition numérotée', isNumbered ? 18 : 0);

  const uncertainReasons = [];
  if (matches.length === 1 && !item.description) uncertainReasons.push('Preuve d’édition limitée à vérifier sur photos');

  return {
    relevant: matches.length > 0,
    rejected: false,
    rejectedReason: null,
    breakdown,
    tags: [...matches.slice(0, 3), isNumbered && 'Numérotée'].filter(Boolean),
    uncertainReasons,
    attributes: { limitedKeywords: matches, isNumbered },
    comparableQuery: matches.slice(0, 2).join(' ')
  };
}

function classifyCustom(item, text, profile) {
  const kws = (profile.keywords || []).map(normalize).filter(Boolean);
  const matched = kws.filter(k => text.includes(k));
  const relevant = kws.length ? matched.length > 0 : true;
  const breakdown = [];
  scoreBreakdownPush(breakdown, `Mots-clés profil (${matched.length}/${kws.length || 1})`, relevant ? Math.min(50, 25 + matched.length * 12) : 0);

  const uncertainReasons = [];
  if (!item.condition) uncertainReasons.push('État non renseigné');

  return {
    relevant,
    rejected: false,
    rejectedReason: null,
    breakdown,
    tags: matched.slice(0, 4),
    uncertainReasons,
    attributes: { matchedKeywords: matched },
    comparableQuery: matched.slice(0, 3).join(' ')
  };
}

function classifyItem(rawItem, profile, comparables = {}) {
  const item = normalizeListing(rawItem);
  const common = checkCommonFilters(item, profile);
  if (!common.pass) {
    return {
      item,
      accepted: false,
      status: 'rejected',
      score: 0,
      confidence: 90,
      tags: [],
      attributes: {},
      breakdown: [{ label: common.reason, points: 0 }],
      uncertainReasons: [],
      comparable: null,
      rejectedReason: common.reason
    };
  }

  const text = common.text;
  let domainResult;
  if (profile.type === 'gunpla') domainResult = classifyGunpla(item, text);
  else if (profile.type === 'monster-high') domainResult = classifyMonsterHigh(item, text);
  else if (profile.type === 'lots') domainResult = classifyLots(item, text);
  else if (profile.type === 'limited') domainResult = classifyLimited(item, text);
  else domainResult = classifyCustom(item, text, profile);

  const breakdown = [...domainResult.breakdown];
  // Complétude & qualité de l'annonce
  const infoFields = [item.photo, item.description.length > 15, item.condition, item.brand, item.country].filter(Boolean).length;
  const infoPoints = infoFields * 3;
  scoreBreakdownPush(breakdown, `Complétude des informations (${infoFields}/5)`, infoPoints);

  // Positionnement prix dans le budget du profil
  const maxP = Math.max(1, profile.maxPrice || 100);
  const priceRatio = item.price / maxP;
  const pricePoints = priceRatio <= 0.4 ? 12 : priceRatio <= 0.7 ? 7 : 2;
  scoreBreakdownPush(breakdown, 'Prix dans la cible du profil', pricePoints);

  // Comparable autorisé si disponible
  const queryKey = normalize(domainResult.comparableQuery);
  const comp = item.referencePrice
    ? { medianPrice: item.referencePrice, comparableCount: item.comparableCount || 1, source: item.referenceSource || 'Référence annonce' }
    : (queryKey && comparables[queryKey] ? comparables[queryKey] : null);
  if (comp) {
    scoreBreakdownPush(breakdown, `Comparable fiable (${comp.source})`, 10);
  }

  const totalScore = clamp(breakdown.reduce((sum, entry) => sum + entry.points, 0), 0, 100);
  const confidence = clamp(
    28 + infoFields * 10 + (domainResult.relevant ? 15 : 0) + (comp ? 10 : 0) - domainResult.uncertainReasons.length * 8,
    10,
    99
  );

  const uncertainReasons = [...domainResult.uncertainReasons];
  if (!item.photo) uncertainReasons.push('Photo absente');
  if (confidence < 55 && !uncertainReasons.length) uncertainReasons.push('Informations insuffisantes');

  let status = 'match';
  if (!domainResult.relevant || domainResult.rejected || totalScore < (profile.minScore ?? 40)) {
    status = 'rejected';
  } else if (uncertainReasons.length > 0 && confidence < 68) {
    status = 'uncertain';
  }

  return {
    item,
    accepted: status !== 'rejected',
    status,
    score: totalScore,
    confidence,
    tags: domainResult.tags,
    attributes: domainResult.attributes,
    breakdown,
    uncertainReasons,
    comparable: comp,
    rejectedReason: domainResult.rejectedReason || (status === 'rejected' ? `Score insuffisant (${totalScore}/${profile.minScore})` : null)
  };
}

module.exports = {
  normalizeListing,
  classifyItem
};
