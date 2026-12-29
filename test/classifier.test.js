'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyItem } = require('../src/classifier');
const { createInitialProfiles, sanitizeProfile } = require('../src/profiles');

const profiles = Object.fromEntries(createInitialProfiles().map(p => [p.id, p]));

test('Gunpla reconnaît grade, référence, P-Bandai et kit scellé', () => {
  const res = classifyItem({
    id: '1',
    title: 'P-Bandai MG MSN-04 Sazabi Ver.Ka neuf scellé',
    description: 'Boîte neuve sous blister, Bandai original.',
    price: { amount: '90', currency_code: 'EUR' },
    brand_title: 'Bandai',
    country_title: 'France',
    photo: { url: 'https://example.test/1.jpg' }
  }, profiles.gunpla);

  assert.equal(res.accepted, true);
  assert.equal(res.status, 'match');
  assert.equal(res.attributes.grade, 'MG');
  assert.equal(res.attributes.reference, 'MSN-04');
  assert.equal(res.attributes.isPBandai, true);
  assert.equal(res.attributes.sealed, true);
  assert.ok(res.score >= 80);
});

test('Gunpla rejette les kits montés, peints ou customisés', () => {
  for (const title of ['Gundam RG déjà monté', 'Bandai HG peint', 'Gundam MG custom kitbash']) {
    const res = classifyItem({ id: '2', title, price: { amount: '35' } }, profiles.gunpla);
    assert.equal(res.accepted, false, `Devrait rejeter: ${title}`);
  }
});

test('Monster High reconnaît personnage, génération G1, collection, boîte et défauts', () => {
  const good = classifyItem({
    id: '3',
    title: 'Monster High Draculaura G1 Sweet 1600 en boîte NRFB complète',
    description: 'Avec accessoires et chaussures incluses.',
    price: { amount: '75' },
    brand_title: 'Monster High',
    country_title: 'France',
    photo: { url: 'https://example.test/3.jpg' }
  }, profiles['monster-high']);

  assert.equal(good.accepted, true);
  assert.equal(good.attributes.character, 'draculaura');
  assert.equal(good.attributes.generation, 'G1');
  assert.equal(good.attributes.collection, 'sweet 1600');
  assert.equal(good.attributes.boxed, true);
  assert.ok(good.score >= 75);

  const damaged = classifyItem({
    id: '4',
    title: 'Monster High Frankie Stein G2 cheveux coupés articulation lâche',
    price: { amount: '20' },
    photo: { url: 'https://example.test/4.jpg' }
  }, profiles['monster-high']);
  assert.ok(damaged.attributes.defect);
  assert.ok(damaged.score < good.score);
});

test('Monster High rejette les faux positifs (boisson Monster Energy)', () => {
  const res = classifyItem({ id: '5', title: 'Canette Monster Energy High collector', price: { amount: '8' } }, profiles['monster-high']);
  assert.equal(res.accepted, false);
});

test('Lots & Éditions limitées classent correctement', () => {
  const lot = classifyItem({
    id: '6',
    title: 'Lot de 5 maquettes Gunpla débarras grenier',
    description: 'Collection complète de 5 boîtes jamais ouvertes.',
    price: { amount: '95' },
    photo: { url: 'https://example.test/6.jpg' }
  }, profiles.lots);
  assert.equal(lot.accepted, true);

  const unit = classifyItem({
    id: '7',
    title: 'Lot Gunpla vente à l’unité',
    price: { amount: '25' }
  }, profiles.lots);
  assert.equal(unit.accepted, false);

  const limited = classifyItem({
    id: '8',
    title: 'Monster High Skullector édition limitée numérotée 120/500',
    price: { amount: '160' },
    photo: { url: 'https://example.test/8.jpg' }
  }, profiles.limited);
  assert.equal(limited.accepted, true);
  assert.equal(limited.attributes.isNumbered, true);
});

test('Profil personnalisé filtre marque, taille, pays et mots-clés exclus', () => {
  const custom = sanitizeProfile({
    label: 'Veste Vintage',
    type: 'custom',
    keywords: ['veste cuir'],
    excludeKeywords: ['tache', 'déchiré'],
    brands: ['schott'],
    sizes: ['l'],
    countries: ['france'],
    minPrice: 30,
    maxPrice: 200,
    minScore: 30
  });

  const ok = classifyItem({
    id: '9',
    title: 'Veste cuir Schott parfaite',
    price: { amount: '120' },
    brand_title: 'Schott',
    size_title: 'L',
    country_title: 'France',
    status: 'Très bon état',
    photo: { url: 'https://example.test/9.jpg' }
  }, custom);
  assert.equal(ok.accepted, true);

  const wrongCountry = classifyItem({
    id: '10',
    title: 'Veste cuir Schott',
    price: { amount: '120' },
    brand_title: 'Schott',
    size_title: 'L',
    country_title: 'Espagne'
  }, custom);
  assert.equal(wrongCountry.accepted, false);
});

test('Données incomplètes produisent un statut uncertain explicable (anti-régression classement)', () => {
  const res = classifyItem({
    id: '11',
    title: 'Monster High poupée',
    description: 'Poupée vendue telle quelle sans précision.',
    price: { amount: '40' },
    photo: { url: 'https://example.test/11.jpg' }
  }, profiles['monster-high']);

  assert.equal(res.accepted, true);
  assert.equal(res.status, 'uncertain');
  assert.ok(res.uncertainReasons.length >= 2);
});

test('Vendeurs bloqués et prix max incluant frais acheteur sont appliqués', () => {
  const prof = sanitizeProfile({
    label: 'Gunpla Strict',
    type: 'gunpla',
    blockedSellers: ['revendeur_bootleg'],
    maxPrice: 100,
    maxPriceIncludesBuyerFee: true
  }, profiles.gunpla);

  const blocked = classifyItem({
    id: '12',
    title: 'Bandai MG Sazabi neuf scellé',
    price: { amount: '60' },
    user: { login: 'Revendeur_Bootleg' }
  }, prof);
  assert.equal(blocked.accepted, false);
  assert.match(blocked.rejectedReason, /Vendeur bloqué/i);

  // 96 + 5% (4.8) + 0.7 = 101.5 > 100 -> rejeté
  const overBudget = classifyItem({
    id: '13',
    title: 'Bandai MG Sazabi neuf scellé',
    price: { amount: '96' }
  }, prof);
  assert.equal(overBudget.accepted, false);
  assert.match(overBudget.rejectedReason, /frais acheteur/i);
});

test('Négations françaises Gunpla et frontières de mots Monster High (AUD-01, AUD-02)', () => {
  const gunplaUnbuilt = classifyItem({
    id: '14',
    title: 'Bandai MG Sazabi neuf jamais monté, non peint',
    description: 'Boîte complète, jamais assemblé.',
    price: { amount: '80' },
    status: 'Neuf avec étiquette',
    photo: { url: 'https://example.test/14.jpg' }
  }, profiles.gunpla);
  assert.equal(gunplaUnbuilt.accepted, true);
  assert.equal(gunplaUnbuilt.status, 'match');
  assert.equal(gunplaUnbuilt.attributes.built, false);
  assert.equal(gunplaUnbuilt.attributes.painted, false);

  const mhOutfit = classifyItem({
    id: '15',
    title: 'Monster High Draculaura G1 complète avec sa tenue',
    description: 'Poupée continue avec chaussures.',
    price: { amount: '55' },
    photo: { url: 'https://example.test/15.jpg' }
  }, profiles['monster-high']);
  assert.equal(mhOutfit.accepted, true);
  assert.equal(mhOutfit.attributes.defect, null);

  const mhNude = classifyItem({
    id: '16',
    title: 'Monster High Draculaura G1 nue sans vêtement',
    price: { amount: '25' }
  }, profiles['monster-high']);
  assert.equal(mhNude.attributes.defect, 'nue');
});

test('Phase 22 : synonymes par profil réduisent les cas uncertain sur abréviations vendeurs (AUD-19)', () => {
  const mhAbbr = classifyItem({
    id: '17',
    title: 'MH Dracu G1 complète avec sa tenue',
    description: 'Poupée originale avec chaussures incluses.',
    price: { amount: '55' },
    status: 'Très bon état',
    photo: { url: 'https://example.test/17.jpg' }
  }, profiles['monster-high']);
  assert.equal(mhAbbr.accepted, true);
  assert.equal(mhAbbr.status, 'match');
  assert.equal(mhAbbr.attributes.character, 'draculaura');
  assert.equal(mhAbbr.attributes.generation, 'G1');

  const gunplaAbbr = classifyItem({
    id: '18',
    title: 'Bandai RX78 MG VerKa neuf scellé',
    description: 'Maquette sous blister.',
    price: { amount: '65' },
    status: 'Neuf avec étiquette',
    photo: { url: 'https://example.test/18.jpg' }
  }, profiles.gunpla);
  assert.equal(gunplaAbbr.accepted, true);
  assert.equal(gunplaAbbr.status, 'match');
  assert.equal(gunplaAbbr.attributes.reference, 'RX-78');
  assert.equal(gunplaAbbr.attributes.isRare, true);
});
