'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { createApp } = require('../src/server');
const { benchScenario } = require('../scripts/benchmark');

test('Charge : 1000 annonces sans perte silencieuse et avec latence p95 maîtrisée', async () => {
  const res = await benchScenario('load-1000', 1000);
  assert.equal(res.dups, 0);
  assert.ok(res.pipelineMs < 1000, `Pipeline 1000 trop lent: ${res.pipelineMs} ms`);
  assert.ok(res.throughput > 2000, `Débit trop faible: ${res.throughput}/s`);
});

test('Charge : notifications lentes (40 ms) ne bloquent pas le pipeline d’affichage', async () => {
  const res = await benchScenario('slow-notif-20', 20, { slowNotifMs: 40 });
  // Grâce au découplage + concurrence=4, le pipeline ne bloque pas 20 * 40ms = 800ms
  assert.ok(res.pipelineMs < 100, `Pipeline bloqué par notification lente: ${res.pipelineMs} ms`);
  assert.ok(res.endToEndWithNotifMs < 450, `Concurrence notif insuffisante: ${res.endToEndWithNotifMs} ms`);
});

test('Charge : arrivées simultanées (1000) et redémarrage avec gros historique (20 000 seen)', async () => {
  const sim = await benchScenario('concurrent-1000', 1000, { concurrent: true });
  assert.ok(sim.pipelineMs < 1000);

  const restart = await benchScenario('heavy-restart', 100, { prefillHistory: true });
  assert.ok(restart.startupMs < 500, `Démarrage gros historique trop lent: ${restart.startupMs} ms`);
});

test('Charge : notifications en échec sous rafale n’interrompent pas le traitement', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'vm-load-fail-'));
  try {
    const app = await createApp({
      dataDir: dir,
      config: { sourceMode: 'simulator' },
      notifications: { local: true, discordWebhookUrl: 'https://discord.com/api/webhooks/1/fail', minScoreToNotify: 0 },
      notifyFetchImpl: async () => new Response('err', { status: 500 })
    });
    app.notifier.on('notification-error', () => {});
    const batch = Array.from({ length: 50 }, (_, i) => ({
      id: `fail-${i}`,
      title: `Bandai MG Sazabi ${i} neuf scellé`,
      price: { amount: '60' }
    }));
    await app.manager.enqueueBatch(batch, app.manager.profiles.get('gunpla'), 'simulator');
    await app.notifier.whenIdle();
    assert.equal(app.manager.items.length, 50);
    assert.equal(app.notifier.stats.failed, 50);
    await app.close();
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Phase 27 : 100 appels /api/ingest consécutifs déclenchent <= 3 écritures disque sans perte après close()', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'vm-load-burst-'));
  let app1;
  let app2;
  try {
    app1 = await createApp({
      dataDir: dir,
      config: { sourceMode: 'simulator' },
      notifications: { local: false }
    });
    let monitorStateWrites = 0;
    const origWrite = app1.store.write.bind(app1.store);
    app1.store.write = async (name, value, opts) => {
      if (name === 'monitor-state') monitorStateWrites += 1;
      return origWrite(name, value, opts);
    };

    await new Promise(resolve => app1.server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${app1.server.address().port}`;
    const state = await fetch(`${baseUrl}/api/state`).then(r => r.json());
    const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': state.csrfToken };

    const t0 = performance.now();
    for (let i = 0; i < 100; i++) {
      const res = await fetch(`${baseUrl}/api/ingest`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          profileId: 'gunpla',
          item: {
            id: `burst-${i}`,
            title: `Bandai MG Sazabi burst-${i} neuf scellé`,
            price: { amount: '60', currency_code: 'EUR' }
          }
        })
      });
      assert.equal(res.status, 200);
    }
    const burstMs = Number((performance.now() - t0).toFixed(2));

    await app1.close();
    app1 = null;

    assert.ok(monitorStateWrites >= 1 && monitorStateWrites <= 3, `Trop d'écritures disque sous rafale: ${monitorStateWrites}`);

    app2 = await createApp({ dataDir: dir });
    assert.equal(app2.manager.items.length, 100);
    await app2.close();
    app2 = null;

    console.log(`[Phase 27] 100 /api/ingest consécutifs : ${monitorStateWrites} écriture(s) disque en ${burstMs} ms`);
  } finally {
    if (app1) await app1.close();
    if (app2) await app2.close();
    await fsp.rm(dir, { recursive: true, force: true });
  }
});
