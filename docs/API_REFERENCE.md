# Référence API HTTP & SSE — Vinted Monitor (`v1.3.3`)

> [← Retour au README](../README.md) · [Architecture](ARCHITECTURE.md) · [API](API_REFERENCE.md) · [Scoring & Données](SCORING_AND_DATA_MODEL.md) · [Sécurité & CGU](SECURITY_AND_COMPLIANCE.md) · [Benchmarks](BENCHMARKS_AND_QUALITY.md) · [Windows](OPERATIONS_WINDOWS.md)


**Serveur :** [src/server.js](../src/server.js) · **Écoute par défaut :** `http://127.0.0.1:3002`

---

## 1. En-têtes de sécurité & Protection CSRF

Toutes les requêtes `POST` et `DELETE` sont vérifiées par `isSafeMutation(req)` :
- En-tête `X-CSRF-Token` égal au jeton éphémère généré au démarrage (`crypto.randomBytes(24).toString('hex')`, exposé dans `GET /api/state`).
- En-tête `Origin` absent ou strictement égal à `http://${req.headers.host}`.
- En cas d'échec : réponse `403 Forbidden` (`{ "error": "Jeton CSRF ou origine invalide" }`).

En-têtes appliqués sur `GET /` :
- `Content-Security-Policy`: `default-src 'self'; img-src 'self' https: data:; connect-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'`
- `X-Frame-Options`: `DENY`
- `X-Content-Type-Options`: `nosniff`

---

## 2. Tableau complet des routes

### Routes `GET` (lecture & interface)

| Méthode | Chemin | Description | Réponse |
|---|---|---|---|
| `GET` | `/` | Interface HTML Nightshade | `text/html` |
| `GET` | `/styles.css` | Feuille de styles (3 thèmes) | `text/css` |
| `GET` | `/app.js` | Client JS du tableau de bord | `application/javascript` |
| `GET` | `/health` | Sonde de santé | `{ ok: true, uptimeSec, profilesRunning }` |
| `GET` | `/api/state` | État complet (secrets masqués) | `{ csrfToken, theme, notifications, metrics, lastAudit, sourceMode, sources, profiles, items, rejectedItems, favorites, activity, queueDepth }` |
| `GET` | `/api/stream` | Flux temps réel Server-Sent Events | Événements `state`, `item`, `notification`, `notification-error`, `: ping` (20 s) |
| `GET` | `/api/metrics` | Métriques et 20 derniers audits | `{ metrics, history }` |
| `GET` | `/api/audit` | Dernier audit et historique | `{ latest, history }` |
| `GET` | `/api/export.csv` | Export CSV UTF-8 BOM des annonces | Fichier `vinted-monitor-<ts>.csv` |
| `GET` | `/api/profiles/export` | Export JSON de tous les profils | Fichier `vinted-profiles-<ts>.json` |
| `GET` | `/api/comparables/export` | Export JSON des comparables issus des favoris & retours pertinents | Fichier `vinted-comparables-<ts>.json` |

### Routes `POST` et `DELETE` (protégées par CSRF)

| Méthode | Chemin | Description | Corps attendu |
|---|---|---|---|
| `POST` | `/api/audit/run` | Exécute un cycle d'auto-audit immédiat | `{}` |
| `POST` | `/api/source-mode` | Bascule `vinted` / `simulator` | `{ "mode": "vinted" \| "simulator" }` |
| `POST` | `/api/theme` | Change le thème UI | `{ "theme": "nightshade-y2k" \| "crypt-minimal" \| "high-contrast" }` |
| `POST` | `/api/ingest` | Ingère des annonces dans `LocalFeedSource` | `{ "profileId"?: "gunpla", "item"?: {...}, "items"?: [...] }` |
| `POST` | `/api/notifications/config` | Met à jour les canaux de notification | `{ local, notifyOnPriceDrop, minScoreToNotify, digestMode, priorityScore, discordWebhookUrl?, telegramBotToken?, telegramChatId? }` |
| `POST` | `/api/notifications/test` | Envoie une notification de test | `{}` |
| `POST` | `/api/notifications/flush-digest` | Vide et envoie le tampon digest | `{}` |
| `POST` | `/api/profiles` | Crée un profil personnalisé | Objet profil (`label`, `type`, `keywords`, etc.) |
| `POST` | `/api/profiles/import` | Importe un tableau JSON de profils | `{ "profiles": [...] }` ou `[...]` |
| `POST` | `/api/profiles/:id/start` | Démarre un profil | `{}` |
| `POST` | `/api/profiles/:id/pause` | Met un profil en pause | `{}` |
| `POST` | `/api/profiles/:id/stop` | Arrête un profil | `{}` |
| `POST` | `/api/profiles/:id/scan` | Lance un scan immédiat sur un profil | `{}` |
| `POST` | `/api/profiles/:id/config` | Met à jour les réglages d'un profil | Champs du profil à modifier |
| `POST` | `/api/profiles/:id/preview` | Aperçu à blanc sans modifier `seen` ni notifier | `{ "items"?: [...] }` |
| `DELETE` | `/api/profiles/:id` | Supprime un profil personnalisé (`builtin: false`) | — |
| `POST` | `/api/items/:id/favorite` | Ajoute/retire un favori | `{ "profileId": "gunpla" }` |
| `POST` | `/api/items/:id/feedback` | Retour `relevant` ou `misclassified` | `{ "profileId": "gunpla", "verdict": "relevant" \| "misclassified", "note"?: "..." }` |
| `POST` | `/api/rejected/:id/rescue` | Repêche une annonce rejetée par erreur | `{ "profileId": "gunpla" }` |

---

## 3. Exemples de requêtes

### Ingestion locale (`POST /api/ingest`)

```json
{
  "profileId": "monster-high",
  "item": {
    "id": "mh-12345",
    "title": "Monster High Draculaura G1 complète avec accessoires",
    "price": { "amount": "55.00", "currency_code": "EUR" },
    "country_title": "France",
    "photo": { "url": "https://example.local/draculaura.jpg" }
  }
}
```

### Aperçu avant activation (`POST /api/profiles/gunpla/preview`)

Réponse type :
```json
{
  "profileId": "gunpla",
  "profileLabel": "Gunpla / Gundam",
  "total": 4,
  "matches": 2,
  "uncertain": 0,
  "rejected": 2,
  "samples": [
    {
      "id": "sim-9001",
      "title": "P-Bandai MG MSN-04 Sazabi Ver.Ka neuf scellé Bandai",
      "price": 85,
      "status": "match",
      "score": 97,
      "rejectedReason": null
    }
  ]
}
```
