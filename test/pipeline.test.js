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
const { redactSecrets } = require('../src/utils');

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
