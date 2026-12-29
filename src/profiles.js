'use strict';

const { clamp, normalize, slugifyId } = require('./utils');

const DEFAULT_FEES = {
  includeShipping: 5.5,
  buyerFeeRate: 0.05,
  buyerFeeFixed: 0.7,
  resaleFeeRate: 0.13,
  resaleShipping: 6.5
};

const DEFAULT_PROFILES = [
  {
    id: 'gunpla',
    label: 'Gunpla / Gundam',
    icon: '🤖',
    type: 'gunpla',
    builtin: true,
    enabled: true,
    description: 'Grades, références, P-Bandai, kits scellés vs montés/peints/customisés.',
    searches: ['gunpla bandai', 'gundam maquette', 'p-bandai gunpla', 'master grade gundam'],
    keywords: ['gunpla', 'gundam', 'bandai'],
    synonyms: { rx78: 'rx-78', pbandai: 'p-bandai', verka: 'ver.ka' },
    excludeKeywords: ['deja monte', 'déjà monté', 'monte', 'monté', 'assemble', 'assemblé', 'built', 'painted', 'peint', 'custom', 'kitbash', 'bootleg', 'contrefacon'],
    brands: ['bandai'],
    blockedSellers: [],
    maxPriceIncludesBuyerFee: false,
    sizes: [],
    conditions: [],
    countries: [],
    minPrice: 0,
    maxPrice: 350,
    minScore: 45,
    minDelayMs: 90000,
    maxDelayMs: 180000,
    nightPause: { enabled: true, startHour: 1, endHour: 8 },
    fees: { ...DEFAULT_FEES }
  },
  {
    id: 'monster-high',
    label: 'Monster High',
    icon: '🦇',
    type: 'monster-high',
    builtin: true,
    enabled: true,
    description: 'Personnages, générations G1/G2/G3, collections, boîte, accessoires et défauts.',
    searches: ['monster high poupée', 'monster high g1', 'draculaura monster high', 'monster high skullector'],
    keywords: ['monster high'],
    synonyms: { mh: 'monster high', dracu: 'draculaura', frankie: 'frankie stein', clawdeen: 'clawdeen wolf', cleo: 'cleo de nile', lagoona: 'lagoona blue', skul: 'skullector' },
    excludeKeywords: ['monster energy', 'boisson', 'canette', 't-shirt', 'tee shirt', 'poster', 'perruque cosplay', 'fake', 'contrefacon'],
    brands: ['mattel', 'monster high'],
    blockedSellers: [],
    maxPriceIncludesBuyerFee: false,
    sizes: [],
    conditions: [],
    countries: [],
    minPrice: 0,
    maxPrice: 250,
    minScore: 42,
    minDelayMs: 90000,
    maxDelayMs: 180000,
    nightPause: { enabled: true, startHour: 1, endHour: 8 },
    fees: { ...DEFAULT_FEES }
  },
  {
    id: 'lots',
    label: 'Lots & Débarras',
    icon: '📦',
    type: 'lots',
    builtin: true,
    enabled: true,
    description: 'Ventes en gros, débarras, collections complètes, cartons et greniers.',
    searches: ['lot gunpla', 'lot monster high', 'collection bandai lot', 'debarras jouets collection'],
    keywords: ['lot', 'lots', 'collection', 'debarras', 'vrac', 'ensemble', 'carton', 'grenier', 'cave'],
    synonyms: { ens: 'ensemble' },
    excludeKeywords: ['unite', 'unité', 'piece seule', 'pièce seule', 'individuel', 'monte', 'peint'],
    brands: [],
    blockedSellers: [],
    maxPriceIncludesBuyerFee: false,
    sizes: [],
    conditions: [],
    countries: [],
    minPrice: 5,
    maxPrice: 500,
    minScore: 40,
    minDelayMs: 110000,
    maxDelayMs: 210000,
    nightPause: { enabled: true, startHour: 1, endHour: 8 },
    fees: { ...DEFAULT_FEES }
  },
  {
    id: 'limited',
    label: 'Éditions limitées',
    icon: '💎',
    type: 'limited',
    builtin: true,
    enabled: true,
    description: 'P-Bandai, Skullector, Haunt Couture, Gundam Base, éditions numérotées.',
    searches: ['p-bandai', 'monster high skullector', 'haunt couture', 'gundam base limited'],
    keywords: ['p-bandai', 'pbandai', 'premium bandai', 'gundam base', 'skullector', 'haunt couture', 'limited', 'edition limitee', 'collector', 'exclusive', 'numerotee'],
    synonyms: { pbandai: 'p-bandai', skul: 'skullector', 'ed lim': 'edition limitee' },
    excludeKeywords: ['bootleg', 'contrefacon', 'fake', 'copie', 'replica', 'monte', 'peint'],
    brands: [],
    blockedSellers: [],
    maxPriceIncludesBuyerFee: false,
    sizes: [],
    conditions: [],
    countries: [],
    minPrice: 10,
    maxPrice: 600,
    minScore: 48,
    minDelayMs: 100000,
    maxDelayMs: 200000,
    nightPause: { enabled: true, startHour: 1, endHour: 8 },
    fees: { ...DEFAULT_FEES }
  }
];

function cleanStringList(input, max = 30) {
  if (!Array.isArray(input)) {
    if (typeof input === 'string') {
      return input.split(/[\n,]/).map(s => s.trim()).filter(Boolean).slice(0, max);
    }
    return [];
  }
  return input.map(v => String(v ?? '').trim()).filter(Boolean).slice(0, max);
}

function cleanSynonyms(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out = {};
  for (const [k, v] of Object.entries(input)) {
    const key = normalize(k);
    const val = normalize(v);
    if (key && val && Object.keys(out).length < 40) out[key] = val;
  }
  return out;
}

function sanitizeProfile(input, existing = null) {
  const base = existing || {
    id: slugifyId(input.id || input.label || 'custom'),
    label: 'Profil personnalisé',
    icon: '✦',
    type: 'custom',
    builtin: false,
    enabled: true,
    description: 'Profil personnalisé',
    searches: [],
    keywords: [],
    synonyms: {},
    excludeKeywords: [],
    brands: [],
    blockedSellers: [],
    maxPriceIncludesBuyerFee: false,
    sizes: [],
    conditions: [],
    countries: [],
    minPrice: 0,
    maxPrice: 300,
    minScore: 40,
    minDelayMs: 90000,
    maxDelayMs: 180000,
    nightPause: { enabled: true, startHour: 1, endHour: 8 },
    fees: { ...DEFAULT_FEES }
  };

  const merged = {
    ...base,
    label: input.label !== undefined ? String(input.label).trim().slice(0, 60) || base.label : base.label,
    icon: input.icon !== undefined ? String(input.icon).trim().slice(0, 4) || base.icon : base.icon,
    type: base.builtin ? base.type : (['gunpla', 'monster-high', 'lots', 'limited', 'custom'].includes(input.type) ? input.type : base.type),
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : base.enabled,
    description: input.description !== undefined ? String(input.description).trim().slice(0, 180) : base.description,
    searches: input.searches !== undefined ? cleanStringList(input.searches, 20) : base.searches,
    keywords: input.keywords !== undefined ? cleanStringList(input.keywords, 40) : base.keywords,
    synonyms: input.synonyms !== undefined ? cleanSynonyms(input.synonyms) : (base.synonyms || {}),
    excludeKeywords: input.excludeKeywords !== undefined ? cleanStringList(input.excludeKeywords, 40) : base.excludeKeywords,
    brands: input.brands !== undefined ? cleanStringList(input.brands, 20).map(normalize) : base.brands,
    blockedSellers: input.blockedSellers !== undefined ? cleanStringList(input.blockedSellers, 50).map(normalize) : (base.blockedSellers || []),
    maxPriceIncludesBuyerFee: input.maxPriceIncludesBuyerFee !== undefined ? Boolean(input.maxPriceIncludesBuyerFee) : Boolean(base.maxPriceIncludesBuyerFee),
    sizes: input.sizes !== undefined ? cleanStringList(input.sizes, 20).map(normalize) : base.sizes,
    conditions: input.conditions !== undefined ? cleanStringList(input.conditions, 20).map(normalize) : base.conditions,
    countries: input.countries !== undefined ? cleanStringList(input.countries, 20).map(normalize) : base.countries,
    minPrice: clamp(input.minPrice ?? base.minPrice, 0, 10000),
    maxPrice: clamp(input.maxPrice ?? base.maxPrice, 1, 10000),
    minScore: clamp(input.minScore ?? base.minScore, 0, 100),
    minDelayMs: clamp(input.minDelayMs ?? base.minDelayMs, 30000, 3600000),
    maxDelayMs: clamp(input.maxDelayMs ?? base.maxDelayMs, 30000, 7200000),
    nightPause: {
      enabled: input.nightPause?.enabled !== undefined ? Boolean(input.nightPause.enabled) : base.nightPause.enabled,
      startHour: clamp(input.nightPause?.startHour ?? base.nightPause.startHour, 0, 23),
      endHour: clamp(input.nightPause?.endHour ?? base.nightPause.endHour, 0, 23)
    },
    fees: {
      includeShipping: clamp(input.fees?.includeShipping ?? base.fees.includeShipping, 0, 200),
      buyerFeeRate: clamp(input.fees?.buyerFeeRate ?? base.fees.buyerFeeRate, 0, 0.5),
      buyerFeeFixed: clamp(input.fees?.buyerFeeFixed ?? base.fees.buyerFeeFixed, 0, 50),
      resaleFeeRate: clamp(input.fees?.resaleFeeRate ?? base.fees.resaleFeeRate, 0, 0.5),
      resaleShipping: clamp(input.fees?.resaleShipping ?? base.fees.resaleShipping, 0, 200)
    }
  };

  if (merged.maxPrice < merged.minPrice) merged.maxPrice = merged.minPrice;
  if (merged.maxDelayMs < merged.minDelayMs) merged.maxDelayMs = merged.minDelayMs;
  if (!merged.searches.length && merged.keywords.length) merged.searches = [merged.keywords[0]];
  if (!merged.searches.length) merged.searches = [merged.label];
  return merged;
}

function createInitialProfiles(savedProfiles = []) {
  const byId = new Map(savedProfiles.map(p => [p.id, p]));
  const result = DEFAULT_PROFILES.map(def => sanitizeProfile(byId.get(def.id) || {}, def));
  for (const saved of savedProfiles) {
    if (!DEFAULT_PROFILES.some(def => def.id === saved.id)) {
      result.push(sanitizeProfile(saved, null));
    }
  }
  return result;
}

function exportProfiles(profiles) {
  return profiles.map(p => ({ ...p }));
}

function importProfiles(list, existingProfiles = []) {
  if (!Array.isArray(list)) return [];
  const byId = new Map(existingProfiles.map(p => [p.id, p]));
  return list
    .filter(item => item && typeof item === 'object' && item.label)
    .slice(0, 30)
    .map(item => sanitizeProfile(item, byId.get(item.id) || null));
}

module.exports = {
  DEFAULT_FEES,
  DEFAULT_PROFILES,
  sanitizeProfile,
  createInitialProfiles,
  exportProfiles,
  importProfiles
};
