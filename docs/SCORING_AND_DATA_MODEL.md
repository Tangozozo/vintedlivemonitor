# Modèle de Données, Scoring & Valorisation — Nightshade Ultimate Ascended (`v2.0.0`)

> [← Retour au README](../README.md) · [Architecture](ARCHITECTURE.md) · [API](API_REFERENCE.md) · [Scoring & Données](SCORING_AND_DATA_MODEL.md) · [Sécurité & CGU](SECURITY_AND_COMPLIANCE.md) · [Benchmarks](BENCHMARKS_AND_QUALITY.md) · [Windows](OPERATIONS_WINDOWS.md)


**Sources :** [src/classifier.js](../src/classifier.js), [src/valuation.js](../src/valuation.js), [src/profiles.js](../src/profiles.js), [src/database.js](../src/database.js), [src/localVision.js](../src/localVision.js).

---

## 1. Schéma des données persistées (`data/*.json`)

```mermaid
erDiagram
  MONITOR_STATE {
    array profiles "Profils configurés (4 intégrés + custom)"
    object profileStates "Statut, cycle, lastScanAt, nextScanAt"
    array items "Max 600 annonces retenues"
    array rejectedItems "Max 100 derniers rejets repêchables"
    array seen "Max 20000 clés profileId:itemId"
    object prices "Dernier prix connu par clé"
    array favorites "Clés profileId:itemId"
    array activity "Max 100 derniers événements"
  }

  ITEM_RECORD {
    string id
    string profileId
    number price
    number oldPrice
    boolean priceDrop
    array priceHistory "Liste {price, ts}"
    number score "0..100"
    number confidence "10..99"
    string status "match | uncertain | rescued"
    array breakdown "Détail des points"
    array uncertainReasons
    object valuation "Estimation marge ou null"
    object feedback "verdict + note + ts"
  }

  METRICS_HISTORY {
    array auditHistory "Max 100 rapports d'auto-audit"
  }

  NOTIFICATIONS_CONFIG {
    boolean local
    string discordWebhookUrl
    string telegramBotToken
    string telegramChatId
    boolean digestMode
    number priorityScore
  }

  MONITOR_STATE ||--o{ ITEM_RECORD : "contient (items)"
```

---

## 2. Filtres communs (`checkCommonFilters`)

Avant d'appliquer le classifieur métier, toute annonce normalisée passe par les contrôles suivants :
1. **Vendeurs bloqués (`blockedSellers`)** : si `item.seller` normalisé figure dans `profile.blockedSellers`, l'annonce est rejetée (`Vendeur bloqué (<seller>)`).
2. **Mots-clés exclus (`excludeKeywords`)** : rejet immédiat si un mot exclu apparaît dans `title + description + brand`.
3. **Prix valide et plage** :
   - Si `maxPriceIncludesBuyerFee` est `false` : `item.price >= minPrice` et `item.price <= maxPrice`.
   - Si `maxPriceIncludesBuyerFee` est `true` : `effectivePrice = price + price * buyerFeeRate + buyerFeeFixed <= maxPrice`.
4. **Marques, tailles, états, pays** : si renseignés dans le profil et présents sur l'annonce, ils doivent correspondre (insensible à la casse et aux accents).

---

## 3. Barèmes de scoring explicable (`classifyItem`)

Le score total est borné dans `[0, 100]` (`clamp(sum, 0, 100)`).

### Bonus communs à tous les profils
- **Complétude des informations (`infoFields / 5`)** : `+3` points par champ présent parmi `[photo, description > 15 car., condition, brand, country]` (max `+15`).
- **Prix dans la cible du profil** (`ratio = price / max(1, maxPrice)`) :
  - `ratio <= 0.4` : `+12` pts
  - `ratio <= 0.7` : `+7` pts
  - sinon : `+2` pts
- **Comparable fiable disponible** : `+10` pts si `referencePrice` ou entrée correspondante dans `comparables`.

### Barèmes spécifiques par type de profil

| Type | Critères positifs | Pénalités / Rejet |
|---|---|---|
| **`gunpla`** | Correspondance `bandai`/`gunpla`/`gundam` (`+28`), Grade `MGEX/PG/MG/RG/HG/RE/100/FM/SD` (`+14`), Référence/Mobile Suit (`+12`), `P-Bandai` (`+22`) ou édition rare (`+15`), kit scellé/MISB (`+14`) | Rejet si `deja monte`, `monte`, `assemble`, `built`, `painted`, `peint`, `custom`, `kitbash`, `bootleg`, `contrefacon` (`-60` pts, `rejected: true`) |
| **`monster-high`** | Correspondance `monster high` ou personnage (`+26`), Personnage reconnu parmi 25+ (`+20`), Collection reconnue (`+14`), Génération `G1` (`+18`) ou `G2`/`G3` (`+8`), En boîte / NRFB (`+15`), Complète / accessoires (`+9`) | Défaut mentionné (`cheveux coupe`, `repaint`, `articulation lache`, `nue`, etc.) : `-22` pts |
| **`lots`** | Mots-clés lot/débarras/vrac/collection/grenier (`+42`), Description > 25 car. (`+14`) | Vente à l'unité suspectée (`unite`, `piece seule`, `individuel`, `detail`) : `-45` pts, `rejected: true` |
| **`limited`** | Mots-clés édition limitée (`+24` à `+48` selon nombre de termes), Édition numérotée (`/\d{2,5}` ou `numérot...`, `+18`) | — |
| **`custom`** | Mots-clés du profil trouvés (`+25` à `+50` selon correspondances) | — |

### Confiance et statut final (`match` / `uncertain` / `rejected`)

$$\text{confidence} = \text{clamp}\big(28 + 10 \times \text{infoFields} + (15\text{ si pertinent}) + (10\text{ si comparable}) - 8 \times |\text{uncertainReasons}|,\; 10,\; 99\big)$$

- **`rejected`** : si `!domainResult.relevant`, `domainResult.rejected`, ou `totalScore < profile.minScore`.
- **`uncertain`** : si retenu, mais `uncertainReasons.length > 0` **et** `confidence < 68` (ex. photo absente, grade Gunpla manquant, génération Monster High non précisée).
- **`match`** : dans tous les autres cas retenus.

---

## 4. Estimation de marge (`estimateMargin`)

Implémentée dans [src/valuation.js](../src/valuation.js).  
**Règle stricte :** si `comparable?.medianPrice` est absent ou `<= 0`, la fonction retourne **`null`** (aucune marge n'est inventée).

Constantes par défaut (`DEFAULT_FEES` dans `src/profiles.js`) :
- `includeShipping`: `5.50 €`
- `buyerFeeRate`: `0.05` (5 %)
- `buyerFeeFixed`: `0.70 €`
- `resaleFeeRate`: `0.13` (13 %)
- `resaleShipping`: `6.50 €`

Formules exactes :
- `acquisitionCost = purchasePrice + includeShipping + purchasePrice * buyerFeeRate + buyerFeeFixed`
- `resaleCosts = resalePrice * resaleFeeRate + resaleShipping`
- `netProfit = resalePrice - resaleCosts - acquisitionCost`
- `roi = (netProfit / acquisitionCost) * 100`
- `spread = ((resalePrice - purchasePrice) / resalePrice) * 100`
- `confidence = clamp(25 + min(comparableCount, 10) * 6, 25, 88)`

---

## 5. Base relationnelle SQLite WAL (`src/database.js`) & `LocalVision` (`src/localVision.js`)

En complément des fichiers JSON, `Repository` (`data/nightshade.db`, schéma version 3, mode WAL) gère :
- **Workflow & Dossier** : `listings` (`new` → `review` → `favorite` → `ignored` → `purchased` → `listed` → `sold`), `price_history`, `events`.
- **Valorisation par comparables (`analyzeComparables`)** : table `comparables`, déduplication par titre+prix, filtrage des valeurs atypiques par écart absolu médian (`MAD * 3.5`), calcul de fourchette (`low`/`median`/`high`) et verdict (`insufficient` si `< 3` comparables, `weak`, `review`, `strong`).
- **Registre financier réel** : table `financial_entries` avec synchronisation automatique du prix d'achat (`workflow:purchase`) et du prix de vente (`workflow:sale`), plus écritures manuelles et calcul du Net réel / ROI par objet et sur tout le portefeuille.
- **Sanctuaire & Reconnaissance** : `reference_items` + `reference_photos` alimentés par confirmation humaine (`LocalVision.confirm()`), comparés par similarité textuelle (`textSimilarity`) et empreinte visuelle optionnelle.
- **Centre de santé radar** : `radar_scans`, `query_health`, `radar_incidents` (alerte automatique dès 3 échecs ou 3 scans vides consécutifs).
