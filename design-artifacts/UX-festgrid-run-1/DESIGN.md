---
title: "DESIGN.md: festgrid"
status: "draft"
created: "2026-07-13T22:33:00Z"
updated: "2026-12-20T00:00:00Z"
sources:
  - "_bmad-output/planning-artifacts/prfaq-festgrid.md"
  - "_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md"
# Layering (z-index): see _bmad-output/project-context.md's "Layering (z-index tiers)" rule for
# the authoritative 5-tier model (Local/Chrome/Overlay-sticky/Overlay-modal/Overlay-blocking) and
# Architecture Spine AD-33 (added 2026-10-06, IDEA-060). Existing `z-50`/`z-40` literals in this
# file's component tokens below (e.g. sheet_mobile, profile_menu, profile_sheet) predate AD-33 and
# migrate to the named tokens as part of IDEA-060's follow-up story — not yet updated here.
colors:
  # NEOBRUTALIST THEME (owner decision 2026-12-20, applied globally; reference prototypes in prototypes/neobrutalism/).
  # The values below are the light theme; the dark mapping is in apps/web/src/app/globals.css (`.dark`) and in "Neobrutalist theme" at the end of this file.
  primary: "#111111" # ink: text, links, dark buttons (was #1E293B)
  brand: "#FFDE59" # yellow call-to-action fill (Button default), ink text 14.3:1
  highlight: "#FF8A5C" # orange: hover of the brand fill, star/climax pills, ink text 8.1:1
  secondary: "#FF5A43" # coral, ink text 6.1:1 (was #6366F1 indigo)
  accent: "#FFDE59" # yellow hover surface of menu items, ghost and outline controls (was #FF5A5F coral)
  neutral: "#FDFCF0" # cream page (was #FAFAFC)
  card: "#FFFFFF"
  ink: "#111111" # strong outline and hard shadow colour (light cream, #F6F4E0-ish, on the dark theme)
  pastel_pink: "#FF9EC7"
  pastel_violet: "#CBB6FF"
  pastel_amber: "#FFBE5C"
  pastel_mint: "#5CE1A6" # category pills, ink text 9.9:1 or more
  success: "#10B981"
  error: "#EF4444" # the token is #D81313 (white text 4.5:1); the prototype's #E04A3F gives 4.0:1 with white, so it is an icon colour only
  nav_active_indicator: "#E04347" # darker than base accent; ~3.98:1 vs neutral, meets WCAG 1.4.11 non-text contrast (base accent measures ~2.93:1, fails)
typography:
  font_family_base: "Space Grotesk, sans-serif" # next/font in apps/web/src/app/[locale]/layout.tsx (was Inter)
  font_family_mono: "JetBrains Mono, monospace" # badges, dates, counters (`font-mono`)
  font_size_base: "16px"
rounded:
  corner_radius_base: "0.5rem"
spacing:
  spacing_unit: "0.25rem"
components:
  card:
    base: "rounded-lg shadow-md p-4"
    title: "text-lg font-bold"
    content: "text-sm"
  button:
    base: "py-2 px-4 rounded-md font-semibold"
    primary: "bg-violet-600 text-white"
    secondary: "bg-gray-200 text-gray-800"
  grid:
    # Both rows below are the *output* of GridContainer(baseCols, colsStep) (packages/ui/src/core/grid-container.tsx,
    # Story 0.31), documented here for readability -- not hand-maintained separately from the component.
    base: "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4" # GridContainer(baseCols=1, colsStep=1)
    masonry: "GridContainer(baseCols=2, colsStep=1, gap='gap-x-2 gap-y-6', layout='masonry')" # amended Story 0.45 (Architecture Spine AD-27): still 2/3/4/5/6 columns across base/md/lg/xl/2xl (same baseCols/colsStep-derived breakpoint table as the css-grid path, unchanged). Amended Story 0.48 (FIND-052, 2026-10-06): `layout="masonry"` now renders one flat, mount-stable parent -- every item a direct child, keyed `key={itemIndex}` (no per-column wrapper `<div>` any more, fixing a reflow remount + keyboard-focus-loss bug the old per-column-flex-track design had). Still N equal-width column tracks, now via native CSS Grid (`display:grid; grid-template-columns: repeat(N,1fr)`) instead of flex tracks, each column's height still varying independently (true masonry, not CSS Grid's row-locked height). Two-phase render: before any item's height is measured (SSR/first paint), every item is a normal in-flow grid item (explicit `gridColumn`, auto row-stacking) so the container's height comes from real content with zero CLS; once the first real measurement lands (effectively immediately after hydration), every item switches to `position:absolute` + `transform:translateY(...)` (keeping its `gridColumn` so column width/position stays CSS-Grid-resolved) and the container's own height becomes `useMasonryLayout`'s new `columnHeights`-derived `Math.max(...columnHeights)`. gap-x-2/gap-y-6 (amended 2026-09-04, sprint-change-proposal-2026-09-04.md Section 4.3/Story 1.3d AC19) is applied via the flat parent's native CSS Grid `gap` -- see grid-container.tsx.
  page_container:
    full_width: "w-full min-w-[320px] sm:min-w-[640px] md:min-w-[min(768px,100%)] lg:min-w-[min(1024px,100%)] xl:min-w-[min(1280px,100%)] p-4 sm:p-8 space-y-8" # fullWidth=true (default), added 2026-08-24, replaces the per-page max-w-7xl mx-auto copy-paste -- see packages/ui/src/core/page-container.tsx (Story 0.30). Amended BUG-045 (2026-09-26): the md/lg/xl floors (only -- AppShell's nav rail is hidden md:flex, so base/sm never coincide with it) are capped via CSS min(Npx,100%) so they never exceed AppShell's fixed-nav-rail-inset-reduced available width at/above a breakpoint edge (was forcing a page-level horizontal scrollbar). Wrapping base/sm too would have silently defeated their narrow-host/embed defense for hosts <320/640px -- caught in review, not applied.
    contained: "w-full max-w-5xl mx-auto lg:min-w-[768px] p-4 sm:p-8 space-y-8" # fullWidth=false, added 2026-08-24, replaces the per-page max-w-3xl/max-w-4xl split on settings/table pages
  page_header:
    base: "flex justify-between items-center flex-wrap" # added 2026-08-24 -- see packages/ui/src/core/page-header.tsx (Story 0.32)
    title: "text-3xl font-bold"
    action_label: "hidden sm:inline" # action button's label hides below sm:, icon-only on mobile
  calendar_range_filter:
    # Added 2026-10-11 (spec-calendar-unified-banded-grid, follow-up) -- "Starts [context]" / "Ends
    # [context]" on WeeklyCalendarView (EXPERIENCE.md Calendar Unified Banded Grid). Same segmented
    # chrome and responsiveness as {components.temporal_filter} (full width below sm:, content width
    # from sm:, min-h-11 hit area, violet active / gray inactive), but MULTI-select: a
    # role="group" of two aria-pressed buttons (none, one or both on), not a radiogroup.
    # Each button carries two labels, CSS-switched at md: -- "Starts/Ends this week" (desktop,
    # context = the displayed week) and "Starts/Ends this day" (mobile, context = the displayed day).
    base: "inline-flex items-center rounded-md border border-gray-200 p-0.5 gap-0.5 w-full sm:w-auto"
    option: "flex-1 sm:flex-none min-h-11 px-3 py-1.5 rounded text-sm font-medium text-center transition-colors"
    option_active: "bg-violet-600 text-white"
    option_inactive: "text-gray-600 hover:bg-gray-100"
  temporal_filter:
    # Added <bmad-ux pass, 2026-09-17> -- IDEA-019 (Today / Upcoming / All, card view only;
    # originally "Happening now" / Upcoming / All, renamed+redefined same day, see EXPERIENCE.md
    # Temporal Filter section's amendment note).
    # New primitive: no existing packages/ui/src/core toggle-group/segmented-control component to
    # reuse (checked core/ui/ -- button, popover, calendar, badge, tabs only). role="radiogroup" of
    # three role="radio" options (single-select, roving tabindex, min-h-11 hit area per
    # components.nav.item_hit_area's existing convention) -- deliberately NOT EventDiscoveryPanel's
    # own role="tablist"/"tab" view-switcher pattern (that control switches which content panel is
    # displayed; this one filters data within one already-displayed panel, a different APG role).
    # Color pairing reuses {components.button.primary}/{components.button.secondary}
    # (bg-violet-600 text-white / bg-gray-200 text-gray-800) -- the same 2-state active/inactive
    # convention already used for TabbedShell's tab bar (EXPERIENCE.md Account Settings & Moderator
    # Tools Shells), rather than a third color pairing for what is functionally the same "which one
    # of a few options is selected" idea.
    base: "inline-flex items-center rounded-md border border-gray-200 p-0.5 gap-0.5 w-full sm:w-auto" # own row, full-width on mobile (matches SearchBar's own row width); sm:w-auto lets it collapse to its natural width once it becomes the leading control in the desktop facet row (see EXPERIENCE.md placement decision)
    option: "flex-1 sm:flex-none min-h-11 px-3 py-1.5 rounded text-sm font-medium text-center transition-colors" # flex-1 only matters at the full-width mobile size, where it makes the 3 options divide the row evenly
    option_active: "bg-violet-600 text-white"
    option_inactive: "text-gray-600 hover:bg-gray-100"
  calendar:
    base: "border border-gray-200 rounded-lg"
    header: "flex items-center justify-between p-4 border-b border-gray-200"
    date_range: "text-lg font-semibold"
    nav_button: "py-1 px-3 rounded-md bg-gray-100 text-gray-700"
    grid_weekly: "grid grid-cols-7 divide-x divide-gray-200" # >= md: (768px) only, see mobile_day_list below
    day_cell: "p-2 h-32" # >= md: only
    day_header: "text-sm text-center font-medium" # >= md: only
    event_rendering:
      discovery_view:
        max_events_per_day: 5
      personal_view:
        max_events_per_day: -1 # Show all events
      more_link: "text-xs text-center text-violet-600 hover:underline" # >= md: only -- mobile_day_list never caps/pops over, see below
      multi_day_event: "w-full bg-violet-50 border border-violet-200 rounded-md p-1 relative"
      title_formatting:
        main_schedule: "font-bold"
        sub_schedule: "font-normal"
      time_indicator_bar: "absolute bottom-0 left-0 h-1 bg-violet-400"
      hover_tooltip: "absolute z-10 p-2 text-sm bg-gray-800 text-white rounded-md shadow-lg" # >= md: only, see mobile_day_list.time_range_inline for the < md: equivalent
    # Added <bmad-ux pass, 2026-08-24>: vertical day-list layout below md: (768px), replacing
    # grid_weekly/day_cell/day_header/hover_tooltip/more_link at that breakpoint. Both this and
    # grid_weekly render in the DOM, CSS-toggled by breakpoint (hidden / md:hidden pairing) so
    # only the active one is ever in the accessibility tree (display:none), matching
    # EXPERIENCE.md's Global Navigation "one variant in the a11y tree" precedent. See
    # EXPERIENCE.md Component Patterns > Mobile Multi-Day Calendar Spanning for the full
    # behavioral spec this token block backs -- this pass adds only what's needed to render
    # that spec; the base day-list shape (vertical, skip-empty-days) was decided at
    # sprint-change-proposal-2026-08-24-ux-rework-batch.md Section 4.8 but not yet
    # token-specified elsewhere, so it's specified here alongside the multi-day answer it exists
    # to support, rather than left partially undefined.
    mobile_day_list:
      breakpoint: "md:hidden" # grid_weekly's counterpart is "hidden md:grid" at the same breakpoint
      container: "flex flex-col divide-y divide-gray-200"
      day_row: "flex flex-col gap-1 py-3"
      day_row_header: "text-sm font-medium text-left px-1" # left-aligned variant of day_header -- day_header's text-center reads oddly on a full-width row; same formatDayHeader() weekday+date output, no new formatting logic
      event_stack: "flex flex-col gap-2 px-1" # a day row's own compact-card list -- full width, natural (non-h-32-capped) height, always shows every schedule for that day (no cap/popover, unlike grid_weekly's day_cell)
      time_range_inline: "text-[11px] text-gray-500 mt-0.5" # always-visible time text -- mobile has no hover, and hover_tooltip's existing handlers already no-op on touch pointers, so this replaces tooltip-gating for every card on this breakpoint, not multi-day segments only
      favorite_count_line: "text-[11px] text-gray-500 flex items-center gap-1 mt-0.5" # EventInfo.favoriteCount as its own line, per sprint-change-proposal-2026-08-24-ux-rework-batch.md Section 4.5
      multi_day_badge: "text-[10px] text-violet-600 flex items-center gap-1 mt-0.5" # "Day X of N" + a small calendar-range icon (e.g. lucide-react's CalendarRange -- confirm the exact icon name against the installed lucide-react version at implementation time), repeated on every day_row segment of a multi-day schedule; X/N computed from the schedule's true eventStartDate/eventEndDate, not clamped to the visible week (same convention as isFirstSegment/isLastSegment)
  # >>> EVENT-CARD SECTION MOVED (2026-09-26) <<<
  # Every event_card_* token (event_card_compact, event_card_compact_thumbnail_fallback,
  # event_card_calendar_grid_item(+_thumbnail_fallback), event_card_masonry,
  # event_card_favorite_count_badge_large, event_card_date_box, event_card_till_badge,
  # event_card_status_badge, event_card_nearby_badge, event_card_repeat_badge, and the separate
  # legacy event_card_favorite_count_badge) now lives in
  # design-artifacts/UX-festgrid-run-1/EVENT-CARD-DESIGN.md, split out because that family had
  # grown into this file's single largest, most-revised block and is under active cross-cutting
  # revision -- see _bmad-output/planning-artifacts/event-card-family-consolidated-acs.md for the
  # current AC breakdown driving that revision. Read EVENT-CARD-DESIGN.md for the actual tokens;
  # nothing below this comment replaces them.
  ambient_capability_banner:
    # Added <bmad-ux pass, 2026-09-18> -- extracted from pwa_install_banner (2026-09-17) once
    # IDEA-040's ambient-location ask needed the identical shared-slot chrome (EXPERIENCE.md
    # "Ambient Capability Ask: Shared Banner Slot"). One base shape, one dismiss-button pairing --
    # every ambient ask (pwa_install_banner, ambient_location_banner, and any future one) extends
    # this rather than each restyling its own bar. Persistent, dismissible bar at the top of
    # <main>, below the global nav (packages/ui/src/core/app-shell/AppShell.tsx), across every
    # route -- but only ONE ask ever renders here at a time (the shared slot's own rule).
    base: "w-full flex flex-col items-start gap-3 px-4 py-3 bg-violet-50 border-b border-violet-200 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4" # stacks and wraps below `sm` -- a single row of text + buttons is wider than a phone (page-overflow matrix, 2026-10-23)
    message: "flex-1 text-violet-950" # added 2026-11-27 (WCAG 2.2 AA): the bar is light violet in both themes, so the message text is explicitly dark; inheriting the page foreground was 1.04:1 in the dark theme
    actions: "flex flex-wrap items-center gap-2 sm:shrink-0" # the button row every ask places beside/under its message
    dismiss_permanent: "{components.button.secondary}" # "Not now" -- every ask's own permanent-suppression action
    dismiss_cooldown: "text-violet-700 underline text-xs font-medium" # "Remind me in 2 weeks" -- deliberately lower visual weight than the two real buttons either side of it, since it's a snooze not a decision
  pwa_install_banner:
    # Added <bmad-ux pass, 2026-09-17> -- IDEA-020's UX half. Retroactively rebased onto
    # {components.ambient_capability_banner} 2026-09-18 -- base/dismiss classes now come from
    # there; only the primary action is this ask's own. One primary action whose behavior differs
    # by platform (see EXPERIENCE.md PWA Install Prompt): Android/Chrome calls the captured
    # beforeinstallprompt's .prompt() directly; iOS opens pwa_install_ios_modal below instead.
    base: "{components.ambient_capability_banner.base}"
    primary_action: "{components.button.primary}" # "Install" (Android/Chrome) or "How to install" (iOS)
    dismiss_permanent: "{components.ambient_capability_banner.dismiss_permanent}" # "Not now"
    dismiss_cooldown: "{components.ambient_capability_banner.dismiss_cooldown}" # "Remind me in 2 weeks"
  ambient_location_banner:
    # Added <bmad-ux pass, 2026-09-18> -- IDEA-040. Second participant in the shared
    # ambient_capability_banner slot (EXPERIENCE.md "Ambient Viewer-Location Consent"). Only
    # renders when navigator.permissions.query({name:'geolocation'}) reports 'prompt' (never
    # 'denied' -- that state permanently omits this ask entirely, not just visually, per the
    # web-verified no-re-prompt constraint documented in EXPERIENCE.md) and this ask's own
    # dismiss/cooldown state isn't active, and the shared slot's priority (location asks before
    # PWA install) + one-at-a-time/session-gated-reveal rules allow it.
    base: "{components.ambient_capability_banner.base}"
    primary_action: "{components.button.primary}" # "Enable nearby distances" (exact copy TBD at implementation) -- calls the shared capture(), which is what actually triggers the browser's own native permission dialog for the first time
    dismiss_permanent: "{components.ambient_capability_banner.dismiss_permanent}" # "Not now"
    dismiss_cooldown: "{components.ambient_capability_banner.dismiss_cooldown}" # "Remind me in 2 weeks"
  pwa_install_ios_modal:
    # iOS Safari has no native install prompt to trigger (EXPERIENCE.md PWA Install Prompt) -- this
    # is a richer step-by-step disclosure, not a restyled banner. Reuses {components.modal}'s
    # overlay/dialog shape rather than inventing a second modal chrome.
    dialog: "{components.modal.dialog}"
    step: "flex items-center gap-3 py-2" # icon + instruction text per step, e.g. Share icon -> "Add to Home Screen"
    step_number: "flex items-center justify-center w-6 h-6 rounded-full bg-violet-600 text-white text-xs font-bold shrink-0"
  calendar_overflow_dialog:
    # SUPERSEDED 2026-10-11 (spec-calendar-unified-banded-grid): the desktop "+N more" dialog, the
    # 5-per-cell cap and the mobile dialog trigger are gone -- desktop pages in bands, mobile pages
    # its selected day (EXPERIENCE.md Calendar Unified Banded Grid). The CalendarOverflowDialog
    # component was deleted; this token family is kept only as history and has no consumer.
    # Added <bmad-ux pass, 2026-09-17> -- resolves FIND-026, supersedes the mobile list's
    # previous uncapped-always-render rule. ONE shared, responsive component for both surfaces
    # (EXPERIENCE.md Calendar Overflow: Scalable Cap + Infinite-Scroll Popup) -- not two
    # independently-styled popovers. Replaces the desktop grid's current small, non-paginated
    # max-h-56 overflow-y-auto popover entirely.
    sheet_mobile: "fixed inset-x-0 bottom-0 z-50 max-h-[85vh] rounded-t-xl bg-white shadow-xl flex flex-col" # full-screen-ish bottom sheet, <md:
    dialog_desktop: "{components.modal.dialog} max-h-[70vh] flex flex-col" # centered dialog, >=md:, larger than the superseded w-56 popover
    scroll_region: "flex-1 overflow-y-auto flex flex-col gap-2 p-3" # infinite-scroll container -- real pagination, not the superseded static full-bucket render
  modal:
    overlay: "fixed inset-0 bg-black bg-opacity-50"
    dialog: "fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-white rounded-lg shadow-xl p-6 w-full max-w-md"
  notification:
    base: "fixed bottom-5 right-5 w-full max-w-sm rounded-lg shadow-lg pointer-events-auto"
    content_wrapper: "flex items-start p-4"
    icon: "flex-shrink-0 h-6 w-6"
    text_wrapper: "ml-3 w-0 flex-1 pt-0.5"
    title: "text-sm font-medium"
    message: "text-sm"
    close_button: "ml-4 flex-shrink-0 p-1.5 rounded-md"
    info: "bg-violet-100 text-violet-800"
    success: "bg-green-100 text-green-800"
    error: "bg-red-100 text-red-800"
    undo_duration_ms: 6000 # Soft Delete with Undo toast open window; pauses on hover/focus (EXPERIENCE.md State Patterns > Soft Delete with Undo)
    error_duration_ms: 8000 # Soft Delete failure-path toast; longer than the undo toast and does not auto-retry -- persists long enough to read plus act on its close control (EXPERIENCE.md Accessibility Floor > Soft Delete with Undo)
    action_hit_area: "min-h-11 min-w-11" # Undo / close button minimum touch target inside the toast, mirrors components.nav.item_hit_area (EXPERIENCE.md Accessibility Floor > Soft Delete with Undo)
  status_badge: # backs packages/ui/src/core/status-badge.tsx (StatusBadge) -- documented here 2026-08-24 alongside adding the superseded variant (EXPERIENCE.md Component Patterns > Account Location Field), transcribed from the component's existing variant classes so this is the single source of truth going forward
    base: "text-xs px-2 py-0.5 rounded font-medium shrink-0"
    positive: "bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-200" # active, dismissed, accepted
    negative: "bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-200" # invalid, upheld, reverted, removedByModeration
    pendingReview: "bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-200" # pending, pendingReview, hiddenByMe
    superseded: "bg-slate-100 dark:bg-slate-900/30 text-slate-800 dark:text-slate-200" # added 2026-08-24 (AD-11) -- shares expired's neutral/grey treatment: a superseded request isn't wrong or reverted, it's simply no longer the live one
  nav:
    bottom_tab_bar: "fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t bg-background md:hidden"
    sidenav_rail: "fixed inset-y-0 start-0 z-40 hidden md:flex md:flex-col md:items-center xl:items-stretch w-16 xl:w-56 border-e bg-background py-4"
    sidenav_top_group: "flex flex-col items-center xl:items-stretch gap-1"
    sidenav_bottom_slot: "mt-auto flex flex-col items-center xl:items-stretch"
    item_hit_area: "min-h-11 min-w-11 flex items-center gap-3 justify-center xl:justify-start"
    item_label: "hidden xl:inline text-sm font-medium"
    item_tooltip: "md:group-hover:opacity-100 md:group-focus-visible:opacity-100 xl:hidden"
    active_indicator: "bg-nav-active-indicator w-1 rounded-full absolute top-0 md:inset-y-0 md:start-0 h-1 md:h-auto md:w-1"
    active_icon: "text-nav-active-indicator [&_svg]:fill-current"
    focus_ring: "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary"
    # profile_* tokens back Story 2.8 "User Menu" (Epic 2), not Story 0.7 -- 0.7 only
    # renders the trigger (profile_avatar) and invokes this menu.
    profile_avatar: "h-8 w-8 rounded-full object-cover"
    profile_menu: "absolute z-50 min-w-56 rounded-lg border bg-background p-1 shadow-lg" # dropdown, rail tiers (>=768px), anchored to the Profile nav item
    profile_sheet: "fixed inset-x-0 bottom-0 z-50 rounded-t-lg border-t bg-background p-2 shadow-lg animate-in slide-in-from-bottom" # bottom sheet, mobile tab-bar tier (<768px)
    profile_menu_header: "flex items-center gap-2 px-3 py-2 text-sm font-medium border-b"
    profile_menu_item: "flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-muted focus-visible:bg-muted min-h-11"
    profile_menu_divider: "my-1 h-px bg-border"
    profile_sheet_close: "flex items-center justify-center min-h-11 min-w-11 rounded-md hover:bg-muted focus-visible:bg-muted"
  spark:
    base: "text-accent"
  input_with_label:
    base: "flex flex-col gap-1"
    label: "text-sm font-medium"
    input: "border border-gray-300 rounded-md p-2"
  typography:
    fest: "font-bold"
    grid: "font-light"
---

# Brand & Style

The visual identity of FestDaily is modern, vibrant, and engaging. It uses a light theme to create a clean and welcoming feel. The layout is a clean grid of cards, each representing an event.

## Logo Concept: "The Spark in the Grid"

FestDaily's visual identity combines the technological structure and the magic of discovery at the event.
Visual Form: This logo uses a very neat basic event card grid ($2 \times 2$). However, one of the squares in the upper right corner "breaks" or transforms into a Spark shape (a sparkling four-pointed star) with a very vibrant accent color. Typographic Direction: The word "Fest" uses a bold Sans-serif font with a Bold weight, while "Grid" uses a Light weight. Discovery Philosophy: Depicts a magical moment of discovery. Among hundreds of ordinary and boring schedules or calendar grids, the AI ​​Agent FestDaily manages to bring out one "gem" or the most exciting event that immediately catches the user's attention.

* **Logomark (Icon):** A minimalist 2x2 grid structure. Three squares are in a neutral base color, while the square in the upper right corner transforms into a **Spark (4-Pointed Star)** shape, symbolizing the moment of *Exciting Discovery*.
* **Logotype (Text):** "Fest" (Bold, primary) + "Grid" (Light, secondary)

## Planned components: event action bar, side card and sheet (Epic 12) [PLANNED; NOT YET BUILT]

*Added 2026-11-27 by a headless `bmad-ux` update from `_bmad-output/planning-artifacts/sprint-change-proposal-2026-11-24-registration-extraction.md` (backlog CC-261124-vjh, approved by the owner 2026-11-27), section 4.4. None of these components exists today and
no token for them is in the frontmatter yet; their tokens are written by the Epic 12 stories (12.5, 12.6, 12.7,
12.10). Behaviour is in `EXPERIENCE.md`, "Planned: Event Registration and Call to Action".*

- **Bottom action bar** (below `lg`, event detail page) and **modal sticky footer** (the `@modal` route): on the
  `z-overlay-sticky` tier (Architecture Spine AD-33), tokens only, lucide icons, EN + ID copy.
- **Sticky side card** (`lg` and up): the same actions in a card beside the detail content.
- **Multi-option sheet:** reuses the existing bottom sheet / dialog primitives; no new overlay tier.
- **Price tiers and "from" price** sit beside the buttons, never inside them (Story 12.7).
- **Trust line:** the destination host in muted small text next to each action.
- **Low-confidence mark** on an option or tier read from an image, with a link to the original post.
- **Destination caution mark (Story 12.3a part B; component built, no screen shows it yet):** `DestinationCaution`
  in `packages/ui/src/features/events/`, purely presentational (no state, no handler, not a control). A lucide
  `TriangleAlert` icon (decorative, `aria-hidden`) before a short line of text, `text-xs text-muted-foreground`, tokens
  only. The text is the accessible name, so the mark is never colour alone. It is shown for a `SHORTENER` or
  `LINK_HUB` option, next to the destination host wherever that host is shown (the trust line, the kebab rows, the
  sheet); a `DIRECT` option shows nothing extra. The text is built in `apps/web` (`EventDetailsPage.destinationCautionText`).
- **Card and detail highlight, dummy-date labels:** see `EVENT-CARD-DESIGN.md`, "Planned: grid card redesign"
  (Epic 11, Story 11.14).
- **Accessibility and colour (added 2026-11-27, headless `bmad-ux`):** colours only from the semantic tokens as
  changed by the contrast work of 2026-11-27 (`apps/web/src/app/globals.css`, `design-artifacts/a11y-contrast-proposal/`);
  the trust line uses `text-muted-foreground` at full opacity (no `text-slate-400`, no opacity fade); no white text on
  `bg-emerald-600` (a green primary button uses `bg-success text-success-foreground` or `bg-emerald-700`); the
  low-confidence mark is text or an icon with a name, never colour alone. Every icon action is an `IconButton` with
  an EN and ID name; nothing interactive sits inside another control. The prototypes under
  `prototypes/registration-cta/` are not authoritative for colour or markup. Full rules: `EXPERIENCE.md`,
  Accessibility Floor, "Planned: Epic 11 and Epic 12 surfaces".

## Neobrutalist theme (owner decision 2026-12-20)

Source: `prototypes/neobrutalism/` (event grid, event detail; README there lists the conflicts with the rules below). Applied globally through tokens and the shared primitives, not per screen.

- **Surfaces and outlines.** Cream page with a 16 px ink dot grid (`body`), white cards and popovers, 2 px ink outlines on controls and cards (`border-2 border-ink`), and **hard offset shadows in ink** (`shadow-sm` 2 px, `shadow`/`shadow-md` 4 px, `shadow-lg` 6 px, `shadow-pressed` 1 px; Tailwind's soft shadows are replaced in `tailwind.config.ts`). Plain `border` stays 1 px and uses the soft `--border` (dividers).
- **Colour roles.** `primary` stays ink (text, links, `bg-primary/10` tints, dark buttons). The call-to-action is `brand` (yellow, ink text); its hover and the star/climax pills are `highlight` (orange). `secondary` is coral, `accent` is the yellow hover surface. Category pills use the four `pastel-*` fills with `pastel-foreground` (ink). `destructive` keeps its accessible red. **`destructive-text` (Story 16.10, approved by the owner 2026-12-30):** the red for error and problem TEXT on a card or page surface, light and dark (`text-destructive-text`; light = `destructive`, dark = the former `dark:text-red-400` value; two pairs in `token-contrast.test.ts`). New text in that role uses it instead of `text-destructive dark:text-red-400`; older files keep the pair until they are touched.
- **Dark mapping.** Page `#121212`, cards `#1C1C1C`, text and `ink` cream (`#F6F4E0` / `55 40% 88%`), so outlines and hard shadows turn light; yellow, coral and the pastels are unchanged with ink text; `primary` is cream with dark text; the focus ring is yellow. Every pair is held in both themes by `apps/web/src/a11y/token-contrast.test.ts`.
- **Controls.** The shared `Button` (default, secondary, outline, destructive) carries the press effect (`BUTTON_PRESS_CLASS`: lifts 1 px with a larger shadow on hover, presses 1 px and shrinks the shadow on active; the movement is `motion-safe` only). Ghost and link stay flat. `Badge` is `rounded-md`, 2 px ink outline, `font-mono`. `Card`, `Popover`, `Dialog`, `Select`, `Sheet` and `Textarea` take the 2 px ink outline.
- **Not changed by the theme (still rules, they outrank a prototype):** the 11 px / 12 px text floor (A-9, A-11 are the only 10 px exceptions), 44 px touch targets, 4.5:1 text and 3:1 component contrast, `z-chrome` / `z-overlay-*` tiers, `BottomBarSlot`, `PageContainer` / `GridContainer` / `PageHeader`, next-intl strings, and a `prefers-reduced-motion` path for every animation.
- **Still to do (separate work):** the two prototypes' own components (floating two-tier header, filter bar and drawer, grid card with highlight footer, schedule timeline, bottom bar CTA stamp), tilted pills, JetBrains Mono on dates and counters, and the hard-coded `dark:bg-gray-*` classes of older screens.

