# CHANGELOG

## [2.1.0 — Série X] — 2026-12-29
### Stabilisation CI, Performance SQLite, UX Modales & Migration V6 (Phases 34 à 40)
- **Phase 34 (CI & Vitrine GitHub)** : matrice CI Node `[22, 24]` avec `--experimental-sqlite` sur Node 22 ; espacement `docs/assets/banner.svg` et labels `xychart-beta` corrigés.
- **Phase 35 (Performance SQLite & `LocalVision`)** : cache mémoire `refCache` + fast-path synchrone `inspectSyncFallback()` + statements SQLite pré-compilés (`10 000` annonces `918,01 ms → 649,33 ms`, p95 affichage `463 ms`, `1 000` annonces `97,46 ms → 70,64 ms`).
- **Phase 36 (Cohérence & API)** : resynchronisation SQLite ↔ Mémoire dans `MonitorManager.init()` et statuts HTTP `400`/`404` métier.
- **Phase 37 (Responsive & QA Modales)** : empilement 1 colonne sur `#detailModal` à `<= 720px`, `.modal-head` mobile, backfill à la volée dans `getListingDetail()` et `rescueRejected()`.
- **Phase 38 (UX Dossier, Sanctuaire & Cookies)** : timeline `d.events` dans `#detailModal`, `DELETE /api/references/:id` + bouton dans `#sanctuaryModal`, compteur `cookiesLoaded` + bouton **Recharger cookies**.
- **Phase 39 (Windows & Migration V6)** : contrôle strict `Node >= 22.5` dans `scripts/diagnostic.js` et `START-WINDOWS.bat`, script `scripts/migrate-v6.js` (lecture seule + SHA-256 + reçu JSON).
- **Phase 40 (Validation finale)** : `35/35` tests verts (`node --test`), diagnostic propre et vérification GitHub en direct.

## [2.0.0 — Nightshade Ultimate Ascended] — 2026-12-29
### Fusion Nightshade OS V6.1 + Nightshade Vault v1.3.3
- **Socle SQLite WAL (`src/database.js`)** : stockage relationnel (`listings`, `price_history`, `comparables`, `financial_entries`, `reference_items`, `radar_scans`, `query_health`, `radar_incidents`) avec `saveListingsBatch()` en transaction unique et sauvegarde atomique `POST /api/backup`.
- **Reconnaissance locale & Sanctuaire (`src/localVision.js`)** : similarité textuelle + empreinte visuelle optionnelle (sans dépendance npm imposée) et confirmation humaine des modèles de référence.
- **Dossier d'annonce, Workflow & Registre financier (`src/valuation.js`, `src/server.js`)** : transitions `new → review → favorite → purchased → listed → sold`, dépenses/recettes réelles, ROI portefeuille et analyse robuste de comparables (`analyzeComparables` avec filtrage MAD).
- **Centre de santé radar** : suivi de latence/succès par requête et détection automatique des incidents.
- **Interface Nightshade Vault intacte** (`public/index.html`, `public/styles.css`, `public/app.js`) : 3 modales (`#detailModal`, `#sanctuaryModal`, `#healthModal`), zéro `style=` inline (CSP strict), 3 thèmes, focus trap WCAG 2.2 AA.

## [1.3.3 — Phase 27] — 2026-12-29
### Debounce de persistance sur `/api/ingest`
- **Phase 27 (`33/33` phases validées)** :
  - Ajout de `schedulePersist(delayMs = 500)` et `flushPersist()` avec sérialisation des écritures dans `src/pipeline.js`, appelés par `ingestLocal()`.
  - Flush garanti à l'arrêt dans `close()` (`src/server.js`) et nettoyage du timer dans `stopAll()`.
  - Test de rafale ajouté dans `test/load.test.js` : `100` appels `POST /api/ingest` consécutifs déclenchent `1` écriture disque en `156,49 ms` (`-99 %` d'I/O) sans aucune perte de données après redémarrage (`30/30` tests verts).

## [1.3.2 — Phase 22] — 2026-12-29
### Intelligence Métier & Écosystème
- **Phase 22 (`AUD-19`)** :
  - Dictionnaire `synonyms` configurable par profil dans `src/profiles.js` et appliqué dans `src/classifier.js` (`mh → monster high`, `dracu → draculaura`, `rx78 → rx-78`, `verka → ver.ka`, `skul → skullector`).
  - Endpoint `GET /api/comparables/export` (`src/server.js`) générant un fichier JSON de comparables vérifiés depuis les favoris et retours pertinents.
  - Script exemple documenté `scripts/ingest-example.js` pour pousser des alertes autorisées vers `POST /api/ingest`.
  - Tests automatisés ajoutés (`29/29` tests verts).

## [1.3.1 — Phase 21] — 2026-12-29
### Fluidité SSE, Persistance UI & Aperçu réaliste
- **Phase 21 (`AUD-16`, `AUD-17`, `AUD-18`)** :
  - Persistance de `theme` et `sourceMode` dans `data/ui-prefs.json` après redémarrage (`src/server.js`).
  - `MonitorManager.previewProfile()` évalue désormais les annonces récentes en mémoire (`items` + `rejectedItems`) avant de compléter avec `SAMPLE_ITEMS` (`src/pipeline.js`).
  - Protection anti-re-render destructif sur événements SSE `state`/`item` lorsqu'une modale ou un champ de saisie a le focus (`isUserBusy()` + `pendingRender` dans `public/app.js`).
  - 2 nouveaux tests automatisés (`28/28` tests verts).

## [1.3.0] — 2026-12-29
### Refonte Visuelle Haut de Gamme « Nightshade Vault » (Série VIII — Phases 28 à 32)
- **Design System & Audit** ([docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md), audit visuel `DESIGN_AUDIT.md` archivé) : couches tonales 60/30/10, typographie sans-serif + `tabular-nums`, signatures chromatiques par domaine (Gunpla `#38d9ff`, Monster High `#ff3b9a`, Lots `#f5b942`, Limités `#c084fc`), 3 thèmes cohérents.
- **Dashboard centré annonces** ([public/index.html](public/index.html), [public/styles.css](public/styles.css), [public/app.js](public/app.js)) : topbar monoligne, icônes SVG vectorielles dans le rail, placeholders typographiés CSP-safe sur erreur `<img>`, `<details>` repliable pour le détail du score, bandeau profils compact.
- **Motion & Responsive vérifiés** : `:active { transform: scale(0.97) }`, `cardEnter` composite-only, `@media (prefers-reduced-motion: reduce)`, zéro débordement horizontal vérifié en navigateur sur `1440×900`, `1280×800`, `820×1024` et `390×844`.

## [1.2.1-wip — Phase 20] — 2026-12-29
### Accessibilité WCAG 2.2 & Vérification Windows
- **Phase 20 (`AUD-14`, `AUD-15`)** :
  - Remplacement du `<label>` caché par un vrai `<button id="importProfilesBtn">` atteignable au clavier (`Tab` / `Entrée`).
  - Ajout d'un focus trap (`Tab` / `Shift+Tab` bouclé), fermeture sur clic fond et restauration automatique du focus (`lastModalTrigger`) sur `#profileModal`, `#notifModal` et `#previewModal`.
  - Vérification en direct du démarrage `node src/server.js` et de la sonde `/health` (`200`) via `cmd.exe` sous Windows.
  - Test automatisé ajouté (`26/26` tests verts).

## [1.2.0] — 2026-12-29
### Optimisations de performance (Série VII — Phases 23 à 26)
- **Pipeline non bloquant & Notifieur concurrent** (`src/pipeline.js`, `src/notifier.js`) : découplage affichage/notification (778× plus rapide sur webhook lent `40 ms`), concurrence bornée `concurrency = 4`, file bornée `maxQueueSize = 500`, `whenIdle()`.
- **Cache regex borné & Index `O(1)`** (`src/classifier.js`, `src/pipeline.js`) : `REGEX_CACHE` (max 512) et `itemsByKey` (`Map`), troncature en place `pop()` (`10 000` annonces en `377,04 ms`, `-39,3 %` ; `1 000` doublons `50 %` à `55 525/s`).
- **Stockage compact & UI SSE incrémentale** (`src/store.js`, `public/app.js`) : `monitor-state.json` compact (démarrage `20k seen` en `12,89 ms`), consommation directe SSE sans double `fetch`, `loading="lazy" decoding="async"`.
- **Métriques `p99` & Charge** (`src/metrics.js`, `scripts/benchmark.js`, `test/load.test.js`) : percentiles `p99`, délai `display`, débit, 4 tests de charge (`25/25` tests verts), `PERFORMANCE_AUDIT.md` et `BENCHMARKS.md`.

## [1.1.2] — 2026-12-29
### Sécurité, Fiabilité & Windows
- **Phase 19 (`AUD-11`, `AUD-12`, `AUD-13`)** :
  - `START-WINDOWS.bat` attend que `http://127.0.0.1:3002/health` réponde avant d'ouvrir le navigateur.
  - Rotation automatique des sauvegardes dans `scripts/backup.js` (conserve les `10` dernières archives par défaut, option `--keep N`).
  - Documentation des limites POSIX `0o600` sous Windows NTFS dans `docs/SECURITY_AND_COMPLIANCE.md` et `docs/OPERATIONS_WINDOWS.md`.
  - Tests automatisés ajoutés (`21/21` tests verts).
- **Phase 18 (`AUD-08`, `AUD-09`, `AUD-10`)** :
  - Sérialisation exacte des lots concurrents dans `MonitorManager.processQueue()` via promesse partagée `drainPromise`.
  - Purge automatique de `this.prices` synchronisée sur `seen` (max `20 000` clés) lors de `persist()`.
  - Nettoyage automatique des fichiers `*.tmp` orphelins dans `JsonStore.init()`.
  - Tests automatisés ajoutés (`20/20` tests verts).
- **Phase 17 (`AUD-05`, `AUD-06`, `AUD-07`)** :
  - Timeouts réseau (`15000 ms` par défaut via `AbortSignal.timeout`) sur `VintedCatalogSource.fetchSearch` et `Notifier.sendDiscord` / `sendTelegram`.
  - Troncature automatique de `caption` Telegram à `1020` caractères (limite API `1024`).
  - Validation stricte `https?://` dans `photoOf()` (`src/utils.js`).
  - Appel `req.destroy()` + statut `413` dans `readBody()` (`src/server.js`) dès que le corps dépasse `256 Ko`.
  - Tests automatisés ajoutés (`19/19` tests verts).

## [1.1.1] — 2026-12-29
### Corrigé
- **Série III — Phase 15 (`AUD-01`, `AUD-02`)** : `matchesTerm()` avec frontières de mots `\b` et exclusion des négations françaises (`non`, `jamais`, `pas`, `sans`, `ni`) pour ne plus rejeter les Gunpla `"jamais monté"` / `"non peint"`, et ne plus pénaliser Monster High `"avec sa tenue"` via `\bnue\b`.
- **Série III — Phase 16 (`AUD-03`)** : Suppression de tous les `style="..."` inline dans `public/index.html` et `public/app.js` (remplacés par des classes CSS dans `public/styles.css`) pour conformité stricte avec `Content-Security-Policy: style-src 'self'`.
- **Tests (`AUD-04`)** : Ajout de 2 suites de non-régression (`18/18` tests verts).

## [1.1.0] — 2026-12-29
### Ajouté
- Documentation technique complète dans `docs/` (`ARCHITECTURE.md`, `API_REFERENCE.md`, `SCORING_AND_DATA_MODEL.md`, `SECURITY_AND_COMPLIANCE.md`, `BENCHMARKS_AND_QUALITY.md`, `OPERATIONS_WINDOWS.md`) avec diagrammes Mermaid (`flowchart`, `sequenceDiagram`, `stateDiagram-v2`, `erDiagram`, `xychart-beta`).
- Étude concurrentielle ([docs/COMPETITOR_ANALYSIS.md](docs/COMPETITOR_ANALYSIS.md)) et backlog priorisé (`FEATURE_BACKLOG.md` archivé).
- Aperçu des résultats d'un profil avant activation (`POST /api/profiles/:id/preview`).
- Quarantaine des 100 derniers rejets avec motif explicite et repêchage en 1 clic (`POST /api/rejected/:id/rescue`).
- Historique complet des changements de prix (`priceHistory[]`) affiché sur chaque carte.
- Retour utilisateur `👍 Pertinent` / `⚑ Non pertinent` avec calcul du taux de précision (`precisionRatePct`) dans l'auto-audit.
- Notifications prioritaires vs mode regroupé (`digestMode`, `priorityScore`, `POST /api/notifications/flush-digest`) et suivi du `deliveryRatePct`.
- Export/Import JSON des profils (`GET /api/profiles/export`, `POST /api/profiles/import`).
- Filtrage des vendeurs bloqués (`blockedSellers`) et option `maxPriceIncludesBuyerFee`.
- Mesures séparées de latence (Réception, Classement, File, Notification) dans `src/metrics.js`.

## [1.0.0] — 2026-12-29
### Ajouté
- Socle consolidé Node.js >= 20 sans dépendance externe (`src/server.js`, `src/store.js`, `src/utils.js`).
- Gestion multi-profils simultanés (`Gunpla / Gundam`, `Monster High`, `Lots & Débarras`, `Éditions limitées` + profils personnalisés CRUD).
- Filtres complets : mots-clés inclus/exclus, marques, tailles, états, pays, prix min/max, score min.
- Pipeline asynchrone à file d'attente : `Réception → Normalisation → Déduplication → Classement → Notification → Stockage`.
- Connecteurs passifs (`VintedCatalogSource`, `LocalFeedSource`, `SimulatorSource`) et garde-fou `AntiBlockGuard` (suspension automatique sur 401/403/429/CAPTCHA).
- Score explicable (`breakdown[]`), niveau de confiance, détection `uncertain` et estimation de marge prudente (`valuation.js`).
- Notifications locales (SSE + navigateur), Discord et Telegram facultatives avec masquage des secrets (`redactSecrets`).
- Tableau de bord Nightshade configurable (3 thèmes), responsive et accessible au clavier.
- Boucle d'auto-audit (`src/metrics.js`) avec historique des mesures et détection de régressions.
- Suite de 14 tests automatisés (`node --test`), `START-WINDOWS.bat`, `scripts/diagnostic.js`, `scripts/backup.js`, `ROADMAP.md`, `QUALITY_REPORT.md`.
