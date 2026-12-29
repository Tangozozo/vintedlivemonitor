# Guide Opérationnel Windows — Nightshade Ultimate Ascended (`v2.1.0`)

> [← Retour au README](../README.md) · [Architecture](ARCHITECTURE.md) · [API](API_REFERENCE.md) · [Scoring & Données](SCORING_AND_DATA_MODEL.md) · [Sécurité & CGU](SECURITY_AND_COMPLIANCE.md) · [Benchmarks](BENCHMARKS_AND_QUALITY.md) · [Windows](OPERATIONS_WINDOWS.md)


---

## 1. Prérequis et particularité PowerShell

- **Node.js `>= 22.5`** (requis pour `node:sqlite` natif, vérifié sur `v24.22.0`).
- **Aucune installation `npm install` requise** : le projet n'utilise aucune dépendance externe.
- **Piège Windows connu :** si la stratégie d'exécution PowerShell bloque `npm.ps1` (`PSSecurityException / UnauthorizedAccess`), n'utilisez pas `npm` dans PowerShell — appelez directement `node` ou double-cliquez sur [START-WINDOWS.bat](../START-WINDOWS.bat).

---

## 2. Démarrage & Diagnostic

```bat
:: 1. Diagnostic complet (Node >= 22.5, écriture data/, port 3002, config, cookies)
node scripts\diagnostic.js

:: 2. Lancement en 1 clic (vérifie le diagnostic, ouvre le navigateur, démarre le serveur)
START-WINDOWS.bat

:: 3. Lancement manuel sur un autre port si 3002 est occupé
set PORT=3005 && node src\server.js
```

---

## 3. Sauvegarde, Rotation & Sécurité NTFS (`scripts/backup.js`)

Le script [scripts/backup.js](../scripts/backup.js) sauvegarde `config.json` (s'il existe) et tous les fichiers `data/` dans un dossier horodaté `backups/backup-<ISO>/`, puis applique une rotation automatique (conserve les **10 dernières sauvegardes** par défaut, configurable via `--keep N`). Depuis la `v2.0.0`, le bouton **Sauvegarder DB** (`POST /api/backup`) réalise également une sauvegarde atomique à chaud de `data/nightshade.db` (`PRAGMA wal_checkpoint(FULL)`) dans `data/backups/`.

> **Note sécurité Windows NTFS :** le mode POSIX `0o600` utilisé par `JsonStore` est ignoré par Windows NTFS. Les fichiers `data/notifications-config.json` et `cookies.json` héritent des droits ACL de votre dossier utilisateur : utilisez un compte Windows protégé par mot de passe (et BitLocker/EFS sur poste partagé).

```bat
:: Créer une sauvegarde horodatée (rotation auto à 10 archives max)
node scripts\backup.js backup

:: Conserver uniquement les 5 dernières sauvegardes
node scripts\backup.js backup --keep 5

:: Restaurer la sauvegarde la plus récente
node scripts\backup.js restore

:: Restaurer une sauvegarde spécifique
node scripts\backup.js restore backup-2026-12-29T00-25-19-742Z

:: Importer une ancienne base nightshade-v6.db (lecture seule + SHA-256 + reçu JSON)
node scripts\migrate-v6.js "C:\chemin\vers\nightshade-v6.db"
```

---

## 4. Dépannage rapide

| Symptôme | Cause probable | Action recommandée |
|---|---|---|
| `Catalogue Vinted` passe en `suspended` (`HTTP 401/403/429`) | Session absente/expirée ou limite de requêtes Vinted | Laisser le cooldown se terminer, basculer sur `Simulateur local` pour tester, ou alimenter `POST /api/ingest`. |
| `npm : Impossible de charger npm.ps1` | Politique d'exécution PowerShell Windows | Utiliser `node src\server.js`, `node --test`, `node scripts\diagnostic.js` ou `START-WINDOWS.bat`. |
| Notifications navigateur absentes | Permission `Notification` non accordée | Ouvrir `Notifications → Configurer` dans l'interface et accepter la demande du navigateur. |
| Port `3002` déjà utilisé | Autre instance ou service local sur `:3002` | Fermer l'autre processus ou lancer avec `set PORT=3005 && node src\server.js`. |
