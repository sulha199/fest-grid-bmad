---
status: draft
updated: 2026-12-30
inherits: design-artifacts/UX-festgrid-run-1/DESIGN.md
components:
  header_button: { size: "44px square", border: "2px {colors.ink}", radius: rounded-md, shadow: "hard, small", fill: "{colors.card}" }
  search_field: { height: 44px, border: "2px {colors.ink}", text: "16px", focus_ring: "3px {colors.brand}", clear: "one x, shown only with text" }
  filter_chip: { min_height: 44px, border: "2px {colors.ink}", idle: "{colors.card}", selected_fill: "{colors.ink}", selected_text: "{colors.brand}" }
  active_tag: { min_height: 36px, hit_area: "44px invisible", fill: "{colors.brand}", border: "2px {colors.ink}", edit_variant_fill: "{colors.card}" }
  panel_footer: { fill: "{colors.card}", border_top: "2px {colors.ink}", primary: "{colors.brand}, full width on phone", secondary: "{colors.card}" }
  group_header: { height: 48px, border: "2px {colors.ink}", open_fill: "{colors.brand}", closed_fill: "{colors.card}", count: "small mono pill" }
  schedule_match: { border: "2px dashed {colors.ink}", fill: "light brand tint", text: "11px on card" }
---

# Search and filter: visual delta

## Brand & Style

The current neobrutalist theme, unchanged. No new colour, type or radius token. Visual reference: [`mockups/search-filter-mode.html`](mockups/search-filter-mode.html). Where this file and the mockup differ, this file wins.

## Colors

Filter chips carry no category colour. Every chip (time, location, event type, topic) is `{colors.card}` when idle and `{colors.ink}` with `{colors.brand}` text when chosen. Category pastels stay on event cards, where they help scanning. In dark mode the chosen chip follows the existing accordion chip (the page colour as fill).

## Components

- **Header (phone, tablet):** logo tile, app name, search button, column toggle. No filter bar.
- **Search mode header:** back button, search field, column toggle.
- **Filter sections:** a mono uppercase caption (`Waktu`, `Lokasi`, `Filter lainnya`) that is text, not a control, then the controls.
- **Clear button:** a small bordered "✕ Hapus" at the end of a filter row that has a choice.
- **Chips:** a chosen event type or topic chip also shows a check mark, so the state does not rest on colour. Time and location chips are single choice and show no check mark.
- **Time-group header:** a full-width bar with the group name, a count pill and a chevron. It is opaque, so cards pass under it.
- **Panel footer:** AI filter with a `PRO` mark, Reset, and the primary "Lihat N acara".
- **Icons:** solid icons from the existing set (`SolidIcon`). The emoji in the mockup are placeholders. `[ASSUMPTION]`

## Do's and Don'ts

- Do not colour filter chips by category.
- Do not show the browser's own clear button next to ours.
- Do not put a yellow filter bar back on the header (owner, 2026-12-30).
