# QUALITY_REPORT — Auto-Audit, Mesures & Comparatif Avant/Après

**Date :** 2026-12-29  
**Environnement mesuré :** Windows (`win32`), Node.js `v24.22.0`, zéro dépendance externe.

---

## 1. Comparatif Avant (v1.0.0) vs Après (v1.1.0) — Benchmark 500 annonces simulées + 10 requêtes UI

| Indicateur | v1.0.0 (Avant) | v1.1.0 (Après) | Évolution |
|---|---|---|---|
| Durée totale lot 500 annonces | **26,31 ms** | **27,12 ms** | +0,81 ms (négligeable malgré instrumentation) |
| Latence globale médiane / p95 | **15 ms / 25 ms** | **16 ms / 26 ms** | +1 ms |
| Délai classement médian / p95 | Non mesuré séparément | **0,02 ms / 0,05 ms** | Nouvel indicateur |
| Délai file `queueLag` médian / p95 | **14 ms / 24 ms** | **16 ms / 26 ms** | +2 ms |
| Délai notification médian / p95 | Non mesuré séparément | **0 ms / 0,01 ms** | Nouvel indicateur |
| Taux de livraison notifications | Non mesuré | **100 %** | Nouvel indicateur |
| Temps de réponse HTTP `/api/state` (médian) | **4,09 ms** | **4,73 ms** | +0,64 ms |
| Empreinte mémoire (RSS / Heap) | **65,65 Mo / 14,83 Mo** | **66,07 Mo / 13,35 Mo** | Heap -1,48 Mo |
| Taux d'erreur | **0 %** | **0 %** | Stable |
| Tests automatisés (`node --test`) | **14 / 14** (269,39 ms) | **16 / 16** (299,31 ms) | +2 suites complètes |

---

## 2. Historique des mesures

| Horodatage | Version / Scénario | Traitées | Médiane | p95 | Livraison | Erreurs | Régressions |
|---|---|---|---|---|---|---|---|
| 2026-12-29 | v1.0.0 (500 annonces simulées) | 500 | 15 ms | 25 ms | — | 0 % | Aucune |
| 2026-12-29 | v1.1.0 (500 annonces simulées + métriques par étape) | 500 | 16 ms | 26 ms | 100 % | 0 % | Aucune |

---

## 3. Tableau des améliorations (Suivi continu)

| Priorité | Impact | Effort | Amélioration | Statut |
|---|---|---|---|---|
| **Haute** | Élevé | Faible | Aperçu avant activation, rejets repêchables, historique multi-baisses, retour pertinent/non pertinent, digest prioritaire, métriques par étape | **Implémenté (v1.1.0)** |
| **Moyenne** | Élevé | Faible | Export/import profils JSON, vendeurs bloqués, prix max incluant frais acheteur | **Implémenté (v1.1.0)** |
| **Haute** | Élevé | Faible | Connecter un flux d'alertes autorisé vers `POST /api/ingest` | Prêt (endpoint actif) |
| **Moyenne** | Moyen | Faible | Dictionnaire de synonymes configurable par profil (abréviations Gunpla/MH) | Planifié (v1.2.0) |
