# Neobrutalism prototypes (reference, 2026-12-20)

Two complete, interactive prototypes supplied by the owner (Tailwind CDN, Space Grotesk and JetBrains Mono, FontAwesome). They are stored as **documentation of the intended look**: a neobrutalist theme applied globally, then the event grid and the event detail built on it. They are not yet validated against a source PNG and not yet a parity contract (see "Status").

| File | What it shows |
|---|---|
| `event-grid-2-col.html` | Event list: two-tier floating header (logo + column toggle, yellow filter bar with an expandable drawer: search, three-way time toggle, location button with popup, collapsible Category and Type accordions; v3 "Advanced Filter", 2026-12-22), 2/3-column card grid with 1-column toggle, status and category pills, highlight footer, bottom tab bar, toast, empty state, header that slides up while scrolling down |
| `event-detail-timeline.html` | Event page: floating top bar with a kebab menu, title and tag pills, description box, resource tiles, **schedule timeline** (running, upcoming, climax), source posts with an expandable poster, related event, full-width bottom registration bar whose CTA stamps on a 4.2 s loop and wiggles when scrolling stops |
| `event-grid-desktop-sidebar.html` | Grid, desktop-first (2026-12-22): fixed 256 px brand sidebar (logo box with city pill, "Menu Utama", chunky nav buttons with a favorite count badge, "Masuk" at the bottom), location-permission banner on top, one filter bar with a 3 / 2 column toggle, section heading with a tilted event-count pill and the active-filter summary, mobile brand row and bottom bar |
| `event-registration-sheet.html` | Registration sheet (2026-12-23, supplied for Story 12.6; sheet and preview headers made yellow at the owner's request the same day): the detail page with the dark-coral bar "Pilih pendaftaran (3)", the bottom sheet / desktop dialog (A) / desktop drawer (B) listing the registration options (label, price, eligibility and deadline chips, the destination host, the shortener caution, the low-confidence mark, the closed state, the loading skeleton), the event popup, the contact sheet (WhatsApp and phone, masked numbers) and the WhatsApp message preview. Its own light and dark themes (`data-theme`); a frame switcher bar and a theme button on top (utility, not part of the design). |
| `search-filter-mode.html` | **Not supplied by the owner as code:** a mockup of 2026-12-30 from the owner's wireframe: header with a search icon (no filter bar), a search mode that holds time, place, event type, topic and the AI, Reset and "show N events" buttons, and a results state. Fictional data. Approved by the owner; the spec `ux-festgrid-2026-12-30` wins where they differ. Not a parity contract yet |
| `event-series-card.html` | **Not supplied by the owner:** a drawing made on 2026-12-27 for Epic 13 of the series card design "C2" the owner chose, and its states, with fictional data. Layout only, not a parity contract; the rules are in `EXPERIENCE.md`, "Planned: Epic 13 series card" |
| `event-detail-group-series-and-programme.png`, `event-detail-group-activity.png` | **Not supplied by the owner:** screenshots of 2026-12-27 of the real detail page with the Epic 13 group box and member list drawn on it, with fictional data. The rules are in `EXPERIENCE.md`, "Planned: Epic 13 event detail in a group" |
| `group-page-series-programme-activity.png` | **Not supplied by the owner:** a screenshot of 2026-12-27 of the Epic 13 group page drawn on the app's header and tab bar, with fictional data. The rules are in `EXPERIENCE.md`, "Planned: Epic 13 group page" |

Names of real events, Instagram accounts and performers were replaced with fictional ones before storing (the repo is public; `CLAUDE.md` section 5). Place names are kept. Everything else (markup, classes, colours, hover, scroll and animation code) is as supplied.

## Frames (one file per screen type and state)

`frames/` holds one self-contained file per frame, the way `registration-cta/` does. They are copies of the two files above, built by `node frames/build-frames.mjs` (do not hand-edit; rerun the script). Markup, classes, colours and behaviour are the owner's; the script only adds a header comment (frame name, viewport width, what it shows), box-shadow colours through `--frame-ink` (identical value in light), an inert dark override block, a preset script that puts the page in the frame's state, and a hidden toast. A frame file cannot force its own width: open it at the width in its header comment (parity manifests set the viewport).

| Frame | Width | State |
|---|---|---|
| `grid-mobile-2col` | 390 | default, two columns, drawer closed |
| `grid-mobile-1col` | 390 | one column (column toggle on) |
| `grid-tablet-2col` | 768 | `sm:` styles, two columns |
| `grid-desktop-3col` | 1280 | `lg:grid-cols-3` |
| `grid-filter-drawer-open` | 390 | filter and search drawer open: search, time toggle, location button, collapsed Category and Type accordions |
| `grid-filter-category-active` | 390 | drawer open, Musik chosen and time 7 hari: counter, reset button, active badge |
| `grid-filter-category-expanded` | 390 | Category accordion open (wrapping chips, Musik chosen) |
| `grid-filter-type-expanded` | 390 | Type accordion open (Konser chosen) |
| `grid-filter-location-popup` | 390 | location popup open (Purawisata chosen) |
| `grid-empty-state` | 390 | search without result |
| `grid-favorit-tab` | 390 | bottom navigation Favorit tab |
| `detail-mobile` | 390 | event page, header, timeline, bottom registration bar |
| `detail-tablet` | 768 | `EVENT // 2026` pill visible |
| `detail-desktop` | 1280 | centred `max-w-3xl` column |
| `detail-more-menu-open` | 390 | kebab dropdown open |
| `detail-poster-expanded` | 390 | first source post expanded (scroll to it; the source markup of that block is malformed, see below) |
| `grid-mobile-2col-dark`, `grid-desktop-3col-dark`, `detail-mobile-dark`, `detail-desktop-dark` | 390 / 1280 | **derived** dark twins |

**Dark is derived, not supplied.** The owner's files have no dark mode. The dark override maps the prototype's hex values to the dark tokens of `apps/web/src/app/globals.css` (page `#121212`, card `#1c1c1c`, text `#f6f4e0`, outline and hard shadow `#edebd4`, muted `#b8b8b8`; yellow, coral and pastel surfaces keep their colour and ink text). Any frame also opens dark with `?theme=dark`. Treat the dark frames as the mapping the owner approved in words ("dark mode ikut dipetakan"), to be confirmed visually by the owner.

**Behaviour that a still frame cannot show** (read the source file): button and card hover lifts, press, header slide-up while scrolling down, the `ctaStamp` loop and the `ctaWiggle` when scrolling stops on the detail page, image zoom on card hover, the live status dot pulse, the toast.

## Theme, as extracted (for the token work)

- Page `#fdfcf0` with a 16 px dot grid (`#11111122`), text `#111111`. Ink for every border and hard shadow: `#111111` / `#000000`.
- Accents: yellow `#ffde59` (primary, hover on buttons), coral `#ff5a43`, red `#e04a3f` (icons, dots), orange `#ff8a5c`, pink `#ff9ec7`, violet `#cbb6ff`, amber `#ffbe5c`, mint `#5ce1a6`, dark coral bar `#8f261e`.
- Shape: 2 px solid ink borders, `rounded-lg` cards and `rounded-md` controls, hard offset shadows (`4px 4px 0` cards, `2px 2px 0` small controls, `6px 6px 0` card hover, `1px 1px 0` pressed), pills tilted -1 to 2 degrees.
- Motion: buttons lift `translate(-1px,-1px)` on hover and press `translate(1px,1px)`; cards lift 2 px; CTA `ctaStamp` (loop) and `ctaWiggle` (when scrolling stops); header translates up 28 px while scrolling down.
- Fonts: Space Grotesk (UI), JetBrains Mono (badges, dates, counters).

## Known conflicts with the project rules (to settle before this becomes a contract)

Per `_bmad-output/project-rules/frontend-ui.md` and the "Who wins" table of the prototype-parity protocol, these are rules that outrank a prototype, so the shipped value will differ and each difference needs an `accepted` record:

1. **Text size floor** (11 px badges, 12 px other small text; A-9 and A-11 are the only 10 px exceptions): the prototypes use `text-[9px]` and `text-[10px]` in many places (status pills in the grid at `<sm`, the IG badge, nav labels, header subtitle).
2. **Touch targets** (44 px for touch controls, 24 px minimum): header icon buttons are `w-9 h-9` (36 px), card arrows `w-6 h-6`/`w-7 h-7`, favorite on the card `w-7 h-7`/`w-8 h-8`.
3. **Contrast** (4.5:1 text, 3:1 UI; tokens are checked by `apps/web/src/a11y/token-contrast.test.ts`): `text-neutral-500` on cream, white text on `#ff5a43`/`#e04a3f` pills, `text-white/75` on the dark coral bar need measuring; the hard-coded hex values must become tokens.
4. **Dark theme**: the prototypes have none; the app has one (`.dark` in `globals.css`, 72 files with `dark:`). A global theme needs a dark mapping or an explicit decision to drop it.
5. **Tokens and z-index**: hard-coded hex everywhere and raw `z-40`/`z-50` (the ratchet forbids them; use `z-chrome`, `z-overlay-sticky`, `z-overlay-modal`).
6. **Structure**: the detail's bottom bar is `fixed bottom-0` (the app uses `BottomBarSlot`), and its header is a floating card (the app has `PageHeader` row and `EventPageHeader`); the grid bypasses `PageContainer`/`GridContainer`; strings are hard-coded Indonesian (next-intl required); `-rotate-*`/`animate-pulse`/the CTA loop need a `prefers-reduced-motion` path.

## Defects in the supplied files (kept as supplied, so the original can be compared)

- `event-detail-timeline.html`, source post 1: the expandable container is written **twice** with the same `id="ig-embed-1"` (lines ~398-468): the first copy is malformed (a stray header and the two action buttons repeated inside it), the second is the intended embed. `toggleIgEmbed` toggles whichever `getElementById` finds first (the malformed one).
- Source post 2 (lines ~506-513): an unclosed `<div class="max-w-sm ...">` followed by a second `id="ig-embed-2"` container; the intended embed is the second copy.

Use the second copy of each embed as the intended design and ignore the malformed first copy; the clean version belongs in the validated prototype that the implementation story cites.

## Status

Reference only. Next steps (owner's order): (1) apply the theme globally (tier 4: `globals.css`, `tailwind.config.ts`, `DESIGN.md`, with the contrast ratchet and the dark mapping decided), (2) implement the two prototypes on the real components, (3) then register `prototype-parity` entries per frame. A cleaned, validated copy (defects fixed, real-size checks) is written in a `bmad-ux` run and logged in `../validation-log.md`. The per-frame copies in `frames/` keep the supplied markup (defects included). `frames/compare-frames.mjs` opens the source prototype and each frame in the same state and width in Chromium and compares a full-page screenshot and the geometry of every element (the dark twins must equal the source when forced light, and keep its geometry when dark): run it after every `build-frames.mjs`. `frames/check-motion.mjs` does the same for hover and scroll motion (card lift 2 px and shadow 4 to 6 px, image zoom 1.05, toggle and CTA hover, header shift 28 px while scrolling down, CTA wiggle after the scrolling stops): source and frame move identically. Last run 2026-12-20: 17/17 identical (at most 0.007 % of pixels differ, image/antialias noise).

## Implementation status (detail page)

- Stage 1 (2026-12-20): action panel (phone bar, side card, footer, stamp and wiggle).
- Stage 2 (2026-12-20): floating header card with the scroll shift (both directions, 10 px, 180 ms), `EVENT // year` pill, Share and Favorite in the header on phones, the kebab menu with icons. Not built: the prototype's `fixed` header (the app keeps a sticky in-flow row of the same height), the registration status and "Daftar Sekarang" (Epic 12).
- Stage 3 (2026-12-20): schedule timeline (rail, nodes, cards, badges, place chips, pressed-in remind button, `JADWAL` pill). Not built: the prototype hides the "Ingatkan" word on phones (kept visible, owner decision 2026-12-18) and the place chip in the heading is not a map link.
- Stage 4 (2026-12-20): title and category tiles, About card, hashtags, Information tiles, Sources rows and buttons, related-events heading. Not built: thumbnail and caption in a source row (no data), the registration chip (Epic 12).
- Stage 4b (2026-12-20, owner: "ubah event card compact agar seperti prototype"): `EventCardCompact` (calendar row and related events) restyled to the related-event card of `event-detail-timeline.html`: coral date square, ink month pill, mono place with pin, yellow arrow square (related list only). The draft parity manifest for it is still unregistered.
- Stage 5 (2026-12-21): `EventDetailSkeleton` takes the outlined blocks (`border-2 border-ink/25`, `rounded-lg`) and the stage 3 and 4 card sizes.
- Modal opened from a list (2026-12-23, owner: "pastikan halaman detail saat dibuka dari list juga menggunakan tampilan dari prototype", then "footer dan header di mode popup harus sama dengan halaman detail di prototype"): the intercepted modal's header is the same floating card as the page at every width (`EventPageHeader variant="modal"`: Back, Previous, Next, `EVENT // year` pill, Favorite, Share, kebab; no Close) and its footer is the prototype's dark bar (status + call to action) at every width. The body already shared the page's components.
- Parity manifests per frame (2026-12-21): `detail-mobile` related-event card -> `packages/visual-audit/manifests/event-card-compact-prototype-parity.ts` (registered, green with a ledger). The schedule timeline -> `event-schedule-timeline-prototype-parity.ts` (registered, 371 values, 107 accepted and 0 open; its first red run of 104 differences was sorted after the owner decided the place chip, the climax pill and the card layout from A/B screenshots). Source posts, title block, About card, info tiles and the grid card are not yet registered. `parity:report` measures at 1x now, like the proof run (a 2x run could differ by 1 px). The source posts -> `event-source-posts-prototype-parity.ts` (registered, 278 values, 71 accepted and 0 open). The title block -> `event-title-block-prototype-parity.ts` (registered, 67 values, 12 accepted and 0 open; owner chose the prototype's badge row above the title on 2026-12-21). The page body (About card, hashtags, information tiles) -> `event-detail-body-prototype-parity.ts` (registered, 241 values, 32 accepted and 0 open; the hashtags moved under the title and the tiles are two columns on phones, as the prototype). The grid card (`grid-mobile-2col`, first card at 177 px) -> `event-card-grid-prototype-parity.ts` (registered, 200 values, 16 accepted and 0 open; owner decisions 2026-12-21: 12 px title, 28 px favorite square, the prototype font size of every item, the solid location-dot venue icon, a white heart on coral when saved, a kind icon before the footer highlight and a white arrow, as the prototype). `EventCard`'s link now has `text-start` so a card that is a button (an `onClick` without `href`) keeps its text left-aligned like the prototype.
- Parity manifest for the discovery header (2026-12-21): `grid-mobile-2col` `#topFloatingHeader` card, drawer closed -> `packages/visual-audit/manifests/event-discovery-header-prototype-parity.ts` (registered, 172 values, 15 accepted and 0 open; owner decisions: coral logo tile, 40 px column button and 34 px filter bar with 44 px hit areas, solid icons; no city // year line yet). The harness mounts the panel inside nuqs's testing adapter (`nuqs` is a devDependency of `packages/visual-audit` for that). The action bar (`detail-mobile` bottom bar, one row with a status line) -> `event-action-bar-neobrutalism-prototype-parity.ts` (registered, 55 values, 8 accepted and 0 open; owner chose the one-row layout on 2026-12-21; the Directions trust line is read, not shown, in that row; the "STATUS PENDAFTARAN" caption waits for Story 12.5a). It replaced the registration-cta C3 frame; C1 stays. The filter drawer and location popup (the five `grid-filter-*` frames, from the v3 "Advanced Filter" prototype of 2026-12-22) -> `event-filter-drawer-prototype-parity.ts` (five entries registered, 0 open; owner decisions 2026-12-22: Category and Type are accordions (one open at a time), the time filter is a three-way toggle, the location filter is a button with a popup, the coral count badge and Reset button built, the toast belongs to the column toggle only and a filter change shows none; every row is 44 px tall against the prototype's 28 to 37 px, captions are 11 px, one pastel per category as on the card pill).

## Registration sheet (supplied 2026-12-23, for Story 12.6)

Source: `event-registration-sheet.html` (the owner's file; fictional data only; the one external link is a placeholder `wa.me` number). **One revision, requested by the owner on 2026-12-23:** the sheet header (and the drag-handle row above it) and the header of the message preview dialog have the yellow `#ffde59` background with fixed ink text, in both themes, and the close button keeps the theme's own ink colour so it stays visible in dark mode. Nothing else differs from the file as supplied. Its 20 frames are built by `frames/build-frames.mjs` (the same method as the other prototypes: the source plus a preset that calls the source's own `setFrame`; the dark twins are the owner's own `data-theme="dark"`, not derived) and checked against the source by `frames/compare-frames.mjs` (pixels and geometry, light and dark).

| Frame | Width | State |
|---|---|---|
| `sheet-phone-bar` (+ `-dark`) | 390 | Detail page with the bar "Pilih pendaftaran (3)", no sheet |
| `sheet-phone-options` (+ `-dark`) | 390 | Bottom sheet, three options (open, shortener caution, closed) |
| `sheet-phone-states` (+ `-dark`) | 390 | Low-confidence option and the loading skeleton |
| `sheet-phone-four-options`, `sheet-phone-two-options` | 390 | Four options (the list scrolls), two options |
| `sheet-tablet-options` | 768 | NOT designed in the source: its own responsive rule at 768 px (bar shown, bottom sheet at `max-w-lg`) |
| `sheet-desktop-dialog` (+ `-dark`) / `sheet-desktop-drawer` (+ `-dark`) | 1280 | Option A, a 480 px centred dialog / option B, a 420 px right drawer; the side card stays visible |
| `sheet-popup` | 1280 | The event popup with the bar as its last row and the sheet on top |
| `sheet-phone-contacts` (+ `-dark`) / `sheet-desktop-contacts` | 390 / 1280 | Contact sheet: WhatsApp and phone rows, masked numbers, "Kontak 2/3", the trust line ("Salin nomor" at desktop width) |
| `sheet-phone-message-preview` (+ `-dark`) / `sheet-desktop-message-preview` | 390 / 1280 | The WhatsApp message preview over the contact sheet |

**Status:** reference only, no parity manifest yet; Story 12.6 registers them (see the story in `epics.md`). **Differences between this prototype and the rules or the shipped behaviour, to settle at the story's creation (kept as supplied, nothing was edited):**

1. The sheet of three options says "Mulai dari Rp 50.000" while an open option of Rp 25.000 is listed (the side card says Rp 25.000, the four-option sheet 25.000). The rule for "from" (does it count closed and free options?) is not decided.
2. The closed option is dimmed with `opacity-55`, and secondary text uses `opacity-80/85/90`: the project forbids muted text faded by opacity (contrast, `EXPERIENCE.md` A-1 to A-10); each needs a token pair or an `accepted` ledger entry.
3. Raw `z-30`, `z-40`, `z-50` (bar, overlays, preview): the z-index ratchet requires the named tiers (`z-overlay-*`).
4. Options and the WhatsApp button link straight to `https://${host}` and `wa.me`: the shipped actions are plain anchors to the first-party `/go/{id}` (AD-57, Stories 12.4 and 12.10), never an organizer address.
5. No tablet frame (see above). The popup frame draws its own header ("Detail Acara (Popup)" with a Close button), not the shipped one (Back, Previous and Next, no Close, `frontend-ui.md`); the sheet is the subject of that frame, not the popup header.
6. Desktop: the dialog (A) and the drawer (B) are both drawn; the owner picks one.
7. The side card shows "Kontak" and "Ingatkan" beside the call to action; the shipped side card (Story 12.5) has its own three short labelled buttons: map them at creation.
8. The contact sheet is drawn as three rows with "Utama" and "Kontak 2/3"; Story 12.10 shipped a tile and a plain dialog with the default look, which no longer matches frames `sheet-phone-contacts` and `sheet-phone-message-preview`.

## Detail page revision 2026-12-24

Source: `event-detail-timeline.html`. **Two revisions requested by the owner on 2026-12-24** (the file is otherwise as supplied): (a) every kind of location pill shows a distance from the current location beside the name, `[pin] name • 1.2 km` (a fictional number): the title-block pill, the chip in the schedule heading row and the chip of a schedule item in another place; (b) the hashtag chips moved from under the `<h1>` to directly under the header row of the "Postingan Instagram Terkait" (Sources) section, above the first source card. The related-event compact card has its own place line and was not changed. The seven detail frames (`detail-mobile`, `detail-tablet`, `detail-desktop`, `detail-more-menu-open`, `detail-poster-expanded` and the dark twins of mobile and desktop) were rebuilt with `frames/build-frames.mjs` and each equals its source again under `frames/compare-frames.mjs` (pixels and geometry). The parity entries of the title block, schedule timeline, source posts and page body were updated in the same change (hashtag anchors moved from the page body entry to the source posts entry; the live harness provides a viewer position and the place coordinates so the distance is compared).
