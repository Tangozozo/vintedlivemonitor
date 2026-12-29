# PERFORMANCE_AUDIT — Audit d'Optimisation Profonde (`v1.2.0`)

**Date :** `2026-12-29` · **Environnement :** Windows (`win32`), Node.js `v24.22.0`, zéro dépendance externe.  
**Méthodologie :** Mesure baseline reproductible avant modification → identification des goulets → correctifs ciblés → validation `node --test` (`25/25`) → mesure finale.

---

## 1. Goulets d'étranglement identifiés et solutions appliquées

| Module | Problème mesuré avant optimisation | Solution implémentée | Gain vérifié |
|---|---|---|---|
| **Pipeline ↔ Notifieur** ([src/pipeline.js](src/pipeline.js), [src/notifier.js](src/notifier.js)) | `await this.notifier.enqueue(...)` bloquait `processQueue()` ; un webhook lent à `40 ms` faisait chuter le débit à `21 annonces/s` (p95 `895 ms`). | Découplage complet (diffusion `item` immédiate avant envoi async sans `await`), file bornée (`maxQueueSize = 500`), concurrence bornée `concurrency = 4` et `whenIdle()`. | Pipeline affichage : `941,42 ms → 1,21 ms` (**778×**). Livraison totale : `941,42 ms → 250,09 ms` (**3,76×**). |
| **Classifieur** ([src/classifier.js](src/classifier.js)) | `matchesTerm()` recompilait `new RegExp(...)` à chaque mot exclu / défaut sur chaque annonce. | Cache borné `REGEX_CACHE` (`Map`, max `512` entrées) en `O(1)`. | `10 000` annonces : CPU `749 ms → 499 ms` (**-33 %**), durée `621,64 ms → 377,04 ms`. |
| **Indexation & Allocations** ([src/pipeline.js](src/pipeline.js)) | `this.items.find(...)` en `O(n)` sur baisses de prix/feedback + `slice(0, 600)` recopiant tout le tableau à chaque ajout. | Index `this.itemsByKey` (`Map` `O(1)`) + troncature en place via `pop()`. | `1 000` annonces : `72,20 ms → 46,35 ms` (**-35,8 %**). |
| **Persistance JSON** ([src/store.js](src/store.js)) | `JSON.stringify(value, null, 2)` sur `20 000` entrées `seen` + `prices` générait des fichiers lourds et lents à écrire. | Option `{ compact: true }` sur `monitor-state.json` (`JSON.stringify(value)`). | Redémarrage `20k seen` + `600 items` en **`12,89 ms`**. |
| **Interface SSE** ([public/app.js](public/app.js)) | L'événement SSE `state` ignorait `e.data` et déclenchait un second `fetch('/api/state')` ; images chargées sans lazy-loading. | Consommation directe de `JSON.parse(e.data)` sur `state` et insertion incrémentale sur `item` + `loading="lazy" decoding="async"`. | Suppression du double aller-retour HTTP sur chaque événement SSE. |
| **Métriques p99** ([src/metrics.js](src/metrics.js)) | Absence de suivi `p99`, de délai `réception → affichage` et de détection de régression `p99`. | Ajout `latencyP99Ms`, `classificationP99Ms`, `queueLagP99Ms`, `notificationP99Ms`, `displayMedianMs`/`displayP95Ms`, `throughputPerSec` et alerte `p99` dans `runAudit()`. | Visibilité complète sur les queues de distribution. |

---

## 2. Distinction délais internes vs délais externes & mesures non disponibles

- **Délais internes (mesurés et maîtrisés)** : `normalizeListing`, `classifyItem`, `estimateMargin`, `queueLag`, `display`, `JsonStore.write` (`0,03 ms` p95 de classement, `1–44 ms` p95 jusqu'à `1 000` annonces).
- **Délais externes (hors contrôle applicatif)** : temps de réponse réseau de `vinted.fr`, délais de polling imposés par les CGU (`90–180 s` par défaut, plancher `30 s`, pause nocturne), latence des serveurs Discord/Telegram.
- **Mesures impossibles à obtenir dans ce périmètre** : latence réelle de propagation côté serveurs Vinted (entre la mise en ligne vendeur et l'apparition dans l'API catalogue publique) — non mesurable sans horodatage serveur fiable en temps réel et sans scraping continu interdit.

---

## 3. Limites restantes & prochaines pistes

1. **Rendu DOM complet sur `render()`** : `public/app.js` reconstruit encore `innerHTML` des grilles lors de `state` / `item` ; un rendu différentiel par carte (Phase 20–21 de la Série V) réduira les recalculs de layout sur très longues sessions.
2. **Persistance asynchrone sous rafale** : `scanProfile()` appelle `persist()` une fois par cycle (regroupé), mais `ingestLocal()` écrit à chaque appel HTTP ; un debounce `persist` (ex. `1000 ms`) pourrait être ajouté si `/api/ingest` reçoit > 50 requêtes/s.
