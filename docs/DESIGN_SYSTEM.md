# DESIGN_SYSTEM — Nightshade Vault (`v1.3.3`)

> [← Retour au README](../README.md) · [Architecture](ARCHITECTURE.md) · [API](API_REFERENCE.md) · [Scoring & Données](SCORING_AND_DATA_MODEL.md) · [Sécurité & CGU](SECURITY_AND_COMPLIANCE.md) · [Benchmarks](BENCHMARKS_AND_QUALITY.md) · [Windows](OPERATIONS_WINDOWS.md)

Direction artistique : **Gothique contemporain × Terminal industriel de collection** — sobre, précis, tactile, pensé pour un usage quotidien intensif sans fatigue visuelle.

---

## 1. Couches tonales & Palette (Règle 60 / 30 / 10)

| Rôle | Token CSS | `nightshade-y2k` | `crypt-minimal` | `high-contrast` |
|---|---|---|---|---|
| **60 % — Canvas** | `--canvas` | `#07060a` | `#0b0d12` | `#000000` |
| **30 % — Surface 1 (Cartes)** | `--surface-1` | `#0e0c14` | `#12151e` | `#0a0a0a` |
| **Surface 2 (Survol / Élevée)** | `--surface-2` | `#161220` | `#1a1e2b` | `#171717` |
| **Surface Inset (Inputs)** | `--surface-inset` | `#09070d` | `#090b10` | `#000000` |
| **Bordure subtile** | `--border-subtle` | `rgba(255, 255, 255, 0.08)` | `rgba(255, 255, 255, 0.09)` | `rgba(255, 255, 255, 0.45)` |
| **Bordure accent** | `--border-accent` | `rgba(255, 45, 153, 0.42)` | `rgba(124, 140, 255, 0.45)` | `#ffffff` |
| **10 % — Accent primaire** | `--accent` | `#ff2d99` | `#7c8cff` | `#ffeb3b` |
| **Texte primaire / secondaire** | `--text` / `--muted` | `#f5eff5` / `#a695ab` | `#eef1f8` / `#9aa4bd` | `#ffffff` / `#e0e0e0` |
| **Sémantique OK / Warn / Err** | `--ok` / `--warn` / `--bad` | `#34d399` / `#fbbf24` / `#fb7185` | `#34d399` / `#fbbf24` / `#fb7185` | `#4ade80` / `#facc15` / `#ff6b6b` |

### Signatures par domaine métier

| Domaine | Classe CSS | Couleur signature (`--domain-color`) |
|---|---|---|
| **Gunpla / Gundam** | `.domain-gunpla` | `#38d9ff` (Cyan mecha technique) |
| **Monster High** | `.domain-monster-high` | `#ff3b9a` (Magenta Nightshade) |
| **Lots & Débarras** | `.domain-lots` | `#f5b942` (Ambre inventaire) |
| **Éditions limitées** | `.domain-limited` | `#c084fc` (Violet collector) |
| **Personnalisé** | `.domain-custom` | `#a78bfa` (Lavande) |

---

## 2. Échelle typographique (Ratio 1.25) & Rythme

- **Police UI / Titres :** `var(--font-sans)` (`"Segoe UI Variable"`, `"Bahnschrift"`, `system-ui`, `-apple-system`, `sans-serif`) — tracking resserré sur les titres (`-0.02em`).
- **Police Données / Prix / Scores / Temps :** `var(--font-mono)` (`"Cascadia Mono"`, `"Consolas"`, `"SFMono-Regular"`, `monospace`) + `font-variant-numeric: tabular-nums`.
- **Échelle :** `11px` (meta/tags) · `12px` (labels) · `13px` (corps dense) · `15px` (titres cartes) · `18px` (prix & sections) · `22px` (marque).
- **Grille d'espacement :** multiples de `4px` (`--sp-1: 4px`, `--sp-2: 8px`, `--sp-3: 12px`, `--sp-4: 16px`, `--sp-5: 20px`, `--sp-6: 24px`).
- **Rayons :** `--radius-sm: 4px`, `--radius-md: 8px`, `--radius-lg: 12px` (géométrie nette, pas de pilules excessives).

---

## 3. Règles de motion & Micro-interactions

- **Propriétés autorisées uniquement :** `transform` et `opacity` (composite-only, zéro `transition: all`, zéro animation sur `width`/`height`/`margin`).
- **Courbes & durées :**
  - `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`
  - Feedback bouton `:active` : `transform: scale(0.97)` (`120 ms`)
  - Entrée nouvelle carte (`.card-enter`) : `opacity: 0 → 1` + `translateY(8px → 0)` en `180 ms var(--ease-out)`
  - Modales : `opacity` + `scale(0.97 → 1)` en `180 ms var(--ease-out)`
- **Accessibilité :** `@media (prefers-reduced-motion: reduce)` supprime toute animation et transition.
