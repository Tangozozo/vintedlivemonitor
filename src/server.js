'use strict';

const http = require('node:http');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const { JsonStore } = require('./store');
const { Repository } = require('./database');
const { LocalVision } = require('./localVision');
const { VintedCatalogSource, LocalFeedSource, SimulatorSource } = require('./sources');
const { Notifier } = require('./notifier');
const { MetricsCollector } = require('./metrics');
const { MonitorManager } = require('./pipeline');
const { exportProfiles, importProfiles } = require('./profiles');
const { csvCell, redactSecrets, normalize, percentile } = require('./utils');
const { rotateBackups } = require('../scripts/backup');

const ROOT = path.join(__dirname, '..');

async function loadAppConfig(root) {
  for (const file of ['config.json', 'config.example.json']) {
    try {
      const raw = await fsp.readFile(path.join(root, file), 'utf8');
      return JSON.parse(raw);
    } catch {
      // fallback to next file
    }
  }
  return {};
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

async function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    let aborted = false;
    req.on('data', chunk => {
      if (aborted) return;
      data += chunk;
      if (data.length > 256000) {
        aborted = true;
        const err = new Error('Corps de requête trop volumineux');
        err.status = 413;
        req.destroy();
        reject(err);
      }
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error('JSON invalide'));
      }
    });
    req.on('error', err => {
      if (!aborted) reject(err);
    });
  });
}

function buildCsv(items) {
  const rows = [['ID', 'Profil', 'Titre', 'Prix', 'Ancien Prix', 'Score', 'Confiance', 'Statut', 'Tags', 'URL', 'Détecté le']];
  for (const item of items) {
    rows.push([
      item.id,
      item.profileLabel,
      item.title,
      item.price,
      item.oldPrice ?? '',
      item.score,
      item.confidence,
      item.status,
      (item.tags || []).join(' | '),
      item.url,
      new Date(item.detectedAt).toISOString()
    ]);
  }
  return '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
}

async function createApp(options = {}) {
  const root = options.root || ROOT;
  const appConfig = { ...(await loadAppConfig(root)), ...options.config };
  const dataDir = options.dataDir || path.join(root, 'data');
  const store = options.store || new JsonStore(dataDir);
  await store.init();

  const repository = options.repository || new Repository(path.join(dataDir, 'nightshade.db'));
  const recognizer = options.recognizer || new LocalVision(repository);

  const metrics = new MetricsCollector(store);
  await metrics.init();

  const vintedSource = options.vintedSource || new VintedCatalogSource(root, { fetchImpl: options.fetchImpl });
  await vintedSource.loadCookies().catch(() => 0);
  const localSource = new LocalFeedSource();
  const simulatorSource = new SimulatorSource(options.sampleItems);

  const savedNotifConfig = await store.read('notifications-config', {});
  const notifier = new Notifier(
    { ...(appConfig.notifications || {}), ...savedNotifConfig, ...(options.notifications || {}) },
    { fetchImpl: options.notifyFetchImpl || options.fetchImpl }
  );

  const savedUiPrefs = await store.read('ui-prefs', {});
  if (['nightshade-y2k', 'crypt-minimal', 'high-contrast'].includes(savedUiPrefs.theme)) {
    appConfig.theme = savedUiPrefs.theme;
  }
  const initialSourceMode = ['vinted', 'simulator'].includes(savedUiPrefs.sourceMode)
    ? savedUiPrefs.sourceMode
    : (appConfig.sourceMode || 'vinted');

  const manager = new MonitorManager({
    store,
    sources: { vinted: vintedSource, local: localSource, simulator: simulatorSource },
    notifier,
    metrics,
    comparables: appConfig.comparables || {},
    sourceMode: initialSourceMode,
    repository,
    recognizer
  });
  await manager.init();

  const csrfToken = crypto.randomBytes(24).toString('hex');
  const sseClients = new Set();

  function broadcast(type, payload) {
    const msg = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(msg);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  function fullState() {
    metrics.updateDeliveryRate(notifier.deliveryRatePct());
    const snap = manager.snapshot();
    snap.profiles = snap.profiles.map(p => ({
      ...p,
      stats: repository.getStats(p.id)
    }));
    return {
      csrfToken,
      theme: appConfig.theme || 'nightshade-y2k',
      notifications: notifier.publicConfig(),
      metrics: metrics.snapshot(),
      lastAudit: metrics.auditHistory[metrics.auditHistory.length - 1] || null,
      portfolioFinancial: repository.getGlobalPortfolioFinancial(),
      referencesCount: repository.getAllReferences().length,
      reliability: repository.getAllReliability(),
      ...snap
    };
  }

  manager.on('state', () => broadcast('state', fullState()));
  manager.on('item', item => broadcast('item', item));
  notifier.on('local-notification', notif => broadcast('notification', notif));
  notifier.on('notification-error', err => broadcast('notification-error', err));

  function isSafeMutation(req) {
    const origin = req.headers.origin;
    const host = req.headers.host;
    const originOk = !origin || origin === `http://${host}`;
    return req.headers['x-csrf-token'] === csrfToken && originOk;
  }

  async function handle(req, res) {
    const startNs = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      metrics.recordUiResponse(durationMs);
    });

    const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
    const parts = url.pathname.split('/').filter(Boolean);

    if (req.method === 'GET' && url.pathname === '/') {
      const html = await fsp.readFile(path.join(root, 'public', 'index.html'), 'utf8');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data:; connect-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'",
        'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff'
      });
      return res.end(html);
    }

    if (req.method === 'GET' && url.pathname === '/styles.css') {
      const css = await fsp.readFile(path.join(root, 'public', 'styles.css'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(css);
    }

    if (req.method === 'GET' && url.pathname === '/app.js') {
      const js = await fsp.readFile(path.join(root, 'public', 'app.js'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(js);
    }

    if (req.method === 'GET' && url.pathname === '/assets/gothic-texture.png') {
      const png = await fsp.readFile(path.join(root, 'public', 'assets', 'gothic-texture.png'));
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=86400',
        'X-Content-Type-Options': 'nosniff'
      });
      return res.end(png);
    }

    if (req.method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, {
        ok: true,
        uptimeSec: metrics.snapshot().uptimeSec,
        profilesRunning: [...manager.profileStates.values()].filter(s => s.status === 'running').length
      });
    }

    if (req.method === 'GET' && url.pathname === '/api/state') {
      return sendJson(res, 200, fullState());
    }

    if (req.method === 'GET' && url.pathname === '/api/metrics') {
      return sendJson(res, 200, { metrics: metrics.snapshot(), history: metrics.auditHistory.slice(-20) });
    }

    if (req.method === 'GET' && url.pathname === '/api/audit') {
      return sendJson(res, 200, {
        latest: metrics.auditHistory[metrics.auditHistory.length - 1] || null,
        history: metrics.auditHistory.slice(-20)
      });
    }

    if (req.method === 'GET' && parts[0] === 'api' && parts[1] === 'listings' && parts.length === 4) {
      const detail = manager.getListingDetail(parts[2], parts[3]);
      return detail ? sendJson(res, 200, detail) : sendJson(res, 404, { error: 'Annonce introuvable' });
    }

    if (req.method === 'GET' && parts[0] === 'api' && parts[1] === 'references') {
      const profileId = parts[2] || null;
      return sendJson(res, 200, repository.getAllReferences(profileId));
    }

    if (req.method === 'GET' && parts[0] === 'api' && parts[1] === 'reliability') {
      const profileId = parts[2] || null;
      return sendJson(res, 200, repository.getAllReliability(profileId));
    }

    if (req.method === 'GET' && url.pathname === '/api/profiles/export') {
      const data = JSON.stringify(exportProfiles([...manager.profiles.values()]), null, 2);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="vinted-profiles-${Date.now()}.json"`
      });
      return res.end(data);
    }

    if (req.method === 'GET' && url.pathname === '/api/comparables/export') {
      const groups = new Map();
      for (const item of manager.items) {
        const isFav = manager.favorites.has(`${item.profileId}:${item.id}`);
        const isRel = item.feedback?.verdict === 'relevant';
        if (!isFav && !isRel) continue;
        if (!Number.isFinite(item.price) || item.price <= 0) continue;
        const key = normalize((item.tags?.length ? item.tags.slice(0, 3).join(' ') : item.title).slice(0, 60));
        if (!key) continue;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item.price);
      }
      const comparables = {};
      for (const [key, prices] of groups.entries()) {
        comparables[key] = {
          medianPrice: percentile(prices, 50),
          comparableCount: prices.length,
          source: 'Favoris & retours pertinents locaux'
        };
      }
      const body = JSON.stringify(comparables, null, 2);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="vinted-comparables-${Date.now()}.json"`
      });
      return res.end(body);
    }

    if (req.method === 'GET' && url.pathname === '/api/export.csv') {
      const csv = buildCsv(manager.items);
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="vinted-monitor-${Date.now()}.csv"`
      });
      return res.end(csv);
    }

    if (req.method === 'GET' && url.pathname === '/api/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      sseClients.add(res);
      res.write(`event: state\ndata: ${JSON.stringify(fullState())}\n\n`);
      const ping = setInterval(() => res.write(': ping\n\n'), 20000);
      if (typeof ping.unref === 'function') ping.unref();
      req.on('close', () => {
        clearInterval(ping);
        sseClients.delete(res);
      });
      return;
    }

    if (req.method === 'POST' || req.method === 'DELETE') {
      if (!isSafeMutation(req)) {
        return sendJson(res, 403, { error: 'Jeton CSRF ou origine invalide' });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/audit/run') {
      const report = await metrics.runAudit({ manager, autoTuning: appConfig.autoTuning });
      broadcast('state', fullState());
      return sendJson(res, 200, report);
    }

    if (req.method === 'POST' && url.pathname === '/api/source-mode') {
      const payload = await readBody(req);
      if (['vinted', 'simulator'].includes(payload.mode)) {
        manager.sourceMode = payload.mode;
        await store.write('ui-prefs', { theme: appConfig.theme || 'nightshade-y2k', sourceMode: manager.sourceMode });
        manager.logActivity('source', `Source active basculée sur : ${payload.mode}`);
        broadcast('state', fullState());
      }
      return sendJson(res, 200, fullState());
    }

    if (req.method === 'POST' && url.pathname === '/api/sources/reload-cookies') {
      const loaded = await vintedSource.loadCookies();
      manager.logActivity('source', loaded > 0 ? `Session Vinted rechargée (${loaded} cookies)` : 'Aucun fichier cookies.json détecté');
      broadcast('state', fullState());
      return sendJson(res, 200, { loaded });
    }

    if (req.method === 'POST' && url.pathname === '/api/theme') {
      const payload = await readBody(req);
      if (['nightshade-y2k', 'crypt-minimal', 'high-contrast'].includes(payload.theme)) {
        appConfig.theme = payload.theme;
        await store.write('ui-prefs', { theme: appConfig.theme, sourceMode: manager.sourceMode });
        broadcast('state', fullState());
      }
      return sendJson(res, 200, { theme: appConfig.theme });
    }

    if (req.method === 'POST' && url.pathname === '/api/ingest') {
      const payload = await readBody(req);
      const items = payload.items || (payload.item ? [payload.item] : []);
      localSource.push(items);
      const drained = localSource.drain();
      const result = await manager.ingestLocal(drained, payload.profileId || null);
      broadcast('state', fullState());
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && url.pathname === '/api/notifications/config') {
      const payload = await readBody(req);
      notifier.updateConfig(payload);
      await store.write('notifications-config', notifier.config);
      broadcast('state', fullState());
      return sendJson(res, 200, notifier.publicConfig());
    }

    if (req.method === 'POST' && url.pathname === '/api/notifications/test') {
      await notifier.enqueue({
        kind: 'new-item',
        id: 'test-notif',
        profileId: 'system',
        profileLabel: 'Test Nightshade',
        title: 'Notification de test Vinted Monitor',
        price: 42,
        score: 95,
        confidence: 99,
        photo: null,
        url: 'https://www.vinted.fr/',
        tags: ['Test']
      });
      return sendJson(res, 200, notifier.publicConfig());
    }

    if (req.method === 'POST' && url.pathname === '/api/notifications/flush-digest') {
      const result = await notifier.flushDigest();
      broadcast('state', fullState());
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && url.pathname === '/api/profiles/import') {
      const payload = await readBody(req);
      const imported = importProfiles(payload.profiles || payload, [...manager.profiles.values()]);
      for (const prof of imported) {
        manager.profiles.set(prof.id, prof);
        if (!manager.profileStates.has(prof.id)) {
          manager.profileStates.set(prof.id, {
            status: 'stopped', cycle: 0, lastScanAt: 0, nextScanAt: 0, lastError: null, received: 0, accepted: 0
          });
        }
      }
      await manager.persist();
      broadcast('state', fullState());
      return sendJson(res, 200, { imported: imported.length });
    }

    if (req.method === 'POST' && url.pathname === '/api/profiles') {
      const payload = await readBody(req);
      const created = manager.createCustomProfile(payload);
      await manager.persist();
      broadcast('state', fullState());
      return sendJson(res, 201, created);
    }

    if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'profiles' && parts[2]) {
      const id = parts[2];
      const action = parts[3];
      if (!manager.profiles.has(id)) return sendJson(res, 404, { error: 'Profil introuvable' });

      if (action === 'start') {
        manager.startProfile(id);
        await manager.persist();
        return sendJson(res, 200, fullState());
      }
      if (action === 'pause') {
        manager.pauseProfile(id);
        await manager.persist();
        return sendJson(res, 200, fullState());
      }
      if (action === 'stop') {
        manager.stopProfile(id);
        await manager.persist();
        return sendJson(res, 200, fullState());
      }
      if (action === 'scan') {
        await manager.scanProfile(id);
        return sendJson(res, 200, fullState());
      }
      if (action === 'config') {
        const payload = await readBody(req);
        const updated = manager.updateProfile(id, payload);
        await manager.persist();
        broadcast('state', fullState());
        return sendJson(res, 200, updated);
      }
      if (action === 'preview') {
        const payload = await readBody(req);
        const preview = await manager.previewProfile(id, payload.items || null);
        return sendJson(res, 200, preview);
      }
      if (action === 'clear') {
        manager.clearProfile(id);
        await manager.persist();
        broadcast('state', fullState());
        return sendJson(res, 200, fullState());
      }
    }

    if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'rejected' && parts[2] && parts[3] === 'rescue') {
      const payload = await readBody(req);
      const rescued = manager.rescueRejected(payload.profileId, parts[2]);
      if (!rescued) return sendJson(res, 404, { error: 'Annonce rejetée introuvable' });
      await manager.persist();
      broadcast('state', fullState());
      return sendJson(res, 200, { ok: true, item: rescued });
    }

    if (req.method === 'DELETE' && parts[0] === 'api' && parts[1] === 'profiles' && parts[2]) {
      const deleted = manager.deleteProfile(parts[2]);
      if (!deleted) return sendJson(res, 400, { error: 'Impossible de supprimer un profil intégré ou introuvable' });
      await manager.persist();
      broadcast('state', fullState());
      return sendJson(res, 200, { deleted: true });
    }

    if (req.method === 'DELETE' && parts[0] === 'api' && parts[1] === 'references' && parts[2]) {
      const deleted = repository.deleteReference(parts[2]);
      if (!deleted) return sendJson(res, 404, { error: 'Référence introuvable' });
      recognizer.invalidateCache(deleted.side);
      const refId = Number(deleted.id);
      for (const item of manager.items) {
        if (item.profileId === deleted.side && item.recognition?.referenceId === refId) {
          item.recognition = recognizer.inspectSyncFallback(item, deleted.side);
        }
      }
      broadcast('state', fullState());
      return sendJson(res, 200, { deleted: true });
    }

    if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'items' && parts[2]) {
      const payload = await readBody(req);
      const profileId = payload.profileId;
      if (parts[3] === 'favorite') {
        const saved = manager.toggleFavorite(profileId, parts[2]);
        await manager.persist();
        broadcast('state', fullState());
        return sendJson(res, 200, { saved });
      }
      if (parts[3] === 'feedback') {
        const item = manager.reportFeedback(profileId, parts[2], payload.verdict || 'misclassified', payload.note || '');
        if (!item) return sendJson(res, 404, { error: 'Annonce introuvable' });
        await manager.persist();
        broadcast('state', fullState());
        return sendJson(res, 200, { ok: true, feedback: item.feedback });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/backup') {
      const backupsDir = path.join(dataDir, 'backups');
      const destination = path.join(backupsDir, `nightshade-db-${Date.now()}.db`);
      repository.backup(destination);
      const rotation = await rotateBackups(backupsDir, 10);
      manager.logActivity('backup', `Sauvegarde SQLite créée (${rotation.kept} conservée(s))`);
      return sendJson(res, 200, { ok: true, file: path.basename(destination), ...rotation });
    }

    if (req.method === 'POST' && parts[0] === 'api' && parts[1] === 'listings' && parts.length >= 5) {
      const side = parts[2];
      const id = parts[3];
      if (!manager.profiles.has(side)) return sendJson(res, 404, { error: 'Profil introuvable' });
      const payload = await readBody(req);

      if (parts[4] === 'workflow' && parts.length === 5) {
        const updated = repository.updateWorkflow(side, id, payload);
        manager.syncListingFromDb(side, updated);
        await manager.persist();
        broadcast('state', fullState());
        return sendJson(res, 200, manager.getListingDetail(side, id));
      }
      if (parts[4] === 'comparables' && parts.length === 5) {
        repository.addComparable(side, id, payload);
        broadcast('state', fullState());
        return sendJson(res, 200, manager.getListingDetail(side, id));
      }
      if (parts[4] === 'comparables' && parts[6] === 'delete') {
        const deleted = repository.deleteComparable(side, id, parts[5]);
        if (!deleted) return sendJson(res, 404, { error: 'Comparable introuvable' });
        broadcast('state', fullState());
        return sendJson(res, 200, manager.getListingDetail(side, id));
      }
      if (parts[4] === 'financial' && parts.length === 5) {
        repository.addFinancialEntry(side, id, payload);
        broadcast('state', fullState());
        return sendJson(res, 200, manager.getListingDetail(side, id));
      }
      if (parts[4] === 'financial' && parts[6] === 'delete') {
        const deleted = repository.deleteFinancialEntry(side, id, parts[5]);
        if (!deleted) return sendJson(res, 404, { error: 'Écriture introuvable' });
        broadcast('state', fullState());
        return sendJson(res, 200, manager.getListingDetail(side, id));
      }
      if (parts[4] === 'confirm-reference' && parts.length === 5) {
        const listing = repository.getListing(side, id);
        if (!listing) return sendJson(res, 404, { error: 'Annonce introuvable' });
        const reference = await recognizer.confirm(side, listing, payload);
        const recognition = await recognizer.inspect(side, listing, { attributes: listing.attributes, tags: listing.tags });
        const updated = repository.updateRecognition(side, id, recognition);
        manager.syncListingFromDb(side, updated);
        await manager.persist();
        broadcast('state', fullState());
        return sendJson(res, 200, { reference, detail: manager.getListingDetail(side, id) });
      }
    }

    return sendJson(res, 404, { error: 'Route introuvable' });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(err => {
      sendJson(res, err.status || 500, { error: redactSecrets(err.message) });
    });
  });

  async function close() {
    manager.stopAll();
    await notifier.whenIdle();
    for (const client of sseClients) {
      try { client.end(); } catch {}
    }
    sseClients.clear();
    await manager.flushPersist();
    await recognizer.close();
    repository.close();
    await new Promise(resolve => server.close(resolve));
  }

  return { server, manager, metrics, notifier, store, repository, recognizer, close, csrfToken };
}

if (require.main === module) {
  (async () => {
    const host = process.env.HOST || '127.0.0.1';
    const port = Number(process.env.PORT) || 3002;
    const app = await createApp();
    app.server.listen(port, host, () => {
      console.log(`Vinted Monitor Nightshade prêt sur http://${host}:${port}`);
    });
    const shutdown = async () => {
      await app.close();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  })().catch(err => {
    console.error(redactSecrets(err.message));
    process.exitCode = 1;
  });
}

module.exports = { createApp };
