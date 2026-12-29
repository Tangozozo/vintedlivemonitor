'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { estimateMargin } = require('../src/valuation');
const { DEFAULT_FEES } = require('../src/profiles');

test('estimateMargin calcule coûts, profit net, ROI et hypothèses avec comparable fiable', () => {
  const val = estimateMargin(50, { medianPrice: 120, comparableCount: 5, source: 'Historique local vérifié' }, DEFAULT_FEES);
  assert.ok(val);
  assert.equal(val.acquisitionCost, 58.7);
  assert.equal(val.resaleCosts, 22.1);
  assert.equal(val.netProfit, 39.2);
  assert.ok(val.roi > 60);
  assert.equal(val.confidence, 55);
  assert.ok(val.assumptions.length >= 4);
});

test('estimateMargin retourne null si aucune référence fiable n’existe', () => {
  assert.equal(estimateMargin(50, null, DEFAULT_FEES), null);
  assert.equal(estimateMargin(50, { medianPrice: 0 }, DEFAULT_FEES), null);
});
