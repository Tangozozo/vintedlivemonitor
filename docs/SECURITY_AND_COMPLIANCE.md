# Sécurité, Confidentialité & Conformité CGU — Nightshade Ultimate Ascended (`v2.0.0`)

> [← Retour au README](../README.md) · [Architecture](ARCHITECTURE.md) · [API](API_REFERENCE.md) · [Scoring & Données](SCORING_AND_DATA_MODEL.md) · [Sécurité & CGU](SECURITY_AND_COMPLIANCE.md) · [Benchmarks](BENCHMARKS_AND_QUALITY.md) · [Windows](OPERATIONS_WINDOWS.md)


**Sources :** [src/server.js](../src/server.js), [src/utils.js](../src/utils.js), [src/sources.js](../src/sources.js), [.gitignore](../.gitignore).

---

## 1. Posture de sécurité locale

| Mesure | Implémentation exacte |
|---|---|
| **Surface réseau minimale** | Serveur lié à `127.0.0.1` par défaut (`HOST=127.0.0.1`, `PORT=3002`). |
| **Protection CSRF** | Jeton éphémère 48 caractères hexadécimaux (`crypto.randomBytes(24).toString('hex')`) exigé dans `X-CSRF-Token` + vérification stricte de `Origin` sur `POST` et `DELETE`. |
| **Politique CSP & Anti-Clickjacking** | `script-src 'self'`, `style-src 'self'`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`. |
| **Zéro exécution shell depuis les données** | Aucun `exec`/`spawn` n'est appelé avec les titres, descriptions ou URLs des annonces (contrairement aux anciennes versions v3). |
| **Permissions & Atomicity** | `JsonStore` écrit les fichiers `.json` en mode `0o600` via fichier temporaire + `rename` ; `Repository` (`node:sqlite` WAL) stocke la base locale dans `data/nightshade.db`. Sous Windows NTFS, `0o600` est ignoré par l'OS : utiliser une session Windows dédiée et/ou BitLocker/EFS pour protéger `data/`, `data/notifications-config.json` et `cookies.json`. |
| **Hygiène Git** | `.gitignore` exclut `data/`, `backups/`, `config.json`, `cookies.json`, `cookies/`, `.env`, `.env.*`, `*.tmp`, `*.log`. |

---

## 2. Rédaction des secrets (`redactSecrets`)

Toute erreur journalisée, activité enregistrée ou diagnostic passe par `redactSecrets(text)` dans [src/utils.js](../src/utils.js) :
1. Webhooks Discord (`https://discord.com/api/webhooks/...`) → remplacés par `https://discord.com/api/webhooks/[REDACTED]`.
2. Tokens Bot Telegram (`\b\d{7,12}:[A-Za-z0-9_-]{25,}\b`) → remplacés par `[TELEGRAM_TOKEN_REDACTED]`.
3. Cookies et en-têtes d'autorisation (`_vinted_fr_session`, `access_token_web`, `v_udt`, `Cookie`, `Authorization`) → valeur remplacée par `[REDACTED]`.

De plus, `GET /api/state` ne renvoie jamais les jetons bruts : `notifier.publicConfig()` expose uniquement les booléens `discordConfigured` et `telegramConfigured`.

---

## 3. Respect des CGU Vinted & `AntiBlockGuard`

Le programme fonctionne **strictement en lecture seule** :
- Aucun achat automatique, aucun message automatique, aucune réservation, aucune offre automatique.
- Aucun contournement de CAPTCHA, de challenge anti-bot ou de blocage réseau.

### Fonctionnement exact d'`AntiBlockGuard` (`src/sources.js`)

Marqueurs inspectés dans le corps de réponse (`BLOCK_MARKERS`) :
`cloudflare`, `datadome`, `hcaptcha`, `g-recaptcha`, `recaptcha`, `captcha`, `access denied`, `bot detected`, `verify you are human`.

Règles de décision :
- **HTTP `401`** : code `AUTH`, suspension immédiate (`auth_required`), message explicite sans tentative de contournement.
- **HTTP `403` / `429` ou présence d'un marqueur `BLOCK_MARKERS`** : code `CAPTCHA_OR_ANTIBOT` ou `RATE_LIMIT`, suspension immédiate (`suspended`) pour `cooldownMs * min(4, consecutiveErrors)` (défaut `cooldownMs = 900000 ms`, soit 15 à 60 minutes).
- **Autres erreurs consécutives (`>= 3`)** : suspension automatique avec exposition de la raison dans le tableau de bord (`status: suspended`).

### Alternative recommandée : `LocalFeedSource` (`POST /api/ingest`)

Si `VintedCatalogSource` est limité ou indisponible, `POST /api/ingest` permet d'alimenter le pipeline local avec des alertes ou flux autorisés sans effectuer de requêtes répétées vers `vinted.fr`.
