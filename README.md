# Vinted Monitor — Nightshade Edition (`v1.1.0`)

![Node.js >= 20](https://img.shields.io/badge/Node.js-%3E%3D%2020%20(zero--dep)-339933)
![Tests 16/16](https://img.shields.io/badge/Tests-16%2F16%20passing-brightgreen)
![Read-Only](https://img.shields.io/badge/Vinted-Read--Only%20%7C%20No%20Bypass-ff2d99)
![Windows Ready](https://img.shields.io/badge/Windows-START--WINDOWS.bat-0078D6)

Moniteur local d’annonces Vinted, consolidé en **Node.js >= 20 pur (zéro dépendance npm externe)**, **strictement en lecture seule** vis-à-vis de Vinted.

---

## Architecture & Pipeline (Vue rapide)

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

## Performances mesurées (`v1.1.0`, données simulées)

Benchmark local sur **500 annonces simulées + 10 requêtes HTTP `/api/state`** (Windows, Node `v24.22.0`) :

```mermaid
xychart-beta
  title "Benchmarks mesurés : v1.0.0 vs v1.1.0 (ms)"
  x-axis ["Lot 500 (ms)", "Médiane globale", "p95 globale", "UI HTTP médiane"]
  y-axis "Millisecondes (ms)" 0 --> 32
  bar [26.31, 15, 25, 4.09]
  bar [27.12, 16, 26, 4.73]
```

- **Tests automatisés (`node --test`)** : **16 / 16 passés** en **299,31 ms**
- **Classement p95** : `0,05 ms` · **Notification p95** : `0,01 ms` · **Taux de livraison** : `100 %` · **Heap** : `13,35 Mo`

---

## Documentation Technique Complète

| Document | Contenu |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Diagrammes Mermaid (architecture, séquence 6 étapes, états profil), inventaire des modules |
| [docs/API_REFERENCE.md](docs/API_REFERENCE.md) | Référence des 22 routes HTTP & SSE, en-têtes CSRF/CSP, exemples JSON |
| [docs/SCORING_AND_DATA_MODEL.md](docs/SCORING_AND_DATA_MODEL.md) | Diagramme ER, barèmes exacts Gunpla/MH/Lots/Limités/Custom, formules `estimateMargin` |
| [docs/SECURITY_AND_COMPLIANCE.md](docs/SECURITY_AND_COMPLIANCE.md) | Modèle de menace local, regex `redactSecrets`, `AntiBlockGuard`, respect CGU |
| [docs/BENCHMARKS_AND_QUALITY.md](docs/BENCHMARKS_AND_QUALITY.md) | Graphiques `xychart-beta` avant/après, détail des 16 tests, benchmark reproductible |
| [docs/OPERATIONS_WINDOWS.md](docs/OPERATIONS_WINDOWS.md) | Démarrage Windows, contournement `npm.ps1`, sauvegarde/restauration, dépannage |
| [ROADMAP.md](ROADMAP.md) | Roadmap maître (Phases 0–14 terminées, Phase 15 `v1.2.0` planifiée) |
| [COMPETITOR_ANALYSIS.md](COMPETITOR_ANALYSIS.md) | Veille concurrentielle sourcée (8 références, matrice 13 critères) |
| [FEATURE_BACKLOG.md](FEATURE_BACKLOG.md) | Backlog priorisé Gunpla & Monster High |
| [QUALITY_REPORT.md](QUALITY_REPORT.md) | Rapport d’auto-audit et historique des mesures |
| [CHANGELOG.md](CHANGELOG.md) | Journal des versions |

---

## Fonctionnalités principales

- **Multi-profils simultanés** (`Gunpla / Gundam`, `Monster High`, `Lots & Débarras`, `Éditions limitées` + profils personnalisés) avec démarrage, pause, arrêt, scan manuel, **aperçu avant activation** et **export/import JSON**.
- **Filtres complets** : mots-clés inclus/exclus, **vendeurs bloqués**, marques, tailles, états, pays, prix min/max (**option incluant frais acheteur Vinted**), score minimum.
- **Pipeline asynchrone & déduplication persistante** : **historique complet des prix**, alertes de baisse de prix, **rejets repêchables**, favoris persistants, reprise automatique après redémarrage.
- **Score explicable & valorisation prudente** : détail point par point (`breakdown`), niveau de confiance, statut `uncertain`, retour `Pertinent / Non pertinent`, marge calculée uniquement si une référence fiable existe.
- **Notifications** : locales (SSE + navigateur), **Discord** webhook et **Telegram** Bot API facultatifs, avec **mode prioritaire vs digest regroupé**.
- **Interface Nightshade configurable** : 3 thèmes (`Nightshade Y2K`, `Crypte Minimal`, `Contraste Élevé`), responsive PC/mobile, accessible au clavier.

---

## Installation & Lancement rapide (Windows)

1. Prérequis : **Node.js 20+** (`node --version`). Aucun `npm install` requis.
2. Optionnel : copier `config.example.json` vers `config.json` (ne jamais commiter `config.json` ni `cookies.json`).
3. Double-cliquer sur **[START-WINDOWS.bat](START-WINDOWS.bat)** ou exécuter :
   ```bat
   node src\server.js
   ```
4. Ouvrir <http://127.0.0.1:3002>.

```bat
node --test                 :: Exécuter les 16 tests automatisés
node scripts\diagnostic.js  :: Diagnostic local (Node, droits data/, port 3002, config)
node scripts\backup.js backup   :: Sauvegarder data/ et config.json dans backups/
node scripts\backup.js restore  :: Restaurer la dernière sauvegarde
```

---

## Limites réelles des sources Vinted

1. **Absence d’API publique officielle Vinted** : `VintedCatalogSource` interroge le catalogue web en lecture seule.
2. **Restrictions et anti-bot** : sur HTTP `401`, `403`, `429` ou page anti-bot (`Cloudflare`, `DataDome`, `CAPTCHA`), **`AntiBlockGuard` suspend immédiatement la source** sans aucun contournement.
3. **Couverture non exhaustive** : en raison des délais respectueux (plancher 30 s, 90–180 s par défaut, pause nocturne 1h–8h), aucune couverture temps réel à 100 % n’est promise.
4. **Alternative locale (`POST /api/ingest`)** : permet d’alimenter le pipeline avec des alertes ou flux autorisés sans dépendre du polling Vinted.
