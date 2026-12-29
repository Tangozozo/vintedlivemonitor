# Benchmarks, Métriques & Qualité — Vinted Monitor (`v1.1.0`)

**Sources des mesures :** Exécutions locales réelles sur Windows (`win32`), Node.js `v24.22.0`, le `2026-12-29` ([QUALITY_REPORT.md](file:///c:/Users/lovej/Documents/Moniteur%20vinted/QUALITY_REPORT.md)).  
**Aucune donnée n'est extrapolée ou inventée.**

---

## 1. Comparatif mesuré Avant (`v1.0.0`) vs Après (`v1.1.0`)

Benchmark reproductible : ingestion de **500 annonces simulées** dans la file asynchrone + **10 requêtes HTTP `GET /api/state`** sur serveur local `127.0.0.1`.

```mermaid
xychart-beta
  title "Latences mesurées : v1.0.0 vs v1.1.0 (ms, plus bas = meilleur)"
  x-axis ["Lot 500 (ms)", "Médiane globale (ms)", "p95 globale (ms)", "File p95 (ms)", "UI HTTP médiane (ms)"]
  y-axis "Durée (ms)" 0 --> 32
  bar [26.31, 15, 25, 24, 4.09]
  bar [27.12, 16, 26, 26, 4.73]
```

> Légende : série 1 = `v1.0.0` (avant instrumentation par étape) · série 2 = `v1.1.0` (avec instrumentation complète par étape et fonctionnalités P0/P1).

---

## 2. Décomposition p95 par étape du pipeline (`v1.1.0`)

```mermaid
xychart-beta
  title "Décomposition des délais p95 par étape en v1.1.0 (ms)"
  x-axis ["Notification p95", "Classement p95", "UI HTTP médiane", "File queueLag p95", "Global E2E p95"]
  y-axis "Millisecondes (ms)" 0 --> 30
  bar [0.01, 0.05, 4.73, 26, 26]
```

| Indicateur | `v1.0.0` | `v1.1.0` | Observation |
|---|---|---|---|
| Durée totale lot 500 annonces | `26,31 ms` | `27,12 ms` | `+0,81 ms` |
| Latence globale médiane / p95 | `15 ms / 25 ms` | `16 ms / 26 ms` | `+1 ms` |
| Délai classement médian / p95 | Non isolé | `0,02 ms / 0,05 ms` | Instrumentation ajoutée |
| Délai notification médian / p95 | Non isolé | `0 ms / 0,01 ms` | Instrumentation ajoutée |
| Retard de file (`queueLag`) médian / p95 | `14 ms / 24 ms` | `16 ms / 26 ms` | `+2 ms` |
| Temps de réponse HTTP `/api/state` (médian) | `4,09 ms` | `4,73 ms` | `+0,64 ms` |
| Taux de livraison notifications | Non isolé | `100 %` | `0` échec |
| Empreinte mémoire RSS / Heap | `65,65 Mo / 14,83 Mo` | `66,07 Mo / 13,35 Mo` | Heap `-1,48 Mo` |
| Taux d'erreur | `0 %` | `0 %` | `0` erreur |

---

## 3. Couverture des tests automatisés (`node --test`)

Résultat observé : **16 / 16 tests passés en `299,31 ms`** (`0` échec, `0` test ignoré).

| Suite | Nb tests | Scénarios couverts (données simulées) |
|---|---|---|
| [test/classifier.test.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/test/classifier.test.js) | 8 | Gunpla (grade, réf, P-Bandai, scellé, rejet monté/peint/custom), Monster High (personnage, G1/G2/G3, collection, boîte, défauts, faux positifs), Lots & Éditions limitées, Profil personnalisé, statut `uncertain`, `blockedSellers` & frais acheteur |
| [test/valuation.test.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/test/valuation.test.js) | 2 | Calcul marge nette / ROI / confiance avec comparable fiable ; retour `null` sans comparable |
| [test/pipeline.test.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/test/pipeline.test.js) | 5 | Nouvelle annonce, déduplication, baisse de prix, persistance après redémarrage, `AntiBlockGuard` 403/CAPTCHA + rédaction secrets, résilience échec Discord/Telegram, charge 250 annonces + détection régression auto-audit, aperçu avant activation, rejets repêchables, historique multi-baisses, digest, latences par étape |
| [test/server.test.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/test/server.test.js) | 1 | `/health`, `/api/state` sans fuite de secrets, protection CSRF `403`, `start`/`pause`/`stop`, ingestion `/api/ingest`, favoris, export CSV, export/import profils JSON, aperçu profil |

---

## 4. Reproduire le benchmark localement

```powershell
node -e "
const os = require('node:os'), fsp = require('node:fs/promises'), path = require('node:path');
const { createApp } = require('./src/server');
(async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'vm-bench-'));
  const app = await createApp({ dataDir: dir, config: { sourceMode: 'simulator' } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const port = app.server.address().port;
  const batch = Array.from({ length: 500 }, (_, i) => ({
    id: 'bench-' + i, title: 'P-Bandai MG Gundam ' + i + ' neuf scellé',
    price: { amount: String(40 + (i % 60)), currency_code: 'EUR' }, receivedAt: Date.now()
  }));
  const t0 = performance.now();
  await app.manager.enqueueBatch(batch, app.manager.profiles.get('gunpla'), 'simulator');
  const batchMs = +(performance.now() - t0).toFixed(2);
  for (let i = 0; i < 10; i++) await fetch('http://127.0.0.1:' + port + '/api/state');
  console.log(JSON.stringify({ batchMs, audit: await app.metrics.runAudit({ manager: app.manager }) }, null, 2));
  await app.close();
  await fsp.rm(dir, { recursive: true, force: true });
})();
"
```

> **Note sur les concurrents :** Comme documenté dans [COMPETITOR_ANALYSIS.md](file:///c:/Users/lovej/Documents/Moniteur%20vinted/COMPETITOR_ANALYSIS.md), aucun concurrent commercial ou open-source étudié n'a publié de benchmark indépendant reproductible (`inconnu`). Les mesures ci-dessus concernent uniquement le traitement local de notre application.
