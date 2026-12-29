'use strict';

const EventEmitter = require('node:events');
const { classifyItem, normalizeListing } = require('./classifier');
const { estimateMargin, analyzeComparables } = require('./valuation');
const { createInitialProfiles, sanitizeProfile } = require('./profiles');
const { randomTriangular, redactSecrets } = require('./utils');

function isNightHour(nightPause, date = new Date()) {
  if (!nightPause?.enabled) return false;
  const h = date.getHours();
  const start = Number(nightPause.startHour ?? 1);
  const end = Number(nightPause.endHour ?? 8);
  return start < end ? (h >= start && h < end) : (h >= start || h < end);
}

class MonitorManager extends EventEmitter {
  constructor({ store, sources, notifier, metrics, comparables = {}, sourceMode = 'vinted', repository = null, recognizer = null }) {
    super();
    this.store = store;
    this.sources = sources;
    this.notifier = notifier;
    this.metrics = metrics;
    this.comparables = comparables;
    this.sourceMode = sourceMode;
    this.repository = repository;
    this.recognizer = recognizer;

    this.profiles = new Map();
    this.profileStates = new Map();
    this.timers = new Map();
    this.controllers = new Map();

    this.items = [];
    this.itemsByKey = new Map();
    this.rejectedItems = [];
    this.seen = new Set();
    this.prices = {};
    this.favorites = new Set();
    this.activity = [];
    this.queue = [];
    this.drainPromise = null;
    this.persistTimer = null;
    this.persistDirty = false;
    this.persistPromise = null;

    if (this.notifier && this.metrics) {
      this.notifier.on('delivered', ({ durationMs }) => {
        this.metrics.recordNotification(durationMs);
      });
    }
  }

  async init() {
    const savedState = await this.store.read('monitor-state', {});
    const savedProfiles = createInitialProfiles(savedState.profiles || []);
    for (const profile of savedProfiles) {
      this.profiles.set(profile.id, profile);
      const prev = savedState.profileStates?.[profile.id] || {};
      this.profileStates.set(profile.id, {
        status: prev.status === 'running' ? 'running' : (prev.status === 'paused' ? 'paused' : 'stopped'),
        cycle: Number(prev.cycle) || 0,
        lastScanAt: Number(prev.lastScanAt) || 0,
        nextScanAt: 0,
        lastError: null,
        received: Number(prev.received) || 0,
        accepted: Number(prev.accepted) || 0
      });
    }

    this.items = Array.isArray(savedState.items) ? savedState.items.slice(0, 600) : [];
    this.itemsByKey.clear();
    for (const it of this.items) {
      if (it?.profileId && it?.id) this.itemsByKey.set(`${it.profileId}:${it.id}`, it);
    }
    if (this.repository) {
      let hydrated = false;
      for (const profileId of this.profiles.keys()) {
        const profile = this.profiles.get(profileId);
        for (const dbListing of this.repository.getListings(profileId, 600)) {
          const key = `${profileId}:${dbListing.id}`;
          if (this.itemsByKey.has(key)) {
            this.syncListingFromDb(profileId, dbListing);
          } else {
            const record = {
              id: dbListing.id,
              profileId,
              profileLabel: profile?.label || profileId,
              title: dbListing.title || 'Sans titre',
              description: '',
              price: dbListing.price,
              oldPrice: null,
              priceDrop: false,
              priceHistory: [{ price: dbListing.price, ts: dbListing.detectedAt }],
              currency: dbListing.currency || 'EUR',
              photo: dbListing.photo || null,
              url: dbListing.url,
              source: 'sqlite',
              detectedAt: dbListing.detectedAt,
              score: dbListing.score,
              confidence: dbListing.confidence,
              status: 'match',
              workflowStatus: dbListing.status || 'new',
              notes: dbListing.notes || '',
              purchasePrice: dbListing.purchasePrice ?? null,
              salePrice: dbListing.salePrice ?? null,
              comparableQuery: dbListing.comparableQuery || null,
              recognition: dbListing.recognition || null,
              tags: dbListing.tags || [],
              attributes: dbListing.attributes || {},
              breakdown: [],
              uncertainReasons: [],
              valuation: null,
              feedback: null
            };
            this.items.push(record);
            this.itemsByKey.set(key, record);
            this.seen.add(key);
            if (Number.isFinite(dbListing.price)) this.prices[key] = dbListing.price;
            hydrated = true;
          }
        }
      }
      if (hydrated) {
        this.items.sort((a, b) => (b.detectedAt || 0) - (a.detectedAt || 0));
        if (this.items.length > 600) {
          this.items.length = 600;
          this.itemsByKey.clear();
          for (const it of this.items) this.itemsByKey.set(`${it.profileId}:${it.id}`, it);
        }
      }
    }
    this.rejectedItems = Array.isArray(savedState.rejectedItems) ? savedState.rejectedItems.slice(0, 100) : [];
    this.seen = new Set(Array.isArray(savedState.seen) ? savedState.seen : []);
    this.prices = savedState.prices && typeof savedState.prices === 'object' ? savedState.prices : {};
    this.favorites = new Set(Array.isArray(savedState.favorites) ? savedState.favorites : []);
    this.activity = Array.isArray(savedState.activity) ? savedState.activity.slice(0, 100) : [];

    // Reprise automatique après redémarrage pour les profils qui étaient actifs
    for (const [id, st] of this.profileStates.entries()) {
      if (st.status === 'running') {
        this.scheduleProfile(id, 250);
      }
    }
  }

  logActivity(type, message, profileId = null) {
    const entry = { ts: Date.now(), type, profileId, message: redactSecrets(message) };
    this.activity.unshift(entry);
    if (this.activity.length > 100) this.activity.pop();
    this.emit('activity', entry);
  }

  async persist() {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    this.persistDirty = false;

    const run = async () => {
      const boundedSeen = [...this.seen].slice(-20000);
      this.seen = new Set(boundedSeen);
      const prunedPrices = {};
      for (const key of boundedSeen) {
        if (Object.hasOwn(this.prices, key)) prunedPrices[key] = this.prices[key];
      }
      this.prices = prunedPrices;

      await this.store.write('monitor-state', {
        profiles: [...this.profiles.values()],
        profileStates: Object.fromEntries(this.profileStates),
        items: this.items,
        rejectedItems: this.rejectedItems,
        seen: boundedSeen,
        prices: this.prices,
        favorites: [...this.favorites],
        activity: this.activity
      }, { compact: true });
      if (this.metrics) {
        this.metrics.updateStorageBytes(await this.store.getStorageBytes());
      }
    };

    const next = (this.persistPromise || Promise.resolve()).then(run, run);
    this.persistPromise = next;
    try {
      await next;
    } finally {
      if (this.persistPromise === next) this.persistPromise = null;
    }
  }

  schedulePersist(delayMs = 500) {
    // shortcut: 500ms burst window can lose trailing /api/ingest items on SIGKILL, add append-only WAL if strict durability is needed
    this.persistDirty = true;
    if (this.persistTimer) return;
    const waitMs = Math.max(0, Number(delayMs) || 0);
    const timer = setTimeout(() => {
      this.persistTimer = null;
      if (this.persistDirty) {
        this.persist().catch(err => this.logActivity('error', `Persistance différée: ${err.message}`));
      }
    }, waitMs);
    if (typeof timer.unref === 'function') timer.unref();
    this.persistTimer = timer;
  }

  async flushPersist() {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    await this.persist();
  }

  activeSource() {
    if (this.sourceMode === 'simulator' && this.sources.simulator) return this.sources.simulator;
    return this.sources.vinted || this.sources.simulator;
  }

  startProfile(id) {
    const profile = this.profiles.get(id);
    if (!profile) return null;
    const st = this.profileStates.get(id);
    st.status = 'running';
    st.lastError = null;
    this.logActivity('start', `Profil ${profile.label} démarré`, id);
    this.scheduleProfile(id, 100);
    this.emit('state');
    return st;
  }

  pauseProfile(id) {
    const profile = this.profiles.get(id);
    if (!profile) return null;
    const st = this.profileStates.get(id);
    st.status = 'paused';
    st.nextScanAt = 0;
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    this.controllers.get(id)?.abort();
    this.logActivity('pause', `Profil ${profile.label} mis en pause`, id);
    this.emit('state');
    return st;
  }

  stopProfile(id) {
    const profile = this.profiles.get(id);
    if (!profile) return null;
    const st = this.profileStates.get(id);
    st.status = 'stopped';
    st.nextScanAt = 0;
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    this.controllers.get(id)?.abort();
    this.logActivity('stop', `Profil ${profile.label} arrêté`, id);
    this.emit('state');
    return st;
  }

  stopAll() {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    for (const id of this.profiles.keys()) {
      clearTimeout(this.timers.get(id));
      this.timers.delete(id);
      this.controllers.get(id)?.abort();
    }
  }

  scheduleProfile(id, forcedDelay = 0) {
    const profile = this.profiles.get(id);
    const st = this.profileStates.get(id);
    if (!profile || !st || st.status !== 'running') return;

    let delay = forcedDelay || randomTriangular(profile.minDelayMs, profile.maxDelayMs);
    if (!forcedDelay && isNightHour(profile.nightPause)) {
      delay = Math.max(delay, 300000);
    }
    st.nextScanAt = Date.now() + delay;
    clearTimeout(this.timers.get(id));
    const timer = setTimeout(async () => {
      await this.scanProfile(id);
      this.scheduleProfile(id);
    }, delay);
    if (typeof timer.unref === 'function') timer.unref();
    this.timers.set(id, timer);
  }

  async scanProfile(id) {
    const profile = this.profiles.get(id);
    const st = this.profileStates.get(id);
    if (!profile || !st) return { received: 0, accepted: 0 };
    if (this.controllers.has(id)) return { received: 0, accepted: 0 };

    const controller = new AbortController();
    this.controllers.set(id, controller);
    const startedAt = Date.now();
    st.cycle += 1;
    st.lastError = null;
    let received = 0;
    let acceptedBefore = st.accepted;
    let query = profile.label;
    let scanError = null;
    let aborted = false;

    try {
      const source = this.activeSource();
      const queries = profile.searches.length ? profile.searches : [profile.label];
      query = queries[(st.cycle - 1) % queries.length];
      const tRecv = performance.now();
      const rawItems = await source.fetchSearch(query, { signal: controller.signal });
      this.metrics?.recordReception(performance.now() - tRecv);
      received = rawItems.length;
      st.received = received;
      await this.enqueueBatch(rawItems, profile, source.id);
    } catch (error) {
      if (error.name === 'AbortError') {
        aborted = true;
      } else {
        scanError = error;
        st.lastError = redactSecrets(error.message);
        if (error.code === 'AUTH' || error.code === 'CAPTCHA_OR_ANTIBOT' || error.code === 'RATE_LIMIT' || error.code === 'SUSPENDED') {
          st.status = 'suspended';
          st.nextScanAt = 0;
          clearTimeout(this.timers.get(id));
        }
        this.metrics?.recordError(error.code || 'SOURCE_ERROR');
        this.logActivity('error', `${profile.label}: ${st.lastError}`, id);
      }
    } finally {
      this.controllers.delete(id);
      st.lastScanAt = Date.now();
      if (this.repository && !aborted) {
        try {
          this.repository.recordRadarScan(id, {
            query,
            startedAt,
            durationMs: Date.now() - startedAt,
            success: !scanError,
            received,
            accepted: Math.max(0, st.accepted - acceptedBefore),
            errorCode: scanError?.code || scanError?.name || null,
            errorMessage: scanError?.message || null
          });
        } catch {
          // Ne jamais bloquer le cycle sur une erreur de métrique SQLite
        }
      }
      await this.persist();
      this.emit('state');
    }

    return { received: st.received, accepted: st.accepted };
  }

  async enqueueBatch(rawItems, profile, sourceId = 'local-feed') {
    const enqueuedAt = Date.now();
    for (const raw of rawItems) {
      this.queue.push({ raw, profile, sourceId, enqueuedAt });
    }
    await this.processQueue();
  }

  async ingestLocal(rawItems, profileId = null) {
    const targets = profileId && this.profiles.has(profileId)
      ? [this.profiles.get(profileId)]
      : [...this.profiles.values()].filter(p => p.enabled);

    const list = Array.isArray(rawItems) ? rawItems : [rawItems];
    for (const profile of targets) {
      await this.enqueueBatch(list, profile, 'local-feed');
    }
    this.schedulePersist();
    this.emit('state');
    return { ingested: list.length, profiles: targets.length };
  }

  processQueue() {
    if (this.drainPromise) return this.drainPromise;
    this.drainPromise = (async () => {
      const batchToSave = [];
      try {
        while (this.queue.length) {
          const job = this.queue.shift();
          const lagMs = Math.max(0, Date.now() - job.enqueuedAt);
          this.metrics?.recordQueueLag(lagMs);
          await this.processSingleItem(job.raw, job.profile, job.sourceId, batchToSave);
        }
      } finally {
        if (this.repository && batchToSave.length) {
          try {
            this.repository.saveListingsBatch(batchToSave);
          } catch (err) {
            this.logActivity('error', `SQLite batch: ${redactSecrets(err.message)}`);
          }
        }
        this.drainPromise = null;
      }
    })();
    return this.drainPromise;
  }

  async processSingleItem(raw, profile, sourceId, batchToSave = null) {
    // 1. Normalisation
    const normalized = normalizeListing(raw, sourceId);
    if (!normalized.id) return;

    const dedupKey = `${profile.id}:${normalized.id}`;
    const prevPrice = this.prices[dedupKey];

    // 2. Déduplication & détection baisse de prix
    if (this.seen.has(dedupKey)) {
      this.metrics?.recordDuplicate();
      if (Number.isFinite(normalized.price) && Number.isFinite(prevPrice) && normalized.price < prevPrice) {
        this.prices[dedupKey] = normalized.price;
        const existing = this.itemsByKey.get(dedupKey);
        if (existing) {
          existing.oldPrice = prevPrice;
          existing.price = normalized.price;
          existing.priceDrop = true;
          existing.updatedAt = Date.now();
          if (!Array.isArray(existing.priceHistory)) existing.priceHistory = [{ price: prevPrice, ts: existing.detectedAt || Date.now() }];
          existing.priceHistory.push({ price: normalized.price, ts: Date.now() });
        }
        if (this.repository && this.repository.getListing(profile.id, normalized.id)) {
          this.repository.updatePrice(profile.id, normalized.id, normalized.price);
        }
        this.logActivity('price-drop', `Baisse de prix: ${normalized.title} (${prevPrice}€ → ${normalized.price}€)`, profile.id);
        if (this.notifier.config.notifyOnPriceDrop) {
          void this.notifier.enqueue({
            kind: 'price-drop',
            id: normalized.id,
            profileId: profile.id,
            profileLabel: profile.label,
            title: normalized.title,
            price: normalized.price,
            oldPrice: prevPrice,
            score: existing?.score ?? 60,
            confidence: existing?.confidence ?? 70,
            photo: normalized.photo,
            url: normalized.url,
            tags: existing?.tags || []
          });
        }
      }
      return;
    }

    this.seen.add(dedupKey);
    if (Number.isFinite(normalized.price)) {
      this.prices[dedupKey] = normalized.price;
    }

    // 3. Classement & Valorisation
    const tClass = performance.now();
    const analysis = classifyItem(normalized, profile, this.comparables);
    const valuation = analysis.accepted && analysis.comparable
      ? estimateMargin(normalized.price, analysis.comparable, profile.fees)
      : null;
    this.metrics?.recordClassification(performance.now() - tClass);

    if (!analysis.accepted) {
      this.rejectedItems.unshift({
        id: normalized.id,
        profileId: profile.id,
        profileLabel: profile.label,
        title: normalized.title || 'Sans titre',
        price: normalized.price,
        url: normalized.url,
        photo: normalized.photo,
        rejectedReason: analysis.rejectedReason || 'Rejeté par les filtres',
        raw,
        rejectedAt: Date.now()
      });
      if (this.rejectedItems.length > 100) this.rejectedItems.pop();
      this.metrics?.recordProcessed(Date.now() - normalized.receivedAt, false);
      return;
    }

    const nowTs = Date.now();
    const comparableQuery = [
      analysis.attributes?.grade,
      analysis.attributes?.character,
      analysis.attributes?.collection,
      analysis.attributes?.generation,
      profile.type
    ].filter(Boolean).join(' ');

    const record = {
      id: normalized.id,
      profileId: profile.id,
      profileLabel: profile.label,
      title: normalized.title || 'Sans titre',
      description: normalized.description,
      price: normalized.price,
      oldPrice: null,
      priceDrop: false,
      priceHistory: [{ price: normalized.price, ts: nowTs }],
      currency: normalized.currency,
      brand: normalized.brand,
      size: normalized.size,
      condition: normalized.condition,
      country: normalized.country,
      seller: normalized.seller,
      photo: normalized.photo,
      url: normalized.url,
      source: normalized.source,
      detectedAt: nowTs,
      score: analysis.score,
      confidence: analysis.confidence,
      status: analysis.status,
      workflowStatus: 'new',
      comparableQuery,
      recognition: null,
      tags: analysis.tags,
      attributes: analysis.attributes,
      breakdown: analysis.breakdown,
      uncertainReasons: analysis.uncertainReasons,
      valuation,
      feedback: null
    };

    if (this.recognizer && this.repository) {
      try {
        const refs = this.recognizer.getCachedReferences(profile.id);
        record.recognition = refs.length
          ? await this.recognizer.inspect(profile.id, record, analysis)
          : this.recognizer.inspectSyncFallback(profile.id, record, analysis, false);
      } catch {
        // Fallback silencieux sur règles locales
      }
    }
    if (batchToSave) batchToSave.push(record);
    else if (this.repository) this.repository.saveListingsBatch([record]);

    // 4. Stockage O(1) en mémoire + diffusion immédiate UI
    this.items.unshift(record);
    this.itemsByKey.set(dedupKey, record);
    if (this.items.length > 600) {
      const removed = this.items.pop();
      if (removed) this.itemsByKey.delete(`${removed.profileId}:${removed.id}`);
    }
    const st = this.profileStates.get(profile.id);
    if (st) st.accepted += 1;
    this.logActivity('match', `${profile.label}: ${record.title} (${record.price}€, score ${record.score})`, profile.id);

    const e2eMs = Math.max(0, Date.now() - normalized.receivedAt);
    this.metrics?.recordDisplay(e2eMs);
    this.metrics?.recordProcessed(e2eMs, true);
    this.emit('item', record);

    // 5. Notification asynchrone non bloquante
    if (record.score >= Number(this.notifier.config.minScoreToNotify || 0)) {
      void this.notifier.enqueue({
        kind: 'new-item',
        id: record.id,
        profileId: profile.id,
        profileLabel: profile.label,
        title: record.title,
        price: record.price,
        score: record.score,
        confidence: record.confidence,
        photo: record.photo,
        url: record.url,
        tags: record.tags
      });
    } else {
      this.metrics?.recordMissedNotification();
    }
  }

  createCustomProfile(input) {
    const profile = sanitizeProfile({ ...input, type: input.type || 'custom' }, null);
    if (this.profiles.has(profile.id)) {
      profile.id = `${profile.id}-${Date.now().toString(36).slice(-4)}`;
    }
    this.profiles.set(profile.id, profile);
    this.profileStates.set(profile.id, {
      status: 'stopped', cycle: 0, lastScanAt: 0, nextScanAt: 0, lastError: null, received: 0, accepted: 0
    });
    this.logActivity('profile', `Profil personnalisé créé : ${profile.label}`, profile.id);
    return profile;
  }

  updateProfile(id, patch) {
    const existing = this.profiles.get(id);
    if (!existing) return null;
    const updated = sanitizeProfile(patch, existing);
    this.profiles.set(id, updated);
    this.logActivity('profile', `Profil mis à jour : ${updated.label}`, id);
    return updated;
  }

  deleteProfile(id) {
    const existing = this.profiles.get(id);
    if (!existing || existing.builtin) return false;
    this.stopProfile(id);
    this.profiles.delete(id);
    this.profileStates.delete(id);
    this.logActivity('profile', `Profil supprimé : ${existing.label}`);
    return true;
  }

  clearProfile(id) {
    if (!this.profiles.has(id)) return false;
    const prefix = `${id}:`;
    this.items = this.items.filter(it => it.profileId !== id);
    this.rejectedItems = this.rejectedItems.filter(it => it.profileId !== id);
    for (const key of [...this.itemsByKey.keys()]) {
      if (key.startsWith(prefix)) this.itemsByKey.delete(key);
    }
    for (const key of [...this.seen]) {
      if (key.startsWith(prefix)) this.seen.delete(key);
    }
    for (const key of Object.keys(this.prices)) {
      if (key.startsWith(prefix)) delete this.prices[key];
    }
    const st = this.profileStates.get(id);
    if (st) {
      st.received = 0;
      st.accepted = 0;
    }
    if (this.repository) this.repository.clearSide(id);
    this.logActivity('clear', `Données purgées pour : ${this.profiles.get(id).label}`, id);
    return true;
  }

  toggleFavorite(profileId, itemId) {
    const key = `${profileId}:${itemId}`;
    if (this.favorites.has(key)) this.favorites.delete(key);
    else this.favorites.add(key);
    return this.favorites.has(key);
  }

  reportFeedback(profileId, itemId, verdict, note = '') {
    const item = this.itemsByKey.get(`${profileId}:${itemId}`);
    if (!item) return null;
    item.feedback = { verdict, note: String(note).slice(0, 200), ts: Date.now() };
    if (verdict === 'relevant') this.metrics?.recordRelevant();
    else if (verdict === 'misclassified') this.metrics?.recordMisclassified();
    this.logActivity('feedback', `Signalement (${verdict}) sur ${item.title}`, profileId);
    return item;
  }

  rescueRejected(profileId, itemId) {
    const idx = this.rejectedItems.findIndex(r => r.profileId === profileId && r.id === itemId);
    if (idx === -1) return null;
    const [rej] = this.rejectedItems.splice(idx, 1);
    const profile = this.profiles.get(profileId);
    const normalized = normalizeListing(rej.raw || rej, 'rescued');
    const nowTs = Date.now();
    const record = {
      id: normalized.id || rej.id,
      profileId,
      profileLabel: profile?.label || rej.profileLabel,
      title: normalized.title || rej.title,
      description: normalized.description || '',
      price: normalized.price,
      oldPrice: null,
      priceDrop: false,
      priceHistory: [{ price: normalized.price, ts: nowTs }],
      currency: normalized.currency,
      brand: normalized.brand,
      size: normalized.size,
      condition: normalized.condition,
      country: normalized.country,
      seller: normalized.seller,
      photo: normalized.photo || rej.photo,
      url: normalized.url || rej.url,
      source: 'rescued',
      detectedAt: nowTs,
      score: Math.max(50, profile?.minScore || 50),
      confidence: 65,
      status: 'uncertain',
      tags: ['Repêchée'],
      attributes: {},
      breakdown: [{ label: `Repêchée manuellement (motif initial : ${rej.rejectedReason})`, points: 50 }],
      uncertainReasons: [rej.rejectedReason],
      valuation: null,
      rescued: true,
      feedback: null
    };
    this.items.unshift(record);
    this.itemsByKey.set(`${profileId}:${record.id}`, record);
    if (this.repository) {
      try { this.repository.saveListingsBatch([record]); } catch {}
    }
    if (this.items.length > 600) {
      const removed = this.items.pop();
      if (removed) this.itemsByKey.delete(`${removed.profileId}:${removed.id}`);
    }
    this.logActivity('rescue', `Annonce repêchée : ${record.title}`, profileId);
    return record;
  }

  async previewProfile(id, sampleItems = null) {
    const profile = this.profiles.get(id);
    if (!profile) return null;
    let pool = Array.isArray(sampleItems) ? sampleItems : null;
    if (!pool) {
      const byId = new Map();
      for (const it of this.items.slice(0, 20)) {
        if (it?.id && !byId.has(it.id)) byId.set(it.id, it);
      }
      for (const rej of this.rejectedItems.slice(0, 20)) {
        const raw = rej?.raw || rej;
        if (raw?.id && !byId.has(String(raw.id))) byId.set(String(raw.id), raw);
      }
      const sim = this.sources.simulator;
      const fallback = sim ? await sim.fetchSearch('') : [];
      for (const raw of fallback) {
        if (raw?.id && !byId.has(String(raw.id))) byId.set(String(raw.id), raw);
      }
      pool = [...byId.values()].slice(0, 40);
    }
    const results = pool.map(raw => classifyItem(raw, profile, this.comparables));
    return {
      profileId: id,
      profileLabel: profile.label,
      total: results.length,
      matches: results.filter(r => r.status === 'match').length,
      uncertain: results.filter(r => r.status === 'uncertain').length,
      rejected: results.filter(r => r.status === 'rejected').length,
      samples: results.slice(0, 8).map(r => ({
        id: r.item.id,
        title: r.item.title,
        price: r.item.price,
        status: r.status,
        score: r.score,
        rejectedReason: r.rejectedReason
      }))
    };
  }

  getListingDetail(profileId, itemId) {
    if (!this.repository) return null;
    let detail = this.repository.getDetail(profileId, itemId);
    if (!detail) {
      const memItem = this.itemsByKey.get(`${profileId}:${itemId}`);
      if (memItem) {
        this.repository.saveListingsBatch([memItem]);
        detail = this.repository.getDetail(profileId, itemId);
      }
    }
    if (!detail) return null;
    const profile = this.profiles.get(profileId);
    const acquisitionPrice = detail.purchasePrice || detail.price;
    detail.valuation = analyzeComparables(acquisitionPrice, detail.comparables, profile?.fees || {});
    return detail;
  }

  syncListingFromDb(profileId, dbListing) {
    if (!dbListing) return null;
    const existing = this.itemsByKey.get(`${profileId}:${dbListing.id}`);
    if (existing) {
      existing.workflowStatus = dbListing.status;
      existing.notes = dbListing.notes;
      existing.purchasePrice = dbListing.purchasePrice;
      existing.salePrice = dbListing.salePrice;
      if (dbListing.recognition) existing.recognition = dbListing.recognition;
    }
    return existing;
  }

  snapshot() {
    return {
      sourceMode: this.sourceMode,
      sources: [
        this.sources.vinted?.status(),
        this.sources.local?.status(),
        this.sources.simulator?.status()
      ].filter(Boolean),
      profiles: [...this.profiles.values()].map(p => ({
        ...p,
        state: this.profileStates.get(p.id)
      })),
      items: this.items,
      rejectedItems: this.rejectedItems.slice(0, 40),
      favorites: [...this.favorites],
      activity: this.activity.slice(0, 40),
      queueDepth: this.queue.length
    };
  }
}

module.exports = { MonitorManager };
