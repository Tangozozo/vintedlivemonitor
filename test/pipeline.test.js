'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const { JsonStore } = require('../src/store');
const { AntiBlockGuard, VintedCatalogSource, LocalFeedSource, SimulatorSource } = require('../src/sources');
const { Notifier } = require('../src/notifier');
const { MetricsCollector } = require('../src/metrics');
const { MonitorManager } = require('../src/pipeline');
const { redactSecrets, photoOf } = require('../src/utils');

async function makeTempDir() {
  return fsp.mkdtemp(path.join(os.tmpdir(), 'vm-test-'));
}

test('Pipeline : nouvelle annonce, déduplication, baisse de prix et redémarrage persistant', async () => {
  const dir = await makeTempDir();
  try {
    const store = new JsonStore(dir);
    await store.init();
    const metrics = new MetricsCollector(store);
    await metrics.init();

    let currentPrice = 90;
    const sim = {
      id: 'sim',
      fetchSearch: async () => [{
        id: '101',
        title: 'P-Bandai MG Sazabi neuf scellé Bandai',
        price: { amount: String(currentPrice), currency_code: 'EUR' },
        photo: { url: 'https://example.test/101.jpg' }
      }],
      status: () => ({ id: 'sim', label: 'Sim', status: 'ready', suspended: false })
    };

    const sent = [];
    const notifier = new Notifier({ local: true, minScoreToNotify: 40 });
    notifier.on('local-notification', n => sent.push(n));

    const manager = new MonitorManager({
      store,
      sources: { vinted: sim, local: new LocalFeedSource(), simulator: sim },
      notifier,
      metrics,
      sourceMode: 'simulator'
    });
    await manager.init();

    // 1. Nouvelle annonce
    await manager.scanProfile('gunpla');
    assert.equal(manager.items.length, 1);
    assert.equal(sent.length, 1);

    // 2. Annonce déjà connue au même prix -> déduplication
    await manager.scanProfile('gunpla');
    assert.equal(manager.items.length, 1);
    assert.equal(metrics.counters.duplicatesAvoided, 1);

    // 3. Baisse de prix -> alerte baisse de prix
    currentPrice = 65;
    await manager.scanProfile('gunpla');
    assert.equal(manager.items[0].price, 65);
    assert.equal(manager.items[0].oldPrice, 90);
    assert.equal(manager.items[0].priceDrop, true);
    assert.equal(sent.length, 2);
    assert.equal(sent[1].kind, 'price-drop');

    // 4. Favori + redémarrage persistant
    manager.toggleFavorite('gunpla', '101');
    await manager.persist();

    const manager2 = new MonitorManager({
      store,
      sources: { vinted: sim, local: new LocalFeedSource(), simulator: sim },
      notifier: new Notifier(),
      metrics: new MetricsCollector(store),
      sourceMode: 'simulator'
    });
    await manager2.init();
    assert.equal(manager2.items.length, 1);
    assert.equal(manager2.favorites.has('gunpla:101'), true);
    await manager2.scanProfile('gunpla');
    assert.equal(manager2.items.length, 1, 'Aucune duplication après redémarrage');
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('AntiBlockGuard suspend proprement sur 403/429/CAPTCHA/401 sans fuite de secrets', async () => {
  const dir = await makeTempDir();
  try {
    const guard = new AntiBlockGuard({ cooldownMs: 60000 });
    const source = new VintedCatalogSource(dir, {
      guard,
      fetchImpl: async () => new Response('<html>Cloudflare verify you are human</html>', { status: 403 })
    });

    await assert.rejects(() => source.fetchSearch('gunpla'), /anti-bot|suspendue/i);
    assert.equal(guard.isSuspended(), true);

    const masked = redactSecrets('https://discord.com/api/webhooks/123456/secretToken 123456789:AABBCCDDEEFFGGHHIIJJKKLLMMNNOOPP');
    assert.ok(!masked.includes('secretToken'));
    assert.ok(!masked.includes('AABBCCDDEEFFGGHHIIJJKKLLMMNNOOPP'));
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Notification en échec n’interrompt pas le pipeline et incrémente stats.failed', async () => {
  const notifier = new Notifier(
    {
      local: true,
      discordWebhookUrl: 'https://discord.com/api/webhooks/1/abc',
      telegramBotToken: '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ1234',
      telegramChatId: '999'
    },
    { fetchImpl: async () => new Response('rate limited', { status: 500 }) }
  );
  const localEvents = [];
  notifier.on('local-notification', e => localEvents.push(e));
  notifier.on('notification-error', () => {});

  await notifier.enqueue({
    kind: 'new-item',
    id: '55',
    profileId: 'gunpla',
    profileLabel: 'Gunpla',
    title: 'MG Unicorn',
    price: 45,
    score: 80,
    confidence: 85,
    url: 'https://www.vinted.fr/items/55'
  });

  assert.equal(localEvents.length, 1);
  assert.equal(notifier.stats.failed, 2);
  assert.ok(!String(notifier.stats.lastError).includes('ABCDEFGHIJKLMNOPQRSTUVWXYZ'));
});

test('File d’attente chargée (250 annonces) : latence médiane, p95 et auto-audit détectant régression', async () => {
  const dir = await makeTempDir();
  try {
    const store = new JsonStore(dir);
    await store.init();
    const metrics = new MetricsCollector(store);
    await metrics.init();

    const notifier = new Notifier({ local: true, minScoreToNotify: 40 });
    const sim = new SimulatorSource();
    const manager = new MonitorManager({
      store,
      sources: { vinted: sim, local: new LocalFeedSource(), simulator: sim },
      notifier,
      metrics,
      sourceMode: 'simulator'
    });
    await manager.init();

    const batch = Array.from({ length: 250 }, (_, i) => ({
      id: `bulk-${i}`,
      title: `Bandai MG Gundam ${i} neuf scellé`,
      price: { amount: String(30 + (i % 50)), currency_code: 'EUR' },
      receivedAt: Date.now()
    }));

    const gunplaProfile = manager.profiles.get('gunpla');
    await manager.enqueueBatch(batch, gunplaProfile, 'simulator');

    const snap = metrics.snapshot();
    assert.equal(snap.processed, 250);
    assert.ok(snap.latencyMedianMs >= 0);
    assert.ok(snap.latencyP95Ms >= snap.latencyMedianMs);

    const audit1 = await metrics.runAudit({ manager });
    assert.equal(audit1.regressions.length, 0);

    // Simuler une régression de classement signalée par l'utilisateur
    manager.reportFeedback('gunpla', 'bulk-0', 'misclassified', 'Faux positif test');
    const audit2 = await metrics.runAudit({ manager });
    assert.ok(audit2.regressions.some(r => r.includes('mauvais classement')));
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('v1.1.0 : aperçu avant activation, rejets repêchables, historique multi-baisses, digest et latences par étape', async () => {
  const dir = await makeTempDir();
  try {
    const store = new JsonStore(dir);
    await store.init();
    const metrics = new MetricsCollector(store);
    await metrics.init();

    const sent = [];
    const notifier = new Notifier({ local: true, minScoreToNotify: 30, digestMode: true, priorityScore: 85 });
    notifier.on('local-notification', n => sent.push(n));

    let price = 90;
    const sim = {
      id: 'sim',
      fetchSearch: async () => [
        { id: '201', title: 'Bandai MG Sazabi scellé', price: { amount: String(price) }, photo: { url: 'https://ex.test/201.jpg' } },
        { id: '202', title: 'Gundam RG déjà monté', price: { amount: '20' } }
      ],
      status: () => ({ id: 'sim', label: 'Sim', status: 'ready', suspended: false })
    };

    const manager = new MonitorManager({
      store,
      sources: { vinted: sim, local: new LocalFeedSource(), simulator: sim },
      notifier,
      metrics,
      sourceMode: 'simulator'
    });
    await manager.init();

    // 1. Aperçu avant activation ne modifie ni seen ni items
    const pv = await manager.previewProfile('gunpla', await sim.fetchSearch(''));
    assert.equal(pv.total, 2);
    assert.equal(pv.rejected, 1);
    assert.equal(manager.items.length, 0);
    assert.equal(manager.seen.size, 0);

    // 2. Scan réel : 1 retenu (score < 85 -> digest), 1 rejeté -> quarantaine repêchable
    await manager.scanProfile('gunpla');
    assert.equal(manager.items.length, 1);
    assert.equal(manager.rejectedItems.length, 1);
    assert.equal(notifier.digestBuffer.length, 1);
    assert.equal(sent.length, 0);

    // Flush digest
    const flushed = await notifier.flushDigest();
    assert.equal(flushed.flushed, 1);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].kind, 'digest');

    // Repêchage du kit rejeté
    const rescued = manager.rescueRejected('gunpla', '202');
    assert.ok(rescued);
    assert.equal(rescued.rescued, true);
    assert.equal(manager.items.length, 2);

    // 3. Historique multi-baisses de prix (90 -> 75 -> 60)
    price = 75;
    await manager.scanProfile('gunpla');
    price = 60;
    await manager.scanProfile('gunpla');
    const tracked = manager.items.find(it => it.id === '201');
    assert.equal(tracked.priceHistory.length, 3);
    assert.deepEqual(tracked.priceHistory.map(h => h.price), [90, 75, 60]);

    // 4. Retour pertinent + latences par étape
    manager.reportFeedback('gunpla', '201', 'relevant');
    const snap = metrics.snapshot();
    assert.equal(snap.relevantReports, 1);
    assert.equal(snap.precisionRatePct, 100);
    assert.ok(snap.receptionMedianMs >= 0);
    assert.ok(snap.classificationMedianMs >= 0);
    assert.ok(snap.notificationMedianMs >= 0);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Phase 17 : timeouts fetch, troncature caption Telegram (<= 1020) et validation photoOf', async () => {
  const dir = await makeTempDir();
  try {
    // 1. Timeout VintedCatalogSource
    const slowSource = new VintedCatalogSource(dir, {
      timeoutMs: 35,
      fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason || new Error('aborted')), { once: true });
      })
    });
    await assert.rejects(() => slowSource.fetchSearch('gunpla'));

    // 2. Timeout Notifier + troncature Telegram
    const slowNotifier = new Notifier(
      { local: false, discordWebhookUrl: 'https://discord.com/api/webhooks/1/x' },
      {
        timeoutMs: 35,
        fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason || new Error('aborted')), { once: true });
        })
      }
    );
    slowNotifier.on('notification-error', () => {});
    await slowNotifier.enqueue({ kind: 'new-item', id: 't1', profileLabel: 'Gunpla', title: 'Test', price: 10, score: 80, confidence: 80, url: 'https://vinted.fr/items/1' });
    assert.equal(slowNotifier.stats.failed, 1);

    let sentBody = null;
    const tgNotifier = new Notifier(
      { local: false, telegramBotToken: '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ12345', telegramChatId: '999' },
      {
        fetchImpl: async (_url, opts) => {
          sentBody = JSON.parse(opts.body);
          return new Response('{"ok":true}', { status: 200 });
        }
      }
    );
    await tgNotifier.enqueue({
      kind: 'new-item',
      id: 't2',
      profileLabel: 'Gunpla',
      title: 'A'.repeat(1300),
      price: 50,
      score: 90,
      confidence: 90,
      photo: 'https://example.test/p.jpg',
      url: 'https://www.vinted.fr/items/2'
    });
    assert.ok(sentBody.caption.length <= 1020);

    // 3. Validation photoOf
    assert.equal(photoOf({ photo: { url: 'javascript:alert(1)' } }), null);
    assert.equal(photoOf({ photo: { url: 'data:image/png;base64,AAA' } }), null);
    assert.equal(photoOf({ photo: { url: 'file:///etc/passwd' } }), null);
    assert.equal(photoOf({ photo: { url: 'https://images.vinted.net/1.jpg' } }), 'https://images.vinted.net/1.jpg');
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Phase 18 : concurrence enqueueBatch, purge prices (max 20000) et nettoyage .tmp orphelins', async () => {
  const dir = await makeTempDir();
  try {
    // 1. Nettoyage .tmp orphelins à l'init (conserve les .json)
    await fsp.writeFile(path.join(dir, 'orphan.999.tmp'), '{}', 'utf8');
    await fsp.writeFile(path.join(dir, 'keep.json'), '{"ok":true}', 'utf8');

    const store = new JsonStore(dir);
    await store.init();
    const remaining = await fsp.readdir(dir);
    assert.equal(remaining.includes('orphan.999.tmp'), false);
    assert.equal(remaining.includes('keep.json'), true);

    // 2. Concurrence enqueueBatch : les deux appelants attendent le drain complet
    const metrics = new MetricsCollector(store);
    await metrics.init();
    const manager = new MonitorManager({
      store,
      sources: { vinted: new SimulatorSource(), local: new LocalFeedSource(), simulator: new SimulatorSource() },
      notifier: new Notifier({ local: false }),
      metrics,
      sourceMode: 'simulator'
    });
    await manager.init();

    const gunpla = manager.profiles.get('gunpla');
    const batchA = Array.from({ length: 15 }, (_, i) => ({
      id: `ca-${i}`,
      title: `Bandai MG Gundam A${i} neuf scellé`,
      price: { amount: '50' }
    }));
    const batchB = Array.from({ length: 15 }, (_, i) => ({
      id: `cb-${i}`,
      title: `Bandai RG Gundam B${i} neuf scellé`,
      price: { amount: '45' }
    }));

    await Promise.all([
      manager.enqueueBatch(batchA, gunpla, 'simulator'),
      manager.enqueueBatch(batchB, gunpla, 'simulator')
    ]);
    assert.equal(manager.queue.length, 0);
    assert.equal(manager.items.length, 30);

    // 3. Purge de prices synchronisée sur seen (max 20000)
    for (let i = 0; i < 20050; i++) {
      const k = `gunpla:old-${i}`;
      manager.seen.add(k);
      manager.prices[k] = 10 + (i % 50);
    }
    await manager.persist();
    assert.equal(manager.seen.size, 20000);
    assert.equal(Object.keys(manager.prices).length, 20000);
    const saved = await store.read('monitor-state', {});
    assert.equal(Object.keys(saved.prices).length, 20000);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Phase 21 : previewProfile évalue aussi les annonces récentes en mémoire (items + rejectedItems) (AUD-17)', async () => {
  const dir = await makeTempDir();
  try {
    const store = new JsonStore(dir);
    await store.init();
    const metrics = new MetricsCollector(store);
    await metrics.init();

    const manager = new MonitorManager({
      store,
      sources: { vinted: new SimulatorSource(), local: new LocalFeedSource(), simulator: new SimulatorSource() },
      notifier: new Notifier({ local: false }),
      metrics,
      sourceMode: 'simulator'
    });
    await manager.init();

    await manager.ingestLocal([{
      id: 'mem-custom-1',
      title: 'Veste cuir Schott Vintage taille L',
      price: { amount: '110' },
      brand_title: 'Schott',
      country_title: 'France'
    }], 'gunpla'); // rejeté par gunpla mais conservé dans rejectedItems

    const custom = manager.createCustomProfile({
      label: 'Schott Custom',
      type: 'custom',
      keywords: ['veste cuir'],
      minScore: 20
    });

    const pv = await manager.previewProfile(custom.id);
    assert.ok(pv.samples.some(s => s.id === 'mem-custom-1' && s.status !== 'rejected'), 'previewProfile doit évaluer mem-custom-1 depuis la mémoire');
    manager.stopAll();
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Session Nightshade vinted-v4 : requireCookies bloque avant HTTP et charge cookies/cookies*.json', async () => {
  const dir = await makeTempDir();
  try {
    let fetchCalled = 0;
    let sentCookie = '';
    const source = new VintedCatalogSource(dir, {
      requireCookies: true,
      fetchImpl: async (_url, opts) => {
        fetchCalled += 1;
        sentCookie = opts?.headers?.Cookie || '';
        return new Response(JSON.stringify({ items: [{ id: '9001', title: 'Bandai MG Gundam', price: { amount: '50' } }] }), { status: 200 });
      }
    });

    // 1. Sans cookies.json -> erreur AUTH immédiate sans appel réseau
    await assert.rejects(() => source.fetchSearch('gunpla'), /Session Vinted absente/i);
    assert.equal(fetchCalled, 0);
    assert.equal(source.guard.lastStatus, 'auth_required');

    // 2. Dépôt de cookies/cookies-vinted.json (format vinted-v4) -> rechargement automatique + reset guard
    await fsp.mkdir(path.join(dir, 'cookies'), { recursive: true });
    await fsp.writeFile(
      path.join(dir, 'cookies', 'cookies-vinted.json'),
      JSON.stringify([{ name: '_vinted_fr_session', value: 'demo_sess' }]),
      'utf8'
    );
    const items = await source.fetchSearch('gunpla');
    assert.equal(fetchCalled, 1);
    assert.equal(sentCookie, '_vinted_fr_session=demo_sess');
    assert.equal(items.length, 1);
    assert.equal(source.guard.lastStatus, 'ok');
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});
