# Architecture Technique — Vinted Monitor (`v1.1.0`)

**Source de vérité :** Code exécutable dans `src/`, `public/`, `scripts/` et `test/` (Node.js `>= 20`, testé sur `v24.22.0`, zéro dépendance npm externe).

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

Implémenté dans [pipeline.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/src/pipeline.js).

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
| [src/server.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/src/server.js) | Serveur HTTP `127.0.0.1:3002`, flux SSE `/api/stream`, routes REST, CSRF/CSP, export CSV/JSON | `createApp(options)` |
| [src/pipeline.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/src/pipeline.js) | Orchestration multi-profils, file asynchrone, déduplication, `priceHistory`, quarantaine `rejectedItems`, `previewProfile`, `rescueRejected` | `MonitorManager` |
| [src/classifier.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/src/classifier.js) | Normalisation, filtres communs (`blockedSellers`, `maxPriceIncludesBuyerFee`), classifieurs Gunpla/MH/Lots/Limités/Custom | `normalizeListing`, `classifyItem` |
| [src/valuation.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/src/valuation.js) | Calcul de marge nette, ROI, spread, niveau de confiance et hypothèses (retourne `null` sans comparable fiable) | `estimateMargin` |
| [src/sources.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/src/sources.js) | Connecteurs passifs lecture seule et garde-fou anti-blocage | `AntiBlockGuard`, `VintedCatalogSource`, `LocalFeedSource`, `SimulatorSource`, `SAMPLE_ITEMS`, `BLOCK_MARKERS` |
| [src/notifier.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/src/notifier.js) | File d'envoi asynchrone local/Discord/Telegram, mode prioritaire vs digest, taux de livraison | `Notifier` |
| [src/metrics.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/src/metrics.js) | Métriques temps réel par étape, taux de précision, auto-audit et détection de régressions | `MetricsCollector` |
| [src/profiles.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/src/profiles.js) | 4 profils par défaut, validation/bornage (`minDelayMs >= 30000`), export/import JSON | `DEFAULT_FEES`, `DEFAULT_PROFILES`, `sanitizeProfile`, `createInitialProfiles`, `exportProfiles`, `importProfiles` |
| [src/store.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/src/store.js) | Persistance JSON atomique (file par fichier, `.tmp` + `rename`, mode `0o600`), taille disque | `JsonStore` |
| [src/utils.js](file:///c:/Users/lovej/Documents/Moniteur%20vinted/src/utils.js) | Normalisation Unicode, distribution triangulaire, percentiles, échappement CSV, rédaction des secrets | `normalize`, `number`, `clamp`, `priceOf`, `photoOf`, `randomTriangular`, `csvCell`, `percentile`, `redactSecrets`, `slugifyId` |

---

## 5. Choix d'architecture clés

1. **Zéro dépendance npm externe** : fonctionne directement avec Node.js `>= 20` (`node:http`, `node:fs/promises`, `node:crypto`, `node:events`, `node:test`, `fetch` natif). Ce choix évite toute installation de paquets tiers et contourne le blocage Windows de `npm.ps1`.
2. **Écritures JSON atomiques (`JsonStore`)** : chaque écriture passe par une file séquentielle par nom de fichier, écrit dans `<fichier>.<pid>.<ts>.tmp` en mode `0o600`, puis effectue un `rename` atomique.
3. **Distribution triangulaire et pause nocturne** : `randomTriangular(minDelayMs, maxDelayMs)` privilégie le centre de l'intervalle (plancher strict `30000 ms`, défaut `90000–180000 ms`), et `isNightHour()` impose un délai minimal de `300000 ms` (5 min) entre `1h` et `8h` si `nightPause.enabled` est actif.
