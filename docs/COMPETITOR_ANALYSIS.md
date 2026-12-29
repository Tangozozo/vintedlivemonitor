# COMPETITOR_ANALYSIS — Veille Concurrentielle Vinted Monitor

> [← Retour au README](../README.md) · [Architecture](ARCHITECTURE.md) · [API](API_REFERENCE.md) · [Scoring & Données](SCORING_AND_DATA_MODEL.md) · [Sécurité & CGU](SECURITY_AND_COMPLIANCE.md) · [Benchmarks](BENCHMARKS_AND_QUALITY.md) · [Windows](OPERATIONS_WINDOWS.md)

**Date de consultation des sources publiques :** `2026-12-29`  
**Règle méthodologique :** Les faits vérifiés dans la documentation publique ou le code source sont distingués des affirmations commerciales marketing. Toute donnée manquante ou non vérifiable indépendamment est marquée `inconnu`.

---

## 1. Fiches détaillées des concurrents étudiés

### 1.1 Fonctionnalités officielles Vinted (Recherches sauvegardées & Favoris)
- **Lien officiel :** `https://www.vinted.fr/help`
- **Date de consultation :** `2026-12-29`
- **Licence :** Propriétaire (plateforme officielle)
- **Fonctionnalités documentées :** Sauvegarde de recherches avec filtres (catégorie, marque, taille, prix, état) affichant un badge compteur (`+N`) à l'ouverture de l'app ; notifications push/e-mail de baisse de prix (≥ 5 %) uniquement sur les articles mis en favoris.
- **Avantages :** 100 % conforme aux CGU, gratuit, zéro risque de blocage, intégration native iOS/Android/Web.
- **Limites :** Aucune notification push temps réel pour les nouvelles annonces d'une recherche sauvegardée ; pas de mots-clés exclus ; pas de score ni d'historique multi-baisses.
- **UX / Notifications / Personnalisation :** Interface officielle fluide, notifications push/e-mail limitées aux favoris (≥ 5 % baisse) et vendeurs suivis.
- **Indicateurs de performance publiés :** `inconnu` (pas de SLA temps réel publié sur les recherches sauvegardées).
- **Idées pertinentes retenues :** Suivi fiable des baisses de prix et respect strict de la lecture seule sans automatisation d'achat.

### 1.2 InstantAlert
- **Lien officiel :** `https://instantalert.app` (également distribué sur Google Play et App Store)
- **Date de consultation :** `2026-12-29`
- **Licence :** Propriétaire (SaaS / Apps mobiles freemium)
- **Fonctionnalités documentées :** Surveillance multi-pays (environ 27 domaines), mots-clés inclus/exclus, filtrage par note/pays vendeur, liste de vendeurs bloqués, filtre IA sur description/image, fonctionnement *alert-only* sans connexion au compte Vinted.
- **Avantages :** Zéro connexion Vinted requise, mobile natif iOS/Android, vendeurs bloqués, UX grand public simple.
- **Limites :** Payant par paliers (essai 48 h puis abonnements mensuels pour 1–3 min ou continu), code fermé, pas d'auto-hébergement ni de score explicable Gunpla/Monster High.
- **UX / Notifications / Personnalisation :** Bonne UX mobile ; notifications push (iOS/Android/Web) et e-mail ; personnalisation poussée (mots exclus, vendeurs bloqués, prompt IA).
- **Indicateurs de performance publiés :** Affirmation commerciale de « vérification continue / chaque minute » selon le forfait ; **latence réelle mesurée indépendamment : `inconnu`**.
- **Idées pertinentes retenues :** Filtrage des **vendeurs bloqués**, fonctionnement sans connexion obligatoire, gestion claire des mots-clés exclus.

### 1.3 Snipio (et concurrents proches SNYPD / SnipeKit)
- **Lien officiel :** `inconnu` pour « Snipio » exact (aucun outil majeur établi trouvé sous ce nom exact le `2026-12-29`) ; concurrents proches vérifiés : `https://snypd.store` (SNYPD) et `https://snipekit.app` (SnipeKit).
- **Date de consultation :** `2026-12-29`
- **Licence :** Propriétaire (extensions / SaaS)
- **Fonctionnalités documentées :** Pour Snipio : `inconnu`. Pour SNYPD / SnipeKit : flux temps réel, filtres prix/marque/taille, alertes Discord/navigateur, estimation de valeur médiane (SnipeKit), parfois option auto-buy (SNYPD).
- **Avantages :** Intégration directe navigateur (extension) ou Discord.
- **Limites :** Pour Snipio : `inconnu`. Pour SNYPD/SnipeKit : abonnements payants (3,99 € à 80 €/mois selon l'automatisation), risques CGU pour les fonctions auto-buy.
- **UX / Notifications / Personnalisation :** `inconnu` pour Snipio ; tableau de bord web/Discord/extension pour SNYPD et SnipeKit.
- **Indicateurs de performance publiés :** `inconnu` (aucun benchmark indépendant publié).
- **Idées pertinentes retenues :** Affichage d'une valeur de référence médiane uniquement lorsqu'une source fiable existe, et interface rapide.

### 1.4 SnipeIT
- **Lien officiel :** `https://snipeit.io`
- **Date de consultation :** `2026-12-29`
- **Licence :** Propriétaire (SaaS commercial)
- **Fonctionnalités documentées :** Scraping haute fréquence, filtres granulaires, alertes Discord/Telegram/push, mode AutoBuy / Autocop, support multi-comptes et proxys.
- **Avantages :** Réactivité orientée revente rapide, support multi-régions.
- **Limites :** Coût mensuel élevé, violation des CGU Vinted (auto-achat / proxys), risque de bannissement de compte, aucune transparence sur la logique de score.
- **UX / Notifications / Personnalisation :** Dashboard orienté bot/reseller ; Discord, Telegram, push ; URLs de recherche personnalisées.
- **Indicateurs de performance publiés :** Revendication commerciale « 0-delay / millisecondes » ; **latence réelle indépendante : `inconnu`**.
- **Idées pertinentes retenues :** Rapidité du pipeline interne (tout en refusant strictement l'auto-buy et les proxys anti-blocage).

### 1.5 `vinted-sniper` (`azmogoo/vinted-sniper`)
- **Lien officiel :** `https://github.com/azmogoo/vinted-sniper`
- **Date de consultation :** `2026-12-29`
- **Licence :** MIT (open-source)
- **Fonctionnalités documentées :** Polling catalogue Vinted, filtres mots-clés/marques/tailles/prix, estimation de marge basique, notifications Discord/Telegram.
- **Avantages :** Gratuit, open-source MIT, auto-hébergeable.
- **Limites :** Pas d'interface graphique complète ni d'auto-audit, pas de classifieur spécialisé (Gunpla/Monster High), sensibilité aux HTTP 403/429 sans `AntiBlockGuard` structuré.
- **UX / Notifications / Personnalisation :** Configuration CLI/fichier ; Discord/Telegram ; filtres standards.
- **Indicateurs de performance publiés :** `inconnu`.
- **Idées pertinentes retenues :** Simplicité d'auto-hébergement et alertes Discord/Telegram avec photo et prix.

### 1.6 `jasp-nerd/vinted-bot`
- **Lien officiel :** `https://github.com/jasp-nerd/vinted-bot` (également référencé sur PyPI)
- **Date de consultation :** `2026-12-29`
- **Licence :** MIT (open-source)
- **Fonctionnalités documentées :** Dashboard web local, alertes Discord/Telegram/ntfy/e-mail/RSS, prise en compte des **frais de protection acheteur** dans le filtre de prix, fonctionnement sans connexion Vinted.
- **Avantages :** Gratuit, interface web locale, support multi-canaux, calcul du prix réel avec frais acheteur.
- **Limites :** Pas de scoring explicable par domaine, pas de détection des baisses de prix multi-historique ni de métriques p95/auto-audit.
- **UX / Notifications / Personnalisation :** Bonne UX locale ; Discord, Telegram, ntfy, e-mail, RSS ; filtres incluant frais acheteur.
- **Indicateurs de performance publiés :** `inconnu`.
- **Idées pertinentes retenues :** Option **« Prix max incluant les frais acheteur Vinted »** et dashboard local léger.

### 1.7 `JakobAIOdev/Vintrack-Vinted-Monitor`
- **Lien officiel :** `https://github.com/JakobAIOdev/Vintrack-Vinted-Monitor`
- **Date de consultation :** `2026-12-29`
- **Licence :** `inconnu` (dépôt public GitHub, licence non confirmée dans le résumé)
- **Fonctionnalités documentées :** Architecture Next.js + workers Go + PostgreSQL + Redis + Docker Compose, tableau de bord temps réel, suivi de santé des proxys, alertes Discord/Telegram.
- **Avantages :** Architecture asynchrone robuste, monitoring multi-marchés.
- **Limites :** Installation lourde sous Windows (nécessite Docker, PostgreSQL, Redis), complexité de maintenance élevée pour un usage individuel.
- **UX / Notifications / Personnalisation :** Dashboard web moderne ; Discord et Telegram ; multi-recherches.
- **Indicateurs de performance publiés :** `inconnu`.
- **Idées pertinentes retenues :** Séparation nette entre workers asynchrones et interface temps réel (réimplémentée chez nous sans Docker/Redis).

### 1.8 `Queezo1/vinted-monitoring-bot`
- **Lien officiel :** `https://github.com/Queezo1/vinted-monitoring-bot`
- **Date de consultation :** `2026-12-29`
- **Licence :** `inconnu` (dépôt public GitHub)
- **Fonctionnalités documentées :** Bot Discord Python (`discord.py`, `httpx`, `aiosqlite`), gestion par commandes slash (`/filter add`), déduplication persistante en SQLite, embeds riches (photo, description, pays, note vendeur).
- **Avantages :** Déduplication persistante fiable, embeds propres, gestion rapide via Discord.
- **Limites :** Dépendant exclusivement de Discord (pas de tableau de bord web local ni d'historique visuel).
- **UX / Notifications / Personnalisation :** Pilotage par commandes Discord ; embeds riches.
- **Indicateurs de performance publiés :** `inconnu`.
- **Idées pertinentes retenues :** Déduplication persistante stricte et embeds structurés.

---

## 2. Matrice comparative

| Critère | Vinted Officiel | InstantAlert | Snipio | SnipeIT | `vinted-sniper` | `jasp-nerd/vinted-bot` | `Vintrack` | **Vinted Monitor Nightshade (Notre app)** |
|---|---|---|---|---|---|---|---|---|
| **Pertinence résultats** | Standard (filtres Vinted) | Élevée (mots exclus + filtre IA) | `inconnu` | Standard à élevée | Basique | Bonne (frais acheteur) | Bonne | **Élevée (classifieurs Gunpla/MH/Lots/Limités + score explicable + `uncertain`)** |
| **Couverture autorisée** | 100 % native | Sans login (polling serveur) | `inconnu` | Scraping intensif / proxys | Polling catalogue | Polling catalogue sans login | Workers Go + proxys | **Lecture seule (`VintedCatalogSource` + `LocalFeedSource` `/api/ingest`)** |
| **Latence mesurable** | `inconnu` | `inconnu` (commercial : 1–3 min) | `inconnu` | `inconnu` (commercial : « 0-delay ») | `inconnu` | `inconnu` | `inconnu` | **Mesurée localement : lot 500 annonces en ~26 ms, p95 interne 25 ms** |
| **Déduplication** | Native (vue) | Oui | `inconnu` | Oui | En mémoire/fichier | Oui | PostgreSQL/Redis | **Persistante (`profileId:itemId`) + survie au redémarrage** |
| **Suivi des prix** | Baisse ≥ 5 % sur favoris | `inconnu` | `inconnu` | `inconnu` | Non | Non | `inconnu` | **Historique complet des prix + alerte immédiate sur toute baisse** |
| **Personnalisation profils** | Filtres standards | Mots exclus, vendeurs bloqués, IA | `inconnu` | URLs + filtres | Fichier config | Dashboard web | Dashboard Next.js | **Multi-profils simultanés, CRUD complet, export/import JSON, vendeurs bloqués, aperçu** |
| **Notifications** | Push / E-mail | Push mobile / E-mail | `inconnu` | Discord / Telegram / Push | Discord / Telegram | Discord / Telegram / ntfy / E-mail / RSS | Discord / Telegram | **Local SSE + Navigateur, Discord, Telegram, mode prioritaire vs digest** |
| **Historique** | Recherches récentes | `inconnu` | `inconnu` | `inconnu` | Limité | Oui | PostgreSQL | **Persistant (600 annonces, rejets repêchables, favoris, activité)** |
| **Statistiques** | Aucune | Aucune | `inconnu` | Basiques | Aucune | Basiques | Santé proxys | **Complètes : latence médiane/p95 par étape, taux livraison, précision, mémoire, auto-audit** |
| **Installation Windows** | Web / App | App / Web | `inconnu` | Web SaaS | CLI Python/Node | Docker / Python | Lourd (Docker + PG + Redis) | **1 clic (`START-WINDOWS.bat`), Node.js >= 20 pur, zéro dépendance** |
| **Facilité d'utilisation** | Très simple | Très simple | `inconnu` | Moyenne (proxys) | Technique | Moyenne | Technique | **Simple (interface web Nightshade + diagnostic + sauvegarde)** |
| **Coût** | Gratuit | Freemium / Abonnement | `inconnu` | Abonnement payant | Gratuit (MIT) | Gratuit (MIT) | Gratuit (auto-hébergé) | **Gratuit (100 % local)** |
| **Limites connues** | Pas de push sur recherches | Payant, fermé, pas de score domaine | Données publiques absentes | Risque CGU élevé (auto-buy) | Pas d'UI ni d'auto-audit | Pas de score domaine ni suivi prix | Stack lourde | **Soumis aux limites HTTP Vinted (401/403/429) ; zéro contournement CAPTCHA** |
