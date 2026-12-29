'use strict';

const os = require('node:os');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { createApp } = require('../src/server');
const { percentile } = require('../src/utils');

function buildBatch(n, dupRatio = 0) {
  const uniqueCount = Math.max(1, Math.round(n * (1 - dupRatio)));
  return Array.from({ length: n }, (_, i) => ({
    id: `b-${i % uniqueCount}`,
    title: `P-Bandai MG MSN-04 Sazabi ${i} neuf scelle Bandai`,
    description: 'Maquette Bandai sous blister jamais ouverte.',
    price: { amount: String(45 + (i % 50)), currency_code: 'EUR' },
    brand_title: 'Bandai',
    country_title: 'France',
    photo: { url: `https://images.example.local/${i}.jpg` },
    receivedAt: Date.now()
  }));
}

async function benchScenario(name, n, { dupRatio = 0, slowNotifMs = 0, concurrent = false, prefillHistory = false } = {}) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'vm-bench-'));
  try {
    if (prefillHistory) {
      const preSeed = {
        profiles: [],
        profileStates: {},
        items: buildBatch(600).map((it, idx) => ({ id: it.id, profileId: 'gunpla', title: it.title, price: 50, detectedAt: Date.now() - idx })),
        rejectedItems: [],
        seen: Array.from({ length: 20000 }, (_, i) => `gunpla:hist-${i}`),
        prices: Object.fromEntries(Array.from({ length: 20000 }, (_, i) => [`gunpla:hist-${i}`, 50])),
        favorites: [],
        activity: []
      };
      await fsp.writeFile(path.join(dir, 'monitor-state.json'), JSON.stringify(preSeed), 'utf8');
    }

    const tStart0 = performance.now();
    const app = await createApp({
      dataDir: dir,
      config: { sourceMode: 'simulator' },
      notifications: slowNotifMs
        ? { local: true, discordWebhookUrl: 'https://discord.com/api/webhooks/1/test', minScoreToNotify: 0 }
        : { local: true, minScoreToNotify: 0 },
      notifyFetchImpl: slowNotifMs
        ? () => new Promise(r => setTimeout(() => r(new Response('{}', { status: 200 })), slowNotifMs))
        : undefined
    });
    const startupMs = +(performance.now() - tStart0).toFixed(2);
    const prof = app.manager.profiles.get('gunpla');
    const batch = buildBatch(n, dupRatio);

    const cpu0 = process.cpuUsage();
    const t0 = performance.now();
    if (concurrent) {
      const half = Math.floor(n / 2);
      await Promise.all([
        app.manager.enqueueBatch(batch.slice(0, half), prof, 'simulator'),
        app.manager.enqueueBatch(batch.slice(half), prof, 'simulator')
      ]);
    } else {
      await app.manager.enqueueBatch(batch, prof, 'simulator');
    }
    const pipelineMs = +(performance.now() - t0).toFixed(2);
    await app.notifier.whenIdle();
    const endToEndWithNotifMs = +(performance.now() - t0).toFixed(2);
    const cpu = process.cpuUsage(cpu0);
    const snap = app.metrics.snapshot();

    await app.close();
    return {
      scenario: name,
      n,
      startupMs,
      pipelineMs,
      endToEndWithNotifMs,
      throughput: Math.round(n / Math.max(0.001, pipelineMs / 1000)),
      cpuMs: +((cpu.user + cpu.system) / 1000).toFixed(2),
      latMed: snap.latencyMedianMs,
      latP95: snap.latencyP95Ms,
      latP99: percentile(app.metrics.latenciesMs, 99),
      clsP95: snap.classificationP95Ms,
      dispP95: snap.displayP95Ms,
      qP95: snap.queueLagP95Ms,
      notifP95: snap.notificationP95Ms,
      dups: snap.duplicatesAvoided,
      memRssMb: snap.memoryRssMb,
      memHeapMb: snap.memoryHeapMb
    };
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

async function runAllBenchmarks() {
  const results = [];
  results.push(await benchScenario('100 annonces', 100));
  results.push(await benchScenario('1 000 annonces', 1000));
  results.push(await benchScenario('10 000 annonces', 10000));
  results.push(await benchScenario('1 000 arrivées simultanées', 1000, { concurrent: true }));
  results.push(await benchScenario('1 000 (50% doublons)', 1000, { dupRatio: 0.5 }));
  results.push(await benchScenario('20 + notif lente (40ms)', 20, { slowNotifMs: 40 }));
  results.push(await benchScenario('Redémarrage gros historique (20k seen)', 100, { prefillHistory: true }));
  return results;
}

if (require.main === module) {
  runAllBenchmarks().then(res => {
    console.log(JSON.stringify(res, null, 2));
  }).catch(err => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

module.exports = { runAllBenchmarks, benchScenario };
