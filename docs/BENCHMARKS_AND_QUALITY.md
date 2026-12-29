# Benchmarks, Métriques & Qualité — Nightshade Ultimate Ascended (`v2.1.0`)

> [← Retour au README](../README.md) · [Architecture](ARCHITECTURE.md) · [API](API_REFERENCE.md) · [Scoring & Données](SCORING_AND_DATA_MODEL.md) · [Sécurité & CGU](SECURITY_AND_COMPLIANCE.md) · [Benchmarks](BENCHMARKS_AND_QUALITY.md) · [Windows](OPERATIONS_WINDOWS.md)

**Sources des mesures :** Exécutions locales réelles sur Windows (`win32`), Node.js `v24.22.0`, via [scripts/benchmark.js](../scripts/benchmark.js) et `node --test` ([ROADMAP.md](../ROADMAP.md)).  
**Aucune donnée n'est extrapolée ou inventée.**

---

## 1. Benchmarks mesurés `v2.1.0` (avec SQLite WAL + LocalVision actifs)

```mermaid
xychart-beta
  title "Benchmarks v2.1.0 avec SQLite WAL + LocalVision (ms, plus bas = meilleur)"
  x-axis ["100", "1 000", "1 000 (50% dup)", "Webhook 40ms", "Restart 20k"]
  y-axis "Durée (ms)" 0 --> 85
  bar [14.90, 70.64, 25.50, 2.02, 5.49]
```

| Scénario (`scripts/benchmark.js` & `test/load.test.js`) | `v1.3.3` (mémoire + JSON) | `v2.1.0` (+ SQLite WAL & LocalVision) | Observation |
|---|---|---|---|
| `100` annonces (`benchScenario`) | `9,94 ms` | **`14,90 ms`** (`6 711/s`, p95 `12 ms`) | + transaction SQLite |
| `1 000` annonces (`saveListingsBatch`) | `46,35 ms` (p95 `44 ms`) | **`70,64 ms`** (`14 156/s`, p95 `54 ms`) | 1 transaction SQLite (`-27,5 %` vs `v2.0.0`) |
| `1 000` annonces (`50 %` doublons) | `18,01 ms` | **`25,50 ms`** (`39 216/s`, p95 `17 ms`) | Index `O(1)` (`-34,0 %` vs `v2.0.0`) |
| `10 000` annonces | `377,04 ms` | **`649,33 ms`** (`15 400/s`, p95 `463 ms`) | Cache `LocalVision` (`-29,3 %` vs `v2.0.0`) |
| `20` annonces + webhook lent `40 ms` (affichage) | `1,21 ms` | **`2,02 ms`** (`9 901/s`, livraison `243,31 ms`) | Découplage intact |
| Redémarrage lourd (`20k seen` + `600 items`) | `12,89 ms` | **`5,49 ms`** (démarrage `22,73 ms`) | Reprise instantanée |
| Rafale `100` appels `POST /api/ingest` (Phase 27) | `1` écriture en `156,46 ms` | **`1` écriture** (debounce `500 ms` conservé) | `-99 %` d'I/O JSON |

---

## 2. Couverture des tests automatisés (`node --test`)

Résultat observé en `v2.1.0` : **35 / 35 tests passés en `1 289,66 ms`** (`0` échec, `0` test ignoré).

| Suite | Nb tests | Scénarios couverts (données simulées) |
|---|---|---|
| [test/classifier.test.js](../test/classifier.test.js) | 10 | Gunpla (grade, réf, P-Bandai, scellé, rejet monté/peint/custom, négations FR), Monster High (personnage, G1/G2/G3, collection, boîte, défauts `\b`, faux positifs), Lots & Éditions limitées, Profil personnalisé, statut `uncertain`, `blockedSellers` & frais acheteur, synonymes par profil |
| [test/valuation.test.js](../test/valuation.test.js) | 2 | Calcul marge nette / ROI / confiance avec comparable fiable ; retour `null` sans comparable |
| [test/pipeline.test.js](../test/pipeline.test.js) | 9 | Nouvelle annonce, déduplication, baisse de prix, persistance après redémarrage, `AntiBlockGuard` 403/CAPTCHA + rédaction secrets, résilience échec Discord/Telegram, charge 250 annonces + auto-audit, aperçu sur mémoire + rejets repêchables + multi-baisses + digest, timeouts `fetch` + Telegram `<= 1020` + `photoOf`, concurrence `enqueueBatch` + purge `prices` + nettoyage `.tmp`, session `requireCookies` + `cookies/cookies*.json` |
| [test/load.test.js](../test/load.test.js) | 5 | Charge `1 000` annonces, découplage notifications lentes `40 ms`, arrivées simultanées + redémarrage `20k seen`, notifications en échec sous rafale, rafale `100` appels `/api/ingest` (`<= 3` écritures disque, `0` perte après `close()`) |
| [test/server.test.js](../test/server.test.js) | 5 | `/health`, `/api/state` sans fuite de secrets, CSRF `403`, cycle profils, ingestion, favoris, CSV, payload `> 256 Ko`, conformité CSP `style-src 'self'` zéro `style=` inline, rotation backups + sonde `/health` Windows, accessibilité clavier & focus trap, persistance `theme`/`sourceMode` & export comparables |
| [test/ultimate.test.js](../test/ultimate.test.js) | 4 | SQLite WAL schéma v3 + `integrityCheck`, dossier complet, 3 comparables + `analyzeComparables` (MAD), transitions workflow + écritures financières + ROI, confirmation & suppression Sanctuaire + `LocalVision`, santé radar & backup `.db`, HTTP `400`/`404` & resynchronisation/hydratation au redémarrage, migration V6 SHA-256 |

---

## 3. Reproduire le benchmark localement

```bat
node --test
node scripts\benchmark.js
```

> **Note sur les concurrents :** Comme documenté dans [COMPETITOR_ANALYSIS.md](COMPETITOR_ANALYSIS.md), aucun concurrent commercial ou open-source étudié n'a publié de benchmark indépendant reproductible (`inconnu`). Les mesures ci-dessus concernent uniquement le traitement local de notre application.
