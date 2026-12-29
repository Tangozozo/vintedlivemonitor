# Vinted Monitor — Nightshade Edition

Moniteur local d’annonces Vinted, consolidé en Node.js pur (>= 20, zéro dépendance externe), **strictement en lecture seule** vis-à-vis de Vinted.

---

## 1. Fonctionnalités

- **Multi-profils simultanés** avec démarrage, pause, arrêt, scan manuel, **aperçu avant activation**, **export/import JSON**, dernier passage et prochain passage prévu :
  - **Gunpla / Gundam** : grades (`MGEX`, `PG`, `MG`, `RG`, `HG`, `RE/100`, `FM`, `SD`), références, `P-Bandai`, kits scellés, rejet des kits montés/peints/customisés.
  - **Monster High** : personnages, générations (`G1`/`G2`/`G3`), collections, boîte/NRFB, complétude et défauts mentionnés.
  - **Lots & Débarras** : détection des lots/vrac/collections, rejet des ventes à l'unité.
  - **Éditions limitées** : `P-Bandai`, `Skullector`, `Haunt Couture`, éditions numérotées.
  - **Profils personnalisés** : création, édition et suppression depuis le tableau de bord.
- **Filtres complets** : mots-clés inclus/exclus, **vendeurs bloqués**, marques, tailles, états, pays, prix min/max (**option incluant frais acheteur Vinted**), score minimum.
- **Pipeline asynchrone & déduplication persistante** : séparation `Réception → Normalisation → Déduplication → Classement → Notification → Stockage`, **historique complet des prix**, détection des **baisses de prix**, **rejets repêchables**, favoris persistants, reprise automatique après redémarrage.
- **Score explicable & valorisation prudente** : détail point par point (`breakdown`), niveau de confiance, statut `uncertain` si les infos sont insuffisantes, retour utilisateur `Pertinent / Non pertinent`, estimation de marge uniquement lorsqu'une référence fiable existe (`comparables`).
- **Notifications** : locales (SSE + navigateur), **Discord** webhook et **Telegram** Bot API facultatifs, avec **mode prioritaire vs digest regroupé**.
- **Auto-audit & métriques** : latence médiane et p95 séparées par étape (Réception, Classement, File, Notification), taux de livraison, taux de précision, doublons évités, taux d'erreur, mémoire, taille stockage, comparaison entre audits et détection de régressions.
- **Veille & Backlog** : voir [COMPETITOR_ANALYSIS.md](COMPETITOR_ANALYSIS.md) et [FEATURE_BACKLOG.md](FEATURE_BACKLOG.md).
- **Interface Nightshade configurable** : thèmes `Nightshade Y2K`, `Crypte Minimal` et `Contraste Élevé`, responsive PC/mobile, navigation au clavier.

---

## 2. Installation et lancement sur Windows

### Prérequis
- **Node.js 20 ou plus récent** (`node --version`). Aucun `npm install` requis (zéro dépendance externe).

### Lancement rapide
1. Copier `config.example.json` vers `config.json` si vous souhaitez personnaliser les comparables ou réglages par défaut (ne jamais commiter `config.json` ni `cookies.json` s'ils contiennent des jetons).
2. Double-cliquer sur **`START-WINDOWS.bat`** ou lancer dans un terminal :
   ```bat
   node src\server.js
   ```
3. Ouvrir <http://127.0.0.1:3002>.

> **Note PowerShell Windows :** si la stratégie d'exécution bloque `npm.ps1`, exécutez directement `node src\server.js`, `node --test` et `node scripts\diagnostic.js`.

---

## 3. Commandes utiles

```bat
node src\server.js          :: Lancer le moniteur sur http://127.0.0.1:3002
node --test                 :: Exécuter tous les tests automatisés (données simulées)
node scripts\diagnostic.js  :: Diagnostic local (Node, droits data/, port, config)
node scripts\backup.js backup   :: Sauvegarder data/ et config.json dans backups/
node scripts\backup.js restore  :: Restaurer la dernière sauvegarde
```

---

## 4. Limites réelles des sources Vinted (Transparence)

1. **Absence d'API publique officielle Vinted** : Vinted ne propose pas d'API publique ouverte dédiée aux alertes tierces. Le connecteur `VintedCatalogSource` interroge le catalogue web en lecture seule.
2. **Restrictions et anti-bot** : des réponses HTTP `401` (session absente/expirée), `403`, `429` ou des pages anti-bot (`Cloudflare`, `DataDome`, `CAPTCHA`) peuvent survenir. **`AntiBlockGuard` suspend immédiatement la source concernée** et l'affiche dans le tableau de bord — **aucun contournement n'est effectué**.
3. **Couverture non exhaustive** : en raison des délais respectueux (plancher 30 s, 90–180 s par défaut, pause nocturne 1h–8h) et des limites de la source, aucune couverture à 100 % en temps réel n'est promise.
4. **Alternative sans friction (`LocalFeedSource`)** : le endpoint local `POST /api/ingest` permet d'alimenter le pipeline avec des notifications natives ou flux autorisés transférés localement, sans dépendre de requêtes répétées vers Vinted.

---

## 5. Sauvegarde, confidentialité et dépannage

- **Confidentialité** : le serveur écoute uniquement sur `127.0.0.1`. Les jetons Discord/Telegram et cookies sont masqués dans l'API (`/api/state`) et dans les journaux (`redactSecrets`). Aucun achat, message, offre ou réservation automatique n'est possible.
- **Dépannage** :
  - *Source suspendue (401/403/429)* : passez temporairement le sélecteur sur `Simulateur local` pour tester le classement ou utilisez `/api/ingest`, puis attendez la fin du cooldown.
  - *Notifications navigateur absentes* : vérifiez l'autorisation des notifications dans le navigateur pour `127.0.0.1:3002`.
  - *Port 3002 occupé* : lancez avec `set PORT=3005 && node src\server.js`.
