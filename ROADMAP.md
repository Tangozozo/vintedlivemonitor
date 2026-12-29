# ROADMAP — Vinted Monitor (Nightshade Edition)

**Dossier projet :** `c:\Users\lovej\Documents\Moniteur vinted`  
**Version actuelle :** `v1.1.0` · **Runtime :** Node.js >= 20 pur (zéro dépendance npm externe) · **Dernière mise à jour :** `2026-12-29`  
**Périmètre strict :** Lecture seule vis-à-vis de Vinted, aucun contournement anti-bot/CAPTCHA, aucun achat/message/offre automatique.

---

## Tableau de bord exécutif

| Série | Périmètre | Phases | Avancement | Résultat vérifié |
|---|---|---|---|---|
| **Série I — Socle & Produit (`v1.0.0`)** | Inventaire, architecture, profils, pipeline, scoring, notifications, UI Nightshade, Windows, auto-audit | Phases 0 à 10 | **11 / 11 Terminées** | 14/14 tests, 500 annonces en 26,31 ms (p95 25 ms) |
| **Série II — Veille & Innovation (`v1.1.0`)** | Veille concurrentielle, backlog Gunpla/MH, aperçu, rejets repêchables, multi-baisses, digest, latences par étape | Phases 11 à 14 | **4 / 4 Terminées** | 16/16 tests (299,31 ms), 500 annonces en 27,12 ms (p95 26 ms, livraison 100 %) |
| **Série III — Évolutions P2 (`v1.2.0`)** | Synonymes par profil, rotation des backups, export comparables, guide `/api/ingest` | Phase 15 | **Planifiée** | Backlog prêt dans `FEATURE_BACKLOG.md` |

> **Bilan global :** **15 / 15 phases livrées (`v1.1.0`)**. 1 phase d'évolution (`v1.2.0`) planifiée.

---

## Inventaire comparatif des projets existants (Phase 0)

| Projet référence | Éléments réutilisables | Doublons | Limites & défauts | Fonctionnalités manquantes |
|---|---|---|---|---|
| **Dual Radar V4** (`vinted-v4`) | Architecture modulaire (`JsonStore` atomique, `SideEngine`), sécurité locale (`127.0.0.1`, CSRF, CSP, `X-Frame-Options: DENY`), `estimateNet`, classifieurs Gunpla & Monster High, direction artistique Nightshade gothique Y2K, tests `node:test`. | Logique de scan et `buildHeaders` dupliqués conceptuellement avec v3. | Un seul profil actif à la fois ; pas de pause par profil ; dépendance Playwright pour `auth.js` ; pas de contrôle de file asynchrone. | Profils Lots & Éditions limitées & Personnalisés ; filtres marque/taille/état/pays/exclus ; Discord/Telegram ; métriques p95/latence ; auto-audit ; ingestion locale ; thèmes configurables. |
| **Gundam Finder v3** (`vinted-review`) | 4 profils (`gunpla`, `monster_high`, `lots_caves`, `pbandai_rares`), délais triangulaires 90–180 s, pause nocturne 1h–8h, backoff 403/429, arrêt 401. | `server.js` et `monitor.js` dupliquent la boucle catalogue. | `server.js` monolithique ; faille d'injection dans `notify()` PowerShell (`MessageBox`) ; scraping HTML eBay non officiel (`ebayScraper.js`) ; pas de CSRF/CSP ; pas de tests. | Architecture modulaire, file asynchrone, Discord/Telegram, métriques, auto-audit, accessibilité clavier, favoris persistants côté serveur. |
| **Crypt Tracker** (`source-package`) | Même base que Gundam Finder v3 (`server.js` + `server-mh.js`). | Doublon quasi complet de `vinted-review` avec deux serveurs séparés (`3001` et `3002`). | Maintenance en double, pas d'unification multi-profils ni de tests. | Consolidation complète dans un serveur unique multi-profils. |

---

## Série I — Socle, Pipeline & Auto-Audit (`v1.0.0`)

### Phase 0 — Inventaire des anciens projets
- **Objectif** : Auditer les 3 références existantes sans les modifier et poser le plan consolidé.
- **Tâches** : Lecture des fichiers prioritaires, identification des réutilisables, doublons, limites et manquants.
- **Dépendances** : Aucune.
- **Fichiers concernés** : `ROADMAP.md`.
- **Critères de réussite** : Tableau comparatif complet et phases documentées.
- **Tests** : Relecture de cohérence par rapport aux 3 dépôts sources.
- **Résultats obtenus** : Inventaire complet validé ; aucun fichier des anciens projets modifié.
- **Risques et limites** : Le scraping HTML eBay des anciens projets a été volontairement exclu.
- **Statut** : `Terminée`

### Phase 1 — Architecture et choix des sources
- **Objectif** : Construire une base Node.js >= 20 sans dépendance npm externe, lecture seule, avec masquage des secrets.
- **Tâches** : Créer `package.json`, `config.example.json`, `src/utils.js`, `src/store.js`.
- **Dépendances** : Phase 0.
- **Fichiers concernés** : `package.json`, `config.example.json`, `src/utils.js`, `src/store.js`.
- **Critères de réussite** : Zéro dépendance externe, écritures JSON atomiques (`.tmp` + `rename`), `redactSecrets` opérationnel.
- **Tests** : `node --check` + tests de rédaction des secrets dans `test/pipeline.test.js`.
- **Résultats obtenus** : Architecture pure Node `v24.22.0`, écritures atomiques `0o600`, masquage vérifié.
- **Risques et limites** : Vinted ne fournit pas d'API publique ouverte.
- **Statut** : `Terminée`

### Phase 2 — Modèle de données et profils
- **Objectif** : Supporter Gunpla, Monster High, Lots & débarras, Éditions limitées et profils personnalisés.
- **Tâches** : Modéliser les filtres (mots-clés inclus/exclus, marques, tailles, états, pays, prix min/max, score min, délais, pause nocturne, frais).
- **Dépendances** : Phase 1.
- **Fichiers concernés** : `src/profiles.js`.
- **Critères de réussite** : Validation, bornage des délais (plancher 30 s) et CRUD profils personnalisés.
- **Tests** : `test/classifier.test.js`, `test/server.test.js`.
- **Résultats obtenus** : 4 profils intégrés + création/édition/suppression de profils personnalisés validés.
- **Risques et limites** : Certains champs (taille, pays) peuvent être absents selon les annonces reçues.
- **Statut** : `Terminée`

### Phase 3 — Réception des annonces
- **Objectif** : Connecteurs passifs (`VintedCatalogSource`, `LocalFeedSource`, `SimulatorSource`) et garde-fou `AntiBlockGuard`.
- **Tâches** : Détection HTTP 401/403/429 et marqueurs anti-bot/CAPTCHA, suspension automatique sans contournement, ingestion `/api/ingest`.
- **Dépendances** : Phases 1, 2.
- **Fichiers concernés** : `src/sources.js`.
- **Critères de réussite** : Suspension immédiate sur blocage, exposition claire de l'état au tableau de bord.
- **Tests** : Test `AntiBlockGuard` sur HTTP 403 + marqueur Cloudflare dans `test/pipeline.test.js`.
- **Résultats obtenus** : `AntiBlockGuard` suspend proprement sans fuite de secrets ni contournement.
- **Risques et limites** : Sans `cookies.json` valide, le mode `Catalogue Vinted` est bloqué par Vinted ; utiliser `/api/ingest` ou `Simulateur local`.
- **Statut** : `Terminée`

### Phase 4 — Déduplication et historique
- **Objectif** : Pipeline asynchrone à file d'attente (`Réception → Normalisation → Déduplication → Classement → Notification → Stockage`).
- **Tâches** : Déduplication persistante (`profileId:itemId`), baisses de prix, favoris persistants, reprise après redémarrage, multi-profils simultanés.
- **Dépendances** : Phases 2, 3.
- **Fichiers concernés** : `src/pipeline.js`.
- **Critères de réussite** : Zéro doublon après redémarrage, détection des baisses, contrôle `start`/`pause`/`stop`/`scan`.
- **Tests** : `test/pipeline.test.js`.
- **Résultats obtenus** : Déduplication persistante, favoris et reprise vérifiés après réinstanciation complète.
- **Risques et limites** : Jeu `seen` borné à 20 000 IDs et historique UI à 600 annonces pour maîtriser la taille disque.
- **Statut** : `Terminée`

### Phase 5 — Classement et valorisation
- **Objectif** : Score explicable (`breakdown[]`), confiance, statut `uncertain` et estimation de marge uniquement sur références fiables.
- **Tâches** : Classifieurs Gunpla, Monster High, Lots, Éditions limitées, Custom, et `estimateMargin`.
- **Dépendances** : Phase 2.
- **Fichiers concernés** : `src/classifier.js`, `src/valuation.js`.
- **Critères de réussite** : Explications point par point, `null` si aucun comparable autorisé.
- **Tests** : `test/classifier.test.js`, `test/valuation.test.js`.
- **Résultats obtenus** : 8 tests classifieur + 2 tests valorisation passés.
- **Risques et limites** : La précision dépend de la qualité des titres et descriptions vendeurs.
- **Statut** : `Terminée`

### Phase 6 — Notifications
- **Objectif** : Notifications locales (SSE + navigateur), Discord webhook et Telegram Bot API facultatifs, asynchrones et isolés.
- **Tâches** : File de notification non bloquante avec photo, prix, titre, lien, badge baisse de prix et rédaction des secrets.
- **Dépendances** : Phase 4.
- **Fichiers concernés** : `src/notifier.js`.
- **Critères de réussite** : Un canal en échec ne bloque ni le pipeline ni les autres canaux.
- **Tests** : Test d'échec simulé Discord/Telegram dans `test/pipeline.test.js`.
- **Résultats obtenus** : Canal local livré même si Discord/Telegram renvoient HTTP 500 ; secrets masqués.
- **Risques et limites** : Discord/Telegram nécessitent une connexion sortante et des jetons fournis par l'utilisateur.
- **Statut** : `Terminée`

### Phase 7 — Tableau de bord
- **Objectif** : Interface Nightshade gothique Y2K configurable (3 thèmes), responsive PC/mobile, accessible au clavier.
- **Tâches** : Cockpit multi-profils, sélection, flux, filtres, favoris, sources, notifications, métriques/audit, modales accessibles.
- **Dépendances** : Phases 4, 5, 6.
- **Fichiers concernés** : `src/server.js`, `public/index.html`, `public/styles.css`, `public/app.js`.
- **Critères de réussite** : CSRF + CSP stricts, `:focus-visible`, `Escape`, responsive validé par structure CSS.
- **Tests** : `test/server.test.js`.
- **Résultats obtenus** : Serveur HTTP + SSE + CSRF 403 vérifiés.
- **Risques et limites** : Les notifications navigateur requièrent l'accord de l'utilisateur dans son navigateur.
- **Statut** : `Terminée`

### Phase 8 — Tests et mesures de performance
- **Objectif** : Couvrir tous les scénarios critiques avec données simulées et mesurer les performances réelles.
- **Tâches** : Écrire et exécuter `test/*.test.js` et un benchmark reproductible sur 500 annonces.
- **Dépendances** : Phases 1 à 7.
- **Fichiers concernés** : `test/classifier.test.js`, `test/valuation.test.js`, `test/pipeline.test.js`, `test/server.test.js`.
- **Critères de réussite** : 100 % de tests verts et métriques p95 mesurées.
- **Tests** : `node --test`.
- **Résultats obtenus** : 14/14 tests verts (269,39 ms) en v1.0.0 ; 500 annonces en 26,31 ms (médiane 15 ms, p95 25 ms).
- **Risques et limites** : Données réseau simulées pour garantir la reproductibilité et le respect des CGU.
- **Statut** : `Terminée`

### Phase 9 — Installation Windows et documentation
- **Objectif** : Fournir un démarrage clé en main sur Windows, diagnostic, sauvegarde/restauration et documentation transparente.
- **Tâches** : Créer `START-WINDOWS.bat`, `scripts/diagnostic.js`, `scripts/backup.js`, `README.md`, `CHANGELOG.md`.
- **Dépendances** : Phase 8.
- **Fichiers concernés** : `START-WINDOWS.bat`, `scripts/diagnostic.js`, `scripts/backup.js`, `README.md`, `CHANGELOG.md`.
- **Critères de réussite** : Lancement direct via `node` (sans dépendre de `npm.ps1`), diagnostic sans erreur, backup vérifié.
- **Tests** : `node scripts/diagnostic.js`, `node scripts/backup.js backup`.
- **Résultats obtenus** : Diagnostic OK (`Node v24.22.0`, port 3002 libre, `issues: []`), sauvegarde créée dans `backups/`.
- **Risques et limites** : PowerShell bloque `npm.ps1` sur certaines configurations Windows ; `START-WINDOWS.bat` contourne ce problème en appelant `node` directement.
- **Statut** : `Terminée`

### Phase 10 — Observation et amélioration continue
- **Objectif** : Boucle permanente d'auto-audit (latence, p95, mémoire, stockage, file, doublons, erreurs, signalements).
- **Tâches** : Implémenter `src/metrics.js`, détecter les régressions entre audits, générer `QUALITY_REPORT.md`.
- **Dépendances** : Phase 8.
- **Fichiers concernés** : `src/metrics.js`, `QUALITY_REPORT.md`.
- **Critères de réussite** : Détection de régression testée, ajustements locaux bornés aux délais.
- **Tests** : Test de détection de régression dans `test/pipeline.test.js`.
- **Résultats obtenus** : Auto-audit fonctionnel avec historique persisté dans `data/metrics-history.json`.
- **Risques et limites** : Aucune modification autonome du code en production.
- **Statut** : `Terminée`

---

## Série II — Veille concurrentielle, Innovation & Performance Mesurable (`v1.1.0`)

### Phase 11 — Veille concurrentielle & Matrice comparative
- **Objectif** : Étudier les concurrents publics (Vinted officiel, InstantAlert, Snipio/SNYPD/SnipeKit, SnipeIT, `vinted-sniper`, `jasp-nerd/vinted-bot`, `Vintrack`, `vinted-monitoring-bot`) en distinguant faits vérifiés et affirmations commerciales.
- **Tâches** : Recherches web datées (`2026-12-29`), rédaction des 8 fiches et de la matrice comparative à 13 critères.
- **Dépendances** : Aucune.
- **Fichiers concernés** : `COMPETITOR_ANALYSIS.md`.
- **Critères de réussite** : 8 références analysées, usage explicite de `inconnu` quand l'info manque, aucune vitesse marketing présentée comme mesure indépendante.
- **Tests** : Relecture factuelle complète.
- **Résultats obtenus** : Matrice 13 critères et 8 fiches publiques livrées.
- **Risques et limites** : Les latences réelles des outils commerciaux fermés restent non publiées (`inconnu`).
- **Statut** : `Terminée`

### Phase 12 — Backlog d'innovation priorisé (Gunpla & Monster High)
- **Objectif** : Extraire les meilleures idées fonctionnelles sans copier de code propriétaire et les prioriser pour Gunpla & Monster High.
- **Tâches** : Rédiger `FEATURE_BACKLOG.md` avec source, besoin, valeur, difficulté, dépendances, critère de réussite, priorité et méthode de validation.
- **Dépendances** : Phase 11.
- **Fichiers concernés** : `FEATURE_BACKLOG.md`.
- **Critères de réussite** : 11 fonctionnalités évaluées (P0/P1/P2).
- **Tests** : Alignement complet avec les implémentations de la Phase 13.
- **Résultats obtenus** : Backlog priorisé livré ; 9 fonctionnalités P0/P1 sélectionnées pour `v1.1.0`, 2 P2 planifiées pour `v1.2.0`.
- **Risques et limites** : Filtre IA sur image (P2) écarté en v1.1.0 pour préserver le coût 0 € et zéro dépendance externe.
- **Statut** : `Terminée`

### Phase 13 — Implémentation des améliorations P0/P1 & latences par étape
- **Objectif** : Implémenter les améliorations haute valeur / faible complexité et mesurer séparément chaque étape du pipeline.
- **Tâches** :
  - Aperçu avant activation (`previewProfile` + `POST /api/profiles/:id/preview`).
  - Quarantaine des 100 derniers rejets + repêchage en 1 clic (`rescueRejected` + `POST /api/rejected/:id/rescue`).
  - Historique complet des changements de prix (`priceHistory[]`).
  - Retour utilisateur `👍 Pertinent` / `⚑ Non pertinent` + `precisionRatePct`.
  - Notifications prioritaires vs mode regroupé (`digestMode`, `priorityScore`, `flushDigest`) + `deliveryRatePct`.
  - Export/Import JSON des profils (`GET /api/profiles/export`, `POST /api/profiles/import`).
  - Vendeurs bloqués (`blockedSellers`) et prix max incluant frais acheteur (`maxPriceIncludesBuyerFee`).
  - Mesures séparées : Réception, Classement, File, Notification.
- **Dépendances** : Phase 12.
- **Fichiers concernés** : `src/profiles.js`, `src/classifier.js`, `src/notifier.js`, `src/metrics.js`, `src/pipeline.js`, `src/server.js`, `public/index.html`, `public/app.js`.
- **Critères de réussite** : Zéro régression sur v1.0.0, toutes les nouvelles fonctions exposées dans l'API et l'UI.
- **Tests** : `node --check` sur tous les modules + nouveaux tests unitaires et HTTP.
- **Résultats obtenus** : Toutes les fonctionnalités P0/P1 implémentées et intégrées dans l'interface Nightshade.
- **Risques et limites** : L'aperçu utilise par défaut l'échantillon du simulateur si aucun lot n'est fourni en paramètre.
- **Statut** : `Terminée`

### Phase 14 — Validation finale, Benchmark avant/après & Rapport comparatif
- **Objectif** : Exécuter toute la suite de tests, mesurer les performances avant (v1.0.0) et après (v1.1.0), vérifier Windows et mettre à jour la documentation.
- **Tâches** : Enrichir `test/*.test.js`, exécuter `node --test`, benchmark 500 annonces, `node scripts/diagnostic.js`, mettre à jour `QUALITY_REPORT.md`, `CHANGELOG.md`, `README.md` et le Second Cerveau.
- **Dépendances** : Phase 13.
- **Fichiers concernés** : `test/*.test.js`, `QUALITY_REPORT.md`, `CHANGELOG.md`, `README.md`, `ROADMAP.md`.
- **Critères de réussite** : 100 % des tests verts, latence p95 stable, comparaison honnête avec les concurrents.
- **Tests** : `node --test`, `node scripts/diagnostic.js`, benchmark 500 annonces + 10 requêtes `/api/state`.
- **Résultats obtenus** : **16 / 16 tests passés** (299,31 ms), lot 500 annonces en **27,12 ms** (médiane **16 ms**, p95 **26 ms**, classement p95 **0,05 ms**, notification p95 **0,01 ms**, livraison **100 %**, heap **13,35 Mo**).
- **Risques et limites** : Aucun appel réseau réel vers Vinted/Discord/Telegram exécuté pendant les tests automatisés.
- **Statut** : `Terminée`

---

## Série III — Évolutions planifiées (`v1.2.0`)

### Phase 15 — Affinage sémantique, rotation des sauvegardes & intégration flux
- **Objectif** : Réduire les cas `uncertain` sur les abréviations vendeurs et automatiser l'hygiène disque.
- **Tâches** :
  1. Dictionnaire de synonymes configurable par profil (`synonyms` dans `src/profiles.js` et `src/classifier.js`, ex. `mh → monster high`, `rx78 → rx-78`).
  2. Rotation automatique dans `scripts/backup.js` (conserver les 10 dernières sauvegardes).
  3. Export JSON des comparables vérifiés depuis les favoris utilisateur.
  4. Exemple prêt à l'emploi de connecteur local poussant des alertes autorisées vers `POST /api/ingest`.
- **Dépendances** : Phase 14.
- **Fichiers concernés** : `src/profiles.js`, `src/classifier.js`, `scripts/backup.js`, `src/server.js`, `README.md`.
- **Critères de réussite** : Réduction mesurée du taux d'`uncertain` sur un jeu de test à abréviations, rotation vérifiée à 10 archives max.
- **Tests** : Nouveaux cas dans `test/classifier.test.js` et test unitaire de rotation dans `scripts/backup.js`.
- **Résultats obtenus** : À planifier après retour d'usage réel de `v1.1.0`.
- **Risques et limites** : Trop de synonymes larges peuvent augmenter les faux positifs ; maintenir un score d'incertitude si ambiguïté.
- **Statut** : `Planifiée`

---

## Protocole de vérification & Commandes (Windows)

```bat
node --test                 :: Exécuter les 16 tests automatisés (attendu : 16/16 verts)
node scripts\diagnostic.js  :: Vérifier Node >= 20, droits data/, port 3002, config
node scripts\backup.js backup   :: Créer une sauvegarde horodatée dans backups/
node src\server.js          :: Démarrer le serveur sur http://127.0.0.1:3002
START-WINDOWS.bat           :: Lancement complet Windows en 1 clic
```
