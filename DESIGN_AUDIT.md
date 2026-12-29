# DESIGN_AUDIT — Audit Visuel & Élimination du « AI Slop » (`v1.3.0`)

**Surface auditée :** `http://127.0.0.1:3002/` (`public/index.html`, `public/styles.css`, `public/app.js`)  
**Mode :** **Operate** (tableau de bord de veille temps réel — scannabilité, hiérarchie, précision et identité forte).  
**Référence visuelle initiale :** Capture `final_step_36.png` (`v1.2.x`).

---

## 1. Problèmes visuels & « AI Slop » identifiés

| Catégorie | Défaut observé dans l'interface initiale | Impact utilisateur | Solution « Nightshade Vault » retenue |
|---|---|---|---|
| **Hiérarchie inversée** | Les 4 cartes de profils prennent toute la largeur du premier écran et repoussent les annonces vers le bas. | L'utilisateur vient voir les **nouvelles annonces**, pas gérer ses 4 profils en boucle. | Bandeau de profils **compact et scannable**, mettant **Meilleures opportunités** et **Flux des annonces** au premier plan. |
| **Violation 60/30/10** | 5 boutons rose néon (`#ff2d99`) simultanés (`4× DÉMARRER` + `+ NOUVEAU PROFIL`). | Saturation visuelle ; aucun point focal unique. | **1 seul accent fort** (`+ Nouveau profil` / état actif) ; boutons de cartes sobres avec feedback `:active` tactile. |
| **Typographie datée** | `Impact` (titres écrasés en gras) mélangé à `Georgia` (serif) ; chiffres non tabulaires. | Aspect bricolé, lecture fatigante des prix/scores/horodatages. | Sans-serif géométrique moderne (`Segoe UI Variable`, `Bahnschrift`, `system-ui`) + monospace tabulaire (`Cascadia Mono`, `Consolas`, `tabular-nums`) pour tous les prix, scores et compteurs. |
| **Topbar surchargée** | Titre + sous-titre sur 3 lignes, sélecteurs enveloppés sur 2 lignes, KPIs fragmentés. | Perte de hauteur utile (`viewport`) sur laptop 1280×800. | Topbar **monoligne nette** (`56 px`), alignée sur la grille, libérant l'espace vertical. |
| **Images cassées** | Les URLs simulées (`images.example.local`) affichent l'icône d'image cassée du navigateur avec texte `alt` brut. | Aspect non fini dès le premier test en mode Simulateur. | Listener global `error` (capture phase, CSP-safe) remplaçant toute image indisponible par un **placeholder éditorial typographié** aux couleurs du domaine. |
| **Iconographie disparate** | Mélange d'emojis système (`🤖 🦇 📦 💎`) et de glyphes Unicode (`◈ ♱ ♜ ✧ 🔔`) dans le rail. | Rendu inégal selon l'OS, zéro identité graphique unifiée. | **Icônes SVG vectorielles uniformes** (`stroke="currentColor"`, `stroke-width="1.6"`) dans le rail et les actions. |
| **Identité domaine absente** | Les cartes Gunpla, Monster High, Lots et Éditions limitées sont visuellement identiques. | Impossible de distinguer un Gunpla d'une Monster High en un coup d'œil. | **Liseré latéral `3px` + badge signature** par domaine : Gunpla (`#38d9ff`), Monster High (`#ff3b9a`), Lots (`#f5b942`), Éditions limitées (`#c084fc`). |
| **Cartes bavardes** | `breakdown` affiché en bloc de texte brut permanent sur chaque carte. | Surcharge cognitive dans le flux. | Détail du score repliable (`<details class="breakdown-details">`) pour garder la carte lisible en 1 seconde. |
| **Motion & Reduced Motion** | Aucune micro-interaction `:active`, aucune entrée discrète des nouvelles cartes, aucun `@media (prefers-reduced-motion: reduce)`. | Interface figée ou non respectueuse des préférences d'accessibilité. | `:active { transform: scale(0.97) }`, entrée `cardEnter` (`opacity + translateY`, 180 ms `--ease-out`, composite-only) et désactivation complète sous `prefers-reduced-motion`. |

---

## 2. Grille d'évaluation après refonte (Vérification multi-viewports réelle)

| Critère | Note observée | Preuve vérifiée |
|---|---|---|
| Cohérence artistique | **9/10** | Identité « Nightshade Vault » unifiée sur les 3 thèmes (`nightshade-y2k`, `crypt-minimal`, `high-contrast`) |
| Lisibilité & Contrastes | **9/10** | Prix/scores en `tabular-nums`, fond modale opaque (`rgba(3,2,6,0.92)`), liserés domaine cyan/magenta |
| Hiérarchie visuelle | **9/10** | Annonces et opportunités dominent dès le premier écran ; `<details>` repliable |
| Responsive (`390` / `820` / `1280` / `1440` px) | **9/10** | `0` débordement horizontal (`scrolledHorizontally: false`) sur les 4 viewports après correctif `min-width: 0` |
| Conformité CSP & Tests | **10/10** | `0` `style=` inline, `26/26` tests verts, `0` erreur console navigateur |
