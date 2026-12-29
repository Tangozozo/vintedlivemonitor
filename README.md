<div align="center">

<img src="docs/assets/banner.svg" alt="Vinted Monitor — Nightshade Vault" width="100%" />

# Vinted Monitor — Nightshade Vault (`v1.3.3`)

**Moniteur local d’annonces Vinted, rapide, fiable et autonome en suivi de qualité — Node.js `>= 20` pur, zéro dépendance npm externe.**

[![CI](https://github.com/Tangozozo/vintedlivemonitor/actions/workflows/ci.yml/badge.svg)](https://github.com/Tangozozo/vintedlivemonitor/actions/workflows/ci.yml)
![Node.js >= 20](https://img.shields.io/badge/Node.js-%3E%3D%2020%20(zero--dep)-339933)
![Tests 30/30](https://img.shields.io/badge/Tests-30%2F30%20passing-brightgreen)
![Roadmap 33/33](https://img.shields.io/badge/Roadmap-33%2F33%20valid%C3%A9es-ff2d99)
![Throughput](https://img.shields.io/badge/Throughput-26%2C5k%2Fs%20(10k%20sim)-38d9ff)
![Burst I/O](https://img.shields.io/badge/Burst%20I%2FO--99%25%20(debounce)-f5b942)
![Read-Only](https://img.shields.io/badge/Vinted-Read--Only%20%7C%20No%20Bypass-ff2d99)
![License MIT](https://img.shields.io/badge/License-MIT-blue)

[Architecture](#-architecture--pipeline) · [Performances](#-performances-mesurées) · [Documentation](#-documentation-complète) · [Démarrage Windows](#-démarrage-rapide-windows) · [Limites Vinted](#-limites-réelles-des-sources-vinted)

</div>

---

> [!IMPORTANT]
> **Lecture seule stricte & respect des CGU Vinted :** ce logiciel n'effectue **aucun achat, message, offre ou réservation automatique**, et **aucun contournement de CAPTCHA ou blocage**. En cas de réponse `401`/`403`/`429` ou de marqueur anti-bot, `AntiBlockGuard` suspend automatiquement la source concernée.

> [!TIP]
> **Prêt à l'emploi sur Windows :** aucune installation `npm install` requise. Double-cliquez sur **[START-WINDOWS.bat](START-WINDOWS.bat)** (attente `/health` intégrée avant ouverture du navigateur) ou lancez `node src\server.js` puis ouvrez `http://127.0.0.1:3002`.

---

## ✨ Fonctionnalités clés (`v1.3.3`)

| Domaine | Capacités implémentées & vérifiées |
|---|---|
| **Multi-profils simultanés** | **Gunpla / Gundam** (grades `MGEX`..`SD`, réf., `P-Bandai`, scellé vs monté/peint/custom avec négations FR), **Monster High** (25+ personnages, `G1`/`G2`/`G3`, collections, NRFB, défauts avec frontières `\b`), **Lots & Débarras**, **Éditions limitées**, et **Profils personnalisés** (CRUD + Export/Import JSON). |
| **Filtrage fin, Synonymes & Aperçu** | Mots-clés inclus/exclus, **synonymes configurables par profil** (`mh → monster high`, `rx78 → rx-78`, `verka → ver.ka`), **vendeurs bloqués**, marques, tailles, états, pays, prix min/max (option incluant frais acheteur), **aperçu à blanc** (`previewProfile`) sur les annonces récentes en mémoire + jeu simulé. |
| **Pipeline haute vélocité & Résilience** | File asynchrone découplée, index `O(1)` (`itemsByKey`), déduplication persistante (`profileId:itemId`, bornée à `20 000`), **historique complet des prix**, **quarantaine des 100 derniers rejets repêchables**, **debounce de persistance `/api/ingest`** (`500 ms` + flush `close()`), reprise automatique après redémarrage. |
| **Score explicable & Valorisation** | Détail point par point (`<details>`), niveau de confiance, statut `uncertain` si infos insuffisantes, retour **👍 Pertinent / ⚑ Non pertinent**, **export comparables JSON** depuis favoris/retours pertinents (`GET /api/comparables/export`), marge calculée uniquement si référence fiable. |
| **Notifications non bloquantes** | Locales (SSE incrémentale + navigateur), **Discord** webhook et **Telegram** Bot API (troncature `<= 1020` car., timeouts `15 s`), concurrence bornée (`4`), file bornée (`500`), **mode prioritaire vs digest regroupé** et rédaction stricte des secrets (`redactSecrets`). |
| **Nightshade Vault & WCAG 2.2 AA** | Direction artistique **Nightshade Vault** (couches 60/30/10, signatures chromatiques par domaine, `tabular-nums`, fallback image CSP-safe), **3 thèmes persistés** (`Nightshade Y2K`, `Crypte Minimal`, `Contraste Élevé`), **0 `style=` inline**, focus trap modales, navigation clavier complète, vérifié sur `1440`/`1280`/`820`/`390px`. |

---

## 🧭 Architecture & Pipeline

```mermaid
flowchart LR
  S["Sources (Vinted / /api/ingest / Simulateur)"] --> G["AntiBlockGuard (401/403/429/CAPTCHA)"]
  G --> Q["File asynchrone (index O(1))"]
  Q --> N["Normalisation & Déduplication (20k borné)"]
  N --> C["Classifieurs + Synonymes + Cache Regex (512)"]
  C -->|Rejeté| R["Quarantaine repêchable (100)"]
  C -->|Retenu / Incertain| V["Score explicable & Valorisation"]
  V --> SSE["SSE incrémentale immédiate"]
  V --> ST["JsonStore compact (0o600 + debounce 500ms)"]
  V --> NOT["Discord / Telegram / Local (concurrence 4, non bloquant)"]
  Q --> M["MetricsCollector (p50/p95/p99) & Auto-Audit"]
```

---

## ⚡ Performances mesurées

Mesures réelles reproductibles sur Windows (`win32`, Node.js `v24.22.0`) via [scripts/benchmark.js](scripts/benchmark.js) et [test/load.test.js](test/load.test.js) :

```mermaid
xychart-beta
  title "Gain mesuré Série VII (ms, plus bas = meilleur)"
  x-axis ["1 000 annonces", "1 000 (50% doublons)", "10 000 annonces", "20 annonces + webhook 40ms (affichage)"]
  y-axis "Millisecondes (ms)" 0 --> 950
  bar [72.20, 28.12, 621.64, 941.42]
  bar [46.35, 18.01, 377.04, 1.21]
```

| Scénario mesuré | Avant | Après (`v1.2.0` / `v1.3.3`) | Gain réel |
|---|---|---|---|
| **1 000 annonces** (`scripts/benchmark.js`) | `72,20 ms` (p95 `69 ms`) | **`46,35 ms`** (p95 `44 ms`, `21 575/s`) | **`-35,8 %`** |
| **1 000 annonces (50 % doublons)** | `28,12 ms` | **`18,01 ms`** (`55 525/s`) | **`-36,0 %`** |
| **10 000 annonces** (cache regex borné) | `621,64 ms` | **`377,04 ms`** (`26 522/s`) | **`-39,3 %`** |
| **20 annonces + webhook lent 40 ms (affichage)** | `941,42 ms` (p95 `895 ms`) | **`1,21 ms`** (p95 `1 ms`) | **`-99,9 %` (`778×`)** |
| **100 appels `POST /api/ingest` en rafale** (Phase 27) | `100` écritures disque | **`1` écriture disque** en `156,46 ms` | **`-99 %` I/O disque** |
| **Redémarrage gros historique** (`20k seen` + `600 items`) | — | **`12,89 ms`** | Démarrage instantané |
| **Suite de tests (`node --test`)** | `16 / 16` | **`30 / 30` verts** en `933,04 ms` | `0` échec, `0` skipped |

<details>
<summary>Reproduire les benchmarks et les tests localement</summary>

```bat
node --test
node scripts\benchmark.js
```

</details>

---

## 📚 Documentation complète

| Guide | Contenu détaillé |
|---|---|
| **[Architecture](docs/ARCHITECTURE.md)** | Diagrammes Mermaid (architecture, séquence 6 étapes, états profil), inventaire des 10 modules `src/*.js` |
| **[Référence API](docs/API_REFERENCE.md)** | Les 23 routes HTTP & SSE, en-têtes CSRF/CSP, exemples JSON (`/api/ingest`, `preview`, `/api/comparables/export`) |
| **[Scoring & Données](docs/SCORING_AND_DATA_MODEL.md)** | Diagramme `erDiagram`, barèmes Gunpla/MH/Lots/Limités/Custom, formules `estimateMargin` |
| **[Sécurité & CGU](docs/SECURITY_AND_COMPLIANCE.md)** | Modèle de menace local, regex `redactSecrets`, `AntiBlockGuard`, respect CGU |
| **[Design System](DESIGN_SYSTEM.md)** · **[Audit Visuel](DESIGN_AUDIT.md)** | Direction artistique « Nightshade Vault », tokens 60/30/10 & audit multi-viewports (`1440`/`1280`/`820`/`390px`) |
| **[Audit Perf](PERFORMANCE_AUDIT.md)** · **[Benchmarks](BENCHMARKS.md)** · **[Détail Métriques](docs/BENCHMARKS_AND_QUALITY.md)** | Audit complet d'optimisation, gains chiffrés par phase et suite de charge reproductible |
| **[Opérations Windows](docs/OPERATIONS_WINDOWS.md)** | Lancement Windows, contournement `npm.ps1`, sauvegarde avec rotation (`--keep 10`), dépannage |
| **[Roadmap](ROADMAP.md)** | Tableau de bord exécutif : **Phases 0–32 (`33 / 33` validées)** et matrice de traçabilité complète |
| **[Veille concurrentielle](COMPETITOR_ANALYSIS.md)** | 8 références publiques datées (`2026-12-29`) & matrice comparative 13 critères |
| **[Backlog d'innovation](FEATURE_BACKLOG.md)** | 11 idées évaluées pour Gunpla & Monster High (`P0`/`P1`/`P2`) |
| **[Rapport qualité](QUALITY_REPORT.md)** · **[Changelog](CHANGELOG.md)** | Historique des audits mesurés et journal des versions (`v1.0.0` → `v1.3.3`) |

---

## 🚀 Démarrage rapide (Windows)

1. Prérequis : **Node.js `>= 20`** (`node --version`).
2. Optionnel : copier `config.example.json` vers `config.json` (exclu de Git via `.gitignore`).
3. Double-cliquer sur **[START-WINDOWS.bat](START-WINDOWS.bat)** ou exécuter `node src\server.js`, puis ouvrir <http://127.0.0.1:3002>.

<details>
<summary>Toutes les commandes utiles (Tests, Benchmarks, Diagnostic, Sauvegarde, Ingestion)</summary>

```bat
node --test                    :: Exécuter les 30 tests automatisés
node scripts\benchmark.js      :: Exécuter les 7 scénarios de benchmark reproductibles
node scripts\diagnostic.js     :: Diagnostic local (Node, droits data/, port 3002, config)
node scripts\backup.js backup  :: Sauvegarder data/ et config.json dans backups/ (rotation 10 max)
node scripts\backup.js restore :: Restaurer la dernière sauvegarde
node scripts\ingest-example.js :: Exemple d'ingestion locale autorisée vers POST /api/ingest
```

</details>

---

## ⚠️ Limites réelles des sources Vinted

1. **Absence d’API publique officielle Vinted** : `VintedCatalogSource` interroge le catalogue web en lecture seule.
2. **Restrictions et anti-bot** : sur HTTP `401`, `403`, `429` ou page anti-bot (`Cloudflare`, `DataDome`, `CAPTCHA`), **`AntiBlockGuard` suspend immédiatement la source** sans aucun contournement.
3. **Couverture non exhaustive** : en raison des délais respectueux (plancher 30 s, 90–180 s par défaut, pause nocturne 1h–8h), aucune couverture temps réel à 100 % n’est promise.
4. **Alternative locale (`POST /api/ingest`)** : permet d’alimenter le pipeline avec des alertes ou flux autorisés sans dépendre du polling Vinted. Un exemple prêt à l’emploi est fourni dans [scripts/ingest-example.js](scripts/ingest-example.js).

---

<div align="center">

Sous licence [MIT](LICENSE) · Voir [CONTRIBUTING.md](CONTRIBUTING.md)

</div>
