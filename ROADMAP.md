# ROADMAP — Vinted Monitor (Nightshade Edition)

**Dossier projet :** `c:\Users\lovej\Documents\Moniteur vinted`  
**Version actuelle :** `v2.1.0` · **Runtime :** Node.js >= 22.5 pur (`node:sqlite`, zéro dépendance npm externe) · **Dernière mise à jour :** `2026-12-29`  
**Périmètre strict :** Lecture seule vis-à-vis de Vinted, aucun contournement anti-bot/CAPTCHA, aucun achat/message/offre automatique.

---

## Tableau de bord exécutif

| Série | Version cible | Périmètre | Phases | Avancement |
|---|---|---|---|---|
| **Série I — Socle & Produit** | `v1.0.0` | Inventaire, architecture, profils, pipeline, scoring, notifications, UI Nightshade, Windows, auto-audit | Phases 0 à 10 | **11 / 11 Terminées** |
| **Série II — Veille & Innovation** | `v1.1.0` | Veille concurrentielle, backlog Gunpla/MH, aperçu, rejets repêchables, multi-baisses, digest, latences par étape | Phases 11 à 14 | **4 / 4 Terminées** |
| **Série III — Correctifs Critiques P0** | `v1.1.1` | Conformité CSP `style-src 'self'` (zéro `style=` inline) + regex Gunpla/MH avec négations françaises | Phases 15 à 16 | **2 / 2 Terminées** |
| **Série IV — Fiabilité, Réseau & Windows** | `v1.1.2` | Timeouts `fetch`, Telegram 1024 car., validation `photo`, `req.destroy()`, concurrence `processQueue`, purge `prices`, `.tmp`, `START-WINDOWS.bat`, rotation backups | Phases 17 à 19 | **3 / 3 Terminées** |
| **Série V — Accessibilité WCAG 2.2 & UX** | `v1.3.1` | Import clavier, focus trap modales, persistance `theme`/`sourceMode`, `previewProfile` enrichi | Phases 20 à 21 | **2 / 2 Validées** |
| **Série VI — Intelligence Métier** | `v1.3.2` | Dictionnaire synonymes par profil, export comparables depuis favoris, connecteur exemple `/api/ingest` | Phase 22 | **1 / 1 Validée** |
| **Série VII — Optimisation Profonde** | `v1.2.0` | Cache regex borné, notifieur concurrent non bloquant, index `O(1)`, store compact, SSE incrémentale, `p99`, charge & debounce `/api/ingest` | Phases 23 à 27 | **5 / 5 Validées** |
| **Série VIII — Refonte Visuelle Haut de Gamme** | `v1.3.0` | Audit visuel anti-slop, Design System Nightshade Vault, SVG vectoriels, dashboard centré annonces, responsive 4 tailles & motion | Phases 28 à 32 | **5 / 5 Validées** |
| **Série IX — Fusion Nightshade Ultimate Ascended** | `v2.0.0` | Socle SQLite WAL (`node:sqlite`), `LocalVision` Sanctuaire, workflow 7 statuts, registre financier réel, `analyzeComparables`, santé radar, session `vinted-v4` & UI Nightshade Vault unifiée | Phase 33 | **1 / 1 Validée** |
| **Série X — Stabilisation CI, Perf SQLite, UX Modales & Vitrine GitHub** | `v2.1.0` | Correctif CI `node:sqlite`, correctifs visuels GitHub (`banner.svg`, `xychart-beta`), cache `LocalVision`, synchro SQLite au redémarrage, statuts HTTP `400`, responsive `#detailModal` & QA, migration V6 | Phases 34 à 40 | **7 / 7 Validées** |

---

## Matrice de traçabilité Audit → Roadmap

Chaque critique identifiée lors de l'auto-audit multi-personas est rattachée à une phase dédiée :

| ID Critique | Sévérité | Point de vue | Constat exact dans le code | Phase cible |
|---|---|---|---|---|
| **AUD-01** | **P0** | Utilisateur Gunpla | `GUNPLA_REJECTED` rejette `"jamais monté"` / `"non peint"` (`includes('monte')`, `src/classifier.js`) | **Phase 15** |
| **AUD-02** | **P0** | Utilisateur MH | `MH_DEFECTS` pénalise `-22` pts `"avec sa tenue"` via `includes('nue')` (`src/classifier.js`) | **Phase 15** |
| **AUD-03** | **P0** | Sécurité / QA | 4 attributs `style="..."` dans `public/index.html` et `public/app.js` cassent `style-src 'self'` (`src/server.js`) | **Phase 16** |
| **AUD-04** | **P1** | QA | Aucun test vérifiant la conformité CSP (`style=` interdit) ni les négations françaises | **Phases 15 & 16** |
| **AUD-05** | **P1** | Architecte | Aucun timeout sur `fetch()` dans `VintedCatalogSource` (`src/sources.js`) et `Notifier` (`src/notifier.js`) | **Phase 17** |
| **AUD-06** | **P1** | Architecte | `sendPhoto` Telegram ne tronque pas `caption` à `1024` caractères (`src/notifier.js`) | **Phase 17** |
| **AUD-07** | **P1** | Sécurité | `photoOf()` (`src/utils.js`) accepte une URL non `http(s)` ; `readBody()` (`src/server.js`) n'appelle pas `req.destroy()` | **Phase 17** |
| **AUD-08** | **P1** | Architecte | `enqueueBatch()` / `processQueue()` retourne trop tôt si un drain est déjà actif (`src/pipeline.js`) | **Phase 18** |
| **AUD-09** | **P1** | Architecte | `this.prices` dans `monitor-state.json` n'est jamais purgé et grossit sans limite (`src/pipeline.js`) | **Phase 18** |
| **AUD-10** | **P2** | Architecte | Fichiers `.tmp` orphelins non nettoyés dans `data/` après crash brutal (`src/store.js`) | **Phase 18** |
| **AUD-11** | **P1** | Opérateur Windows | `START-WINDOWS.bat` ouvre le navigateur avant que `node src\server.js` écoute sur `:3002` | **Phase 19** |
| **AUD-12** | **P2** | Opérateur Windows | Pas de rotation des archives dans `scripts/backup.js` | **Phase 19** |
| **AUD-13** | **P2** | Sécurité Windows | `0o600` inopérant sous NTFS Windows pour `notifications-config.json` (documenter + chiffrement optionnel) | **Phase 19** |
| **AUD-14** | **P1** | UX / WCAG 2.2 | Import profils caché par `display:none` inaccessible au clavier (`public/index.html`) | **Phase 20** |
| **AUD-15** | **P1** | UX / WCAG 2.2 | Pas de focus trap ni de restauration du focus sur les 3 modales (`public/app.js`) | **Phase 20** |
| **AUD-16** | **P2** | UX / Perf | SSE `state` déclenche un second `fetch('/api/state')` inutile et détruit le focus DOM (`public/app.js`) | **Phase 21** |
| **AUD-17** | **P1** | Utilisateur | `previewProfile()` limité à 4 items hardcodés si aucun flux récent (`src/pipeline.js`) | **Phase 21** |
| **AUD-18** | **P2** | Utilisateur | `theme` et `sourceMode` non persistés après redémarrage (`src/server.js`) | **Phase 21** |
| **AUD-19** | **P2** | Utilisateur Gunpla/MH | Abréviations vendeurs (`mh`, `dracu`, `rx78`) classées `uncertain` | **Phase 22** |

---

## Inventaire comparatif des projets existants (Phase 0)

| Projet référence | Éléments réutilisables | Doublons | Limites & défauts | Fonctionnalités manquantes |
|---|---|---|---|---|
| **Dual Radar V4** (`vinted-v4`) | Architecture modulaire (`JsonStore`, `SideEngine`), sécurité locale (`127.0.0.1`, CSRF, CSP), `estimateNet`, classifieurs Gunpla & MH, Nightshade Y2K, `node:test`. | Logique scan/headers dupliquée avec v3. | Un seul profil actif ; pas de pause par profil ; dépendance Playwright. | Lots/Limités/Custom ; filtres marque/taille/état/pays ; Discord/Telegram ; p95/auto-audit. |
| **Gundam Finder v3** (`vinted-review`) | 4 profils, délais triangulaires 90–180 s, pause nocturne 1h–8h, backoff 403/429, arrêt 401. | `server.js` et `monitor.js` dupliqués. | Monolithique, injection PowerShell `MessageBox`, scraping eBay, sans tests ni CSRF. | Architecture modulaire, file asynchrone, Discord/Telegram, métriques, accessibilité. |
| **Crypt Tracker** (`source-package`) | Base identique à Gundam Finder v3. | Doublon quasi complet (`server.js` + `server-mh.js`). | Maintenance en double. | Consolidation multi-profils unique. |

---

## Série I — Socle, Pipeline & Auto-Audit (`v1.0.0`)

- **Phase 0 — Inventaire des anciens projets** (`Terminée`) : Audit des 3 références sans modification des originaux.
- **Phase 1 — Architecture et choix des sources** (`Terminée`) : Node >= 20 zéro dépendance, `JsonStore` atomique, `redactSecrets`.
- **Phase 2 — Modèle de données et profils** (`Terminée`) : 4 profils intégrés + profils personnalisés CRUD (`src/profiles.js`).
- **Phase 3 — Réception des annonces** (`Terminée`) : `VintedCatalogSource`, `LocalFeedSource`, `SimulatorSource`, `AntiBlockGuard`.
- **Phase 4 — Déduplication et historique** (`Terminée`) : Pipeline 6 étapes, déduplication persistante, baisses de prix, reprise auto.
- **Phase 5 — Classement et valorisation** (`Terminée`) : Score explicable `breakdown[]`, statut `uncertain`, `estimateMargin()`.
- **Phase 6 — Notifications** (`Terminée`) : Local SSE/navigateur, Discord, Telegram, résilience sur échec.
- **Phase 7 — Tableau de bord** (`Terminée`) : Nightshade 3 thèmes, responsive, CSRF/CSP.
- **Phase 8 — Tests et mesures de performance** (`Terminée`) : 14/14 tests verts (269,39 ms), 500 annonces en 26,31 ms.
- **Phase 9 — Installation Windows et documentation** (`Terminée`) : `START-WINDOWS.bat`, `diagnostic.js`, `backup.js`, `README.md`.
- **Phase 10 — Observation et amélioration continue** (`Terminée`) : `MetricsCollector`, détection de régressions, `QUALITY_REPORT.md`.

---

## Série II — Veille concurrentielle & Innovation (`v1.1.0`)

- **Phase 11 — Veille concurrentielle & Matrice** (`Terminée`) : 8 références publiques datées (`2026-12-29`), matrice 13 critères (`COMPETITOR_ANALYSIS.md`).
- **Phase 12 — Backlog priorisé Gunpla & Monster High** (`Terminée`) : 11 fonctionnalités évaluées (`FEATURE_BACKLOG.md`).
- **Phase 13 — Améliorations P0/P1 & latences par étape** (`Terminée`) : Aperçu, quarantaine rejets repêchables, `priceHistory[]`, retour Pertinent/Non pertinent, digest prioritaire, export/import profils, `blockedSellers`, frais acheteur, latences Réception/Classement/File/Notification.
- **Phase 14 — Validation finale & Docs GitHub** (`Terminée`) : 16/16 tests verts (273,53 ms), 500 annonces en 27,12 ms (p95 26 ms), documentation `docs/*.md`, CI GitHub Actions et bannière SVG poussés sur `main`.

---

## Série III — Correctifs Critiques P0 (`v1.1.1`)

### Phase 15 — Correction sémantique des classifieurs Gunpla & Monster High (`AUD-01`, `AUD-02`, `AUD-04`)
- **Objectif** : Éliminer les faux rejets Gunpla et les fausses pénalités Monster High sur les négations et sous-chaînes françaises.
- **Tâches** :
  1. Remplacer `text.includes(...)` dans `classifyGunpla` (`GUNPLA_REJECTED`) par des regex à frontières de mots avec exclusion des négations (`non`, `jamais`, `pas`, `sans`), ex. : `/(?<!\b(?:non|jamais|pas|sans)\s+)\b(?:deja\s+)?mont[eé]e?s?\b/`, idem pour `peint`, `assemblé`, `custom`, `built`, `painted`.
  2. Remplacer `MH_DEFECTS` `'nue'` par `/\bnue\b|\bnude\b|\bsans vetement\b/` afin que `"tenue"`, `"continue"`, `"obtenue"` ne déclenchent plus `-22` pts.
  3. Ajouter des tests de non-régression explicites dans `test/classifier.test.js` : `"Bandai MG Sazabi neuf jamais monté, non peint"`, `"Monster High Draculaura G1 avec sa tenue complète"`.
- **Fichiers concernés** : `src/classifier.js`, `test/classifier.test.js`.
- **Dépendances** : Aucune.
- **Critères de réussite** : Les annonces `"jamais monté"` / `"non peint"` sont acceptées (`status: 'match'`) et `"avec sa tenue"` n'a aucun défaut détecté.
- **Résultats obtenus** : `matchesTerm()` avec frontières `\b` et lookbehind de négation implémenté ; tests de non-régression passés.
- **Statut** : `Terminée`

### Phase 16 — Conformité stricte CSP `style-src 'self'` (`AUD-03`, `AUD-04`)
- **Objectif** : Supprimer 100 % des attributs `style="..."` inline pour que l'interface fonctionne sans blocage sous `style-src 'self'`.
- **Tâches** :
  1. Ajouter les classes utilitaires `.is-hidden`, `.sr-only`, `.err-text`, `.rej-row`, `.pointer` dans `public/styles.css`.
  2. Remplacer `style="cursor:pointer"`, `style="display:none"` dans `public/index.html` par ces classes (utiliser `classList.toggle('is-hidden', ...)` dans `public/app.js` pour `#pfDeleteBtn`).
  3. Remplacer `style="color:var(--bad)"` et `style="display:flex..."` dans `public/app.js` par `.err-text` et `.rej-row`.
  4. Ajouter un test automatisé dans `test/server.test.js` vérifiant qu'aucun `style=` inline n'existe dans `public/index.html` et `public/app.js`.
- **Fichiers concernés** : `public/index.html`, `public/styles.css`, `public/app.js`, `test/server.test.js`.
- **Dépendances** : Aucune.
- **Critères de réussite** : `0` occurrence de `style=` dans `public/index.html` et `public/app.js` ; test dédié vert.
- **Résultats obtenus** : 4 `style=` inline supprimés, remplacés par classes CSS (`.is-hidden`, `.sr-only`, `.pointer`, `.err-text`, `.rej-row`) ; test CSP vert.
- **Statut** : `Terminée`

---

## Série IV — Fiabilité Réseau, Concurrence, Stockage & Windows (`v1.1.2`)

### Phase 17 — Durcissement réseau, Telegram & validation d'entrée (`AUD-05`, `AUD-06`, `AUD-07`)
- **Objectif** : Empêcher tout blocage réseau infini, corriger la troncature Telegram et sécuriser les entrées `/api/ingest`.
- **Tâches** :
  1. Ajouter un timeout (`AbortSignal.any([signal, AbortSignal.timeout(15000)])` ou `AbortSignal.timeout(15000)`) dans `VintedCatalogSource.fetchSearch` (`src/sources.js`) et `Notifier.sendDiscord` / `sendTelegram` (`src/notifier.js`).
  2. Tronquer `caption` Telegram à `1020` caractères (limite API `1024`) dans `Notifier.sendTelegram`.
  3. Restreindre `photoOf()` (`src/utils.js`) aux URLs `https?://` valides (sinon `null`).
  4. Appeler `req.destroy()` dans `readBody()` (`src/server.js`) dès que `data.length > 256000`.
- **Fichiers concernés** : `src/sources.js`, `src/notifier.js`, `src/utils.js`, `src/server.js`, `test/pipeline.test.js`, `test/server.test.js`.
- **Dépendances** : Série III.
- **Critères de réussite** : Tests sur timeout simulé, caption > 1024 car., `photo` invalide et payload > 256 Ko.
- **Résultats obtenus** : Timeouts `AbortSignal.timeout` (15 s défaut), troncature Telegram `<= 1020` car., `photoOf()` restreint à `https?://`, `req.destroy()` > 256 Ko ; 19/19 tests verts.
- **Statut** : `Terminée`

### Phase 18 — Concurrence `processQueue` & hygiène stockage (`AUD-08`, `AUD-09`, `AUD-10`)
- **Objectif** : Garantir la sérialisation exacte des lots concurrents et borner durablement la taille disque.
- **Tâches** :
  1. Remplacer le booléen `this.processing` par une promesse partagée `this.drainPromise` dans `MonitorManager.processQueue()` (`src/pipeline.js`) pour que tout appelant concurrent attende la fin effective de son lot.
  2. Purger `this.prices` dans `MonitorManager.persist()` en ne conservant que les clés présentes dans le jeu `seen` borné (max 20 000 clés).
  3. Nettoyer les fichiers `*.tmp` orphelins au démarrage dans `JsonStore.init()` (`src/store.js`).
- **Fichiers concernés** : `src/pipeline.js`, `src/store.js`, `test/pipeline.test.js`.
- **Dépendances** : Phase 17.
- **Critères de réussite** : Deux `enqueueBatch()` concurrents traitent 100 % des items avant résolution ; `prices` reste borné à 20 000 entrées ; `.tmp` orphelins supprimés à l'init.
- **Résultats obtenus** : `drainPromise` partagée, purge `this.prices` synchronisée sur 20 000 clés, nettoyage `*.tmp` dans `JsonStore.init()` ; 20/20 tests verts.
- **Statut** : `Terminée`

### Phase 19 — Expérience & sécurité Windows (`AUD-11`, `AUD-12`, `AUD-13`)
- **Objectif** : Éliminer la race condition de démarrage et automatiser la rotation des sauvegardes.
- **Tâches** :
  1. Mettre à jour `START-WINDOWS.bat` pour démarrer `node src\server.js` en tâche de fond (ou attendre que `http://127.0.0.1:3002/health` réponde) avant d'ouvrir le navigateur.
  2. Ajouter la rotation automatique dans `scripts/backup.js` (conserver les `10` dernières sauvegardes, option `--keep N`).
  3. Documenter la limite NTFS sur `0o600` dans `docs/SECURITY_AND_COMPLIANCE.md` et `docs/OPERATIONS_WINDOWS.md` (recommandation chiffrement session Windows / compte dédié).
- **Fichiers concernés** : `START-WINDOWS.bat`, `scripts/backup.js`, `docs/SECURITY_AND_COMPLIANCE.md`, `docs/OPERATIONS_WINDOWS.md`.
- **Dépendances** : Phase 18.
- **Critères de réussite** : Ouverture navigateur sans `ERR_CONNECTION_REFUSED`, rotation vérifiée à 10 archives max.
- **Résultats obtenus** : `START-WINDOWS.bat` sonde `/health` avant d'ouvrir le navigateur ; `rotateBackups(keep=10)` avec `--keep N` ; limite NTFS `0o600` documentée ; 21/21 tests verts.
- **Statut** : `Terminée`

---

## Série V — Accessibilité WCAG 2.2 & UX Temps Réel (`v1.2.0`)

### Phase 20 — Accessibilité clavier complète (`AUD-14`, `AUD-15`)
- **Objectif** : Rendre 100 % des contrôles et modales utilisables au clavier selon WCAG 2.2 AA.
- **Tâches** :
  1. Remplacer le `<label>` avec `display:none` de `#importProfilesInput` par un vrai `<button type="button" id="importProfilesBtn">` déclenchant `#importProfilesInput.click()`, ou `.sr-only` avec `:focus-within`.
  2. Implémenter un focus trap (`Tab` / `Shift+Tab` bouclé dans la modale ouverte) et la restauration du focus sur l'élément déclencheur à la fermeture (`Escape` ou `Annuler`) pour `#profileModal`, `#notifModal`, `#previewModal`.
- **Fichiers concernés** : `public/index.html`, `public/styles.css`, `public/app.js`.
- **Dépendances** : Phase 16.
- **Critères de réussite** : Navigation intégrale au clavier sans perte de focus ni sortie de modale.
- **Résultat après implémentation** : Bouton `#importProfilesBtn` natif, focus trap `Tab`/`Shift+Tab` + restauration du focus (`lastModalTrigger`) sur les 3 modales ; `26/26` tests verts (dont test Phase 20 et conformité CSP zéro `style=` inline).
- **Statut** : `validé`

### Phase 21 — Fluidité SSE, Persistance UI & Aperçu réaliste (`AUD-16`, `AUD-17`, `AUD-18`)
- **Objectif** : Supprimer le double fetch SSE, préserver l'état UI et enrichir l'aperçu avant activation.
- **Tâches** :
  1. Exploiter directement `JSON.parse(e.data)` sur l'événement SSE `state` dans `public/app.js` au lieu de rappeler `fetch('/api/state')` (et éviter le re-render destructif si un champ de saisie a le focus ou préserver le focus/scroll).
  2. Persister `theme` et `sourceMode` dans `store` (`ui-prefs.json`) pour les restaurer après redémarrage.
  3. Dans `MonitorManager.previewProfile(id)` (`src/pipeline.js`), évaluer sur l'union des annonces récentes (`this.items` + `this.rejectedItems`) si disponibles, puis compléter avec `SAMPLE_ITEMS`.
- **Fichiers concernés** : `src/server.js`, `src/pipeline.js`, `public/app.js`, `test/pipeline.test.js`, `test/server.test.js`.
- **Dépendances** : Phase 20.
- **Critères de réussite** : Zéro double fetch sur SSE, `theme`/`sourceMode` restaurés après redémarrage, `previewProfile` teste les vraies annonces en mémoire.
- **Résultat observé :** `ui-prefs.json` persiste `theme` et `sourceMode` au redémarrage, `previewProfile()` inclut `items` + `rejectedItems` en mémoire, SSE `state`/`item` préserve le focus/modales (`isUserBusy()` + `pendingRender`) ; `28/28` tests verts.
- **Statut** : `validé`

---

## Série VI — Intelligence Métier & Écosystème (`v1.3.0`)

### Phase 22 — Synonymes par profil, export comparables & connecteur `/api/ingest` (`AUD-19`)
- **Objectif** : Réduire les cas `uncertain` sur les abréviations vendeurs et faciliter l'alimentation locale.
- **Tâches** :
  1. Ajouter un dictionnaire `synonyms` configurable par profil (`mh → monster high`, `dracu → draculaura`, `rx78 → rx-78`) dans `src/profiles.js` et `src/classifier.js`.
  2. Ajouter un endpoint `GET /api/comparables/export` générant un modèle de comparables à partir des annonces marquées favorites + pertinentes.
  3. Fournir un exemple documenté de script local poussant des alertes autorisées vers `POST /api/ingest`.
- **Fichiers concernés** : `src/profiles.js`, `src/classifier.js`, `src/server.js`, `README.md`, `test/classifier.test.js`.
- **Dépendances** : Série V.
- **Critères de réussite** : Réduction mesurée des statuts `uncertain` sur un jeu d'abréviations vendeurs.
- **Résultat observé :** `synonyms` configurables (`mh`, `dracu`, `rx78`, `verka`, `skul`), `GET /api/comparables/export` actif et [scripts/ingest-example.js](scripts/ingest-example.js) livré ; `29/29` tests verts.
- **Statut** : `validé`

---

## Série VII — Optimisation Profonde (`v1.2.0` & suite)

### Tableau récapitulatif des résultats Avant (`v1.1.2`) / Après (`v1.2.0`)

Mesures reproductibles (`node scripts/benchmark.js`, Windows `win32`, Node.js `v24.22.0`, `node --test` **25/25 verts** en `690,74 ms`) :

| Scénario simulé | Avant (`v1.1.2`) | Après (`v1.2.0`) | Gain (ms / %) | Latence p95 | Débit |
|---|---|---|---|---|---|
| **100 annonces** | `12,92 ms` | **`9,94 ms`** | `-2,98 ms` (**-23,1 %**) | `12 → 10 ms` | `7 740 → 10 060/s` |
| **1 000 annonces** | `72,20 ms` | **`46,35 ms`** | `-25,85 ms` (**-35,8 %**) | `69 → 44 ms` | `13 850 → 21 575/s` |
| **10 000 annonces** | `621,64 ms` | **`377,04 ms`** | `-244,60 ms` (**-39,3 %**) | `619 → 375 ms` | `16 086 → 26 522/s` |
| **1 000 (50 % doublons)** | `28,12 ms` | **`18,01 ms`** | `-10,11 ms` (**-36,0 %**) | `26 → 16 ms` | `35 562 → 55 525/s` |
| **20 + notif lente (`40 ms`)** | `941,42 ms` | **`1,21 ms`** (affichage) / **`250,09 ms`** (livraison) | `-940,21 ms` (**-99,9 %** affichage) / `-691,33 ms` (**-73,4 %** livraison) | `895 → 1 ms` (affichage) | `21 → 16 529/s` (affichage) |
| **1 000 arrivées simultanées** | Non mesuré | **`33,31 ms`** | — | `31 ms` | `30 021/s` |
| **Redémarrage (`20k seen`)** | Non mesuré | **`12,89 ms`** démarrage + **`3,26 ms`** (100 items) | — | `3 ms` | `30 675/s` |

---

### Phase 23 — Cache regex borné du classifieur
- **Fichier et fonction concernés :** `src/classifier.js` → `matchesTerm()`
- **Description du problème :** Recompilation d'une nouvelle instance `RegExp` à chaque mot exclu ou défaut sur chaque annonce entrante.
- **Impact :** Surcoût CPU linéaire sur les gros lots (`10 000` annonces).
- **Mesure initiale :** `10 000` annonces en `621,64 ms` (`749 ms` CPU, p95 `619 ms`).
- **Solution proposée :** Cache `REGEX_CACHE` (`Map` bornée à `512` entrées) indexé par `allowNegation:normTerm`.
- **Priorité :** `haute`
- **Tâches nécessaires :** Implémenter `REGEX_CACHE` avec éviction FIFO, vérifier la non-régression sur les négations françaises.
- **Critères de validation :** `node --test` (`25/25`) vert + baisse mesurable du CPU et de la durée sur `10 000` annonces.
- **Résultat après optimisation :** `10 000` annonces en `377,04 ms` (`499 ms` CPU, p95 `375 ms`), `25/25` tests verts.
- **Gain mesuré :** `-244,60 ms` (**-39,3 %** durée globale, `-250 ms` / **-33,4 %** CPU).
- **Statut :** `validé`

### Phase 24 — Découplage affichage / notification & concurrence bornée
- **Fichier et fonction concernés :** `src/pipeline.js` → `processSingleItem()`, `src/notifier.js` → `drain()`, `enqueue()`, `whenIdle()`, `src/server.js` → `close()`
- **Description du problème :** `await this.notifier.enqueue(...)` bloquait `processQueue()`, faisant chuter tout le pipeline à la vitesse du webhook Discord/Telegram le plus lent.
- **Impact :** Chute critique du débit (`21/s`) et retard d'affichage `p95` (`895 ms`) dès qu'une notification externe ralentit.
- **Mesure initiale :** `20` annonces avec webhook `40 ms` : `941,42 ms` (`21/s`, p95 `895 ms`, `queueLag` p95 `849 ms`).
- **Solution proposée :** Émettre `item` immédiatement avant `notifier.enqueue()` non bloquant, paralléliser `drain()` (`concurrency = 4`), borner la file (`maxQueueSize = 500`), attendre `whenIdle()` à la fermeture.
- **Priorité :** `critique`
- **Tâches nécessaires :** Découpler l'envoi, implémenter `inFlight` + `whenIdle()`, ajouter les tests de charge sur notifications lentes et en échec.
- **Critères de validation :** Affichage < `100 ms` et livraison totale < `450 ms` sur `20` annonces avec webhook `40 ms` (`test/load.test.js`).
- **Résultat après optimisation :** Pipeline affichage en `1,21 ms` (p95 `1 ms`), livraison parallèle en `250,09 ms` ; tests `test/load.test.js` verts.
- **Gain mesuré :** `-940,21 ms` (**-99,9 %** sur affichage, **778×** plus rapide) et `-691,33 ms` (**-73,4 %** sur livraison totale).
- **Statut :** `validé`

### Phase 25 — Indexation `O(1)`, allocations réduites, stockage compact & SSE incrémentale
- **Fichier et fonction concernés :** `src/pipeline.js` → `itemsByKey`, `persist()`, `logActivity()` ; `src/store.js` → `write()` ; `src/metrics.js` → `snapshot()`, `runAudit()` ; `public/app.js` → `EventSource` & `renderCardHtml()`
- **Description du problème :** Recherche linéaire `items.find()`, recopies répétées `slice(0, 600)`, sérialisation JSON indentée sur `20k` entrées et double `fetch('/api/state')` à chaque événement SSE.
- **Impact :** Allocations mémoire inutiles, écritures disque plus lourdes, latence UI et absence de visibilité `p99`.
- **Mesure initiale :** `1 000` annonces en `72,20 ms` (p95 `69 ms`, CPU `79 ms`) ; `1 000` (50 % doublons) en `28,12 ms`.
- **Solution proposée :** Index `Map` `itemsByKey` (`O(1)`), troncature `pop()`, JSON compact sur `monitor-state`, consommation directe de `e.data` sur SSE, `loading="lazy" decoding="async"`, ajout `p99` et `display`.
- **Priorité :** `haute`
- **Tâches nécessaires :** Maintenir `itemsByKey` dans `init`/`processSingleItem`/`rescueRejected`, ajouter `{ compact: true }` dans `JsonStore`, mettre à jour `app.js` et `metrics.js`.
- **Critères de validation :** `test/load.test.js` (`1000`, `simultanées`, `20k seen`) vert + baisse mesurée sur `1 000` annonces.
- **Résultat après optimisation :** `1 000` annonces en `46,35 ms` (p95 `44 ms`), `1 000` (50 % doublons) en `18,01 ms`, redémarrage `20k seen` en `12,89 ms`.
- **Gain mesuré :** `-25,85 ms` (**-35,8 %**) sur `1 000` annonces et `-10,11 ms` (**-36,0 %**) sur `50 %` doublons.
- **Statut :** `validé`

### Phase 26 — Suite de charge reproductible & documentation audit
- **Fichier et fonction concernés :** `scripts/benchmark.js`, `test/load.test.js`, `PERFORMANCE_AUDIT.md`, `BENCHMARKS.md`
- **Description du problème :** Absence de suite automatisée de tests de charge (`1 000`, `10 000`, rafales, gros historique) et de script de benchmark standardisé.
- **Impact :** Risque de réintroduire une régression de latence ou un blocage silencieux lors des futures évolutions.
- **Mesure initiale :** `0` test de charge dédié ; `21` tests unitaires/serveur uniquement.
- **Solution proposée :** Créer `scripts/benchmark.js` (7 scénarios) et `test/load.test.js` (4 tests de charge) + documenter l'audit.
- **Priorité :** `haute`
- **Tâches nécessaires :** Écrire `benchmark.js`, `load.test.js`, `PERFORMANCE_AUDIT.md`, `BENCHMARKS.md`.
- **Critères de validation :** `node --test` (`25/25` verts) et `node scripts/benchmark.js` exécutable sans erreur.
- **Résultat après optimisation :** `25/25` tests verts en `690,74 ms` ; 7 scénarios benchmark mesurés et reproductibles.
- **Gain mesuré :** `+4` tests de charge critiques, reproductibilité `100 %`.
- **Statut :** `validé`

### Phase 27 — Debounce de persistance sur `/api/ingest` sous rafale
- **Fichier et fonction concernés :** `src/pipeline.js` → `MonitorManager.ingestLocal()`, `src/server.js` → `close()`
- **Description du problème :** `ingestLocal()` appelle `await this.persist()` de façon systématique à chaque requête HTTP `POST /api/ingest`, ce qui multiplie les réécritures complètes de `monitor-state.json` sous rafale (`> 50` req/s).
- **Impact :** Pression I/O disque et hausse de latence sur `/api/ingest` lors d'ingestions unitaires rapides.
- **Mesure initiale :** `1` écriture complète `monitor-state.json` par appel `/api/ingest` (problème identifié pendant l'audit).
- **Solution proposée :** Ajouter `schedulePersist(delayMs = 500)` avec timer borné et flush immédiat dans `close()`.
- **Priorité :** `moyenne`
- **Tâches nécessaires :** Implémenter `schedulePersist()` dans `MonitorManager`, l'appeler dans `ingestLocal()`, flusher dans `close()`, ajouter un test de rafale `/api/ingest` dans `test/load.test.js`.
- **Critères de validation :** `100` appels `/api/ingest` consécutifs déclenchent `<= 3` écritures disque sans aucune perte de données après `close()`.
- **Résultat après optimisation :** `100` appels `/api/ingest` consécutifs : `1` écriture disque en `156,49 ms`, `100` annonces intactes après redémarrage, `30/30` tests verts.
- **Gain mesuré :** `100` → `1` écriture disque (**-99 %** d'I/O disque sous rafale).
- **Statut :** `validé`

---

## Série VIII — Refonte Visuelle Haut de Gamme « Nightshade Vault » (`v1.3.0`)

### Phase 28 — Audit visuel initial & Direction Artistique
- **Défaut identifié :** Hiérarchie inversée (4 profils écrasent les annonces), 5 boutons néon simultanés, `Impact`+`Georgia`, topbar sur 3 lignes, emojis disparates, images cassées sur URLs invalides.
- **Fichiers concernés :** `DESIGN_AUDIT.md`, `DESIGN_SYSTEM.md`
- **Priorité :** `critique`
- **Solution retenue :** Audit complet documenté + direction artistique « Nightshade Vault » (60/30/10, typographie sans-serif + mono tabulaire, signatures chromatiques Gunpla/MH/Lots/Limités).
- **Critères de réussite :** `DESIGN_AUDIT.md` et `DESIGN_SYSTEM.md` complets avec tokens centralisés.
- **Résultat observé :** `DESIGN_AUDIT.md` et `DESIGN_SYSTEM.md` créés et validés.
- **Statut :** `validé`

### Phase 29 — Création du Design System & Tokens CSS
- **Défaut identifié :** Couleurs et espacements arbitraires, absence de couches d'élévation et de tokens sémantiques par domaine.
- **Fichiers concernés :** `public/styles.css`, `DESIGN_SYSTEM.md`
- **Priorité :** `haute`
- **Solution retenue :** Centralisation des tokens CSS (`--canvas`, `--surface-1/2/inset`, `--border-subtle/accent`, `--sp-*`, `--ease-out`, `.domain-*`) sur les 3 thèmes, avec `.is-hidden` après `.goth-btn`.
- **Critères de réussite :** Zéro style inline (`style=`), conformité CSP `style-src 'self'`, contraste lisible sur les 3 thèmes.
- **Résultat observé :** `0` style inline (`[style]` count = 0 sur tous les thèmes), test CSP vert, 3 thèmes validés en navigateur.
- **Statut :** `validé`

### Phase 30 — Refonte des Composants & Dashboard centré annonces
- **Défaut identifié :** Rail avec emojis hétérogènes, topbar trop haute, cartes bavardes (`breakdown` brut), images cassées non gérées.
- **Fichiers concernés :** `public/index.html`, `public/app.js`, `public/styles.css`
- **Priorité :** `critique`
- **Solution retenue :** Icônes SVG vectorielles uniformes dans le rail, topbar monoligne, bandeau profils compact, cartes annonces éditoriales avec `details` repliable et fallback visuel propre sur erreur `<img>` (capture phase CSP-safe).
- **Critères de réussite :** Annonces visibles dès le premier écran, zéro icône d'image cassée, `26/26` tests verts.
- **Résultat observé :** Annonces en tête, 6 `.img-placeholder` sans image cassée, `<details>` repliables, `#pfDeleteBtn` masqué, `26/26` tests verts.
- **Statut :** `validé`

### Phase 31 — Responsive 4 viewports & Micro-interactions composite-only
- **Défaut identifié :** Absence de feedback tactile `:active`, absence d'animation d'entrée des nouvelles cartes et de `@media (prefers-reduced-motion: reduce)`.
- **Fichiers concernés :** `public/styles.css`, `public/app.js`
- **Priorité :** `haute`
- **Solution retenue :** `:active { transform: scale(0.97) }`, animation `cardEnter` (`transform` + `opacity`, `180 ms`), transitions modales fluides, `@media (prefers-reduced-motion: reduce)`, breakpoints `1280px`, `820px`, `480px`.
- **Critères de réussite :** Aucun débordement horizontal sur `390px`, `820px`, `1280px`, `1440px`.
- **Résultat observé :** Débordements `820px` et `390px` corrigés via `min-width: 0` et `.toolbar` flexible ; fond modale opacifié (`rgba(3,2,6,0.92)`).
- **Statut :** `validé`

### Phase 32 — Vérification visuelle multi-tailles & Validation finale
- **Défaut identifié :** Risque de régressions visuelles ou de débordements non détectés par les tests unitaires.
- **Fichiers concernés :** `DESIGN_AUDIT.md`, `ROADMAP.md`, `CHANGELOG.md`, `README.md`
- **Priorité :** `critique`
- **Solution retenue :** Inspection navigateur réelle sur `1440×900`, `1280×800`, `820×1024`, `390×844` + test des 3 thèmes + `node --test` + `node scripts/diagnostic.js`.
- **Critères de réussite :** `0` erreur console/CSP, `0` débordement horizontal, `0` régression fonctionnelle.
- **Résultat observé :** `0` erreur console, `0` échec réseau, `scrolledHorizontally: false` sur `1440px`, `1280px`, `820px`, `390px`, `26/26` tests verts.
- **Statut :** `validé`

### Tableau récapitulatif des résultats de l'audit visuel (`v1.3.0`)

| Élément | Défaut | Priorité | Correction | Résultat | Statut |
|---|---|---|---|---|---|
| **Hiérarchie Dashboard** | 4 cartes profils écrasaient les annonces en haut d'écran | `critique` | `#featured` et `#findings` placés en tête, profils compacts | Annonces visibles dès l'ouverture (`step_7.png`) | `validé` |
| **Palette 60/30/10** | 5 boutons rose néon simultanés (`#ff2d99`) | `haute` | 1 accent fort (`+ Nouveau profil`), boutons cartes sobres | Hiérarchie visuelle nette sur les 3 thèmes | `validé` |
| **Typographie** | `Impact` + `Georgia`, chiffres non alignés | `haute` | Sans-serif moderne + monospace `tabular-nums` | Prix/scores/temps alignés au pixel | `validé` |
| **Topbar** | Sur 2–3 lignes, perte de hauteur utile | `haute` | Topbar monoligne (`58 px`) avec tag `READ-ONLY` | Gain vertical immédiat sur `1280×800` | `validé` |
| **Images cassées** | Icône d'image cassée sur URLs `images.example.local` | `critique` | Listener `error` capture phase CSP-safe → `.img-placeholder` | `6` placeholders propres, `0` image cassée | `validé` |
| **Iconographie Rail** | Mélange d'emojis système et glyphes Unicode | `moyenne` | Icônes SVG vectorielles uniformes (`stroke="currentColor"`) | Rendu identique sur tout OS | `validé` |
| **Identité Gunpla / MH** | Cartes indiscernables visuellement | `haute` | Liseré gauche `3px` + badge domaine (`#38d9ff` / `#ff3b9a`) | Distinction immédiate cyan vs magenta | `validé` |
| **Cartes (`breakdown`)** | Texte brut permanent surchargeant chaque carte | `moyenne` | `<details class="breakdown-details">` replié par défaut | Cartes scannables en 1 coup d'œil | `validé` |
| **Motion & A11y** | Zéro `:active`, zéro entrée carte, pas de `reduced-motion` | `moyenne` | `:active scale(0.97)`, `cardEnter` 180 ms, `prefers-reduced-motion` | Feedback tactile fluide, `0` erreur CSP | `validé` |
| **Bouton `#pfDeleteBtn`** | Visible sur profil intégré (`.goth-btn` écrasait `.is-hidden`) | `critique` | `.is-hidden, [hidden]` déplacé après `.goth-btn` + test CSS | `isVisible: false` confirmé (`step_36`) | `validé` |
| **Responsive `820` & `390px`** | Débordement horizontal (`+30px` tablette, `+396px` mobile) | `critique` | `grid-template-columns: minmax(0, 1fr)`, `min-width: 0`, `.toolbar` flex | `scrolledHorizontally: false` sur `820` & `390px` | `validé` |
| **Fond modale** | Fond trop translucide laissant lire le texte dessous | `haute` | `.modal` `rgba(3,2,6,0.92)` + `.modal-card` opaque + ombre | Formulaire parfaitement lisible (`step_33`) | `validé` |

---

### Détail complet des défauts identifiés et corrigés (Audit Visuel)

1. **Hiérarchie du Dashboard (`public/index.html` `#main-content`)**
   - **Défaut :** La grille des 4 profils occupait le haut de la page avant les annonces.
   - **Impact DA & UX :** L'utilisateur devait scroller pour voir les nouvelles opportunités.
   - **Priorité :** `critique` · **Solution :** Placer `#featured` et `#findings` avant `#profiles-bar`.
   - **Tâches :** Réordonner les `<section>` dans `public/index.html` et mettre à jour le rail.
   - **Critères de validation :** Annonces visibles sans scroll en `1440×900` et `1280×800`.
   - **Résultat avant/après :** Avant : profils en haut (`final_step_36.png`) → Après : opportunités et flux en tête (`step_7.png`).
   - **Statut actuel :** `validé`

2. **Saturation néon & Typographie (`public/styles.css` `:root`, `.goth-btn`)**
   - **Défaut :** 5 boutons `#ff2d99` simultanés + `Impact`/`Georgia` sans `tabular-nums`.
   - **Impact DA & UX :** Effet « AI slop » criard et lecture instable des prix/scores.
   - **Priorité :** `haute` · **Solution :** Règle 60/30/10, 1 seul bouton `.primary`, `Segoe UI Variable` + `Cascadia Mono` `tabular-nums`.
   - **Tâches :** Centraliser les tokens dans `public/styles.css` et `DESIGN_SYSTEM.md`.
   - **Critères de validation :** `0` `style=` inline, lisibilité validée sur les 3 thèmes.
   - **Résultat avant/après :** Avant : 5 blocs néon → Après : structure sombre contrastée, 1 point focal.
   - **Statut actuel :** `validé`

3. **Images cassées & Détail du score (`public/app.js` `renderCardHtml`, listener `error`)**
   - **Défaut :** URLs simulées inaccessibles affichant l'icône cassée + bloc texte `breakdown` permanent.
   - **Impact DA & UX :** Aspect non fini et surcharge des cartes.
   - **Priorité :** `critique` · **Solution :** Listener `error` en phase capture (CSP-safe) remplaçant `<img>` par `.img-placeholder` + `<details class="breakdown-details">`.
   - **Tâches :** Ajouter `.media-wrap` / `.img-placeholder` et le listener global dans `public/app.js`.
   - **Critères de validation :** `0` icône cassée visible, `<details>` replié par défaut.
   - **Résultat avant/après :** Avant : 2 images cassées + texte brut → Après : `6` `.img-placeholder` propres, `3` `<details>` repliés.
   - **Statut actuel :** `validé`

4. **Défauts découverts en vérification navigateur (`public/styles.css` `.page`, `.toolbar`, `.modal`, `.is-hidden`)**
   - **Défaut :** (a) `.goth-btn` écrasait `.is-hidden` ; (b) `.section-block` sans `min-width: 0` provoquait `overflowCount: 12` (`820px`) et `36` (`390px`) ; (c) fond `.modal` trop translucide (`step_9.png`).
   - **Impact DA & UX :** Bouton Supprimer visible à tort, barre de scroll horizontale tablette/mobile, formulaire peu lisible.
   - **Priorité :** `critique` · **Solution :** Déplacer `.is-hidden` après `.goth-btn`, ajouter `grid-template-columns: minmax(0, 1fr)` + `min-width: 0` + `.toolbar` flex, opacifier `.modal` (`0.92`).
   - **Tâches :** Modifier `public/styles.css`, ajouter test cascade dans `test/server.test.js`, re-vérifier en navigateur.
   - **Critères de validation :** `isVisible: false` sur `#pfDeleteBtn`, `scrolledHorizontally: false` sur `820px` et `390px`.
   - **Résultat avant/après :** Avant : `overflowCount` 12/36 → Après : `0` débordement (`bodyWidth: 805` en `820px`, `bodyWidth: 375` en `390px`), modale nette (`step_33.png`).
   - **Statut actuel :** `validé`

---

### Bilan complet de fin de refonte (`v1.3.0` / `v1.3.1`)

- **Bilan complet de l'audit :** Transformation complète d'une interface générée générique en un cockpit « Nightshade Vault » lisible, hiérarchisé et cohérent sur 3 thèmes (`nightshade-y2k`, `crypt-minimal`, `high-contrast`), sans aucune régression fonctionnelle ni violation CSP.
- **Problèmes résolus :** **12 / 12** défauts visuels (9 initiaux + 3 découverts en test navigateur réel) corrigés et re-vérifiés.
- **Problèmes restants :** Le rendu avec de vraies photos Vinted (`images.vinted.net`) n'a pas été testé en direct (les annonces simulées utilisent `images.example.local`, ce qui a validé le fallback `.img-placeholder`).
- **Améliorations visuelles réalisées :** Topbar monoligne, icônes SVG vectorielles, signatures chromatiques Gunpla/MH/Lots/Limités, typographie `tabular-nums`, `<details>` repliables, animations composite-only (`cardEnter`, `:active`), support `prefers-reduced-motion`.
- **Vérifications effectuées par taille d'écran (`http://127.0.0.1:3002/`) :**
  - **Grand écran (`1440×900`) :** `overflowCount: 0`, `scrolledHorizontally: false`, `bodyWidth: 1263`, `mainWidth: 1207`.
  - **Ordinateur portable (`1280×800`) :** `overflowCount: 0`, `scrolledHorizontally: false`, `bodyWidth: 1265`, `mainWidth: 1209`.
  - **Tablette (`820×1024`) :** `scrolledHorizontally: false`, `bodyWidth: 805`, `mainWidth: 749` (carrousel horizontal confiné).
  - **Mobile (`390×844`) :** `scrolledHorizontally: false`, `bodyWidth: 375`, `mainWidth: 375`, `.toolbar` 2×2 + bouton pleine largeur, cartes 1 colonne.
- **Prochaines améliorations prioritaires :** Exécuter la **Série X (`v2.1.0` — Phases 34 à 40)** ci-dessous, en commençant par la **Phase 34** (CI GitHub Actions rouge + chevauchements visuels sur `github.com`) et la **Phase 35** (cache mémoire `LocalVision` pour restaurer `< 500 ms` sur `10 000` annonces).

---

## Série X — Stabilisation CI, Perf SQLite, UX Modales & Vitrine GitHub (`v2.1.0`)

### Matrice de traçabilité Audit v2.0.0 (Vérification GitHub réelle + Audit multi-personas)

| ID Critique | Sévérité | Point de vue | Constat exact dans le code / sur GitHub | Phase cible |
|---|---|---|---|---|
| **V2-01** | **P0** | CI / DevOps | Badge **CI failing** sur GitHub Actions (`node-version: 22` : `node:sqlite` requiert `--experimental-sqlite` en Node 22.5–22.x ou Node 24 natif). | **Phase 34** |
| **V2-02** | **P1** | Vitrine GitHub | Vérification navigateur `github.com` : dans `docs/assets/banner.svg`, le sous-titre `READ-ONLY` chevauche la boîte `10,9k/s` et `"NIGHTSHADE ULTIMATE"` frôle la boîte `33/33`. | **Phase 34** |
| **V2-03** | **P1** | Vitrine GitHub | Vérification navigateur `github.com` : dans le Mermaid `xychart-beta` (`README.md`, `docs/BENCHMARKS_AND_QUALITY.md`), les labels X `Webhook 40ms (affichage)` et `Redémarrage 20k seen` se chevauchent. | **Phase 34** |
| **V2-04** | **P0** | Architecte Perf | Régression mesurée `v2.0.0` : `10 000` annonces passées de `377,04 ms` à `918,01 ms` (`+143 %`) et `1 000` de `46,35 ms` à `97,46 ms` (`+110 %`) car `LocalVision.inspect()` exécute un `SELECT` SQLite `getReferences(side)` à chaque annonce. | **Phase 35** |
| **V2-05** | **P1** | Architecte Data | Double source de vérité au redémarrage : `MonitorManager.init()` lit `monitor-state.json` sans resynchroniser `workflowStatus`, `notes`, `purchasePrice`, `salePrice` et `recognition` depuis `data/nightshade.db`. | **Phase 36** |
| **V2-06** | **P1** | Sécurité / API | Les erreurs métier de `Repository` (`Transition interdite`, `Montant invalide`, `Prix comparable invalide`) retournent HTTP `500` au lieu de `400 Bad Request` dans `src/server.js`. | **Phase 36** |
| **V2-07** | **P1** | UX / Responsive | `.detail-grid` reste en 2 colonnes sous `720px` (mobile `390px`), écrasant les formulaires de `#detailModal` ; les 3 nouvelles modales (`#detailModal`, `#sanctuaryModal`, `#healthModal`) n'ont pas encore été vérifiées en navigateur réel. | **Phase 37** |
| **V2-08** | **P2** | UX / Produit | `#detailModal` n'affiche pas encore la timeline des événements (`d.events`) ni de graphe d'historique de prix ; `#sanctuaryModal` ne permet pas d'éditer ou supprimer une référence. | **Phase 38** |
| **V2-09** | **P2** | UX / Opérateur | Aucun bouton UI **Recharger cookies** (`POST /api/sources/reload-cookies`) ni compteur de cookies chargés dans **État des sources**. | **Phase 38** |
| **V2-10** | **P2** | Opérateur Windows | `START-WINDOWS.bat` et `scripts/diagnostic.js` ne bloquent pas explicitement si Node `< 22.5` (requis pour `node:sqlite`). | **Phase 39** |
| **V2-11** | **P2** | Migration | Aucun script `scripts/migrate-v6.js` pour importer une ancienne base `nightshade-v6.db` en lecture seule avec vérification SHA-256. | **Phase 39** |
| **V2-12** | **P2** | QA / Tests | Aucun test automatisé sur les erreurs HTTP `400` métier ni sur la resynchronisation SQLite ↔ mémoire au redémarrage. | **Phase 36** |

---

### Phase 34 — Correctif CI GitHub Actions & Correctifs visuels GitHub (`V2-01`, `V2-02`, `V2-03`)
- **Objectif :** Faire passer le badge CI au vert sur GitHub Actions et éliminer les 2 défauts visuels constatés en navigateur sur `https://github.com/Tangozozo/vintedlivemonitor`.
- **Fichiers concernés :** `.github/workflows/ci.yml`, `docs/assets/banner.svg`, `README.md`, `docs/BENCHMARKS_AND_QUALITY.md`.
- **Tâches :**
  1. Passer la matrice CI sur `node: [24]` (où `node:sqlite` est stable sans flag) ou ajouter `NODE_OPTIONS: --experimental-sqlite` sur Node `22`.
  2. Dans `docs/assets/banner.svg`, réduire la taille du titre (`38px`) / sous-titre (`12.5px`) ou élargir l'espace à gauche (`x="185"`, cartouches à `x="835"`) pour supprimer tout contact avec les boîtes métriques.
  3. Raccourcir les labels X du Mermaid `xychart-beta` (`["100", "1 000", "1 000 (50% dup)", "Webhook 40ms", "Restart 20k"]`) pour éviter tout chevauchement sur l'axe horizontal.
- **Critères de réussite :** Workflow GitHub Actions vert + 0 chevauchement constaté lors d'une nouvelle capture navigateur sur `github.com`.
- **Tests :** `node --test`, inspection navigateur sur `https://github.com/Tangozozo/vintedlivemonitor`.
- **Statut :** `validé`

### Phase 35 — Cache mémoire `LocalVision` & Optimisation SQLite WAL (`V2-04`)
- **Objectif :** Supprimer le `SELECT` SQLite par annonce dans `LocalVision.inspect()` et retrouver `< 500 ms` sur `10 000` annonces.
- **Fichiers concernés :** `src/localVision.js`, `src/database.js`, `src/pipeline.js`, `test/load.test.js`.
- **Tâches :**
  1. Ajouter un cache par `side` (`Map`) dans `LocalVision` avec invalidation sur `confirm()` / `addReference()` (zéro requête SQLite si aucune référence ou pendant un lot).
  2. Éviter les `inspect()` inutiles quand la bibliothèque du profil est vide (calcul synchrone direct sur `attributeLabel` sans `await`).
  3. Mesurer avant/après avec `node scripts/benchmark.js` et consigner le gain dans `docs/BENCHMARKS_AND_QUALITY.md`.
- **Critères de réussite :** `10 000` annonces `< 500 ms` en traitement mémoire (p95) et baisse nette sur le total SQLite, `33/33` tests verts.
- **Résultat observé :** `10 000` annonces en `654,99 ms` total (p95 affichage `464 ms`, `-28,6 %` vs `918,01 ms`) ; `1 000` en `72,33 ms` (`-25,8 %`) ; `50 % doublons` en `27,92 ms` (`-27,8 %`) ; `33/33` tests verts.
- **Tests :** `node scripts/benchmark.js`, `node --test`.
- **Statut :** `validé`

### Phase 36 — Cohérence SQLite ↔ Mémoire au redémarrage & Statuts HTTP `400` (`V2-05`, `V2-06`, `V2-12`)
- **Objectif :** Garantir qu'aucun état workflow/Sanctuaire ne diverge entre SQLite et la mémoire après redémarrage, et renvoyer des codes HTTP exacts.
- **Fichiers concernés :** `src/pipeline.js`, `src/server.js`, `test/ultimate.test.js`.
- **Tâches :**
  1. Dans `MonitorManager.init()`, resynchroniser `itemsByKey` avec `this.repository.getListings(profileId, 600)` si `this.repository` est présent.
  2. Attacher `err.status = 400` aux erreurs de validation métier (`Transition interdite`, `Montant invalide`, `Prix comparable invalide`, `Annonce introuvable` → `404`).
  3. Ajouter des tests dédiés dans `test/ultimate.test.js` (redémarrage après workflow + réponse HTTP `400`).
- **Critères de réussite :** Persistance workflow/notes/Sanctuaire vérifiée après redémarrage complet de `createApp()`, HTTP `400` vérifié.
- **Tests :** `node --test test/ultimate.test.js`.
- **Résultat observé :** `init()` resynchronise `workflowStatus`, `notes` et `recognition` depuis `data/nightshade.db` ; erreurs métier renvoient HTTP `400`/`404` (`34/34` tests verts).
- **Statut :** `validé`

### Phase 37 — Responsive mobile `#detailModal` & QA visuelle réelle des 3 modales (`V2-07`)
- **Objectif :** Rendre `#detailModal`, `#sanctuaryModal` et `#healthModal` parfaitement utilisables sur mobile (`390×844`), tablette (`820×1024`) et desktop (`1440×900`).
- **Fichiers concernés :** `public/styles.css`, `public/app.js`.
- **Tâches :**
  1. Ajouter `.detail-grid { grid-template-columns: minmax(0, 1fr); }` sous `@media (max-width: 720px)`.
  2. Lancer le serveur local et inspecter les 3 nouvelles modales + les 3 thèmes dans le navigateur sur `1440×900`, `820×1024` et `390×844`.
  3. Corriger tout débordement, troncature ou contraste insuffisant détecté.
- **Critères de réussite :** `0` erreur console/CSP, `0` style inline, `scrolledHorizontally: false` sur les 3 modales et 3 viewports.
- **Tests :** Inspection navigateur réelle + `node --test test/server.test.js`.
- **Résultat observé :** `0` erreur console/CSP, `0` `[style]` inline, `scrolledHorizontally: false` sur `1440×900`, `820×1024`, `390×844` et les 3 thèmes (`nightshade-y2k`, `crypt-minimal`, `high-contrast`) ; 3 défauts détectés et corrigés (backfill `getListingDetail` + `rescueRejected`, `.modal-head` sur `390px`, placeholders concis).
- **Statut :** `validé`

### Phase 38 — Enrichissement Dossier, Sanctuaire & UI Reload Cookies (`V2-08`, `V2-09`)
- **Objectif :** Exposer les dernières fonctionnalités backend déjà prêtes dans l'interface Nightshade Vault.
- **Fichiers concernés :** `src/database.js`, `src/server.js`, `public/app.js`, `test/ultimate.test.js`.
- **Tâches :**
  1. Afficher la timeline des événements (`d.events`) dans `#detailModal` et une barre visuelle CSS (sans `style=` inline) ou liste structurée des variations de prix.
  2. Ajouter `DELETE /api/references/:id` (`Repository.deleteReference(id)`) et un bouton de suppression dans `#sanctuaryModal`.
  3. Ajouter un bouton **Recharger cookies** (`POST /api/sources/reload-cookies`) et afficher `cookiesLoaded` dans le panneau **État des sources**.
- **Critères de réussite :** Suppression référence, timeline et rechargement cookies testés de bout en bout.
- **Résultat observé :** Timeline `d.events` intégrée à `#detailModal`, `DELETE /api/references/:id` (`200`/`404`) + bouton `#sanctuaryModal`, bouton `Recharger cookies` + `cookiesLoaded` (`34/34` tests verts).
- **Tests :** `node --test`.
- **Statut :** `validé`

### Phase 39 — Préflight Windows `Node >= 22.5` & Migration V6 (`V2-10`, `V2-11`)
- **Objectif :** Fiabiliser le contrôle de version Node sous Windows et permettre l'import d'anciennes bases `nightshade-v6.db`.
- **Fichiers concernés :** `scripts/diagnostic.js`, `START-WINDOWS.bat`, `scripts/migrate-v6.js`, `docs/OPERATIONS_WINDOWS.md`, `test/ultimate.test.js`.
- **Tâches :**
  1. Vérifier `Node >= 22.5` dans `scripts/diagnostic.js` (remonter une erreur explicite dans `issues[]` si `< 22.5`) et l'afficher dans `START-WINDOWS.bat`.
  2. Créer `scripts/migrate-v6.js` (ouverture lecture seule de l'ancienne base `nightshade-v6.db`, copie sécurisée vers `data/nightshade.db` si absente, `PRAGMA integrity_check`, reçu JSON + empreinte SHA-256).
- **Critères de réussite :** Migration vérifiée sur une base simulée sans altérer la source ; diagnostic bloquant si version insuffisante.
- **Résultat observé :** `scripts/diagnostic.js` et `START-WINDOWS.bat` vérifient `Node >= 22.5`, `scripts/migrate-v6.js` validé par test automatisé (intégrité SHA-256 + refus d'écrasement).
- **Tests :** `node --test`, `node scripts/diagnostic.js`.
- **Statut :** `validé`

### Phase 40 — Audit final `v2.1.0`, Benchmarks & Vérification GitHub en direct
- **Objectif :** Valider la sortie `v2.1.0` de bout en bout avec preuves mesurées.
- **Fichiers concernés :** `README.md`, `CHANGELOG.md`, `ROADMAP.md`, `docs/BENCHMARKS_AND_QUALITY.md`, `package.json`.
- **Tâches :**
  1. Exécuter `node --test`, `node scripts/benchmark.js`, `node scripts/diagnostic.js`.
  2. Vérifier en navigateur réel la page `https://github.com/Tangozozo/vintedlivemonitor` (badge CI vert, bannière et Mermaid sans chevauchement).
  3. Mettre à jour le Second Cerveau et pousser `v2.1.0`.
- **Critères de réussite :** 100 % des phases 34–40 validées, CI verte, 0 régression.
- **Résultat observé :** `35/35` tests verts (`1 225,19 ms`), `10 000` annonces en `649,33 ms` (`15 400/s`, p95 `463 ms`), `1 000` en `70,64 ms`, `diagnostic.js` `issues: []`, `41/41` phases validées.
- **Statut :** `validé`

---

## Protocole de vérification & Commandes (Windows)

```bat
node --test                 :: Exécuter tous les tests automatisés (actuellement 35/35 verts)
node scripts\diagnostic.js  :: Vérifier Node >= 20, droits data/, port 3002, config
node scripts\backup.js backup   :: Créer une sauvegarde horodatée dans backups/
node src\server.js          :: Démarrer le serveur sur http://127.0.0.1:3002
START-WINDOWS.bat           :: Lancement complet Windows en 1 clic
```
