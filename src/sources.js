'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const { redactSecrets } = require('./utils');

const BLOCK_MARKERS = [
  'cloudflare',
  'datadome',
  'hcaptcha',
  'g-recaptcha',
  'recaptcha',
  'captcha',
  'access denied',
  'bot detected',
  'verify you are human'
];

class AntiBlockGuard {
  constructor({ cooldownMs = 900000, maxConsecutiveErrors = 3 } = {}) {
    this.cooldownMs = cooldownMs;
    this.maxConsecutiveErrors = maxConsecutiveErrors;
    this.consecutiveErrors = 0;
    this.suspendedUntil = 0;
    this.reason = null;
    this.lastStatus = 'ready';
  }

  isSuspended(now = Date.now()) {
    if (this.suspendedUntil && now < this.suspendedUntil) return true;
    if (this.suspendedUntil && now >= this.suspendedUntil) {
      this.suspendedUntil = 0;
      this.reason = null;
      this.lastStatus = 'ready';
    }
    return false;
  }

  inspectResponse(status, bodyText = '') {
    const lower = String(bodyText || '').toLowerCase();
    const marker = BLOCK_MARKERS.find(m => lower.includes(m));
    if (status === 401) {
      return { blocked: true, code: 'AUTH', message: 'Session Vinted expirée ou absente (HTTP 401) — aucune tentative de contournement.' };
    }
    if (status === 403 || status === 429 || marker) {
      return {
        blocked: true,
        code: marker ? 'CAPTCHA_OR_ANTIBOT' : 'RATE_LIMIT',
        message: marker
          ? `Protection anti-bot détectée (${marker}) — source suspendue par respect des CGU.`
          : `Limite de requêtes atteinte (HTTP ${status}) — source suspendue.`
      };
    }
    return { blocked: false };
  }

  recordSuccess() {
    this.consecutiveErrors = 0;
    this.suspendedUntil = 0;
    this.reason = null;
    this.lastStatus = 'ok';
  }

  recordFailure(code, message, now = Date.now()) {
    this.consecutiveErrors += 1;
    if (code === 'AUTH' || code === 'CAPTCHA_OR_ANTIBOT' || code === 'RATE_LIMIT' || this.consecutiveErrors >= this.maxConsecutiveErrors) {
      const factor = Math.min(4, Math.max(1, this.consecutiveErrors));
      this.suspendedUntil = now + this.cooldownMs * factor;
      this.reason = redactSecrets(message);
      this.lastStatus = code === 'AUTH' ? 'auth_required' : 'suspended';
    } else {
      this.reason = redactSecrets(message);
      this.lastStatus = 'degraded';
    }
  }

  snapshot(now = Date.now()) {
    const suspended = this.isSuspended(now);
    return {
      status: suspended ? this.lastStatus : (this.lastStatus === 'suspended' ? 'ready' : this.lastStatus),
      suspended,
      suspendedUntil: this.suspendedUntil,
      consecutiveErrors: this.consecutiveErrors,
      reason: this.reason
    };
  }
}

class VintedCatalogSource {
  constructor(root, { fetchImpl = globalThis.fetch, guard = new AntiBlockGuard(), timeoutMs = 15000, requireCookies } = {}) {
    this.id = 'vinted-catalog';
    this.label = 'Catalogue public Vinted (lecture seule)';
    this.root = root;
    this.fetch = fetchImpl;
    this.guard = guard;
    this.timeoutMs = timeoutMs;
    this.requireCookies = requireCookies ?? (fetchImpl === globalThis.fetch);
    this.cookies = [];
  }

  async loadCookies() {
    const candidates = [path.join(this.root, 'cookies.json')];
    try {
      const files = await fsp.readdir(path.join(this.root, 'cookies'));
      for (const file of files.filter(x => /^cookies.*\.json$/i.test(x))) {
        candidates.push(path.join(this.root, 'cookies', file));
      }
    } catch {
      // Dossier cookies/ optionnel
    }
    for (const candidate of candidates) {
      try {
        const parsed = JSON.parse(await fsp.readFile(candidate, 'utf8'));
        const list = Array.isArray(parsed) ? parsed : parsed?.cookies;
        if (Array.isArray(list) && list.length) {
          const now = Date.now();
          const valid = list.filter(c => !c?.expires || c.expires <= 0 || c.expires * 1000 > now);
          if (valid.length) {
            this.cookies = valid;
            if (this.guard.lastStatus === 'auth_required') this.guard.recordSuccess();
            return valid.length;
          }
        }
      } catch {
        // Ignore missing or unreadable cookie files
      }
    }
    this.cookies = [];
    return 0;
  }

  buildHeaders() {
    const headers = {
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'fr-FR,fr;q=0.9',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
      Referer: 'https://www.vinted.fr/catalog',
      Origin: 'https://www.vinted.fr',
      'X-Requested-With': 'XMLHttpRequest'
    };
    const now = Date.now();
    const valid = this.cookies.filter(c => !c?.expires || c.expires <= 0 || c.expires * 1000 > now);
    if (valid.length) {
      headers.Cookie = valid.map(c => `${c.name}=${c.value}`).join('; ');
    }
    return headers;
  }

  async fetchSearch(query, { perPage = 40, signal } = {}) {
    if (this.guard.isSuspended() && this.guard.lastStatus === 'auth_required') {
      await this.loadCookies();
    }
    if (this.guard.isSuspended()) {
      const err = new Error(this.guard.reason || 'Source suspendue');
      err.code = 'SUSPENDED';
      throw err;
    }
    if (this.requireCookies && !this.cookies.length) {
      await this.loadCookies();
      if (!this.cookies.length) {
        const msg = 'Session Vinted absente : copie ton cookies.json (ou dossier cookies/) depuis ton ancien Nightshade dans la racine du projet, ou lance node scripts/auth.js.';
        this.guard.recordFailure('AUTH', msg);
        const err = new Error(msg);
        err.code = 'AUTH';
        throw err;
      }
    }
    const url = new URL('https://www.vinted.fr/api/v2/catalog/items');
    url.searchParams.set('page', '1');
    url.searchParams.set('per_page', String(perPage));
    url.searchParams.set('search_text', query);
    url.searchParams.set('order', 'newest_first');
    url.searchParams.set('currency', 'EUR');

    const effectiveSignal = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(this.timeoutMs)])
      : AbortSignal.timeout(this.timeoutMs);

    const response = await this.fetch(url.toString(), { headers: this.buildHeaders(), signal: effectiveSignal });
    const rawText = await response.text();
    const check = this.guard.inspectResponse(response.status, rawText);
    if (check.blocked) {
      this.guard.recordFailure(check.code, check.message);
      const err = new Error(check.message);
      err.code = check.code;
      throw err;
    }
    if (!response.ok) {
      const msg = `Vinted HTTP ${response.status}`;
      this.guard.recordFailure('HTTP_ERROR', msg);
      const err = new Error(msg);
      err.code = 'HTTP_ERROR';
      throw err;
    }
    let data;
    try {
      data = JSON.parse(rawText);
    } catch {
      this.guard.recordFailure('INVALID_JSON', 'Réponse non JSON reçue depuis Vinted');
      const err = new Error('Réponse non JSON reçue depuis Vinted');
      err.code = 'INVALID_JSON';
      throw err;
    }
    this.guard.recordSuccess();
    return Array.isArray(data?.items) ? data.items : [];
  }

  status() {
    return {
      id: this.id,
      label: this.label,
      sessionCookiesLoaded: this.cookies.length > 0,
      cookiesLoaded: this.cookies.length,
      ...this.guard.snapshot()
    };
  }
}

class LocalFeedSource {
  constructor() {
    this.id = 'local-feed';
    this.label = 'Flux local / notifications transférées';
    this.pending = [];
    this.totalIngested = 0;
  }

  push(items) {
    const list = Array.isArray(items) ? items : [items];
    for (const item of list) {
      if (item && typeof item === 'object') {
        this.pending.push({ ...item, _source: item._source || this.id });
        this.totalIngested += 1;
      }
    }
    return list.length;
  }

  drain() {
    const batch = this.pending.splice(0, this.pending.length);
    return batch;
  }

  status() {
    return {
      id: this.id,
      label: this.label,
      status: 'ready',
      suspended: false,
      queued: this.pending.length,
      totalIngested: this.totalIngested
    };
  }
}

const SAMPLE_ITEMS = [
  {
    id: 'sim-9001',
    title: 'P-Bandai MG MSN-04 Sazabi Ver.Ka neuf scellé Bandai',
    description: 'Maquette Gunpla Bandai sous blister, boîte neuve jamais ouverte.',
    price: { amount: '85.00', currency_code: 'EUR' },
    brand_title: 'Bandai',
    size_title: '1/100',
    status: 'Neuf avec étiquette',
    country_title: 'France',
    photo: { url: 'https://images.example.local/sazabi.jpg' }
  },
  {
    id: 'sim-9002',
    title: 'Monster High Draculaura G1 First Wave complète avec accessoires',
    description: 'Poupée originale 2010 en très bon état, tenue et chaussures incluses.',
    price: { amount: '55.00', currency_code: 'EUR' },
    brand_title: 'Monster High',
    status: 'Très bon état',
    country_title: 'Belgique',
    photo: { url: 'https://images.example.local/draculaura.jpg' }
  },
  {
    id: 'sim-9003',
    title: 'Lot de 4 maquettes Gunpla HG Bandai débarras grenier',
    description: 'Ensemble complet non monté, boîtes un peu marquées.',
    price: { amount: '68.00', currency_code: 'EUR' },
    brand_title: 'Bandai',
    status: 'Bon état',
    country_title: 'France',
    photo: { url: 'https://images.example.local/lot-gunpla.jpg' }
  },
  {
    id: 'sim-9004',
    title: 'Gundam RG RX-78-2 déjà monté et peint custom',
    description: 'Kit assemblé avec top coat.',
    price: { amount: '24.00', currency_code: 'EUR' },
    brand_title: 'Bandai',
    status: 'Satisfaisant',
    country_title: 'France'
  }
];

class SimulatorSource {
  constructor(items = SAMPLE_ITEMS) {
    this.id = 'simulator';
    this.label = 'Simulateur local (données de test)';
    this.items = items;
  }

  async fetchSearch(query = '') {
    const q = String(query).toLowerCase().trim();
    if (!q) return this.items;
    const filtered = this.items.filter(item =>
      `${item.title} ${item.description || ''} ${item.brand_title || ''}`.toLowerCase().includes(q.split(' ')[0])
    );
    return filtered.length ? filtered : this.items;
  }

  status() {
    return {
      id: this.id,
      label: this.label,
      status: 'ready',
      suspended: false,
      sampleCount: this.items.length
    };
  }
}

module.exports = {
  AntiBlockGuard,
  VintedCatalogSource,
  LocalFeedSource,
  SimulatorSource,
  SAMPLE_ITEMS,
  BLOCK_MARKERS
};
