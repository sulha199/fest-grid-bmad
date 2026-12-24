---
status: final
updated: 2026-12-24
inherits: design-artifacts/UX-festgrid-run-1/DESIGN.md
components:
  card_overflow: { icon: "three dots, ink", background: none, border: none, shadow: none, hit_area: "44px invisible" }
  title_overflow: { icon: "three dots, ink", background: none, hit_area: "44px invisible" }
  pull_indicator: { fill: "{colors.card}, {colors.brand} when armed", border: "2px {colors.ink}", shadow: hard, progress: ink bar }
---

# Personalized Discovery: visual delta

## Brand & Style
The current neobrutalist theme, unchanged. No new color, type or radius token.

## Components
- **Card overflow (three dots):** plain icon with no box, at the right of the status-pill row in the card body (not on the image, where it would have no contrast). The favorite square on the image is unchanged.
- **Title row:** title, count pill, filter summary at the right, then a plain three-dot button. Its menu is one bordered `{colors.brand}` row, "Segarkan".
- **Pull indicator:** bordered chip under the header with a progress bar; white while pulling, `{colors.brand}` when armed and while building.
- **Undo toast, History rows, settings switches, delete dialog:** existing toast, compact event card, card panels and dialog patterns.

## Do's and Don'ts
- Do not add a box, fill or shadow to either three-dot button (owner).
- Do not add a visible "Segarkan" button to the page.
