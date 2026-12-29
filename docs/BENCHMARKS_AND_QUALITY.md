# Benchmarks, Métriques & Qualité — Vinted Monitor (`v1.3.3`)

> [← Retour au README](../README.md) · [Architecture](ARCHITECTURE.md) · [API](API_REFERENCE.md) · [Scoring & Données](SCORING_AND_DATA_MODEL.md) · [Sécurité & CGU](SECURITY_AND_COMPLIANCE.md) · [Benchmarks](BENCHMARKS_AND_QUALITY.md) · [Windows](OPERATIONS_WINDOWS.md)

**Sources des mesures :** Exécutions locales réelles sur Windows (`win32`), Node.js `v24.22.0`, via [scripts/benchmark.js](../scripts/benchmark.js) et `node --test` ([QUALITY_REPORT.md](../QUALITY_REPORT.md), [PERFORMANCE_AUDIT.md](../PERFORMANCE_AUDIT.md)).  
**Aucune donnée n'est extrapolée ou inventée.**

---

## 1. Gains mesurés sur le pipeline (`v1.2.0` / `v1.3.3`)

```mermaid
xychart-beta
  title "Benchmarks mesurés : Avant vs Après optimisation (ms, plus bas = meilleur)"
  x-axis ["1 000 annonces", "1 000 (50% doublons)", "10 000 annonces", "20 + webhook 40ms (affichage)"]
  y-axis "Durée (ms)" 0 --> 950
  bar [72.20, 28.12, 621.64, 941.42]
  bar [46.35, 18.01, 377.04, 1.21]
```

| Scénario (`scripts/benchmark.js` & `test/load.test.js`) | Mesure initiale | Mesure finale (`v1.3.3`) | Gain réel |
|---|---|---|---|
| `100` annonces (`benchScenario`) | — | **`9,94 ms`** | Référence courte |
| `1 000` annonces (index `O(1)` + `pop()` + compact) | `72,20 ms` (p95 `69 ms`) | **`46,35 ms`** (p95 `44 ms`, `21 575/s`) | **`-25,85 ms` (`-35,8 %`)** |
| `1 000` annonces (`50 %` doublons) | `28,12 ms` | **`18,01 ms`** (`55 525/s`) | **`-10,11 ms` (`-36,0 %`)** |
| `10 000` annonces (cache regex borné `512`) | `621,64 ms` | **`377,04 ms`** (`26 522/s`) | **`-244,60 ms` (`-39,3 %`)** |
| `20` annonces + webhook lent `40 ms` (affichage) | `941,42 ms` (p95 `895 ms`) | **`1,21 ms`** (p95 `1 ms`) | **`-940,21 ms` (`-99,9 %` / `778×`)** |
| `20` annonces + webhook lent `40 ms` (livraison totale) | `941,42 ms` | **`250,09 ms`** (`concurrency = 4`) | **`-691,33 ms` (`-73,4 %`)** |
| Redémarrage lourd (`20k seen` + `600 items`) | — | **`12,89 ms`** | Chargement compact |
| Rafale `100` appels `POST /api/ingest` (Phase 27) | `100` écritures disque | **`1` écriture disque** en `156,46 ms` | **`-99 %` d'I/O disque** |

---

## 2. Comparatif historique (`v1.0.0` vs `v1.1.0` — 500 annonces)

| Indicateur | `v1.0.0` | `v1.1.0` | Observation |
|---|---|---|---|
| Durée totale lot 500 annonces | `26,31 ms` | `27,12 ms` | `+0,81 ms` |
| Latence globale médiane / p95 | `15 ms / 25 ms` | `16 ms / 26 ms` | `+1 ms` |
| Délai classement médian / p95 | Non isolé | `0,02 ms / 0,05 ms` | Instrumentation ajoutée |
| Délai notification médian / p95 | Non isolé | `0 ms / 0,01 ms` | Instrumentation ajoutée |
| Temps de réponse HTTP `/api/state` (médian) | `4,09 ms` | `4,73 ms` | `+0,64 ms` |
| Taux de livraison notifications | Non isolé | `100 %` | `0` échec |
| Empreinte mémoire RSS / Heap | `65,65 Mo / 14,83 Mo` | `66,07 Mo / 13,35 Mo` | Heap `-1,48 Mo` |

---

## 3. Couverture des tests automatisés (`node --test`)

Résultat observé : **30 / 30 tests passés en `933,04 ms`** (`0` échec, `0` test ignoré).

| Suite | Nb tests | Scénarios couverts (données simulées) |
|---|---|---|
| [test/classifier.test.js](../test/classifier.test.js) | 10 | Gunpla (grade, réf, P-Bandai, scellé, rejet monté/peint/custom, négations FR), Monster High (personnage, G1/G2/G3, collection, boîte, défauts `\b`, faux positifs), Lots & Éditions limitées, Profil personnalisé, statut `uncertain`, `blockedSellers` & frais acheteur, synonymes par profil (Phase 22) |
| [test/valuation.test.js](../test/valuation.test.js) | 2 | Calcul marge nette / ROI / confiance avec comparable fiable ; retour `null` sans comparable |
| [test/pipeline.test.js](../test/pipeline.test.js) | 8 | Nouvelle annonce, déduplication, baisse de prix, persistance après redémarrage, `AntiBlockGuard` 403/CAPTCHA + rédaction secrets, résilience échec Discord/Telegram, charge 250 annonces + auto-audit, aperçu sur mémoire + rejets repêchables + multi-baisses + digest, timeouts `fetch` + Telegram `<= 1020` + `photoOf`, concurrence `enqueueBatch` + purge `prices` + nettoyage `.tmp` |
| [test/load.test.js](../test/load.test.js) | 5 | Charge `1 000` annonces, découplage notifications lentes `40 ms`, arrivées simultanées + redémarrage `20k seen`, notifications en échec sous rafale, rafale `100` appels `/api/ingest` (`<= 3` écritures disque, `0` perte après `close()`) |
| [test/server.test.js](../test/server.test.js) | 5 | `/health`, `/api/state` sans fuite de secrets, CSRF `403`, cycle profils, ingestion, favoris, CSV, payload `> 256 Ko`, conformité CSP `style-src 'self'` zéro `style=` inline, rotation backups + sonde `/health` Windows, accessibilité clavier & focus trap, persistance `theme`/`sourceMode` & export comparables |

---

## 4. Reproduire le benchmark localement

```bat
node --test
node scripts\benchmark.js
```

> **Note sur les concurrents :** Comme documenté dans [COMPETITOR_ANALYSIS.md](../COMPETITOR_ANALYSIS.md), aucun concurrent commercial ou open-source étudié n'a publié de benchmark indépendant reproductible (`inconnu`). Les mesures ci-dessus concernent uniquement le traitement local de notre application.
