'use strict';

const { clamp } = require('./utils');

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

module.exports = { estimateMargin };
