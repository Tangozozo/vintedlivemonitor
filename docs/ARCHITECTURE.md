# Architecture Technique — Nightshade Ultimate Ascended (`v2.1.0`)

> [← Retour au README](../README.md) · [Architecture](ARCHITECTURE.md) · [API](API_REFERENCE.md) · [Scoring & Données](SCORING_AND_DATA_MODEL.md) · [Sécurité & CGU](SECURITY_AND_COMPLIANCE.md) · [Benchmarks](BENCHMARKS_AND_QUALITY.md) · [Windows](OPERATIONS_WINDOWS.md)


**Source de vérité :** Code exécutable dans `src/`, `public/`, `scripts/` et `test/` (Node.js `>= 22.5` avec `node:sqlite`, testé sur `v24.22.0`, zéro dépendance npm externe).

---

## 1. Vue d'ensemble des modules

```mermaid
flowchart LR
  subgraph Sources["1. Sources Passives (src/sources.js)"]
    VC["VintedCatalogSource (lecture seule)"]
    LF["LocalFeedSource (/api/ingest)"]
    SM["SimulatorSource (SAMPLE_ITEMS)"]
    ABG["AntiBlockGuard (401/403/429/CAPTCHA)"]
    VC --> ABG
  end

  subgraph Core["2. Pipeline Asynchrone (src/pipeline.js)"]
    Q["File d'attente (queue[])"]
    N["Normalisation (normalizeListing)"]
    D["Déduplication (seen + prices)"]
    C["Classement (classifyItem)"]
    V["Valorisation (estimateMargin)"]
    R["Quarantaine Rejets (rejectedItems[])"]
    Q --> N --> D --> C
    C -->|Rejeté| R
    C -->|Retenu / Incertain| V
  end

  subgraph Ops["3. Sorties & Persistance"]
    NOTIF["Notifier (src/notifier.js)"]
    STORE["JsonStore atomique (src/store.js)"]
    MET["MetricsCollector (src/metrics.js)"]
  end

  subgraph UI["4. Serveur & Dashboard Nightshade"]
    SRV["HTTP + SSE + CSRF (src/server.js)"]
    WEB["UI Nightshade (public/index.html, app.js, styles.css)"]
    SRV <-->|SSE + REST| WEB
  end

  VC --> Q
  LF --> Q
  SM --> Q
  V --> STORE
  V --> NOTIF
  NOTIF -->|SSE local| SRV
  NOTIF -->|Webhook optionnel| DISC["Discord"]
  NOTIF -->|Bot API optionnel| TG["Telegram"]
  Core --> MET
  SRV <--> Core
  SRV <--> MET
```

---

## 2. Séquence du pipeline en 6 étapes (`MonitorManager`)

Implémenté dans [pipeline.js](../src/pipeline.js).

```mermaid
sequenceDiagram
  autonumber
  participant Src as "Source (Vinted / Local / Sim)"
  participant Mgr as "MonitorManager.processQueue()"
  participant Cls as "classifyItem() + estimateMargin()"
  participant Sto as "JsonStore (monitor-state.json)"
  participant Not as "Notifier (file asynchrone)"
  participant Met as "MetricsCollector"

  Src->>Mgr: enqueueBatch(rawItems, profile, sourceId)
  Mgr->>Met: recordQueueLag(Date.now() - enqueuedAt)
  Mgr->>Mgr: 1. normalizeListing(raw, sourceId)
  alt Annonce déjà dans seen ("profileId:id")
    Mgr->>Met: recordDuplicate()
    opt normalized.price < prevPrice
      Mgr->>Mgr: Ajoute {price, ts} dans priceHistory[]
      Mgr->>Not: enqueue({ kind: "price-drop" })
    end
  else Nouvelle annonce
    Mgr->>Cls: 3. classifyItem(normalized, profile, comparables)
    alt analysis.accepted == false
      Mgr->>Mgr: 4a. Stocke dans rejectedItems[] (max 100, repêchable)
      Mgr->>Met: recordProcessed(e2eMs, false)
    else analysis.accepted == true
      Mgr->>Cls: estimateMargin() si comparable fiable existe
      Mgr->>Sto: 4b. Ajoute dans items[] (max 600) + persist()
      alt score >= minScoreToNotify
        Mgr->>Not: 5. enqueue({ kind: "new-item" })
        Not->>Not: Envoi immédiat ou digestBuffer[] si digestMode
      else
        Mgr->>Met: recordMissedNotification()
      end
      Mgr->>Met: recordProcessed(e2eMs, true)
    end
  end
```

---

## 3. Cycle de vie d'un profil et de `AntiBlockGuard`

Chaque profil géré par `MonitorManager` dispose de son propre état indépendant (`profileStates`), restauré automatiquement après redémarrage pour les profils qui étaient `running`.

```mermaid
stateDiagram-v2
  [*] --> stopped : "Initialisation (createInitialProfiles)"
  stopped --> running : "POST /api/profiles/:id/start"
  running --> paused : "POST /api/profiles/:id/pause"
  paused --> running : "POST /api/profiles/:id/start"
  running --> stopped : "POST /api/profiles/:id/stop"
  paused --> stopped : "POST /api/profiles/:id/stop"
  running --> suspended : "HTTP 401 / 403 / 429 / CAPTCHA (AntiBlockGuard)"
  suspended --> running : "Fin cooldown + start manuel"
  suspended --> stopped : "POST /api/profiles/:id/stop"
```

---

## 4. Inventaire sourcé des modules

| Fichier | Responsabilité | Symboles exportés |
|---|---|---|
| [src/server.js](../src/server.js) | Serveur HTTP `127.0.0.1:3002`, flux SSE `/api/stream`, 35 routes REST, CSRF/CSP, export CSV/JSON, backup DB | `createApp(options)` |
| [src/pipeline.js](../src/pipeline.js) | Orchestration multi-profils, file asynchrone, déduplication, `priceHistory`, quarantaine `rejectedItems`, `previewProfile`, `rescueRejected`, synchro SQLite | `MonitorManager` |
| [src/database.js](../src/database.js) | Persistance relationnelle SQLite WAL (`node:sqlite`) : `listings`, comparables, écritures financières, Sanctuaire, santé radar, `saveListingsBatch` | `Repository`, `STATUSES`, `TRANSITIONS`, `quantile` |
| [src/localVision.js](../src/localVision.js) | Reconnaissance locale par similarité textuelle + empreinte visuelle optionnelle et confirmation humaine | `LocalVision`, `VisualHasher`, `textSimilarity`, `hammingDistance`, `hashSimilarity`, `attributeLabel` |
| [src/classifier.js](../src/classifier.js) | Normalisation, filtres communs (`blockedSellers`, `maxPriceIncludesBuyerFee`), classifieurs Gunpla/MH/Lots/Limités/Custom | `normalizeListing`, `classifyItem` |
| [src/valuation.js](../src/valuation.js) | Calcul de marge nette (`estimateMargin`), analyse robuste de comparables avec filtrage MAD (`analyzeComparables`) | `estimateMargin`, `estimateNet`, `analyzeComparables`, `quantile`, `uniqueComparables` |
| [src/sources.js](../src/sources.js) | Connecteurs passifs lecture seule et garde-fou anti-blocage | `AntiBlockGuard`, `VintedCatalogSource`, `LocalFeedSource`, `SimulatorSource`, `SAMPLE_ITEMS`, `BLOCK_MARKERS` |
| [src/notifier.js](../src/notifier.js) | File d'envoi asynchrone local/Discord/Telegram, mode prioritaire vs digest, taux de livraison | `Notifier` |
| [src/metrics.js](../src/metrics.js) | Métriques temps réel par étape, taux de précision, auto-audit et détection de régressions | `MetricsCollector` |
| [src/profiles.js](../src/profiles.js) | 4 profils par défaut, validation/bornage (`minDelayMs >= 30000`), export/import JSON | `DEFAULT_FEES`, `DEFAULT_PROFILES`, `sanitizeProfile`, `createInitialProfiles`, `exportProfiles`, `importProfiles` |
| [src/store.js](../src/store.js) | Persistance JSON atomique (file par fichier, `.tmp` + `rename`, mode `0o600`), taille disque | `JsonStore` |
| [src/utils.js](../src/utils.js) | Normalisation Unicode, distribution triangulaire, percentiles, échappement CSV, rédaction des secrets | `normalize`, `number`, `clamp`, `priceOf`, `photoOf`, `randomTriangular`, `csvCell`, `percentile`, `redactSecrets`, `slugifyId` |

---

## 5. Choix d'architecture clés

1. **Zéro dépendance npm externe** : fonctionne directement avec Node.js `>= 22.5` (`node:http`, `node:sqlite`, `node:fs/promises`, `node:crypto`, `node:events`, `node:test`, `fetch` natif). Ce choix évite toute installation de paquets tiers et contourne le blocage Windows de `npm.ps1`.
2. **Stockage hybride SQLite WAL + JSON atomique** : `Repository` (`data/nightshade.db`) stocke en transaction unique les annonces, l'historique des prix, les comparables, le registre financier, le Sanctuaire et la santé radar ; `JsonStore` assure la persistance atomique (`0o600`, `.tmp` + `rename`, debounce `500 ms` sur `/api/ingest`) de l'état moteur et des préférences.
3. **Distribution triangulaire et pause nocturne** : `randomTriangular(minDelayMs, maxDelayMs)` privilégie le centre de l'intervalle (plancher strict `30000 ms`, défaut `90000–180000 ms`), et `isNightHour()` impose un délai minimal de `300000 ms` (5 min) entre `1h` et `8h` si `nightPause.enabled` est actif.
