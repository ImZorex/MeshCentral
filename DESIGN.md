# MeshCentral Fork — Design System Decisions

Locked with Lawrence, 2026-12-20. Applies to the SPA rewrite and retro-fits to the legacy UI where cheap.

## 1. Iconography
- Library: **Lucide** (MIT), delivered via `lucide-preact` per-icon imports (tree-shaken).
- One rule set: stroke 1.5px @16px, 2px @20px; fixed size scale 16/20/24; `currentColor` only.
- No mixing with FontAwesome; FA (6,200-line JS bundle, ~118 glyphs) is retired as screens migrate.
- 241 legacy PNG icons replaced progressively; OS/brand logos become optimized SVG.
- Migration aid: script to generate fa-* -> lucide name mapping table (near 1:1 for the 118 in use).

## 2. Typography
- **Inter** (variable, self-hosted, `font-feature-settings` for tabular numerals in tables/logs)
  with system-font stack fallback for zero-download environments.
- Scale: 12/13/14/16/20/24 (Tailwind default-ish), weight 400/500/600 only.

## 3. Shape language
- Rounded: radius 8 (cards), 6 (inputs/buttons), pill for status chips.
- Clean minimalist: no gradients except subtle elevation; borders + shadow-sm over heavy shadows.

## 4. Density (first-class feature)
- Global **comfortable ⇄ compact** toggle, persisted per user, applied via CSS tokens
  (row height, padding scale). Compact targets NOC/wall displays and large fleets.
- Tables and device lists honor it everywhere; toggle lives in the app header + Cmd-K palette.

## 5. Color & Theming (modular by design)
- **Dark mode is the DEFAULT**; light mode is a toggle. No hard-coded colors in components.
- Token architecture: CSS custom properties, two layers:
  - primitive tokens (`--blue-500`, `--slate-900`, ...)
  - semantic tokens (`--bg-canvas`, `--bg-surface`, `--text-primary`, `--accent`, `--success/warn/danger`, ...)
- Components consume ONLY semantic tokens.
- Base theme: neutral-slate dark + **Intel blue (#0068B5)** as `--accent`; light variant same hues.
- Themes are swappable modules: `theme.json`/`themes/<name>.css` registers a semantic-token set;
  adding a new palette (e.g. MoGu brand) = one file, zero component changes.
- Status semantics: online/idle/offline/error must keep contrast ≥ WCAG AA in every theme.

## 6. Implementation notes
- Tailwind configured on the semantic tokens (`bg-surface`, `text-primary` utilities);
  theme switching = data-attribute on `<html>` + token file swap.
- Legacy Handlebars UI retrofit (pre-SPA): replace FA CSS with a small lucide sprite,
  introduce the same token file so both UIs feel like one product.
