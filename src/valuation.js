'use strict';

const { clamp } = require('./utils');

const DEFAULT_FEES_CONFIG = {
  includeShipping: 5.5,
  buyerFeeRate: 0.05,
  buyerFeeFixed: 0.7,
  resaleFeeRate: 0.13,
  resaleShipping: 6.5
};

function money(value) {
  return Number.isFinite(value) ? +value.toFixed(2) : null;
}

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const position = (sorted.length - 1) * q;
  const base = Math.floor(position);
  const rest = position - base;
  return sorted[base + 1] == null
    ? sorted[base]
    : sorted[base] + rest * (sorted[base + 1] - sorted[base]);
}

function estimateMargin(purchasePrice, comparable, fees = {}) {
  const resalePrice = Number(comparable?.medianPrice);
  if (!Number.isFinite(purchasePrice) || !Number.isFinite(resalePrice) || resalePrice <= 0) {
    return null;
  }

  const includeShipping = Number(fees.includeShipping ?? 5.5);
  const buyerFeeRate = Number(fees.buyerFeeRate ?? 0.05);
  const buyerFeeFixed = Number(fees.buyerFeeFixed ?? 0.7);
  const resaleFeeRate = Number(fees.resaleFeeRate ?? 0.13);
  const resaleShipping = Number(fees.resaleShipping ?? 6.5);
  const comparableCount = Number(comparable?.comparableCount ?? 0);

  const buyerProtection = purchasePrice * buyerFeeRate + buyerFeeFixed;
  const acquisitionCost = purchasePrice + includeShipping + buyerProtection;
  const resaleCosts = resalePrice * resaleFeeRate + resaleShipping;
  const netProfit = resalePrice - resaleCosts - acquisitionCost;
  const roi = acquisitionCost > 0 ? (netProfit / acquisitionCost) * 100 : 0;
  const spread = ((resalePrice - purchasePrice) / resalePrice) * 100;
  const confidence = clamp(25 + Math.min(comparableCount, 10) * 6, 25, 88);

  return {
    purchasePrice: +purchasePrice.toFixed(2),
    acquisitionCost: +acquisitionCost.toFixed(2),
    resalePrice: +resalePrice.toFixed(2),
    resaleCosts: +resaleCosts.toFixed(2),
    netProfit: +netProfit.toFixed(2),
    roi: +roi.toFixed(1),
    spread: +spread.toFixed(1),
    confidence,
    comparableCount,
    referenceSource: comparable?.source || 'Référence autorisée',
    assumptions: [
      `Port achat estimé : ${includeShipping.toFixed(2)} €`,
      `Frais acheteur : ${(buyerFeeRate * 100).toFixed(1)}% + ${buyerFeeFixed.toFixed(2)} €`,
      `Frais revente : ${(resaleFeeRate * 100).toFixed(1)}% + ${resaleShipping.toFixed(2)} € port`,
      `Médiane de référence : ${resalePrice.toFixed(2)} € (${comparableCount || 1} comparable(s))`
    ]
  };
}

function estimateNet(purchasePrice, resalePrice, config = {}, comparableCount = 0) {
  const cfg = { ...DEFAULT_FEES_CONFIG, ...config };
  if (!Number.isFinite(purchasePrice) || !Number.isFinite(resalePrice) || resalePrice <= 0) return null;
  const acquisition = purchasePrice + cfg.includeShipping + purchasePrice * cfg.buyerFeeRate + cfg.buyerFeeFixed;
  const resaleCosts = resalePrice * cfg.resaleFeeRate + cfg.resaleShipping;
  const netProfit = resalePrice - resaleCosts - acquisition;
  const roi = acquisition > 0 ? netProfit / acquisition * 100 : 0;
  const spread = (resalePrice - purchasePrice) / resalePrice * 100;
  return {
    purchasePrice: +purchasePrice.toFixed(2),
    acquisitionCost: +acquisition.toFixed(2),
    resalePrice: +resalePrice.toFixed(2),
    resaleCosts: +resaleCosts.toFixed(2),
    netProfit: +netProfit.toFixed(2),
    roi: +roi.toFixed(1),
    spread: +spread.toFixed(1),
    confidence: clamp(25 + Math.min(comparableCount, 10) * 6, 25, 85)
  };
}

function uniqueComparables(comparables) {
  const seen = new Set();
  return comparables.filter(comparable => {
    const price = Number(comparable.price);
    if (!(price > 0) || Number(comparable.similarity ?? 1) < 0.25) return false;
    const key = `${String(comparable.title || '').toLowerCase().replace(/\W+/g, ' ').trim()}|${price.toFixed(2)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function analyzeComparables(purchasePrice, comparables = [], config = {}) {
  const purchase = Number(purchasePrice);
  if (!(purchase > 0)) return null;
  const clean = uniqueComparables(comparables);
  const sorted = clean.map(comparable => Number(comparable.price)).sort((a, b) => a - b);
  if (!sorted.length) {
    return {
      verdict: 'insufficient',
      confidence: 0,
      sampleCount: 0,
      reasons: ['Ajoute au moins trois ventes ou annonces réellement comparables.'],
      purchasePrice: money(purchase)
    };
  }

  const rawMedian = quantile(sorted, 0.5);
  const deviations = sorted.map(price => Math.abs(price - rawMedian)).sort((a, b) => a - b);
  const mad = quantile(deviations, 0.5);
  const filtered = mad > 0
    ? sorted.filter(price => Math.abs(price - rawMedian) <= mad * 3.5)
    : sorted;
  const prices = filtered.length >= 3 ? filtered : sorted;
  const low = quantile(prices, 0.25);
  const median = quantile(prices, 0.5);
  const high = quantile(prices, 0.75);
  const averageSimilarity = clean.reduce((sum, item) => sum + Number(item.similarity ?? 1), 0) / clean.length;
  const spreadRatio = median > 0 ? (high - low) / median : 1;

  const lowNet = estimateNet(purchase, low, config, prices.length);
  const medianNet = estimateNet(purchase, median, config, prices.length);
  const highNet = estimateNet(purchase, high, config, prices.length);
  const sampleScore = Math.min(prices.length / 8, 1) * 45;
  const similarityScore = averageSimilarity * 30;
  const spreadScore = Math.max(0, 1 - spreadRatio) * 20;
  const outlierPenalty = Math.max(0, sorted.length - prices.length) * 2;
  const confidence = Math.round(clamp(sampleScore + similarityScore + spreadScore - outlierPenalty, 0, 95));

  let verdict = 'weak';
  if (prices.length < 3) verdict = 'insufficient';
  else if (medianNet.netProfit >= 20 && medianNet.roi >= 30 && confidence >= 55) verdict = 'strong';
  else if (medianNet.netProfit > 0 && medianNet.roi >= 10) verdict = 'review';

  const reasons = [
    `${prices.length} comparable(s) retenu(s) sur ${sorted.length}`,
    `${sorted.length - prices.length} valeur(s) atypique(s) écartée(s)`,
    `Similarité moyenne ${Math.round(averageSimilarity * 100)} %`,
    `Dispersion interquartile ${Math.round(spreadRatio * 100)} %`,
    `Scénario médian : ${money(medianNet.netProfit)} € net, ROI ${medianNet.roi} %`
  ];
  if (prices.length < 3) reasons.unshift('Échantillon trop petit : le résultat reste indicatif.');
  if (spreadRatio > 0.5) reasons.push('Prix très dispersés : vérifie édition, état et complétude.');

  return {
    verdict,
    confidence,
    sampleCount: prices.length,
    rejectedCount: sorted.length - prices.length,
    purchasePrice: money(purchase),
    market: { low: money(low), median: money(median), high: money(high) },
    low: lowNet,
    median: medianNet,
    high: highNet,
    reasons
  };
}

module.exports = {
  estimateMargin,
  estimateNet,
  analyzeComparables,
  quantile,
  uniqueComparables
};
