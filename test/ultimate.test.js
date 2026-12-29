'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const { Repository } = require('../src/database');
const { LocalVision, textSimilarity } = require('../src/localVision');
const { analyzeComparables } = require('../src/valuation');
const { createApp } = require('../src/server');
const { migrateV6 } = require('../scripts/migrate-v6');

test('Nightshade Ultimate : SQLite WAL, workflow, registre financier, comparables, Sanctuaire et santé radar', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'vm-ult-'));
  let app;
  try {
    app = await createApp({
      dataDir: dir,
      config: { sourceMode: 'simulator' },
      notifications: { local: false }
    });
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${app.server.address().port}`;
    const st = await fetch(`${baseUrl}/api/state`).then(r => r.json());
    const headers = { 'Content-Type': 'application/json', 'X-CSRF-Token': st.csrfToken };

    // 1. Vérifier schéma SQLite WAL + ingestion dans listings
    assert.equal(app.repository.getSchemaVersion(), 3);
    assert.deepEqual(app.repository.integrityCheck(), ['ok']);

    await fetch(`${baseUrl}/api/ingest`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        profileId: 'gunpla',
        item: {
          id: 'ult-1',
          title: 'P-Bandai MG Sazabi Ver.Ka neuf scellé',
          price: { amount: '65', currency_code: 'EUR' }
        }
      })
    });

    // 2. Dossier complet + ajout 3 comparables -> analyzeComparables
    for (const [idx, price] of [120, 130, 140].entries()) {
      await fetch(`${baseUrl}/api/listings/gunpla/ult-1/comparables`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ title: `Sazabi Ver.Ka vente ${idx}`, price })
      });
    }
    const detail1 = await fetch(`${baseUrl}/api/listings/gunpla/ult-1`).then(r => r.json());
    assert.equal(detail1.comparables.length, 3);
    assert.equal(detail1.valuation.verdict, 'strong');
    assert.ok(detail1.valuation.median.netProfit > 20);

    // 3. Workflow transitions + écritures financières automatiques & manuelles
    await fetch(`${baseUrl}/api/listings/gunpla/ult-1/workflow`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ status: 'review' })
    });
    await fetch(`${baseUrl}/api/listings/gunpla/ult-1/workflow`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ status: 'purchased', purchasePrice: 65, notes: 'Achat validé' })
    });
    await fetch(`${baseUrl}/api/listings/gunpla/ult-1/workflow`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ status: 'listed', purchasePrice: 65 })
    });
    const sold = await fetch(`${baseUrl}/api/listings/gunpla/ult-1/workflow`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ status: 'sold', purchasePrice: 65, salePrice: 135 })
    }).then(r => r.json());
    assert.equal(sold.financialSummary.expenses, 65);
    assert.equal(sold.financialSummary.income, 135);
    assert.equal(sold.financialSummary.net, 70);

    const afterManual = await fetch(`${baseUrl}/api/listings/gunpla/ult-1/financial`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ direction: 'expense', label: 'Port Mondial Relay', amount: 5 })
    }).then(r => r.json());
    assert.equal(afterManual.financialSummary.net, 65);

    const st2 = await fetch(`${baseUrl}/api/state`).then(r => r.json());
    assert.equal(st2.portfolioFinancial.net, 65);

    // 4. Confirmation dans le Sanctuaire + reconnaissance sur nouvelle annonce
    const confirmed = await fetch(`${baseUrl}/api/listings/gunpla/ult-1/confirm-reference`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ label: 'Bandai MG Sazabi Ver.Ka', productCode: 'BAN-183659' })
    }).then(r => r.json());
    assert.equal(confirmed.reference.label, 'Bandai MG Sazabi Ver.Ka');
    assert.ok(confirmed.detail.recognition.confidence >= 80);

    const refs = await fetch(`${baseUrl}/api/references/gunpla`).then(r => r.json());
    assert.equal(refs.length, 1);
    assert.ok(textSimilarity('P-Bandai MG Sazabi Ver.Ka neuf', 'Bandai MG Sazabi Ver.Ka') > 0.6);

    // Phase 38 : suppression référence Sanctuaire (200 puis 404) & reload cookies
    const delRef = await fetch(`${baseUrl}/api/references/${refs[0].id}`, { method: 'DELETE', headers }).then(r => r.json());
    assert.equal(delRef.deleted, true);
    const delMissing = await fetch(`${baseUrl}/api/references/999999`, { method: 'DELETE', headers });
    assert.equal(delMissing.status, 404);
    const reload = await fetch(`${baseUrl}/api/sources/reload-cookies`, { method: 'POST', headers, body: '{}' }).then(r => r.json());
    assert.equal(typeof reload.loaded, 'number');
    assert.equal(typeof st2.sources[0].cookiesLoaded, 'number');

    // 5. Santé radar & backup SQLite
    app.repository.recordRadarScan('gunpla', { query: 'gunpla', startedAt: Date.now() - 25, durationMs: 25, success: true, received: 10, accepted: 2 });
    const rel = await fetch(`${baseUrl}/api/reliability/gunpla`).then(r => r.json());
    assert.equal(rel.status, 'healthy');
    assert.equal(rel.totalScans, 1);

    const bkp = await fetch(`${baseUrl}/api/backup`, { method: 'POST', headers, body: '{}' }).then(r => r.json());
    assert.equal(bkp.ok, true);
    assert.ok(bkp.file.endsWith('.db'));
  } finally {
    if (app) await app.close();
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Nightshade Ultimate : analyzeComparables filtre les valeurs atypiques et refuse < 3 comparables', () => {
  const ins = analyzeComparables(50, [{ title: 'Test', price: 90 }]);
  assert.equal(ins.verdict, 'insufficient');

  const ok = analyzeComparables(40, [
    { title: 'Kit A', price: 110 },
    { title: 'Kit B', price: 115 },
    { title: 'Kit C', price: 120 },
    { title: 'Kit D', price: 125 },
    { title: 'Outlier', price: 999 }
  ]);
  assert.equal(ok.verdict, 'strong');
  assert.equal(ok.rejectedCount, 1);
});

test('Phase 36 : statuts HTTP 400/404 métier et resynchronisation SQLite ↔ mémoire au redémarrage', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'vm-p36-'));
  let app1;
  let app2;
  try {
    app1 = await createApp({ dataDir: dir, config: { sourceMode: 'simulator' }, notifications: { local: false } });
    await new Promise(resolve => app1.server.listen(0, '127.0.0.1', resolve));
    const base1 = `http://127.0.0.1:${app1.server.address().port}`;
    const st1 = await fetch(`${base1}/api/state`).then(r => r.json());
    const h1 = { 'Content-Type': 'application/json', 'X-CSRF-Token': st1.csrfToken };

    await fetch(`${base1}/api/ingest`, {
      method: 'POST',
      headers: h1,
      body: JSON.stringify({
        profileId: 'gunpla',
        item: { id: 'p36-1', title: 'Bandai MG Zeta Gundam neuf scellé', price: { amount: '55' } }
      })
    });

    // 1. Erreurs métier -> 400 / 404 (jamais 500)
    const badTransition = await fetch(`${base1}/api/listings/gunpla/p36-1/workflow`, {
      method: 'POST',
      headers: h1,
      body: JSON.stringify({ status: 'sold', salePrice: 90 })
    });
    assert.equal(badTransition.status, 400);

    const badComparable = await fetch(`${base1}/api/listings/gunpla/p36-1/comparables`, {
      method: 'POST',
      headers: h1,
      body: JSON.stringify({ title: 'Invalide', price: -10 })
    });
    assert.equal(badComparable.status, 400);

    const missingListing = await fetch(`${base1}/api/listings/gunpla/does-not-exist/workflow`, {
      method: 'POST',
      headers: h1,
      body: JSON.stringify({ status: 'review' })
    });
    assert.equal(missingListing.status, 404);

    // 2. Mise à jour workflow + Sanctuaire puis redémarrage complet
    await fetch(`${base1}/api/listings/gunpla/p36-1/workflow`, {
      method: 'POST',
      headers: h1,
      body: JSON.stringify({ status: 'review', notes: 'Note persistée SQLite' })
    });
    await fetch(`${base1}/api/listings/gunpla/p36-1/confirm-reference`, {
      method: 'POST',
      headers: h1,
      body: JSON.stringify({ label: 'Bandai MG Zeta Gundam' })
    });
    await app1.close();
    app1 = null;

    app2 = await createApp({ dataDir: dir });
    const synced = app2.manager.itemsByKey.get('gunpla:p36-1');
    assert.ok(synced);
    assert.equal(synced.workflowStatus, 'review');
    assert.equal(synced.notes, 'Note persistée SQLite');
    assert.equal(synced.recognition?.label, 'Bandai MG Zeta Gundam');

    // Backfill à la volée si une annonce existe uniquement en mémoire (ex. repêchée ou pré-v2.0.0)
    app2.manager.itemsByKey.set('gunpla:mem-only-1', {
      id: 'mem-only-1',
      profileId: 'gunpla',
      title: 'Bandai RG Nu Gundam',
      price: 42,
      score: 75,
      confidence: 80,
      tags: ['RG'],
      attributes: { grade: 'RG' }
    });
    const backfilled = app2.manager.getListingDetail('gunpla', 'mem-only-1');
    assert.equal(backfilled.id, 'mem-only-1');
    await app2.close();
    app2 = null;
  } finally {
    if (app1) await app1.close();
    if (app2) await app2.close();
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test('Phase 39 : migration V6 lecture seule avec SHA-256 et refus d’écrasement', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'vm-mig-'));
  try {
    const srcDb = path.join(dir, 'v6.db');
    const dstDb = path.join(dir, 'nightshade.db');
    const r = new Repository(srcDb);
    r.saveListing({ side: 'gunpla', id: 'm1', title: 'Bandai MG Barbatos', price: 45, score: 80, confidence: 85 });
    r.close();

    const res = migrateV6(srcDb, dstDb);
    assert.deepEqual(res.targetIntegrity, ['ok']);
    assert.equal(res.schemaVersion, 3);
    assert.equal(await fsp.access(res.receiptFile).then(() => true), true);

    const checkRepo = new Repository(dstDb);
    assert.equal(checkRepo.getListing('gunpla', 'm1')?.title, 'Bandai MG Barbatos');
    checkRepo.close();

    // Sans monitor-state.json, createApp hydrate le flux mémoire depuis nightshade.db
    const appMigrated = await createApp({ dataDir: dir, notifications: { local: false } });
    assert.ok(appMigrated.manager.items.some(it => it.id === 'm1' && it.title === 'Bandai MG Barbatos'));
    await appMigrated.close();

    assert.throws(() => migrateV6(srcDb, dstDb), /existe déjà/i);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});
