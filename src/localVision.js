'use strict';

const { normalize, clamp } = require('./utils');

function tokens(value) {
  return new Set(
    normalize(value)
      .replace(/[^a-z0-9]+/g, ' ')
      .split(' ')
      .filter(token => token.length > 1)
  );
}

function textSimilarity(left, right) {
  const a = tokens(left);
  const b = tokens(right);
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection += 1;
  const jaccard = intersection / new Set([...a, ...b]).size;
  const containment = intersection / Math.min(a.size, b.size);
  return clamp(jaccard * 0.55 + containment * 0.45, 0, 1);
}

function hammingDistance(left, right) {
  if (!left || !right || left.length !== right.length) return null;
  let distance = 0;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) distance += 1;
  }
  return distance;
}

function hashSimilarity(left, right) {
  const distance = hammingDistance(left, right);
  return distance == null ? 0 : 1 - distance / left.length;
}

function attributeLabel(side, attributes = {}) {
  if (side === 'gunpla') {
    return [attributes.grade, attributes.suit || attributes.ref, attributes.rare ? 'édition limitée' : null]
      .filter(Boolean)
      .join(' · ');
  }
  if (side === 'monster-high') {
    return [attributes.character, attributes.collection, attributes.generation]
      .filter(Boolean)
      .join(' · ');
  }
  return [attributes.grade, attributes.character, attributes.collection].filter(Boolean).join(' · ');
}

class VisualHasher {
  constructor() {
    this.browser = null;
    this.PNG = null;
    this.unavailable = false;
  }

  async ensureRuntime() {
    if (this.unavailable) return false;
    try {
      if (!this.PNG) this.PNG = require('pngjs').PNG;
      if (!this.browser) {
        const { chromium } = require('playwright');
        this.browser = await chromium.launch({ headless: true });
      }
      return true;
    } catch {
      // Dégradation gracieuse si pngjs/playwright absents (projet zéro dépendance)
      this.unavailable = true;
      return false;
    }
  }

  async hashUrl(url) {
    if (!/^https?:\/\//i.test(String(url || ''))) return null;
    if (!(await this.ensureRuntime())) return null;
    const page = await this.browser.newPage({ viewport: { width: 128, height: 128 } });
    try {
      await page.setContent(
        `<style>*{box-sizing:border-box}html,body{margin:0;width:128px;height:128px;background:#fff}
        img{width:128px;height:128px;object-fit:contain}</style><img>`,
        { waitUntil: 'domcontentloaded' }
      );
      await page.locator('img').evaluate((image, source) => { image.src = source; }, String(url));
      await page.locator('img').evaluate(image => image.decode());
      const buffer = await page.screenshot({ type: 'png' });
      const image = this.PNG.sync.read(buffer);
      const samples = [];
      for (let y = 0; y < 8; y += 1) {
        for (let x = 0; x < 8; x += 1) {
          const px = Math.floor((x + 0.5) * image.width / 8);
          const py = Math.floor((y + 0.5) * image.height / 8);
          const offset = (py * image.width + px) * 4;
          samples.push(image.data[offset] * 0.299 + image.data[offset + 1] * 0.587 + image.data[offset + 2] * 0.114);
        }
      }
      const average = samples.reduce((sum, value) => sum + value, 0) / samples.length;
      return samples.map(value => value >= average ? '1' : '0').join('');
    } finally {
      await page.close();
    }
  }

  async close() {
    if (this.browser) await this.browser.close();
    this.browser = null;
  }
}

class LocalVision {
  constructor(repository, options = {}) {
    this.repository = repository;
    this.hasher = options.hasher || new VisualHasher();
    this.refCache = new Map();
  }

  getCachedReferences(side) {
    if (!this.repository) return [];
    if (!this.refCache.has(side)) {
      this.refCache.set(side, this.repository.getReferences(side));
    }
    return this.refCache.get(side);
  }

  invalidateCache(side = null) {
    if (side) this.refCache.delete(side);
    else this.refCache.clear();
  }

  inspectSyncFallback(side, item, ruleAnalysis = {}, hasRefs = false) {
    const fallback = attributeLabel(side, ruleAnalysis.attributes || item.attributes);
    const baseConf = Number(ruleAnalysis.confidence ?? item.confidence ?? 50);
    const confidence = Math.round(clamp(fallback ? baseConf * 0.72 : baseConf * 0.45, 0, 79));
    return {
      label: fallback || 'Modèle non identifié',
      confidence,
      status: confidence >= 65 ? 'review' : 'unknown',
      method: 'règles locales spécialisées',
      referenceId: null,
      signals: [
        ...((ruleAnalysis.tags || item.tags || []).map(tag => `Motif détecté : ${tag}`)),
        hasRefs ? 'Aucune référence confirmée assez proche' : 'Bibliothèque locale encore vide'
      ].slice(0, 5),
      alternatives: []
    };
  }

  async inspect(side, item, ruleAnalysis = {}) {
    const references = this.getCachedReferences(side);
    if (!references.length) {
      return this.inspectSyncFallback(side, item, ruleAnalysis, false);
    }
    let imageHash = null;
    if (item.photo && references.some(reference =>
      reference.visualHash || (reference.photos || []).some(photo => photo.visualHash)
    )) {
      try { imageHash = await this.hasher.hashUrl(item.photo); } catch { imageHash = null; }
    }

    const ranked = references.map(reference => {
      const aliases = [reference.label, ...(reference.aliases || [])];
      const textScore = Math.max(...aliases.map(alias => textSimilarity(item.title, alias)), 0);
      const referenceHashes = [
        reference.visualHash,
        ...(reference.photos || []).map(photo => photo.visualHash)
      ].filter(Boolean);
      const visualScore = imageHash
        ? Math.max(...referenceHashes.map(hash => hashSimilarity(imageHash, hash)), 0)
        : 0;
      const combined = visualScore ? textScore * 0.58 + visualScore * 0.42 : textScore;
      return { reference, textScore, visualScore, combined };
    }).sort((a, b) => b.combined - a.combined);

    const best = ranked[0];
    if (best && best.combined >= 0.58) {
      const confidence = Math.round(clamp(
        best.combined * 91 + Math.min(best.reference.confirmedCount || 1, 10) * 0.9,
        0,
        98
      ));
      return {
        label: best.reference.label,
        confidence,
        status: confidence >= 85 ? 'probable' : 'review',
        method: best.visualScore ? 'texte + empreinte visuelle locale' : 'référence textuelle locale',
        referenceId: best.reference.id,
        signals: [
          `Similarité texte ${Math.round(best.textScore * 100)} %`,
          ...(best.visualScore ? [`Similarité visuelle ${Math.round(best.visualScore * 100)} %`] : []),
          `${best.reference.confirmedCount || 1} confirmation(s) humaine(s)`
        ],
        alternatives: ranked.slice(1, 3).map(match => ({
          label: match.reference.label,
          confidence: Math.round(match.combined * 100)
        }))
      };
    }

    return this.inspectSyncFallback(side, item, ruleAnalysis, references.length > 0);
  }

  async confirm(side, listing, input) {
    let visualHash = null;
    if (listing.photo) {
      try { visualHash = await this.hasher.hashUrl(listing.photo); } catch { visualHash = null; }
    }
    const saved = this.repository.addReference(side, listing, input, visualHash);
    this.invalidateCache(side);
    return saved;
  }

  async close() {
    await this.hasher.close();
  }
}

module.exports = {
  LocalVision,
  VisualHasher,
  textSimilarity,
  hammingDistance,
  hashSimilarity,
  attributeLabel
};
