'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const { createApp } = require('../src/server');
const { rotateBackups } = require('../scripts/backup');

test('Serveur HTTP : CSRF, cycle de vie profils, ingestion, favoris, masquage secrets et export CSV', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'vm-srv-'));
  let app;
  let baseUrl;
  try {
    app = await createApp({
      dataDir: dir,
      config: { sourceMode: 'simulator' },
      notifications: {
        discordWebhookUrl: 'https://discord.com/api/webhooks/111/secret_token_do_not_leak',
        telegramBotToken: '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ12345',
        telegramChatId: '999'
      }
    });
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const addr = app.server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // 1. /health et /api/state (masquage secrets)
    const health = await fetch(`${baseUrl}/health`).then(r => r.json());
    assert.equal(health.ok, true);

    const stateRes = await fetch(`${baseUrl}/api/state`).then(r => r.json());
    const serialized = JSON.stringify(stateRes);
    assert.ok(!serialized.includes('secret_token_do_not_leak'));
    assert.ok(!serialized.includes('ABCDEFGHIJKLMNOPQRSTUVWXYZ12345'));
    assert.equal(stateRes.notifications.discordConfigured, true);

    // 2. Protection CSRF sur POST
    const blocked = await fetch(`${baseUrl}/api/profiles/gunpla/scan`, { method: 'POST', body: '{}' });
    assert.equal(blocked.status, 403);

    const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': stateRes.csrfToken };

    // 3. Cycle start / pause / stop
    const started = await fetch(`${baseUrl}/api/profiles/gunpla/start`, { method: 'POST', headers, body: '{}' }).then(r => r.json());
    assert.equal(started.profiles.find(p => p.id === 'gunpla').state.status, 'running');

    const paused = await fetch(`${baseUrl}/api/profiles/gunpla/pause`, { method: 'POST', headers, body: '{}' }).then(r => r.json());
    assert.equal(paused.profiles.find(p => p.id === 'gunpla').state.status, 'paused');

    const stopped = await fetch(`${baseUrl}/api/profiles/gunpla/stop`, { method: 'POST', headers, body: '{}' }).then(r => r.json());
    assert.equal(stopped.profiles.find(p => p.id === 'gunpla').state.status, 'stopped');

    // 4. Ingestion locale + favori + export CSV
    const ingest = await fetch(`${baseUrl}/api/ingest`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        profileId: 'monster-high',
        item: {
          id: 'mh-777',
          title: 'Monster High Draculaura G1 complète',
          price: { amount: '60', currency_code: 'EUR' }
        }
      })
    }).then(r => r.json());
    assert.equal(ingest.ingested, 1);

    const fav = await fetch(`${baseUrl}/api/items/mh-777/favorite`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ profileId: 'monster-high' })
    }).then(r => r.json());
    assert.equal(fav.saved, true);

    const csvText = await fetch(`${baseUrl}/api/export.csv`).then(r => r.text());
    assert.ok(csvText.includes('mh-777'));
    assert.ok(csvText.includes('Monster High Draculaura G1'));

    // 5. Export / Import profils JSON + Aperçu profil
    const exported = await fetch(`${baseUrl}/api/profiles/export`).then(r => r.json());
    assert.ok(Array.isArray(exported) && exported.length >= 4);

    const imported = await fetch(`${baseUrl}/api/profiles/import`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ profiles: [{ id: 'custom-imp', label: 'Import Test', type: 'custom', keywords: ['gundam'] }] })
    }).then(r => r.json());
    assert.equal(imported.imported, 1);

    const preview = await fetch(`${baseUrl}/api/profiles/gunpla/preview`, {
      method: 'POST',
      headers,
      body: '{}'
    }).then(r => r.json());
    assert.ok(preview.total >= 1);

    // 5b. Asset gothic-texture.png + purge profil
    const assetRes = await fetch(`${baseUrl}/assets/gothic-texture.png`);
    assert.equal(assetRes.status, 200);
    assert.equal(assetRes.headers.get('content-type'), 'image/png');
    assert.ok((await assetRes.arrayBuffer()).byteLength > 100);

    const clearedRes = await fetch(`${baseUrl}/api/profiles/monster-high/clear`, {
      method: 'POST',
      headers,
      body: '{}'
    });
    assert.equal(clearedRes.status, 200);
    const cleared = await clearedRes.json();
    assert.ok(Array.isArray(cleared.items));
    assert.equal(cleared.items.some(it => it.profileId === 'monster-high'), false);

    // 6. Phase 17 : payload > 256 Ko détruit proprement sans crash
    const oversized = JSON.stringify({ item: { id: 'big', title: 'X'.repeat(270000), price: 10 } });
    let rejectedOrReset = false;
    try {
      const r = await fetch(`${baseUrl}/api/ingest`, { method: 'POST', headers, body: oversized });
      if (r.status === 413) rejectedOrReset = true;
    } catch {
      rejectedOrReset = true;
    }
    assert.equal(rejectedOrReset, true);
    const stillAlive = await fetch(`${baseUrl}/health`).then(r => r.json());
    assert.equal(stillAlive.ok, true);
  } finally {
    if (app) await app.close();
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Conformité stricte CSP style-src self : aucun style= inline dans public/index.html et public/app.js (AUD-03)', async () => {
  const root = path.join(__dirname, '..');
  const html = await fsp.readFile(path.join(root, 'public', 'index.html'), 'utf8');
  const js = await fsp.readFile(path.join(root, 'public', 'app.js'), 'utf8');
  assert.equal(/style\s*=/.test(html), false, 'public/index.html contient un style= inline');
  assert.equal(/style\s*=|\.style\./.test(js), false, 'public/app.js contient un style inline');
});

test('Phase 19 : rotation des sauvegardes (--keep N) et attente /health dans START-WINDOWS.bat (AUD-11, AUD-12)', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'vm-bkp-'));
  try {
    for (let i = 1; i <= 5; i++) {
      await fsp.mkdir(path.join(dir, `backup-2026-12-2${i}T00-00-00-000Z`));
    }
    const res = await rotateBackups(dir, 3);
    assert.equal(res.kept, 3);
    assert.equal(res.removed, 2);
    const remaining = (await fsp.readdir(dir)).sort();
    assert.deepEqual(remaining, [
      'backup-2026-12-23T00-00-00-000Z',
      'backup-2026-12-24T00-00-00-000Z',
      'backup-2026-12-25T00-00-00-000Z'
    ]);

    const bat = await fsp.readFile(path.join(__dirname, '..', 'START-WINDOWS.bat'), 'utf8');
    assert.ok(bat.includes('/health'), 'START-WINDOWS.bat doit attendre /health avant d ouvrir le navigateur');
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Phase 20 : accessibilité clavier (bouton import + focus trap + restauration focus) (AUD-14, AUD-15)', async () => {
  const root = path.join(__dirname, '..');
  const html = await fsp.readFile(path.join(root, 'public', 'index.html'), 'utf8');
  const js = await fsp.readFile(path.join(root, 'public', 'app.js'), 'utf8');
  assert.ok(html.includes('id="importProfilesBtn"'), 'Bouton import clavier manquant');
  assert.ok(js.includes('getFocusable') && js.includes('lastModalTrigger'), 'Focus trap / restauration focus manquants');

  const css = await fsp.readFile(path.join(root, 'public', 'styles.css'), 'utf8');
  assert.ok(css.lastIndexOf('.is-hidden') > css.lastIndexOf('.goth-btn'), '.is-hidden doit primer sur .goth-btn');
});

test('Phase 21 : persistance theme et sourceMode dans ui-prefs.json après redémarrage (AUD-18)', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'vm-prefs-'));
  let app1;
  let app2;
  try {
    app1 = await createApp({ dataDir: dir });
    await new Promise(resolve => app1.server.listen(0, '127.0.0.1', resolve));
    const base1 = `http://127.0.0.1:${app1.server.address().port}`;
    const st1 = await fetch(`${base1}/api/state`).then(r => r.json());
    const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': st1.csrfToken };

    await fetch(`${base1}/api/theme`, { method: 'POST', headers, body: JSON.stringify({ theme: 'crypt-minimal' }) });
    await fetch(`${base1}/api/source-mode`, { method: 'POST', headers, body: JSON.stringify({ mode: 'simulator' }) });
    await app1.close();
    app1 = null;

    app2 = await createApp({ dataDir: dir });
    await new Promise(resolve => app2.server.listen(0, '127.0.0.1', resolve));
    const base2 = `http://127.0.0.1:${app2.server.address().port}`;
    const st2 = await fetch(`${base2}/api/state`).then(r => r.json());
    assert.equal(st2.theme, 'crypt-minimal');
    assert.equal(st2.sourceMode, 'simulator');

    // Phase 22 : export comparables depuis favoris / retours pertinents
    const st2Fresh = await fetch(`${base2}/api/state`).then(r => r.json());
    const h2 = { 'Content-Type': 'application/json', 'X-CSRF-Token': st2Fresh.csrfToken };
    await fetch(`${base2}/api/ingest`, {
      method: 'POST',
      headers: h2,
      body: JSON.stringify({
        profileId: 'gunpla',
        item: { id: 'comp-1', title: 'Bandai MG Sazabi neuf scellé', price: { amount: '95' } }
      })
    });
    await fetch(`${base2}/api/items/comp-1/favorite`, {
      method: 'POST',
      headers: h2,
      body: JSON.stringify({ profileId: 'gunpla' })
    });
    const comps = await fetch(`${base2}/api/comparables/export`).then(r => r.json());
    const keys = Object.keys(comps);
    assert.ok(keys.length >= 1);
    assert.equal(comps[keys[0]].medianPrice, 95);
    assert.equal(comps[keys[0]].comparableCount, 1);
  } finally {
    if (app1) await app1.close();
    if (app2) await app2.close();
    await fsp.rm(dir, { recursive: true, force: true });
  }
});
