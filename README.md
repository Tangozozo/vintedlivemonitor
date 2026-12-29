<div align="center">

<img src="docs/assets/banner.svg" alt="Vinted Monitor — Nightshade Edition" width="100%" />

# Vinted Monitor — Nightshade Vault (`v1.3.2`)

**Moniteur local d’annonces Vinted, rapide, fiable et autonome en suivi de qualité — Node.js `>= 20` pur, zéro dépendance npm externe.**

[![CI](https://github.com/Tangozozo/vintedlivemonitor/actions/workflows/ci.yml/badge.svg)](https://github.com/Tangozozo/vintedlivemonitor/actions/workflows/ci.yml)
![Node.js >= 20](https://img.shields.io/badge/Node.js-%3E%3D%2020%20(zero--dep)-339933)
![Tests 29/29](https://img.shields.io/badge/Tests-29%2F29%20passing-brightgreen)
![Throughput](https://img.shields.io/badge/Throughput-26%2C5k%2Fs%20(10k%20sim)-ff2d99)
![Latency p95](https://img.shields.io/badge/Latency%20p95-26%20ms%20(500%20sim)-ff2d99)
![Read-Only](https://img.shields.io/badge/Vinted-Read--Only%20%7C%20No%20Bypass-ff2d99)
![License MIT](https://img.shields.io/badge/License-MIT-blue)

[Architecture](#-architecture--pipeline) · [Performances](#-performances-mesurées) · [Documentation](#-documentation-complète) · [Démarrage Windows](#-démarrage-rapide-windows) · [Limites Vinted](#-limites-réelles-des-sources-vinted)

</div>

---

> [!IMPORTANT]
> **Lecture seule stricte & respect des CGU Vinted :** ce logiciel n'effectue **aucun achat, message, offre ou réservation automatique**, et **aucun contournement de CAPTCHA ou blocage**. En cas de réponse `401`/`403`/`429` ou de marqueur anti-bot, `AntiBlockGuard` suspend automatiquement la source concernée.

> [!TIP]
> **Prêt à l'emploi sur Windows :** aucune installation `npm install` requise. Double-cliquez sur **[START-WINDOWS.bat](START-WINDOWS.bat)** ou lancez `node src\server.js` puis ouvrez `http://127.0.0.1:3002`.

---

## ✨ Fonctionnalités clés

| Domaine | Capacités implémentées (`v1.1.0`) |
|---|---|
| **Multi-profils simultanés** | **Gunpla / Gundam** (grades `MGEX`..`SD`, réf., `P-Bandai`, scellé vs monté/peint/custom), **Monster High** (25+ personnages, `G1`/`G2`/`G3`, collections, NRFB, défauts), **Lots & Débarras**, **Éditions limitées**, et **Profils personnalisés** (CRUD + Export/Import JSON). |
| **Filtrage fin & Aperçu** | Mots-clés inclus/exclus, **vendeurs bloqués**, marques, tailles, états, pays, prix min/max (**option incluant frais acheteur Vinted**), **aperçu à blanc avant activation** (`previewProfile`). |
| **Pipeline & Résilience** | File asynchrone 6 étapes, déduplication persistante (`profileId:itemId`), **historique complet des prix** + alertes baisse de prix, **quarantaine des 100 derniers rejets repêchables**, favoris persistants, reprise automatique après redémarrage. |
| **Score explicable & Valorisation** | Détail point par point (`breakdown[]`), niveau de confiance, statut `uncertain` si infos insuffisantes, retour **👍 Pertinent / ⚑ Non pertinent**, calcul de marge uniquement si une référence fiable existe. |
| **Notifications** | Locales (SSE + navigateur), **Discord** webhook et **Telegram** Bot API facultatifs, avec **mode prioritaire vs digest regroupé** et rédaction stricte des secrets (`redactSecrets`). |
| **Auto-Audit & UI Nightshade** | Latences médiane/p95 par étape, taux de livraison, taux de précision, mémoire RSS/Heap, comparaison entre audits, **3 thèmes configurables** (`Nightshade Y2K`, `Crypte Minimal`, `Contraste Élevé`), accessible au clavier. |

---

## 🧭 Architecture & Pipeline

```mermaid
flowchart LR
  S["Sources (Vinted / /api/ingest / Simulateur)"] --> G["AntiBlockGuard (401/403/429/CAPTCHA)"]
  G --> Q["File asynchrone"]
  Q --> N["Normalisation & Déduplication"]
  N --> C["Classifieurs (Gunpla / MH / Lots / Limités / Custom)"]
  C -->|Rejeté| R["Quarantaine repêchable"]
  C -->|Retenu / Incertain| V["Score explicable & Valorisation"]
  V --> ST["JsonStore atomique (0o600)"]
  V --> NOT["Local SSE / Discord / Telegram (Prioritaire ou Digest)"]
  Q --> M["MetricsCollector & Auto-Audit"]
```

---

## ⚡ Performances mesurées

Mesures réelles sur **500 annonces simulées + 10 requêtes HTTP `GET /api/state`** (Windows, Node.js `v24.22.0`) :

```mermaid
xychart-beta
  title "Benchmarks mesurés : v1.0.0 vs v1.1.0 (ms, plus bas = meilleur)"
  x-axis ["Lot 500 (ms)", "Médiane globale", "p95 globale", "File p95", "UI HTTP médiane"]
  y-axis "Millisecondes (ms)" 0 --> 32
  bar [26.31, 15, 25, 24, 4.09]
  bar [27.12, 16, 26, 26, 4.73]
```

- **Tests automatisés (`node --test`)** : **16 / 16 passés** en **273,53 ms** (couverture complète sur données simulées).
- **Latences détaillées `v1.1.0`** : Classement p95 **`0,05 ms`** · Notification p95 **`0,01 ms`** · Livraison **`100 %`** · Heap **`13,35 Mo`**.

<details>
<summary>Reproduire le benchmark localement (commande Node.js)</summary>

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

</details>

---

## 📚 Documentation complète

| Guide | Contenu détaillé |
|---|---|
| **[Architecture](docs/ARCHITECTURE.md)** | Diagrammes Mermaid (architecture, séquence 6 étapes, états profil), inventaire des 10 modules `src/*.js` |
| **[Référence API](docs/API_REFERENCE.md)** | Les 22 routes HTTP & SSE, en-têtes CSRF/CSP, exemples JSON (`/api/ingest`, `preview`) |
| **[Scoring & Données](docs/SCORING_AND_DATA_MODEL.md)** | Diagramme `erDiagram`, barèmes Gunpla/MH/Lots/Limités/Custom, formules `estimateMargin` |
| **[Sécurité & CGU](docs/SECURITY_AND_COMPLIANCE.md)** | Modèle de menace local, regex `redactSecrets`, `AntiBlockGuard`, respect CGU |
| **[Design System](DESIGN_SYSTEM.md)** · **[Audit Visuel](DESIGN_AUDIT.md)** | Direction artistique « Nightshade Vault », tokens 60/30/10 & audit multi-viewports |
| **[Benchmarks & Audit Perf](PERFORMANCE_AUDIT.md)** | Audit complet d'optimisation (`v1.2.0`), gains chiffrés & [BENCHMARKS.md](BENCHMARKS.md) |
| **[Opérations Windows](docs/OPERATIONS_WINDOWS.md)** | Lancement Windows, contournement `npm.ps1`, sauvegarde/restauration, dépannage |
| **[Roadmap](ROADMAP.md)** | Tableau de bord exécutif, Phases 0–14 terminées, Phase 15 (`v1.2.0`) planifiée |
| **[Veille concurrentielle](COMPETITOR_ANALYSIS.md)** | 8 références publiques datées (`2026-12-29`) & matrice comparative 13 critères |
| **[Backlog d'innovation](FEATURE_BACKLOG.md)** | 11 idées évaluées pour Gunpla & Monster High (`P0`/`P1`/`P2`) |
| **[Rapport qualité](QUALITY_REPORT.md)** · **[Changelog](CHANGELOG.md)** | Historique des audits mesurés et journal des versions |

---

## 🚀 Démarrage rapide (Windows)

1. Prérequis : **Node.js `>= 20`** (`node --version`).
2. Optionnel : copier `config.example.json` vers `config.json` (exclu de Git via `.gitignore`).
3. Double-cliquer sur **[START-WINDOWS.bat](START-WINDOWS.bat)** ou exécuter `node src\server.js`, puis ouvrir <http://127.0.0.1:3002>.

<details>
<summary>Toutes les commandes utiles (Tests, Diagnostic, Sauvegarde)</summary>

```bat
node --test                 :: Exécuter les 16 tests automatisés
node scripts\diagnostic.js  :: Diagnostic local (Node, droits data/, port 3002, config)
node scripts\backup.js backup   :: Sauvegarder data/ et config.json dans backups/
node scripts\backup.js restore  :: Restaurer la dernière sauvegarde
```

</details>

---

## ⚠️ Limites réelles des sources Vinted

1. **Absence d’API publique officielle Vinted** : `VintedCatalogSource` interroge le catalogue web en lecture seule.
2. **Restrictions et anti-bot** : sur HTTP `401`, `403`, `429` ou page anti-bot (`Cloudflare`, `DataDome`, `CAPTCHA`), **`AntiBlockGuard` suspend immédiatement la source** sans aucun contournement.
3. **Couverture non exhaustive** : en raison des délais respectueux (plancher 30 s, 90–180 s par défaut, pause nocturne 1h–8h), aucune couverture temps réel à 100 % n’est promise.
4. **Alternative locale (`POST /api/ingest`)** : permet d’alimenter le pipeline avec des alertes ou flux autorisés sans dépendre du polling Vinted. Un exemple prêt à l’emploi est fourni dans [scripts/ingest-example.js](scripts/ingest-example.js) (`node scripts\ingest-example.js`).

---

<div align="center">

Sous licence [MIT](LICENSE) · Voir [CONTRIBUTING.md](CONTRIBUTING.md)

</div>
