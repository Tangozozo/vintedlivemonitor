# BENCHMARKS — Mesures Reproductibles Avant / Après (`v1.2.0`)

**Date :** `2026-12-29` · **Machine :** Windows (`win32`), Node.js `v24.22.0` · **Commande :** `node scripts/benchmark.js`  
**Règle :** Tous les chiffres ci-dessous proviennent de l'exécution réelle sur données simulées reproductibles (zéro extrapolation).

---

## 1. Tableau comparatif Avant (`v1.1.2`) vs Après (`v1.2.0`)

| Scénario simulé | Durée pipeline (`v1.1.2` → `v1.2.0`) | Débit (`v1.1.2` → `v1.2.0`) | Latence p95 (`v1.1.2` → `v1.2.0`) | CPU (`v1.1.2` → `v1.2.0`) |
|---|---|---|---|---|
| **100 annonces** | `12,92 ms` → **`9,94 ms`** (-23 %) | `7 740/s` → **`10 060/s`** | `12 ms` → **`10 ms`** | `16 ms` → **`15 ms`** |
| **1 000 annonces** | `72,20 ms` → **`46,35 ms`** (-35,8 %) | `13 850/s` → **`21 575/s`** | `69 ms` → **`44 ms`** | `79 ms` → **`47 ms`** |
| **10 000 annonces** | `621,64 ms` → **`377,04 ms`** (-39,3 %) | `16 086/s` → **`26 522/s`** | `619 ms` → **`375 ms`** | `749 ms` → **`499 ms`** |
| **1 000 (50 % doublons)** | `28,12 ms` → **`18,01 ms`** (-36,0 %) | `35 562/s` → **`55 525/s`** | `26 ms` → **`16 ms`** | `47 ms` → **`15 ms`** |
| **20 + notif lente (`40 ms`)** | `941,42 ms` → **`1,21 ms`** (affichage) / **`250,09 ms`** (avec livraison) | `21/s` → **`16 529/s`** (affichage) | `895 ms` → **`1 ms`** (affichage) | `47 ms` → **`32 ms`** |
| **1 000 arrivées simultanées** | Non mesuré en v1.1.2 → **`33,31 ms`** | **`30 021/s`** | **`31 ms`** | `47 ms` |
| **Redémarrage (`20k seen` + `600 items`)** | Non mesuré en v1.1.2 → **`12,89 ms`** démarrage + **`3,26 ms`** (100 items) | **`30 675/s`** | **`3 ms`** | `< 1 ms` |

---

## 2. Graphique comparatif (Débit en annonces / seconde)

```mermaid
xychart-beta
  title "Débit de traitement interne : v1.1.2 vs v1.2.0 (annonces/sec, plus haut = meilleur)"
  x-axis ["100 items", "1 000 items", "10 000 items", "1 000 (50% dups)"]
  y-axis "Annonces / sec" 0 --> 60000
  bar [7740, 13850, 16086, 35562]
  bar [10060, 21575, 26522, 55525]
```

---

## 3. Graphique comparatif sur notification lente (`40 ms`)

```mermaid
xychart-beta
  title "Délai sur 20 annonces avec webhook lent 40 ms (ms, plus bas = meilleur)"
  x-axis ["Pipeline affichage (ms)", "Fin livraison totale (ms)", "Latence p95 affichage (ms)"]
  y-axis "Millisecondes (ms)" 0 --> 1000
  bar [941.42, 941.42, 895]
  bar [1.21, 250.09, 1]
```

---

## 4. Reproduire les mesures

```bat
node scripts\benchmark.js
node --test
```
