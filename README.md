<div align="center">

<img src="docs/assets/banner.svg" alt="Nightshade Ultimate Ascended v2.1.0" width="100%" />

# Vinted Monitor — Nightshade Ultimate Ascended (`v2.1.0`)

**Moniteur local d’annonces Vinted fusionnant le socle SQLite WAL de Nightshade OS V6.1 (Sanctuaire, Workflow, Registre financier, Centre de santé radar) avec la vélocité et le cockpit « Nightshade Vault » — Node.js `>= 22.5` pur (`node:sqlite`), zéro dépendance npm externe.**

[![CI](https://github.com/Tangozozo/vintedlivemonitor/actions/workflows/ci.yml/badge.svg)](https://github.com/Tangozozo/vintedlivemonitor/actions/workflows/ci.yml)
![Node.js >= 22.5](https://img.shields.io/badge/Node.js-%3E%3D%2022.5%20(zero--dep)-339933)
![Tests 35/35](https://img.shields.io/badge/Tests-35%2F35%20passing-brightgreen)
![License MIT](https://img.shields.io/badge/License-MIT-blue)

[Architecture](#architecture--pipeline) · [Performances](#performances-mesurées) · [Documentation](#documentation-complète) · [Démarrage Windows](#démarrage-rapide-windows) · [Limites Vinted](#limites-réelles-des-sources-vinted)

</div>

---

> [!IMPORTANT]
> **Lecture seule stricte & respect des CGU Vinted :** ce logiciel n'effectue **aucun achat, message, offre ou réservation automatique**, et **aucun contournement de CAPTCHA ou blocage**. En l'absence de session (`requireCookies`) ou en cas de réponse `401`/`403`/`429` ou de marqueur anti-bot, `AntiBlockGuard` suspend automatiquement la source concernée.

> [!TIP]
> **Prêt à l'emploi sur Windows :** aucune installation `npm install` requise (Node.js `>= 22.5`). Double-cliquez sur **[START-WINDOWS.bat](START-WINDOWS.bat)** (attente `/health` intégrée avant ouverture du navigateur) ou lancez `node src\server.js` puis ouvrez `http://127.0.0.1:3002`.

---

## Fonctionnalités clés (`v2.1.0`)

| Domaine | Capacités implémentées & vérifiées |
|---|---|
| **Socle SQLite WAL (`node:sqlite`)** | Persistance relationnelle complète (`data/nightshade.db`) : `listings`, `price_history`, `comparables`, `financial_entries`, `reference_items`, `radar_scans`, `query_health`, `radar_incidents` — insertions par lot en transaction unique (`saveListingsBatch`) et sauvegarde atomique `POST /api/backup`. |
| **Multi-profils simultanés** | **Gunpla / Gundam** (grades `MGEX`..`SD`, réf., `P-Bandai`, négations FR), **Monster High** (25+ personnages, `G1`/`G2`/`G3`, NRFB, défauts `\b`), **Lots & Débarras**, **Éditions limitées**, et **Profils personnalisés** (CRUD + Export/Import JSON + synonymes configurables). |
| **Dossier & Workflow complet** | Modale `#detailModal` sur chaque annonce : transitions `new → review → favorite → ignored → purchased → listed → sold`, notes personnelles, prix d'achat/vente et historique complet des prix. |
| **Registre financier & Valorisation** | Calcul de marge explicable (`estimateMargin`), analyse robuste de comparables avec filtrage des valeurs atypiques MAD (`analyzeComparables`), écritures manuelles et automatiques, **Net réel & ROI portefeuille**. |
| **Sanctuaire & Reconnaissance locale** | `LocalVision` (`src/localVision.js`) : similarité textuelle + empreinte visuelle optionnelle, confirmation humaine des modèles de référence (`#sanctuaryModal`). |
| **Centre de santé radar & Session** | Suivi par requête (`query_health`, `radar_incidents`, `radar_scans`) dans `#healthModal` ; chargeur de cookies `cookies.json` / `cookies/cookies*.json` + script manuel [scripts/auth.js](scripts/auth.js) + `POST /api/sources/reload-cookies`. |
| **Pipeline haute vélocité & Notifications** | Index `O(1)` (`itemsByKey`), déduplication persistante (`20 000`), quarantaine `100` rejets repêchables, debounce `/api/ingest` (`500 ms` + flush `close()`), SSE incrémentale, Discord/Telegram/Local non bloquants (`concurrency = 4`). |
| **Nightshade Vault & WCAG 2.2 AA** | Couches 60/30/10, signatures chromatiques par domaine, `tabular-nums`, fallback image CSP-safe, **3 thèmes persistés**, **0 `style=` inline**, focus trap sur les 6 modales, vérifié sur `1440`/`1280`/`820`/`390px`. |

---

## Architecture & Pipeline

```mermaid
flowchart LR
  S["Sources (Vinted + cookies / /api/ingest / Simulateur)"] --> G["AntiBlockGuard (AUTH / 403 / 429 / CAPTCHA)"]
  G --> Q["File asynchrone (index O(1))"]
  Q --> N["Normalisation & Déduplication (20k borné)"]
  N --> C["Classifieurs + Synonymes + Cache Regex (512)"]
  C -->|Rejeté| R["Quarantaine repêchable (100)"]
  C -->|Retenu / Incertain| L["LocalVision & Valorisation"]
  L --> DB["SQLite WAL (saveListingsBatch) + JsonStore debounce"]
  L --> SSE["SSE incrémentale immédiate"]
  L --> NOT["Discord / Telegram / Local (concurrence 4, non bloquant)"]
  Q --> M["MetricsCollector + Santé Radar (query_health / incidents)"]
```

---

## Performances mesurées

Mesures réelles reproductibles sur Windows (`win32`, Node.js `v24.22.0`) via [scripts/benchmark.js](scripts/benchmark.js) et [test/load.test.js](test/load.test.js) avec **SQLite WAL + LocalVision actifs** (`v2.1.0`) :

```mermaid
xychart-beta
  title "Benchmarks v2.1.0 avec SQLite WAL + LocalVision (ms, plus bas = meilleur)"
  x-axis ["100", "1 000", "1 000 (50% dup)", "Webhook 40ms", "Restart 20k"]
  y-axis "Millisecondes (ms)" 0 --> 85
  bar [14.90, 70.64, 25.50, 2.02, 5.49]
```

| Scénario mesuré (`v2.1.0` avec SQLite WAL + LocalVision) | Durée mesurée | Débit / Latence p95 |
|---|---|---|
| **100 annonces** (`scripts/benchmark.js`) | **`14,90 ms`** | `6 711/s` · p95 `12 ms` |
| **1 000 annonces** (`saveListingsBatch` transactionnel) | **`70,64 ms`** | `14 156/s` · p95 `54 ms` |
| **1 000 annonces (50 % doublons)** | **`25,50 ms`** | `39 216/s` · p95 `17 ms` |
| **10 000 annonces** | **`649,33 ms`** | `15 400/s` · p95 `463 ms` |
| **20 annonces + webhook lent 40 ms (affichage)** | **`2,02 ms`** | `9 901/s` · livraison `243,31 ms` |
| **Redémarrage gros historique** (`20k seen` + `600 items`) | **`5,49 ms`** | Démarrage `22,73 ms` |
| **Suite de tests (`node --test`)** | **`1 225,19 ms`** | **`35 / 35` tests verts** (`0` échec) |

<details>
<summary>Reproduire les benchmarks et les tests localement</summary>

```bat
node --test
node scripts\benchmark.js
```

</details>

---

## Documentation complète

| Guide | Contenu détaillé |
|---|---|
| **[Architecture](docs/ARCHITECTURE.md)** | Diagrammes Mermaid, inventaire des 12 modules `src/*.js` (dont `database.js` et `localVision.js`) |
| **[Référence API](docs/API_REFERENCE.md)** | Les 35 routes HTTP & SSE (dont Dossier, Workflow, Comparables, Finance, Sanctuaire, Santé, Backup, Reload cookies) |
| **[Scoring & Données](docs/SCORING_AND_DATA_MODEL.md)** | Modèle relationnel SQLite WAL, barèmes Gunpla/MH/Lots/Limités/Custom, `estimateMargin` & `analyzeComparables` |
| **[Sécurité & CGU](docs/SECURITY_AND_COMPLIANCE.md)** | Modèle de menace local, `redactSecrets`, `AntiBlockGuard`, `requireCookies`, hygiène `cookies/` |
| **[Design System](docs/DESIGN_SYSTEM.md)** | Direction artistique « Nightshade Vault », tokens 60/30/10, 6 modales WCAG 2.2 AA & 4 viewports |
| **[Benchmarks & Qualité](docs/BENCHMARKS_AND_QUALITY.md)** | Mesures comparatives `v1.3.3` vs `v2.1.0`, couverture des `35/35` tests sur 6 suites |
| **[Opérations Windows](docs/OPERATIONS_WINDOWS.md)** | Lancement Windows (`Node >= 22.5`), contournement `npm.ps1`, sauvegarde SQLite & JSON, migration V6, session `scripts/auth.js` |
| **[Roadmap](ROADMAP.md)** | Tableau de bord exécutif : **Phases 0–40 (`41 / 41` validées)** et matrice de traçabilité complète |
| **[Veille concurrentielle](docs/COMPETITOR_ANALYSIS.md)** | 8 références publiques datées (`2026-12-29`) & matrice comparative 13 critères |
| **[Changelog](CHANGELOG.md)** | Journal des versions (`v1.0.0` → `v2.1.0`) |

---

## Démarrage rapide (Windows)

1. Prérequis : **Node.js `>= 22.5`** (`node --version`, requis pour `node:sqlite`).
2. Optionnel : copier `config.example.json` vers `config.json` (exclu de Git via `.gitignore`).
3. Double-cliquer sur **[START-WINDOWS.bat](START-WINDOWS.bat)** ou exécuter `node src\server.js`, puis ouvrir <http://127.0.0.1:3002>.

<details>
<summary>Toutes les commandes utiles (Tests, Benchmarks, Diagnostic, Sauvegarde, Session, Ingestion)</summary>

```bat
node --test                    :: Exécuter les 35 tests automatisés
node scripts\benchmark.js      :: Exécuter les 7 scénarios de benchmark reproductibles
node scripts\diagnostic.js     :: Diagnostic local (Node >= 22.5, data/, port 3002, config, cookies)
node scripts\backup.js backup  :: Sauvegarder data/ et config.json dans backups/ (rotation 10 max)
node scripts\backup.js restore :: Restaurer la dernière sauvegarde
node scripts\migrate-v6.js     :: Importer une ancienne base nightshade-v6.db (lecture seule + SHA-256)
node scripts\auth.js           :: Connexion manuelle optionnelle Vinted (Playwright si installé)
node scripts\ingest-example.js :: Exemple d'ingestion locale autorisée vers POST /api/ingest
```

</details>

---

## Limites réelles des sources Vinted

1. **Absence d’API publique officielle Vinted** : `VintedCatalogSource` interroge le catalogue web en lecture seule et exige une session (`cookies.json` ou `cookies/cookies*.json`) avant tout appel réseau (`requireCookies`).
2. **Restrictions et anti-bot** : sur HTTP `401`, `403`, `429` ou page anti-bot (`Cloudflare`, `DataDome`, `CAPTCHA`), **`AntiBlockGuard` suspend immédiatement la source** sans aucun contournement.
3. **Couverture non exhaustive** : en raison des délais respectueux (plancher 30 s, 90–180 s par défaut, pause nocturne 1h–8h), aucune couverture temps réel à 100 % n’est promise.
4. **Alternative locale (`POST /api/ingest`)** : permet d’alimenter le pipeline avec des alertes ou flux autorisés sans dépendre du polling Vinted. Un exemple prêt à l’emploi est fourni dans [scripts/ingest-example.js](scripts/ingest-example.js).

---

<div align="center">

Sous licence [MIT](LICENSE) · Voir [CONTRIBUTING.md](CONTRIBUTING.md)

</div>
