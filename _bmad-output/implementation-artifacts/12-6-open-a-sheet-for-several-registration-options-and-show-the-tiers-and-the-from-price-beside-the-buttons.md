# Story 12.6: Open a sheet for several registration options and show the tiers and the "from" price beside the buttons

## Story Details

- Epic: 12 (Registration, CTA bar and prices)
- Story ID: 12.6
- Status: in-progress (Part A built, 2026-12-24; the status stays `in-progress` until every part is merged, owner rule; never `done`)
- Process tier: Full (GraphQL schema change in Part B)
- Created: 2026-12-23 (`bmad-create-story`, ritual pipeline batch `s-C6`, slice C6, holds this story only). It absorbs Story 12.7 (no key of its own).
- Base branch: `claude/s-C6`. Every code pull request targets **`master`**. Before every push merge `origin/master` into the branch (merge, never rebase). **No pull request is merged by an agent** (never `--merge` on a code pull request): a merge to `master` deploys production and the owner approves each one. The status pull request (this file and the `in-progress` row, no code) is merged by the slice run's own script once its required checks are green (decisions file, "For every story in this batch"). Never set `done`; the owner decides.
- **Three parts, one story, one status row, each part its own pull request opened after the previous one is merged** (owner, slice prompt 2026-12-23): **A** (web: the sheet of options), **C** (web: contact sheet and message preview retheme), **B** (API, then web: tiers and the "from" price). **Delivery order A, C, B** (owner answer, 2026-12-23). The status stays `in-progress` until every part is merged; never `done`.
- **This run implements Part A only.** The file holds the tasks of all three parts, grouped in the delivery order; the dev of this run does Part A, leaves the tasks of Parts C and B **unchecked**, and leaves the status `in-progress`; the code review is of the Part A diff.
- Deploy order: Part A web only (no `.graphql` document changes, no schema change, no migration; `pnpm --filter web run check:graphql-skew` passes with no new exception). Part B: two pull requests, API first, web only after the API's `deploy-infrastructure` job is green (epic readiness G1-1).
- Sources of the owner's decisions: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C6.md` (decisions file of the batch, sections "For every story in this batch", "Story 12.6" and the two "Relayed answer 2026-12-23"), and one more owner answer at this creation (section "Owner decisions at creation").

## Story

As a visitor,
I want to choose between several ways to register, and see what each tier costs next to the buttons,
so that I pick the channel and the ticket that suit me before I leave the page.

## Acceptance Criteria

Numbered so that tasks can cite them. "The bar" means the phone bar **and** the event popup's bar (since 2026-12-23 the popup uses `EventActionPanel variant="bar"` with `className="lg:flex"` at every width). "The side card" means the `aside` variant (page route, from `lg`). "An option" in Part A means a registration option of type `LINK` (the contact options WhatsApp and phone stay in Story 12.10's section until Part C).

### Part A (web): the sheet of options (this run)

1. **The call to action (epic Part A, owner).** With **two or more** `LINK` options the primary action of the bar, the popup's bar and the side card reads **"Pilih pendaftaran (N)"** (EN "Choose registration (N)", N = the number of `LINK` options) and **opens the sheet**; with exactly one option nothing changes (Story 12.5a's Register anchor); with none nothing changes. It is a `<button type="button">` (not an anchor, it opens a dialog) with `aria-haspopup="dialog"` and `aria-expanded`, its accessible name equals its visible text (WCAG 2.5.3), a 44 px target, the same look as the Register primary (`bg-brand`, bold capitals, `BUTTON_PRESS_CLASS`, the stamp and wiggle motion through the same `setPrimaryRef`), and a decorative arrow icon (not the external-link icon: it does not leave the page). **With N ≥ 2 the bar and the side card show no host line, no caution line and no low-confidence line under or above the button** (those belong to the rows; there is no single host), the button is one line and the bar keeps its stacked layout and its minimum height; the side card keeps the registration status text (caption and "Terbuka s.d. {date}") as in 12.5a. While the read is pending the skeleton of 12.5a shows; an error or an empty read means no option, as before.
2. **The sheet (frames `sheet-*`, Radix `Dialog`).** A shared dialog titled **"Pilih pendaftaran"** (EN "Choose registration"; `Dialog.Title`, `Dialog.Description` sr-only) with a close button (an `IconButton` named "Tutup" / "Close", 44 px). Below `lg` it is a **bottom sheet** (frames `sheet-phone-*`: top-rounded, full width up to `max-w-lg`, at most 85 % of the dynamic viewport height, a decorative yellow drag-handle row that is **not** draggable (`aria-hidden`; Escape, the close button and a click on the overlay close it)); from `lg` it is the **dialog or the drawer the owner picks** at the Pre-Coding Approval Gate (item 1); the tablet width (768 to 1023 px) follows the owner's pick (item 2). **The header (and the handle row) is yellow `#ffde59`** (the token `bg-brand`, which is that colour in both themes) with ink text (`text-brand-foreground`), also in dark mode (owner, 2026-12-23). Layout switches by CSS (`lg:` classes) only, never by a JavaScript media query (a rotation must not remount the sheet and lose its focus). Only the layout the owner picks is built (no dead second layout, no prop for the other one). The body scrolls inside the sheet, the header stays, the last row is reachable on a 320 x 568 px screen (`responsive-popups.spec.ts`), nothing is wider than its own box.
3. **Open state, focus and layering (Gate 2).** The sheet is mounted **once** in `EventDetailWrapper` (its open state is a `useState` there, the same pattern as the calendar dialog) and each of the three panel instances gets `onOpenRegistrationSheet(trigger)` (the clicked control, like `onAddToCalendar`). Radix `Dialog.Trigger` is **not** used (three triggers, one visible). The opener element is kept in a ref; `onCloseAutoFocus` prevents the default and focuses the stored opener when it is still connected and visible, else the visible sibling instance (the bar and the side card swap at `lg`), never `<body>` (Safari does not focus a button on click). The sheet is rendered **inside the wrapper's React tree**, so in the event popup it is a child of the popup's `DialogContent` and Radix's layer stack applies: **Escape or a click outside closes the sheet only**, `router.back()` is **not** called and the popup stays open; the scroll lock is released when the sheet closes and the popup's scroll region still scrolls. Its overlay and content use `OVERLAY_MODAL_Z` (named tier, no raw `z-*`). The sheet's events do not reach the page's swipe navigation or `useVisibleOnce` handlers (React events bubble through the tree: the content stops propagation of pointer and touch events). The sheet never opens while the options are pending.
4. **The rows (served data only; owner answer 2026-12-23).** One row per `LINK` option, in the order of one pure rule in `packages/domain` (the same comparator as `pickPrimaryRegistrationOption`: not low-confidence first, then a safe label, then the host ascending, then the id). A row shows: (a) the title, the option's own safe label, else the localized fallback "Pilihan {n}" / "Option {n}"; (b) **one chip from the event's registration window** (the same on every row): "s.d. {date}" while a window runs and ends on a date, "Terbuka" while it runs with no end date, the closed chip while it is closed, no chip when the window is unknown; (c) the **destination host, always** (a globe icon and "Membuka {host}" text; a row whose option has no host shows no host line); (d) for a shortener or link hub the caution (`DestinationCaution`, Story 12.3a, text "Membuka halaman lain lewat {host}", never colour alone); (e) for a low-confidence option the mark and the link to the original post; (f) the action. **No per-row price, eligibility or per-option deadline chip** (the API serves none; the difference from the frames is an accepted parity entry citing the owner answer of 2026-12-23; per-option price, eligibility and deadline are in the backlog, handoff D3 slice 3). **No "Mulai dari" line until Part B.**
5. **The action is a plain anchor (AD-57).** Each row's action is `<a href="/go/{optionId}" target="_blank" rel="noopener noreferrer">`, never `next/link`, never an organizer or scraped address, built inside the row component from the opaque id (the template makes rule (a) of `event-detail-outbound-links.ratchet.test.ts` pass without an exemption). Its visible text is "Daftar" (EN "Register"); its accessible name starts with the visible text and continues with the row title, the host and "opens in a new tab" (WCAG 2.5.3), so the names of two rows differ. **A-5 (no nesting):** the option action is the row's one link; the low-confidence post link is a **sibling** of the action (drawn above it, as frame `sheet-phone-two-options` does), rendered by `RegistrationStatusBlock` (the file that already holds the one exempt post-link anchor, `lowConfidence.postHref`), so **no new exemption and the ceiling of 11 does not move**. A row is not one anchor wrapping other links.
6. **The closed state (owner answer 2026-12-23: keep the link).** "Closed" = the event has at least one registration-stage row that is not a call for vendors or sponsors, and **every** such row has ended (no row running, none still to start); no such row means "unknown", never closed. When closed, **every row is dimmed (never hidden) with the closed chip and the closed text, and its `/go/{id}` anchor is kept** (the same rule as Story 12.5a's Register-stays deviation), so a wrong guess never blocks a registration. The dimmed look is built from token pairs (`bg-muted`, `text-muted-foreground`, a `bg-card` outline action), **never `opacity-*` on text** (A-2); where the frame's `opacity-55` cannot be reproduced the difference is a ledger entry, decided at the gate (item 5). The exact wording of the closed text is gate item 6. **Gate answer (owner, 2026-12-24):** a closed row's action reads "Tetap buka tautan" (EN "Open link anyway"), not "Daftar"; its accessible name starts with that text (AC 5's naming rule).
7. **The loading state.** The sheet has a loading state of the same size as its rows (three skeleton rows, `role="status"`, `aria-busy="true"`, a localized label, frame `sheet-phone-states`): props-only, covered by unit and parity cases. It is wired to the read's pending flag; because the sheet cannot open while the read is pending and a locale switch keeps the same event's options, it is rarely reachable at run time (recorded, not hidden).
8. **Lifecycle.** The sheet closes by itself when the event changes (Next, Previous, a swipe), when the event is ended, and when the options drop below two; it never shows another event's options (the read is keyed by event id and `useRegisterPrimaryOption`'s rule of 12.5a, not carrying data across events, is kept for the new reader).
9. **The window status (pure).** `registration-window-state.ts` (`packages/ui`, beside `getOpenRegistrationWindow`, same `combineDateTime` dependency) gains `getRegistrationWindowStatus(schedules, now, viewerTimezone)` returning `OPEN` (with the latest end date or null), `CLOSED` or `UNKNOWN` by the rule in AC 6 and the same row filters as `getOpenRegistrationWindow` (stage `registration`, `isDisplay` rule, vendor title, resolved zone, a date with no time is 00:00 in that zone); `getOpenRegistrationWindow` keeps its behaviour (the chip and the status text are unchanged).
10. **Data and boundaries.** The one existing request (`GetRegistrationContactOptions`: `label`, `destinationHost`, `lowConfidence` are already selected) serves the sheet through a second selector on the **same query key**; **no `.graphql` document changes and `apps/web/src/generated/graphql.ts` does not change**. Descriptor field names stay in `apps/web/src/features/events/registration-primary.ts` and the hook (the read ratchet's regex); `packages/ui` props use `optionId`, `host`, `caution`, `lowConfidence`, `title`. Any new file that still matches the regex is added to `ALLOWED_READERS` of `apps/backend/src/schema/registration-options.read.ratchet.test.ts` with its reason and story, in this pull request, and the pinned list is updated.
11. **Quality gates.** EN + ID copy for every new word (closed list in Dev Notes); tokens only (no `slate-400`, no white on `emerald-600`, no hex); text floor 11 px for badges and 12 px for other small text (no new exception); 44 px targets; named z tiers; dark mode; no new colour pair without `apps/web/src/a11y/token-contrast.test.ts`; `ph-no-capture` on the sheet's root, overlay and content (epic readiness G1-10); **no new analytics event** (AD-55 rule 4); every changed control has a case in the axe, keyboard and screen-reader suites (`packages/ui/src/a11y/`), the real-browser axe run (`apps/web/e2e/a11y.spec.ts`, light and dark, desktop and phone, page and popup) and `responsive-popups.spec.ts`, and `apps/web/e2e/a11y-baseline.json` stays **empty**. A violation from the first real axe, e2e or parity run is a finding in new code, never a loosened rule, allowance, tolerance, retry, skip or raised baseline.
12. **Prototype parity.** The frames are registered with the `prototype-parity` skill as entries of `packages/visual-audit`, **one family at a time** (`parity:new`, never a draft entry that is red by design): phone sheet (`sheet-phone-options`, `-two-options`, `-four-options`, `-states` and the dark twins, `sheet-phone-bar`), the desktop frame the owner picks, `sheet-popup`, and `sheet-tablet-options` as the source's own responsive rule if the owner picks it. Run `scope:classify` before editing each file (tier 3 or 4: stop and ask the owner). Each ledger entry is `accepted` only with a cited rule or owner decision (the price and eligibility chips and the "Mulai dari" line: the owner answers of 2026-12-23, the latter an **open** entry until Part B; `/go/{id}` anchors: AD-57 and A-8; z tiers: AD-33; opacity: A-2; the closed anchor: the owner answer of this creation), pinned to `live` and `reference` values; **never widen a tolerance or drop an anchor**; `parity:report` ends with no unrecorded difference.
13. **Evidence.** After the sheet and its states are finished, screenshots of the sheet and its states, the bar and the side card, at 390, 768 and 1280 px, light and dark, page and popup, with **fictional** data (`daftar.contoh.id`, `bit.ly` as a shortener, masked numbers), are shown to the owner next to the frame (in chat, never committed). Browser proof comes from CI: if parity, e2e or a11y specs cannot run in the sandbox, open an **early DRAFT pull request** so CI runs them and treat the CI result as the proof; a failure that is red on `master` too is shown as in the comment on PR #400; a job gets one re-run at most. Manual device checks (320 to 1280 px) and a real screen reader stay **NOT done** unless someone really ran them.

### Part C (web, not built in this run): the contact sheet and the message preview

14. **Retheme, no behaviour change.** `RegistrationContactTile` (Story 12.10) and `RegistrationContactPreviewDialog` take the look of frames `sheet-phone-contacts`, `sheet-desktop-contacts`, `sheet-phone-message-preview` and `sheet-desktop-message-preview`: masked numbers, the "Utama" mark on the first contact and "Kontak 2" / "Kontak 3", the trust line ("Nomor dari postingan publik penyelenggara…", the retention wording of Story 12.8 decides the days), the message preview with **visible placeholders** and a **yellow `#ffde59` header** (owner), and the preview still ends in the plain `/go/{id}` anchor, **never `wa.me`**; the number is still requested only by a press, kept only in the tile's `useState`, shown only in `RevealedNumberBlock`. The side card's "Kontak" and "Ingatkan" buttons are decided at the gate (item 4). The shared sheet shell of Part A is reused where a contact sheet is opened.

### Part B (API, then web, not built in this run): tiers and the "from" price (Story 12.7's criteria)

15. **API (pull request 1).** `Event` gains the tiers (`EventTier`: label, kind, audience, conditions, price, startDate, endDate, `lowConfidence`; read through `readStoredEventTiers`, which accepts the jsonb-string form, BUG-063) and `fromPrice` (derived, never stored, by the domain rule of the gate's item 3) **through the AD-17 field map** (the column `events.event_tiers` exists; not in the GraphQL schema today); `coreEventName` is **never** exposed (a test); `VENDOR` and `SPONSOR` tiers never count in `fromPrice`; no migration; additive only. The first pull request is merged and its `deploy-infrastructure` job green before the web one is opened.
16. **Web (pull request 2).** The event query selects the new fields **only after** the API is deployed (never a field the API does not serve; `check:graphql-skew` passes with no new exception). The sheet's header and the side card show "Mulai dari Rp X" (formatted with `Intl.NumberFormat`, locale-aware); the tiers sit beside the buttons; **buttons carry no price**; a tier without a price shows its label only; a low-confidence tier carries the mark; `VENDOR` and `SPONSOR` tiers show only on the detail page, never beside the public buttons; `ticketPrice` stays as today (the displayed string of Story 0.35; `fromPrice` is shown beside it only where tiers exist). The open parity entry for "Mulai dari" closes here.

## Tasks / Subtasks

### Part A (this run)

- [x] **Task 1: pure rules (AC: 4, 9)**
  - [x] 1.1 `packages/domain/src/events/order-registration-options.ts`: `orderRegistrationOptions(options)` over `LINK` options only, using the same comparator as `pickPrimaryRegistrationOption` (export the comparator from its file or move it to the new one; `pickPrimaryRegistrationOption` becomes the first of the ordered list); never mutates the input; no React, no DB import; exports through `index.ts`; `public-api.test.ts` loads it; 100 % coverage (`pnpm --filter @festgrid/domain test`); regenerate `docs/badges/domain-coverage.json` with `pnpm coverage:badge` if coverage moves.
  - [x] 1.2 `registration-window-state.ts`: `getRegistrationWindowStatus` (AC 9) with tests: running row, not started only, ended only, two rows one ended one running, two rows both ended, a vendor-title row never counts, `isDisplay` rules as `getOpenRegistrationWindow`, a row with no time, zones across UTC-11 to UTC+14, no registration rows is `UNKNOWN`; `getOpenRegistrationWindow` tests unchanged and green.
- [x] **Task 2: the shared sheet shell (AC: 2, 3, 11)** `packages/ui/src/core/responsive-sheet.tsx` (+ `.types.ts`, test): a domain-agnostic shell on `@radix-ui/react-dialog` (title, optional sr-only description, optional subtitle slot used by Part B, a header tone, the `IconButton` close, a body slot, `onCloseAutoFocus` pass-through, the chosen desktop layout by `lg:` classes, `OVERLAY_MODAL_Z` on overlay and content, `ph-no-capture`, `max-h` in `dvh`, `grid-cols-[minmax(0,1fr)]` so nothing stretches). Exported from the `packages/ui` barrel. Part C reuses it (record in the Dev Agent Record).
- [x] **Task 3: the row and the sheet (AC: 4, 5, 6, 7, 11)** `packages/ui/src/features/events/`
  - [x] 3.1 `RegistrationOptionRow.tsx` + `.types.ts` (props only, no `next-intl`, no descriptor field names): the structure of AC 4 and 5, the anchor built inside, the caution, the sibling post link through `RegistrationStatusBlock` (add a `sheet` variant if needed), the closed look from tokens, the same-size skeleton row `RegistrationOptionRowSkeleton`.
  - [x] 3.2 `RegistrationSheet.tsx` + `.types.ts`: composes `ResponsiveSheet`, the rows and the loading state; the sheet's own labels object (every key equals its `EventDetailsPage` locale key, parity ratchet in `mapper.test.ts`).
  - [x] 3.3 Tests: rows (one option kinds: plain, caution, low-confidence, closed, no host, no label), anchor target and `rel`, the accessible names differ per row, no `href` other than `/go/`, skeleton size equals a row's, `ph-no-capture`.
- [x] **Task 4: the trigger and the panel (AC: 1, 3)**
  - [x] 4.1 `EventActionRegisterOptionsButton.tsx` (next to `EventActionRegisterPrimary`, which stays the single-anchor case) with `aria-haspopup`, `aria-expanded`, the count in the text.
  - [x] 4.2 `EventActionPanel.tsx` and `.types.ts`: `registration` gains the option count (N ≥ 2 selects the button; the host, caution and low-confidence lines are not rendered for N ≥ 2, bar and side card), new prop `onOpenRegistrationSheet(trigger: HTMLElement)` and the `expanded` state; N = 1 renders exactly what 12.5a rendered (its tests stay green and unchanged); `EventActionPanel.register.test.tsx` and `EventActionPanel.test.tsx` cases for N = 2, N = 3, bar, popup bar (`lg:flex`), side card, skeleton unchanged (64 px, accepted shift recorded), `ph-no-capture`.
- [x] **Task 5: the read and the wrapper (AC: 3, 8, 10)** `apps/web/src/features/events/`
  - [x] 5.1 `registration-primary.ts`: `selectRegisterOptions(options)` returns the ordered list in `packages/ui` names (`optionId`, `host`, `kind`, `lowConfidence`, `title`); `selectRegisterPrimary` stays (N = 1 path) or becomes its first item; tests (order, no URL or number ever in the result, an option with no host or no label).
  - [x] 5.2 `use-registration-contact-options.ts`: the Register reader exposes the list through the same query key; `keepAcrossEvents` stays **false** for it (another event's options must never show); the contact section's reader is untouched.
  - [x] 5.3 `EventDetailWrapper.tsx` (read it again at the start, line numbers drift): `useState` for the open flag, the opener ref, `onCloseAutoFocus`, mount the sheet once inside the same tree as the popup, pass `onOpenRegistrationSheet` to the three panels, close on event change, ended event and count below two; the sheet's labels, the title fallback, the window status chip text, `buildDestinationCaution` per row (called directly, as in 12.5a; if `useDestinationCaution` is used instead, add its test and drop its cast: backlog `FIND-261220-mnl`). Say in the Dev Agent Record which one was used. **Done: `buildDestinationCaution` was called directly (see the Dev Agent Record).**
  - [x] 5.4 Tests in `EventDetailWrapper.test.tsx`: N = 1 unchanged; N = 2 opens the sheet from the bar, from the side card and from the popup's bar; the rows and their `/go/` anchors; Escape closes only the sheet and `router.back()` is not called (popup); focus returns to the opener, and to the visible sibling when the opener is hidden; Next and Previous close it and never carry options; an ended event; the sheet does not trigger the swipe navigation; one request only (asserted).
- [x] **Task 6: locale keys (AC: 1, 2, 4, 6, 7, 11)** EN and ID in `apps/web/locales/en.json` and `id.json`, namespace `EventDetailsPage`, flat; the label types and the key-parity ratchet in `mapper.test.ts`; no English word in `packages/ui`; a locale-parity test run after any merge conflict in the two files (keep both sides' keys in file order).
- [x] **Task 7: ratchets and suites (AC: 5, 10, 11)**
  - [x] 7.1 `ALLOWED_READERS` and its pinned list only if a new file matches the regex (AC 10); `event-detail-outbound-links.ratchet.test.ts` stays green with **no new exemption**.
  - [x] 7.2 `apps/web/src/a11y/token-contrast.test.ts`: every new pair in both themes (the yellow header is the existing `brand-foreground` on `brand` pair; the dimmed row, the closed chip, the caution bar and the chips are new pairs if their tokens differ).
  - [x] 7.3 Cases in `packages/ui/src/a11y/wcag-automated*.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx` (the trigger button with `aria-expanded`, the open sheet: title, close name, row names, Tab stays inside, Escape closes, focus returns, the closed rows, the skeleton) and scenarios in `apps/web/e2e/a11y.spec.ts` and `responsive-popups.spec.ts` (page and popup, light and dark, desktop and phone, 320 x 568); the e2e needs a seeded event with two `LINK` options (fictional) in the test support.
- [ ] **Task 8: parity and evidence (AC: 12, 13)** *(second dev pass 2026-12-24: 8.1 and 8.2 done, 8.3 left on purpose; the parent box stays open until 8.3 and the owner's look at the screenshots)* the `prototype-parity` skill, one family at a time as listed in AC 12.
  - [x] 8.1 Parity entries registered in `packages/visual-audit/manifests/index.ts` (16 entries, 0 unrecorded differences each, `parity:report`): the sheet at 390 px (`sheet-phone-options` light and dark, `-two-options`, `-four-options`, `-states` low-confidence and loading, light and dark), the tablet bottom sheet (`sheet-tablet-options`, 768 px), the desktop dialog (`sheet-desktop-dialog` light and dark; only the owner's pick, the drawer is not built), the bar's button (`sheet-phone-bar` light and dark), the popup's bar (`sheet-popup`) and the side card (the card of `sheet-desktop-dialog`, light and dark). Ledgers pinned to live and reference values; reasons in `registration-sheet-parity-reasons.ts`. See the Completion Notes for the counts, the app-code fixes and the open entries.
  - [x] 8.2 Screenshots of the built app with fictional data (60 PNGs, outside the repo, not committed; see the Completion Notes for what is and is not covered). **Not yet shown to the owner next to the frames.**
  - [x] 8.3 Early DRAFT pull request #423 opened by the root session (2026-12-24); CI (lint, build, tests, a11y and e2e) green on `5178320`. The parity manifests are not part of CI; their proof is the local `parity:report`.
- [x] **Task 9: documents (AC: 1 to 6)** `_bmad-output/project-rules/frontend-ui.md`: the action-panel bullet (the sheet, the "Pilih pendaftaran (N)" button, the closed rule, the focus return) and the "only the primary option is shown until Story 12.6" sentence; `epics.md` Story 12.6 note (written at creation; correct it if the gate changes a decision); `design-artifacts/` is **not** edited (the next `bmad-ux` run). `docs/infrastructure/` unchanged (no service, queue or library is added).
- [ ] **Task 10: verification before each report (AC: 11)** *(local results are in the Dev Agent Record; open until CI has run the browser suites on the pushed commit)* `packages/ui` and `apps/web` vitest and eslint (`pnpm --filter web lint` includes `lint:a11y`), `apps/web` `tsc --noEmit` (baseline 51 errors, **no new one**), `pnpm --filter @festgrid/domain test`, `pnpm run test:a11y`, the backend ratchet from `apps/backend`, `packages/visual-audit` lint and manifests, then CI on the pushed commit. Use the repo's own check tooling (`run-check.ts`, `run-act-with-checks.ts`); rebuild `packages/domain` and `packages/database` dist before backend tests; the two backend tests that fail on a clean Linux run are compared with `mailbox-runner/test-baseline.json`.

### Review Findings

Code review of Part A (2026-12-24, branch `claude/s-C6` against `origin/master`; layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor, each read the three rule files). 0 decision-needed, 15 patch, 6 defer, 14 dismissed. **All 15 patches applied 2026-12-24 (owner: "Apply all 15", popup of the root session).** No browser run: every runtime claim below is read from code and needs the CI or a jsdom test to confirm.

- [x] [Review][Patch] (medium) A click on the sheet overlay may no longer close it: `Dialog.Overlay` stops `pointerdown` in React, the native event then stops at `body` (the portal container) and Radix's outside-click listener on `document` never sees it. Stop only the touch events on the overlay (or nothing), and add a test that clicks the overlay, alone and inside the popup (the popup must stay open) [packages/ui/src/core/responsive-sheet.tsx:44]
- [x] [Review][Patch] (medium) The focus-return fallback is global: `document.querySelectorAll("[data-registration-options-trigger]")` and `document.querySelector("h1")` can pick another wrapper's trigger or the discovery page's `h1` behind the popup, and `tabIndex = -1` is never removed. Scope both to the wrapper's own root and remove the tabindex on blur [apps/web/src/features/events/EventDetailWrapper.tsx:878]
- [x] [Review][Patch] (medium) New colour pairs of the row are not in `token-contrast.test.ts` (`bg-muted` with `text-muted-foreground`, the chips on `bg-pastel-amber` and `bg-background`, `text-brand-foreground` on `bg-brand`, the closed-row dimmed look), against the owner's rule "no new colour pair without `token-contrast.test.ts`" [apps/web/src/a11y/token-contrast.test.ts]
- [x] [Review][Patch] (medium) The row title `h3` has no `overflow-wrap`, so one long unbroken label (the e2e mock has a 100-character run) widens the row and the sheet scrolls sideways; `responsive-popups.spec.ts` rejects `scrollWidth > clientWidth`. Add `[overflow-wrap:anywhere]` as the host line has [packages/ui/src/features/events/RegistrationOptionRow.tsx]
- [x] [Review][Patch] (medium) No unhappy-path test of the sheet: a failed read, and the auto-close when the options drop below two while the sheet is open (`registerOptionCount < 2` effect), have no case (testing.md Definition of Done b) [apps/web/src/features/events/EventDetailWrapper.test.tsx]
- [x] [Review][Patch] (medium) Owner-decided follow-up of 2026-12-24 ("match #2 only") is not done yet, as the decisions file says it is for this round: draw the low-confidence note of a sheet row as the frame's dashed box (run `scope:classify` first, `RegistrationStatusBlock` is a shared tier 2 file), with its test; turn the open ledger entries 1, 3, 4, 5, 6 (`PAD`, `ASIDE_PAD`, `ASIDE_STATUS_STYLE`, `BAR_SHADOW`, `BAR_ICON`) into `accepted` citing that answer, mark 2 fixed, update the story notes [packages/visual-audit/manifests/registration-sheet-parity-reasons.ts]
- [x] [Review][Patch] (low) `optionsButtonLabel` is optional while `optionCount >= 2` renders the button from `?? ''`: a missing label gives a button with no accessible name. Make `multiOptions` also require a non-empty label, or type the pair as required together [packages/ui/src/features/events/EventActionPanel.tsx:96]
- [x] [Review][Patch] (low) A whitespace-only label is not mapped to `null`, so the title and the link name are blank and "Pilihan {n}" is skipped; trim in `selectRegisterOptions` and in the ordering's labelled test [apps/web/src/features/events/registration-primary.ts]
- [x] [Review][Patch] (low) The bottom sheet has no `pb-[env(safe-area-inset-bottom)]`; the last row's button can sit under the iOS home indicator [packages/ui/src/core/responsive-sheet.tsx:86]
- [x] [Review][Patch] (low) Only pointer and touch events are stopped at the sheet; `keydown` (arrow keys) and `click` still bubble through the React portal to the host page's handlers. Check whether Next/Previous or card handlers listen to them and stop those that do, with a test [packages/ui/src/core/responsive-sheet.tsx:53]
- [x] [Review][Patch] (low) `selectRegisterPrimary` is no longer called in production and can drift from the sheet's ordering; delete it or implement it as the first of `selectRegisterOptions` [apps/web/src/features/events/registration-primary.ts]
- [x] [Review][Patch] (low) Tests prove absence with real waits (150 ms and 300 ms delays in the wrapper tests, "an ended event never shows the sheet"); use fake timers or a positive signal (Time in Tests rule) [apps/web/src/features/events/EventDetailWrapper.test.tsx]
- [x] [Review][Patch] (low) The keyboard test title says the Tab order is "the close button, then each row (the post link before its action)" but asserts only membership and counts; assert the order [packages/ui/src/a11y/wcag-keyboard.test.tsx]
- [x] [Review][Patch] (low) AC 5 still says the post link is "a sibling under the action", the built row draws it above the action (deviation 2, follows the frame); amend the AC text and the stale `useRegisterPrimaryOption` comment, and the `data-variant` of the `row` variant, redundant `shadow`/`px-*` classes and the `void noop` of the harness entry [story file, EventDetailWrapper.tsx:230, EventActionRegisterOptionsButton.tsx, registration-sheet-phone-options-entry.ts]
- [x] [Review][Patch] (low) The harness entry polls with `requestAnimationFrame` and no bound (a sheet that never mounts hangs the parity run), and the e2e mock matches by a body substring on any method; bound the poll and match POST plus operation name [registration-sheet-phone-options-entry.ts, apps/web/e2e/registration-sheet-mock.ts]
- [x] [Review][Defer] (low) The low-confidence post link is the event's `originalPostUrl`, not the option's own source; the descriptor carries no per-option source. Pre-existing from Story 12.5a [apps/web/src/features/events/EventDetailWrapper.tsx:329] — deferred, pre-existing
- [x] [Review][Defer] (low) `getRegistrationWindowStatus` and `formatStatusDate` do not guard an unparseable date (an Invalid Date counts as running, `Intl` can throw `RangeError`); the API serves ISO dates only today [packages/ui/src/features/events/registration-window-state.ts] — deferred, pre-existing input contract
- [x] [Review][Defer] (low) The sheet's `loading` skeleton cannot show in the app (`sheetOpen` needs `!registrationPending`); only the harness and unit tests reach it. Recorded by the dev; decide in Part B whether the sheet may open while the read runs [apps/web/src/features/events/EventDetailWrapper.tsx:985] — deferred, by design of this part
- [x] [Review][Defer] (low) The window status is `UNKNOWN` until the viewer timezone and `nowMs` settle, then flips to open or closed; and the web cannot read `registrationAudience`, so a vendor-audience event can show every row as closed. Known limit of the web window guess (owner 2026-12-23: the link stays) [apps/web/src/features/events/EventDetailWrapper.tsx:931] — deferred, pre-existing
- [x] [Review][Defer] (low) New parity entries use missing-element canary selectors (`[data-no-status-on-the-bar]`, `[data-from-price]`) and inconsistent `secondary` anchors (`div:first-child button` against `button:nth-of-type`); Part B must revisit them when `data-from-price` appears [packages/visual-audit/manifests/registration-sheet-*-prototype-parity.ts] — deferred to Part B
- [x] [Review][Defer] (low) `packages/ui/package.json` gains the export `./features/events/RegistrationSheet` for the visual-audit harness only, undocumented as such [packages/ui/package.json] — deferred, small

Dismissed (14): `aria-expanded` is set on all three panels (only one is exposed at a time, the others are `display: none`); the accessible name repeats the host (the name must start with the visible text); the weak 8/9/10 px floor test; the stale open id after the event ends (`sheetOpen` already requires a non-ended event); the e2e specs never run by the dev (CI is the proof, and the story says so); the harness blurs the active element (the focus ring is not part of the frames); the stale-label and the double-class remarks that are covered by the patch above; the drag handle `bg-brand-foreground/35` (decorative, not text); the silent fallback when no opener is passed (the wrapper always passes it); the missing closed-window and loading browser cases (jsdom cases exist; CI proof pending); the Blind Hunter's open-ledger count remark (the owner answered on 2026-12-24, see the patch above).

### Part C (a later pull request; **not built in this run, leave unchecked**)

- [ ] **Task C1:** frames registered in the parity entries (`sheet-phone-contacts`, `-message-preview`, desktop twins and dark twins), one family at a time (AC 12, 14).
- [ ] **Task C2:** `RegistrationContactTile` and `RegistrationContactPreviewDialog` retheme on the shared shell (masked numbers, "Utama", "Kontak 2/3", the trust line, visible placeholders, yellow header); the side card's "Kontak" and "Ingatkan" as the owner decided (gate item 4); no behaviour change (the number-reveal tests, the `/go/` anchor and the ratchets stay green) (AC 14).
- [ ] **Task C3:** locale keys, a11y cases (the preview dialog already has some: extend), contrast pairs, screenshots, documents (AC 11, 13, 14).

### Part B (two later pull requests; **not built in this run, leave unchecked**)

- [ ] **Task B1 (API pull request):** `events.graphql` (`EventTier`, `Event.eventTiers`, `Event.fromPrice`), the AD-17 field map and `buildOptimizedDrizzleSelect` for the column, the resolver through `readStoredEventTiers` and the domain `fromPrice` rule decided at the gate (`computeFromPrice` exists: it counts only `PUBLIC` tiers with a positive price; the gate decides whether closed or free options count and whether other audiences do), generated resolver types, tests (jsonb array and jsonb string forms, `VENDOR` and `SPONSOR` never in `fromPrice`, `coreEventName` never reachable, no extra query per list row, the list documents do not request the new fields), no migration (AC 15).
- [ ] **Task B2 (web pull request, only after B1's `deploy-infrastructure` job is green):** the event query, the "Mulai dari" line in the sheet header and the side card, the tier lines, the mark, the detail-page tiers for `VENDOR` and `SPONSOR`, EN + ID, a11y, parity (close the open entry), `check:graphql-skew` (AC 16).

## Dev Notes

### Owner decisions at creation (2026-12-23)

All from the decisions file (`decisions/s-C6.md`) unless marked.

1. **Rows show served data only** (relayed answer): label, host, shortener caution, low-confidence mark; the deadline chip and the closed state come from the event's registration window (the same on every row); no per-row price or eligibility; the difference is an accepted parity ledger entry citing that answer; per-option price, eligibility and deadline go to the backlog (handoff D3 slice 3).
2. **Delivery order A, C, B** (relayed answer): until Part B the sheet and the side card have no "Mulai dari" line, recorded as an open parity entry.
3. **The sheet header and the message preview header are yellow `#ffde59`.**
4. **Closed rows keep their link** (owner, popup of the root session, 2026-12-23, answer A): dimmed, the closed text, the `/go/{id}` anchor kept; the difference from the frame is an accepted parity entry citing this answer; the exact wording stays open for the gate (item 6).
5. Part A lifts the 12.5a rule "only the primary option is shown" (owner, 2026-12-23).
6. **Story defaults the dev must not reverse without the owner** (written at creation, listed as gate item 8): N counts `LINK` options only; WhatsApp and phone stay in the 12.10 section until Part C; with N ≥ 2 the bar and the side card show no host, caution or low-confidence line (they are in the rows); the drag handle is decorative; only the owner's desktop layout is built.

### Current code state, what this story changes, what must be preserved

Read in full while creating this story (the UPDATE files; line numbers drift, re-read before editing):

- **`packages/ui/src/features/events/EventActionPanel.tsx`** (414 lines, props only): variants `bar`, `aside`, `footer`, `row`; `registerMode = isBar && !pending && actions.primary === 'REGISTER' && !!registration` selects the stacked Register bar (`BAR_REGISTER_CLASS`, `BAR_REGISTER_MIN_HEIGHT_CLASS`); the `primary` IIFE picks the skeleton, `EventActionRegisterPrimary` (anchor, 8 px second line, A-12), Directions or Calendar; the aside renders the primary then `RegistrationStatusBlock variant="aside"` for Register; the low-confidence block sits above the button in the bar. **Preserve:** the single-option rendering byte for byte, every other primary, the fixed-name favorite with `aria-pressed`, `ph-no-capture` on every root, the `lg:hidden`/`lg:flex` pair, the 64 px skeleton, `useScrollEndWiggle(primaryRef)` (typed on `HTMLElement`, a button works), the LIVE one-row bar.
- **`EventActionPanel.types.ts`**: `EventActionRegistration` holds one option (`optionId`, `buttonLabel`, `hostText`, `caution`, `lowConfidence`, `status`). Extend it with the count (and what the button needs); do not model N options inside the panel's props beyond that, the sheet gets its own props.
- **`EventActionRegisterPrimary.tsx`**: the single `/go/{id}` anchor and the pending skeleton (`EventActionRegisterSkeleton`). Unchanged.
- **`RegistrationStatusBlock.tsx`**: variants `bar` and `aside`, the status block, the host line, `DestinationCaution`, the low-confidence line with the one exempt post-link anchor (hit area reaches upward on the bar). The row reuses it for the low-confidence line so the exemption count is unchanged.
- **`DestinationCaution.tsx`** (`tone`: `default | onBar`) and **`apps/web/.../destination-caution.ts`** (`buildDestinationCaution`; the hook `useDestinationCaution` is unused and cast: backlog `FIND-261220-mnl`).
- **`registration-window-state.ts`**: `getOpenRegistrationWindow` (chip and bar status); `displayIsDummy` is **not** read (owner, 2026-12-23: the database sets it on every displayed registration row); `isDisplay` means "this row's date is the card date", not "hidden". The new status function follows the same filters.
- **`apps/web/.../registration-primary.ts`** (`selectRegisterPrimary` through `pickPrimaryRegistrationOption`, `classifyDestinationHost`), **`use-registration-contact-options.ts`** (one request, key `["registrationContactOptions", { eventId, locale }]`, 8 s timeout, one retry, `throwOnError: false`; the Register reader uses `keepAcrossEvents = false` so another event's option never shows), **`registration-contact.graphql`** (already selects `id type label destinationHost lowConfidence maskedPhone whatsAppMessage`).
- **`EventDetailWrapper.tsx`** (1,388 lines): computes `timeState`, `registrationWindow`, `registration` (the primary's strings), `registrationPending`, `panelProps`; mounts the bar in `BottomBarSlot`, the aside on the page route, the popup's bar (`lg:flex`), the kebab, `RegistrationContacts` (keyed by event id). `originalPostUrl` is the post link of a low-confidence option (the same address for every row: it is the event's own source post). **Preserve:** the page/modal split, the ended-event behaviour, the slot rules of Story 12.5b, the swipe navigation.
- **`RegistrationContactPreviewDialog.tsx`** is a Radix Dialog rendered inside the wrapper's tree with `OVERLAY_MODAL_Z`, so nested dialogs already work inside the popup; the sheet follows it. It is a Part C file (not touched in Part A).
- `packages/ui/src/core/ui/` has no dialog or sheet primitive; `apps/web/src/components/ui/{dialog,sheet}.tsx` cannot be imported from `packages/ui`. Hence the new core shell (Gate 2, Task 2).

### Design decisions that are the owner's (Pre-Coding Approval Gate, never a child's or the decider's)

**Answered by the owner on 2026-12-24: see "Gate answers" under Pre-Coding Approval Gate.** The list below is what was open at creation:

1. Desktop: the **480 px centred dialog** (`sheet-desktop-dialog`) or the **420 px right drawer** (`sheet-desktop-drawer`). Recommendation: the dialog (the side card stays visible and the sheet is a short, modal choice; the drawer suggests a long form).
2. Tablet 768 to 1023 px (no frame; `sheet-tablet-options` is the source's own responsive rule: the bar is shown, the bottom sheet is `max-w-lg`). Recommendation: keep the bottom sheet at `max-w-lg` centred, as the frame shows.
3. The **"from" price rule** (Part B; decide now, no code in Part A): does a closed option count, does a free option count, do audiences other than `PUBLIC` (student, child, member) count? The prototype's three-option sheet says "Mulai dari Rp 50.000" beside an open Rp 25.000 option, a defect of the prototype, not a rule. `computeFromPrice` today: lowest positive price among `PUBLIC` tiers. Recommendation: lowest positive price among tiers that are not `VENDOR` or `SPONSOR` and not closed (a tier whose `endDate` is past); free never sets it (a free tier is shown by its label).
4. The side card: keep "Kontak" and "Ingatkan" as drawn, or map to the three short labelled buttons of Story 12.5 ("Favorit", "Kalender", "Bagikan"). Recommendation: keep Story 12.5's three buttons (no reminder backend exists; "Ingatkan" is its own epic, handoff D9); "Kontak" is Part C's question.
5. The opacity-faded texts and the dimmed closed row (`opacity-55`, `opacity-80/85/90`): token pairs, or `accepted` ledger entries. Recommendation: token pairs everywhere (A-2); the dimmed row as `bg-muted` with `text-muted-foreground`; the only ledger entries are the unavoidable shade differences.
6. The bar's label "Pilih pendaftaran (N)" and the closed-option wording. Recommendation: EN "Choose registration (N)", closed text "Pendaftaran ditutup" / "Registration closed".

### The window status and the closed rule

`getRegistrationWindowStatus` reads the same rows as `getOpenRegistrationWindow` (stored `stage = registration`, not a vendor or sponsor title, the `isDisplay` rule, resolved zone else viewer zone). `OPEN`: at least one row has started and not ended (carry the latest end date of the running rows, or null). `CLOSED`: at least one qualifying row exists and every one has ended. Everything else (no qualifying row, or a row not yet started with none running) is `UNKNOWN`. The web cannot read `registrationAudience`, so a vendor-audience event whose neutral title slips through can show closed: this is why the link is kept (owner answer A). `now` and the viewer zone come from the wrapper's `nowMs` and `viewerTimezone`; not settled means `UNKNOWN`.

### The sheet, focus and nesting (Gate 2, binding)

- Mount once, `useState` open flag, opener in a ref, `onCloseAutoFocus` prevents the default and focuses the opener when it is connected and visible (`offsetParent !== null` or a bounding-box check), else the visible sibling instance, else the page's first heading; never `<body>`.
- Inside the popup the sheet is a child of the popup's `DialogContent` (Radix layering): Escape and an outside click close the top layer only; test that `router.back()` is not called. Nested dialogs lock body scroll once: assert the popup's scroll region still scrolls after close.
- CSS-only layout switch (`lg:`). Stop propagation of pointer and touch events at the content (the swipe navigation and `useVisibleOnce` live above it in the React tree).
- The three triggers share one open state; the one that is hidden by `lg:hidden` / `hidden lg:block` is not focusable.

### Locale keys (EN and ID, `EventDetailsPage`, flat; the English values are proposals for gate item 6)

| Key | EN | ID |
| --- | --- | --- |
| `registrationChooseButton` (`{count}`; renamed from `registrationOptionsButton`, see the Dev Agent Record) | Choose registration ({count}) | Pilih pendaftaran ({count}) |
| `registrationSheetTitle` | Choose registration | Pilih pendaftaran |
| `registrationSheetDescription` | Pick the way to register. Each option opens in a new tab. | Pilih cara mendaftar. Setiap pilihan terbuka di tab baru. |
| `registrationSheetClose` | Close | Tutup |
| `registrationSheetLoadingLabel` | Loading registration options | Memuat pilihan pendaftaran |
| `registrationOptionFallbackTitle` (`{n}`) | Option {n} | Pilihan {n} |
| `registrationOptionAction` | Register | Daftar |
| `registrationOptionUntilChip` (`{date}`) | until {date} | s.d. {date} |
| `registrationOptionOpenChip` | Open | Terbuka |
| `registrationOptionClosedChip` | Closed | Ditutup |
| `registrationOptionClosedText` | Registration closed | Pendaftaran ditutup |
| `registrationOptionClosedAction` | Open link anyway | Tetap buka tautan |

Reused: `registerDestinationText`, `destinationCautionText`, `registerLowConfidenceMark`, `viewOriginalPostLabel`, `linkOpensNewTabLabel`. The count text is built in `apps/web` (no `next-intl` in `packages/ui`); ICU plural is not needed (two or more). Dates through `Intl.DateTimeFormat` in the UI locale on a noon-UTC anchor as the wrapper does.

### Analytics (AD-5)

**No new analytics event** (AD-55 rule 4 excludes registration options from analytics events); `ph-no-capture` on the sheet's overlay, content and trigger roots (autocapture would record the text and the `href`). If the owner wants a sheet-open count it is a new AD-5 Rule 3 entry in its own decision.

### State, loaders, i18n, packages

- **State:** Server State (React Query) for the read, one request; the open flag is ephemeral component state (`useState` in the wrapper): not `nuqs` (not shareable) and not `zustand` (no cross-component need). The window status is derived at render time.
- **Loader:** Non-Blocking: a skeleton of rows of the same size inside the sheet; the primary slot skeleton of 12.5a is unchanged; no overlay, no spinner.
- **Reusable pieces:** the shell `ResponsiveSheet` in `packages/ui/src/core/`, the row and the sheet in `packages/ui/src/features/events/`, the ordering rule in `packages/domain/src/events/` (pure, no React, no DB), the window status next to `getOpenRegistrationWindow` in `packages/ui` (needs `combineDateTime`, same precedent as 12.5a's Gate finding).
- **Packages:** no new dependency (`@radix-ui/react-dialog` is already used in `packages/ui`); React Query and `graphql-request` stay in `apps/web`.
- **Cloud and infra:** none in Part A; no `SETUP_WALKTHROUGH.md` change and no infra doc change (CLAUDE.md section 4 does not trigger; Part B adds a field, not a service).

### Architecture & UX Gate Findings

**No blocking gap found** (Gate 1, Gate 2, Gate 3). Gate 1 and Gate 3 were **not run again**: the Epic 12 readiness report is swept (`epic-12-readiness.md`, `swept: true`). Cited findings: **G1-1** (Deploy order: Part A is web only; Part B API first, web after `deploy-infrastructure` is green); **G1-8** (`price_tiers` stored as a jsonb string: the tiers are read through one parser that accepts both forms, `readStoredEventTiers`, built in Story 11.4); **G1-9** (the registration read is already a `PUBLIC_ROOT_FIELDS` entry, nothing new); **G1-10** (`ph-no-capture` on the sheet); "D4 moves to 12.8" (carried). Lightweight guard: nothing in Part A is a new external service, data entity or infra dependency (no new field, table or queue); Part B adds fields to `Event`, which the sweep saw (G1-1, "12.7"); `coreEventName` is never exposed (Epic 11 G1-1).

**Gate 2** (UI complexity and reusability, Freya persona, 2026-12-23) found:
- **OK, absorbed here:** a domain-agnostic sheet shell `ResponsiveSheet` in `packages/ui/src/core/` (no overlay primitive exists in `packages/ui`; Part C's preview dialog is a second consumer, so it is shared, not a feature-private copy); `RegistrationOptionRow` as its own props-only component with a skeleton row (Part B's tier lines slot into it); the trigger as a sibling component `EventActionRegisterOptionsButton`.
- **ADJUST, applied as binding ACs:** one open state in the wrapper, mounted once, three triggers, opener ref and `onCloseAutoFocus` (AC 3); the CSS-only layout switch (AC 2); a button with `aria-haspopup` and `aria-expanded`, no host, caution or low-confidence line on the bar for N ≥ 2 (AC 1); the **A-5 row structure**: one action link per row, the post link a sibling, rendered by the file that already holds the exempt anchor (AC 5); the nesting rules inside the popup (AC 3); auto-close on event change (AC 8); a second selector on the same query key with the no-carry rule (AC 10).
- **No split suggested.** The three parts are already the owner's delivery order; the shared shell is built in Part A and reused by Part C.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **No mismatch found for Part A.** The descriptor fields it reads (`id`, `type`, `label`, `destinationHost`, `lowConfidence`) are already served and selected; `label` and `destinationHost` are nullable, `lowConfidence` is non-null; the schedule fields of the window status (`stage`, `isDisplay`, dates, times, `timezone`, `timezoneStatus`, `title`) are already in `ScheduleDetail`.
- Impacted fields/contracts: none in Part A (no `.graphql` document changes, `apps/web/src/generated/graphql.ts` unchanged). **Part B:** `Event.eventTiers` and `Event.fromPrice` are new GraphQL fields; the column `events.event_tiers` is jsonb typed `EventTier[]` in `packages/database/schema.ts` (it can hold a jsonb string, BUG-063, read through `readStoredEventTiers`); `price` is a number of rupiah (`Int` in GraphQL, no cents; format with `Intl.NumberFormat` and `IDR`), dates are `YYYY-MM-DD` strings, `audience` and `kind` are closed enums that must match `EVENT_TIER_AUDIENCES` and `EVENT_TIER_KINDS` exactly (pin by a test), `lowConfidence` is non-null.
- Required DB migration changes: **No changes required** (the column exists since Story 11.4's migration 0110).
- Required TypeScript type changes: Part A: `EventActionRegistration` (count), `EventActionPanelProps` (`onOpenRegistrationSheet`), the new sheet and row props, the labels types. Part B: the generated types (codegen only) and a web `EventTier` mapping.
- Backward compatibility and rollout notes: Part A is web only and ships in any order (the API already serves everything). Part B is additive: the API pull request deploys first; the web never queries a field the API does not serve yet; stale tabs keep working (a field is added, none removed).
- Verification checks: `pnpm --filter web codegen` leaves no diff in Part A; `check:graphql-skew` passes with no new exception; the read ratchet and the label-parity ratchet are green; Part B adds a schema test that the two enums equal the domain lists and a test that `coreEventName` is not in the schema.

### Previous story intelligence

- **Story 12.5a** (done, 80 KB file, read by sections: decisions, UPDATE files, gate, "Owner decisions after the screenshots"): every layout change there needed the skeleton, the aside and the popup checked together, and review findings were mostly a surface missing from a change (popup vs page vs skeleton): the tests of this story cover page, popup and skeleton in every task. The real-app runs found three things the unit tests had missed (`displayIsDummy` never true in production, a two-line button failing `label-content-name-mismatch`, a status truncated on a phone): run the real browser early (draft pull request) and check names with axe. The owner's rule: the Register bar is **stacked**, 8 px second line (A-12), `RegistrationStatusBlock` for the low-confidence line.
- **Story 12.10 part B**: the preview dialog is a Radix Dialog inside the tree; the outbound-link ratchet is default-deny with a reasoned list that can only shrink; the number is never logged or stored.
- **Story 12.3a**: "nothing calls a link safe": the host line says "Opens {host}", never "Safe link".
- **Story 12.5** (the bar, side card, popup bar): one variant visible per width, skeleton swaps shift by an accepted amount, recorded not hidden.

### Git intelligence

Recent commits on the branch (`git log`): `66cf862` the decisions file of this slice; `303aa56` and `573f625` (slice C6e, `ConfirmActionDialog` card surface tokens for dark-mode contrast: a fixed white dialog surface failed in dark mode, so the sheet and any dialog here use `bg-card`); `7300ed4` slice C4. The 12.5a work (PR #408, merged) changed the panel, the wrapper and the ratchets this story edits: re-read them, do not trust line numbers here.

### Latest technical information

No new library and no version change. Existing: Next.js 15, React 19, `@radix-ui/react-dialog` (nested dialogs and layering are standard Radix behaviour), `@tanstack/react-query` and `graphql-request` in `apps/web`, `lucide-react` 0.473 (decorative icons need `aria-hidden`), Tailwind with the project tokens. Web research was not needed.

### Project Structure Notes

Pure domain logic in `packages/domain/src/events/`; the shared shell in `packages/ui/src/core/`; feature components in `packages/ui/src/features/events/`; web data code in `apps/web/src/features/events/`. File ownership of this slice: `EventDetailWrapper.tsx`, `EventActionPanel*`, the new sheet files, the registration hook and mapper, locales, `ALLOWED_READERS`, the a11y suites, the parity manifests. A change to any other file stays minimal and is **named in the report**. Not touched: Story 12.4a (done), Story 12.2 and the QR decoding, Stories 11.27, 11.28, 11.29 (taxonomy), extraction code, any API change other than Part B's tier and `fromPrice` fields, the `/go/` endpoint itself, `design-artifacts/` prototype files (the frames are the contract; a difference goes to the parity ledger or the owner, never into the frame), local slices L2b, L7, L8, L9.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.6" (Revision 2026-12-23), "Story 12.7 (merged into Story 12.6)", "Story 12.5a", "Story 12.10", "Story 12.3a"]
- [Source: `_bmad-output/planning-artifacts/event-registration-cta-handoff-2026-11-20.md` section 2 (D3, D5, D9) and section 4 (state table)]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-17-registration-link-rule.md`]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` G1-1, G1-8, G1-9, G1-10, "AC corrections for 12.6 and 12.7"]
- [Source: `_bmad-output/project-context.md` "Planned changes in flight: Epic 11 and Epic 12"; `_bmad-output/project-rules/frontend-ui.md` (action panel, outbound links, layering, accessibility A-12, neobrutalist tokens), `testing.md` (prototype parity gate), `security.md` (outbound links), `backend-database.md` (Part B)]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-17 (field map), AD-33 (layering), AD-55 (rules 3 and 4), AD-57 (rule 1)]
- [Source: `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md` "Planned: Event Registration and Call to Action" and A-1 to A-10; `DESIGN.md` "Planned components"; `prototypes/neobrutalism/README.md` "Registration sheet" and `event-registration-sheet.html`, frames `frames/sheet-*.html`]
- [Source: `_bmad-output/implementation-artifacts/12-5a-read-the-registration-options-and-show-the-register-call-to-action-in-the-bar.md`]
- [Source: `packages/domain/src/events/event-tiers.ts` (`EventTier`, `computeFromPrice`, `readStoredEventTiers`); `packages/database/schema.ts` `events.event_tiers`]

## Global Rules References

- [x] `_bmad-output/project-context.md` (core, index, "Planned changes in flight") and the area files `frontend-ui.md`, `testing.md`, `security.md` (outbound links, AD-57) and `backend-database.md` (Part B, AD-17)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine: AD-55 (read shape, exclusions), AD-57 (links through `/go/`), AD-33 (layering tiers), AD-17 (field map, Part B), AD-5 (analytics, none added)
- [x] Infrastructure docs: `docs/infrastructure/index.md` read; no backend compute, queue, API Gateway or database provisioning change, so no shard needed

## Implementation Plan (Rule-Compliant)

### File Change Plan

Part A, new:
- `packages/domain/src/events/order-registration-options.ts` (+ test)
- `packages/ui/src/core/responsive-sheet.tsx`, `responsive-sheet.types.ts` (+ test)
- `packages/ui/src/features/events/RegistrationOptionRow.tsx`, `.types.ts` (+ test)
- `packages/ui/src/features/events/RegistrationSheet.tsx`, `.types.ts` (+ test)
- `packages/ui/src/features/events/EventActionRegisterOptionsButton.tsx` (+ test)
- `packages/visual-audit/manifests/registration-sheet-prototype-parity.ts` (and client entries as the skill scaffolds them)

Part A, updated:
- `packages/domain/src/events/pick-primary-registration-option.ts`, `index.ts` (+ tests, `public-api.test.ts`), `docs/badges/domain-coverage.json` if coverage moves
- `packages/ui/src/features/events/registration-window-state.ts` (+ test), `EventActionPanel.tsx`, `EventActionPanel.types.ts`, `RegistrationStatusBlock.tsx` / `.types.ts` (a `sheet` variant if needed), `DestinationCaution.tsx` (a tone for the caution bar if needed), the `packages/ui` barrels, their tests
- `apps/web/src/features/events/registration-primary.ts`, `use-registration-contact-options.ts`, `EventDetailWrapper.tsx`, `mapper.ts` (labels) (+ tests)
- `apps/web/locales/en.json`, `apps/web/locales/id.json`
- `apps/backend/src/schema/registration-options.read.ratchet.test.ts` only if a new file matches the regex
- `apps/web/src/a11y/token-contrast.test.ts`, `packages/ui/src/a11y/wcag-*.test.tsx`, `apps/web/e2e/a11y.spec.ts`, `apps/web/e2e/responsive-popups.spec.ts`, the e2e test support for a seeded event with two options
- `packages/visual-audit` build list for the parity Tailwind (`build:vendor-parity-tailwind` content glob gets the new component files)
- `_bmad-output/project-rules/frontend-ui.md` (the action-panel bullet), `_bmad-output/planning-artifacts/epics.md` (Story 12.6 note)

Parts C and B (listed so the later pull requests start from the same plan): `RegistrationContactTile.tsx`, `RegistrationContactPreviewDialog.tsx` and their types and tests, the parity entries of the contact frames; `apps/backend/src/schema/events.graphql`, `resolvers.ts`, `packages/graphql-select` (field map), generated resolver types and tests, then the web event query, the sheet header, the side card and the detail page.

Not touched: `/go/` itself, extraction code, Story 12.4a, 12.2, 11.27 to 11.29, `design-artifacts/`, any migration.

### Rule Mapping

| Decision | Rule |
| --- | --- |
| ordering rule in `packages/domain` | pure logic in domain, 100 % coverage; no React, no DB (project-context, Code Organization) |
| window status in `packages/ui` | needs `combineDateTime` (UI package); precedent `getOpenRegistrationWindow` (12.5a Gate finding) |
| `ResponsiveSheet` in `packages/ui/src/core/` | reusable UI in `packages/ui`, core primitives by role; Radix primitives for overlays (frontend-ui, Accessibility rule 4) |
| one request, a second selector | State Management: Server State (React Query); AD-55 rule 3 (uncached read); one request per event and locale |
| `/go/{id}` anchor built inside the row | AD-57 rule 1; the default-deny outbound-link ratchet (rule (a)); no new exemption |
| post link rendered by `RegistrationStatusBlock` | A-5 no nesting; the one exempt anchor stays the one exempt anchor (ceiling 11 unchanged) |
| no descriptor names in `packages/ui` | the read ratchet's regex; `ALLOWED_READERS` lists the rest |
| named tiers `OVERLAY_MODAL_Z` | AD-33; no raw `z-40`/`z-50` |
| closed rows keep the link, dimmed by tokens | owner answer 2026-12-23; A-2 (no `opacity-*` on text); 12.5a deviation |
| no new analytics event, `ph-no-capture` | AD-55 rule 4, AD-5; epic readiness G1-10 |
| EN + ID keys, props-only labels | i18n rule (no English fallback in components), RTL logical classes |
| prototype parity ledger | testing.md "Prototype parity gate": pinned values, never a widened tolerance, owner answers cited |
| Part B through the AD-17 field map, API first | AD-17; epic readiness G1-1; `check:graphql-skew` |

### Verification Plan

- Domain: `pnpm --filter @festgrid/domain test` (100 % gate), the badge file.
- UI and web: `pnpm --filter @festgrid/ui test`, `pnpm --filter web test`, eslint of both (`pnpm --filter web lint` includes `lint:a11y`), `pnpm --filter web exec tsc --noEmit` (baseline 51, no new error), `pnpm run test:a11y`.
- Backend ratchet: `registration-options.read.ratchet.test.ts` from `apps/backend`; `event-detail-outbound-links.ratchet.test.ts` (no new exemption); the z-index ratchet `ad33-z-index-layering.ratchet.test.ts`.
- GraphQL: `pnpm --filter web codegen` leaves no diff; `pnpm --filter web run check:graphql-skew` with no new exception.
- Visual: `pnpm --filter @festgrid/visual-audit` lint and manifests, `scope:classify -- --diff` before each file, `parity:report`; screenshots at 390, 768 and 1280 px, light and dark, page and popup, fictional data.
- CI on a pushed (draft) pull request: the real-browser axe, e2e and parity specs are the proof; a violation is a finding in new code. Not done unless run: manual device checks, real-data checks, a real screen reader.

## Pre-Coding Approval Gate

State: **APPROVED by the owner, 2026-12-24** (popup of the root session, answer "Approve"). The Pre-Coding Approval Gate is the owner's: it is never answered by the root session or the decider, and the approval is recorded here **before dev starts**. After each review round the root asks the owner about open patches and records the answer with its provenance.

- [x] Scope confirmation: Part A web only (the sheet, the trigger, the rows, the closed rule, the lifecycle, the parity entries); Parts C and B are later pull requests, their tasks stay unchecked in this run; nothing of 12.4a, 12.2, extraction, the `/go/` endpoint or `design-artifacts/`.
- [x] Architecture and boundary confirmation: pure rules in `packages/domain`; the shell and the sheet in `packages/ui`; one shared query; no schema, database or infra change in Part A.
- [x] Testing plan confirmation: Tasks 1 to 10 and the verification plan above, with CI on an early draft pull request as the browser proof.
- [x] Explicit human approval state: approved (owner, 2026-12-24)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: Gate 1 and Gate 3 from the swept readiness report, Gate 2 found no blocking gap; no prerequisite story was added to `sprint-status.yaml`.

### Gate answers (owner, popups of the root session, 2026-12-24; recorded in `decisions/s-C6.md`; they replace the recommendations below)

1. Desktop: the **480 px centred dialog** (`sheet-desktop-dialog`). The drawer is not built.
2. Tablet 768 to 1023 px: the **bottom sheet** at `max-w-lg` (`sheet-tablet-options`); the dialog starts at 1024 px.
3. "From" price (Part B, no code in Part A): the lowest positive price among **every tier except `VENDOR` and `SPONSOR`**, skipping tiers whose `endDate` has passed (no end date counts); free never sets it. This changes the recorded `PUBLIC`-only rule for the shown price, in AC 15 too. (Root session note, not an owner decision: `computeFromPrice` is also used by `tier-merge.ts`, out of scope, so Part B adds a display rule and amends the architecture wording.)
4. Side card: **keep Story 12.5's three buttons** (Favorit, Kalender, Bagikan); the frame difference goes in the ledger.
5. Faded text and dimmed row: **token colours**; shade differences are accepted ledger entries.
6. Wording: the Locale keys table, **except that a CLOSED row's button reads "Tetap buka tautan" (EN "Open link anyway")** instead of "Daftar" / "Register" (key `registrationOptionClosedAction`). The link itself is unchanged (`/go/{id}`); its accessible name starts with that visible text.
7. Story defaults (N counts `LINK` only; no host, caution or low-confidence line on the bar and side card when N >= 2; decorative drag handle; only the owner's desktop layout): **confirmed**.
8. Pull request flow: Part A's code pull request targets `master`, opened early as a draft; only the owner merges.

Points put to the owner at this gate (recommendations from this creation, kept for the record):

1. Desktop layout: the 480 px dialog or the 420 px drawer (recommended: the dialog).
2. Tablet 768 to 1023 px (recommended: the bottom sheet at `max-w-lg`, as `sheet-tablet-options`).
3. The "from" price rule (decided now, built in Part B; recommended: lowest positive price among tiers that are not `VENDOR` or `SPONSOR` and not closed; free never sets it).
4. The side card: Story 12.5's three labelled buttons, or "Kontak" and "Ingatkan" as drawn (recommended: the three buttons; "Kontak" is Part C's question).
5. Opacity-faded texts and the dimmed closed row: token pairs or `accepted` ledger entries (recommended: token pairs).
6. The bar's label "Pilih pendaftaran (N)" and the closed-option wording ("Pendaftaran ditutup"; the proposed words are in "Locale keys").
7. **Recorded, not open:** closed rows keep their link (owner, 2026-12-23).
8. **Story defaults to confirm:** N counts `LINK` options only (WhatsApp and phone stay in 12.10's section until Part C); with N ≥ 2 the bar and the side card show no host, caution or low-confidence line; the drag handle is decorative; only the owner's desktop layout is built.
9. Pull request flow: Part A's code pull request targets `master` and is opened early as a DRAFT so CI runs the browser suites; nobody but the owner merges it; Part C starts after Part A is merged, Part B after Part C.

### Part C gate (owner, popups of the root session, 2026-12-24; recorded in `decisions/s-C6-partc.md`)

State: **APPROVED by the owner** (answer "Approve") for Part C dev. These replace what AC 14 and Tasks C1 to C3 say where they differ:

1. **A button opens a sheet.** The "Contact the organizer" section shows a "Kontak (N)" button (EN "Contacts (N)") that opens the contact rows in a sheet on Part A's `ResponsiveSheet` (bottom sheet below `lg`, 480 px dialog from `lg`). This is the one behaviour change of Part C; AC 14's "no behaviour change" holds for everything else.
2. **Row names as drawn:** "Pendaftaran via WhatsApp" marked "Utama", then "Kontak 2", "Kontak 3"; a phone-only first row reads "Pendaftaran via telepon". "Utama" goes to a registration contact first, WhatsApp before phone. A phone-only row gets no WhatsApp button.
3. **Trust line:** "Nomor dari postingan publik penyelenggara. Dihapus dari FestDaily paling lambat 30 hari setelah acara." with the EN equivalent.
4. Unchanged: the number is requested only by a press, kept only in the row's state, shown only in `RevealedNumberBlock`; the message preview keeps visible placeholders, gets the yellow header and still ends in the plain `/go/{id}` anchor, never `wa.me`. Token colours, not opacity; the side card keeps Story 12.5's three buttons.
5. Web only: no API, schema or database change. Parity entries for the contact and message preview frames; CI on an early draft pull request; only the owner merges, or on the owner's word.

## Testing Requirements

- [x] Unit (domain, 100 %): `orderRegistrationOptions` (each tie-break step, no `LINK` option, input not mutated), `pickPrimaryRegistrationOption` unchanged.
- [x] Unit (ui): `getRegistrationWindowStatus` (all cases of Task 1.2), `ResponsiveSheet`, `RegistrationOptionRow` (plain, caution, low-confidence, closed, no host, no label), the skeleton row, `RegistrationSheet`, `EventActionRegisterOptionsButton`, `EventActionPanel` (N = 1 unchanged, N ≥ 2 button, bar, popup bar, side card, skeleton).
- [x] Integration (web, Vitest + msw): one request; N = 1 and N = 2; the sheet from the bar, the side card and the popup's bar; the rows and their `/go/` anchors; Escape closes only the sheet and `router.back()` is not called; focus return (opener, and the visible sibling); Next and Previous never carry options and close the sheet; an ended event; the swipe handlers do not fire inside the sheet; the 12.10 contact section still works from the shared request.
- [x] Accessibility suites: axe, keyboard (Tab stays in the sheet, Escape, focus return), screen reader (trigger state, title, close name, differing row names, the closed text, the skeleton).
- [x] Ratchets: `registration-options.read.ratchet.test.ts`, `event-detail-outbound-links.ratchet.test.ts` (no new exemption), the z-index ratchet, the label-parity ratchet in `mapper.test.ts`, `token-contrast.test.ts`, `queries.graphql.test.ts` (unchanged).
- [ ] E2E (Playwright, run by CI) *(scenarios written, not run here)*: `a11y.spec.ts` (page and popup, light and dark, desktop and phone, `a11y-baseline.json` empty), `responsive-popups.spec.ts` (320 x 568), a seeded event with two options.
- [x] Prototype parity: the entries of AC 12, 0 unrecorded differences (`parity:report`, 16 entries, local; `test:manifests` and CI not run, see the Completion Notes).

## Deliverables Checklist

- [x] Domain ordering rule and the window status, with tests
- [x] `ResponsiveSheet`, `RegistrationOptionRow`, `RegistrationSheet`, the trigger button
- [x] Panel and wrapper wiring for the bar, the popup's bar and the side card
- [x] EN and ID locale keys
- [x] `ALLOWED_READERS` updated only if needed; no outbound-link exemption added
- [x] Accessibility, contrast and ratchet cases; e2e scenarios
- [x] Parity entries and ledger; screenshots (fictional data) for the owner, not committed (made 2026-12-24, second pass; the owner has not seen them yet)
- [x] `frontend-ui.md` and the `epics.md` note amended
- [x] Dev Agent Record with the files changed outside the owned list, the measured heights, which caution helper was used
- [ ] (Part C and Part B deliverables stay open in this run)

## Out of Scope

- Part C and Part B in this run (their tasks stay unchecked; they are their own pull requests).
- Per-option price, eligibility and deadline chips (the API serves none; backlog child row of this story's row, handoff D3 slice 3).
- Story 12.4a (done), Story 12.2 and the QR decoding, Stories 11.27, 11.28, 11.29 (taxonomy), extraction code, any API change other than Part B's tier and `fromPrice` fields, the `/go/` endpoint itself, `design-artifacts/` prototype files, local slices L2b, L7, L8, L9.
- A draggable bottom sheet (the handle is decorative), a reminder ("Ingatkan") feature, a new analytics event, changing the temporary title-rule step of `getEventActionTimeState`, hiding Register when registration has closed (open point of 12.5a), moving source links onto `/go/`.
- Editing `design-artifacts/` (the next `bmad-ux` run writes the sheet's entries).

## Definition of Done

- [ ] AC satisfaction (Part A: AC 1 to 13; Parts C and B stay open and are not part of this run's review)
- [x] Required tests passing (locally; see the Dev Agent Record for the one environment failure)
- [x] Lint and type checks passing for touched packages
- [x] Accessibility (the story adds a control and a popup): each new or changed control has a case in the three suites under `packages/ui/src/a11y/` (axe, keyboard, screen reader; `pnpm run test:a11y`), uses `IconButton` / `ToggleIconButton` where it is an icon-only control, and meets `_bmad-output/project-rules/frontend-ui.md` "Accessibility" rules 1 to 8
- [ ] `check:graphql-skew` passes with no new exception; no loosened rule, tolerance, skip, retry or raised baseline; `a11y-baseline.json` empty
- [x] Story status is **not** set to `done` (the owner decides); manual device and real-data checks stay "NOT done" unless really run

## Completion Status

- [x] Story file created, status `ready-for-dev` (2026-12-23). Ultimate context engine analysis completed - comprehensive developer guide created.
- [x] Pre-Coding Approval Gate: APPROVED by the owner, 2026-12-24 (recorded above).
- [x] Part A implemented (2026-12-24, Sonnet 5.5, `bmad-dev-story`); status stays `in-progress`.
- [ ] Code review of the Part A diff, owner's merge of its pull request.
- [ ] Part C, then Part B (API, then web): later pull requests.
- [ ] **NOT done, left for the owner or CI:** the six open parity questions for the owner and the entries that wait for Part B (Completion Notes), showing the screenshots to the owner, the loading state of the sheet in the built app, the real-browser axe, e2e and responsive runs (written, never run here), CI on the pushed commits, manual device and real-data checks, a real screen reader, the measured bar heights.

## Dev Agent Record

### Agent Model Used

Sonnet 5.5 (`claude-sonnet-5-5`): `bmad-create-story` 2026-12-23; `bmad-dev-story` (Part A) 2026-12-24.

### Debug Log References

- Domain: `pnpm --filter @festgrid/domain test` 2,749 pass, 100 % coverage; `node scripts/coverage-badge.mjs --check` current (coverage did not move).
- `packages/ui` full vitest: 121 files, 2,462 tests pass (includes the three a11y suites). `apps/web` full vitest passes (`run-check.ts --kind test --filter web`). `run-check.ts --kind lint` and `--kind build`, unfiltered: all 8 tasks pass.
- `apps/web` `tsc --noEmit`: 45 errors, all pre-existing in test files (baseline 51), none in a file of this story.
- Ratchets: `registration-options.read.ratchet.test.ts` 20/20 with **no new `ALLOWED_READERS` entry**; `event-detail-outbound-links.ratchet.test.ts` and `registration-contact.ratchet.test.ts` pass with **no new exemption**; `ad33-z-index-layering.ratchet.test.ts` passes.
- **Not green here, not caused by this story (no file under `apps/infrastructure` or `apps/backend` changed):** `infrastructure#test` fails 34 of 59 tests in the sandbox at CDK asset bundling ("Failed to bundle asset ... AIProcessorLambda"); the full `backend` suite did not finish inside the 20-minute limit of `run-check.ts` (killed), so the baseline comparison with `test-baseline.json` was **not made**. Both are for CI.
- **Second pass (2026-12-24) checks:** `run-check.ts --kind lint` and `--kind build`, unfiltered: all 8 tasks pass; `--kind test --filter @festgrid/ui` and `--filter web`: pass; `packages/visual-audit` `pnpm test` 154 pass, `tsc` and eslint clean; `parity:report` of the 16 new entries: 0 unrecorded differences. The unfiltered `--kind test` run **timed out at 1200 s inside the `backend` suite** (killed, no summary), the same as in the first pass; no backend file changed, and the baseline comparison with `test-baseline.json` was not made. `test:manifests` and the real-browser axe, e2e and responsive specs were not run (CI).
- One test-order finding: the file `EventDetailWrapper.test.tsx` has an earlier test (Story 10.3a, the cap dialog) that leaves a Radix layer mounted; it swallowed the Escape key of the new sheet tests that run after it. Trying to close that dialog inside the old test broke it, so the `Story 12.5 action panel` describe block was **moved ahead of the coauthor tests** (no change inside it except the new Part A tests). That makes the diff of that file large (a move, not a rewrite).

### Completion Notes List

**Done (Part A, code and tests):**
- `orderRegistrationOptions` and `compareRegistrationOptions` (`packages/domain`): the one ordering rule; `pickPrimaryRegistrationOption` is now the first of the ordered list (its tests are unchanged and green).
- `getRegistrationWindowStatus` (`packages/ui`, beside `getOpenRegistrationWindow`, which now calls it and keeps its behaviour): `OPEN` (latest end date or null) / `CLOSED` / `UNKNOWN`.
- `ResponsiveSheet` (`packages/ui/src/core/`): Radix Dialog shell; bottom sheet below `lg` (max-w-lg, 85 dvh, decorative handle), a 480 px centred dialog from `lg`, by CSS only; header `bg-brand` with ink text (yellow in both themes); `OVERLAY_MODAL_Z`; `ph-no-capture` on overlay and content; the content stops pointer and touch events. **Part C reuses it** (`headerTone`, `subtitle`, `onCloseAutoFocus`).
- `RegistrationOptionRow`, `RegistrationOptionRowSkeleton`, `RegistrationSheet`, `EventActionRegisterOptionsButton`; `EventActionPanel` shows the button for N >= 2 (bar, popup bar, side card), with no host, caution or low-confidence line; N = 1 renders what 12.5a rendered.
- `apps/web`: `selectRegisterOptions` and `useRegisterOptions` (same query key and request; `keepAcrossEvents` false; `useRegisterPrimaryOption` is replaced, `selectRegisterPrimary` stays for its tests only), `EventDetailWrapper` mounts the sheet once (open flag holds the event id it was opened for, closes on event change, count below two, ended event; focus returns to the opener, else the visible sibling, else the `h1`, never `<body>`), 12 EN + ID locale keys, `useRegistrationSheetLabels` and the label-parity test.
- **Which caution helper:** `buildDestinationCaution`, called directly (as in 12.5a); `useDestinationCaution` stays unused (`FIND-261220-mnl` unchanged).
- Closed rule as the owner decided: every row dimmed from token pairs (`bg-muted`, `text-muted-foreground`, never `opacity-*`), closed chip and "Registration closed" text, link kept, action text "Open link anyway".
- a11y: cases in the axe, keyboard and screen-reader suites (trigger closed and expanded, the open sheet with every row kind, loading); `token-contrast.test.ts` needed **no new pair** (every pair used is already listed: `brand-foreground`/`brand`, `card-foreground`/`card`, `muted-foreground`/`muted` and `/card`, `pastel-foreground`/`pastel-amber`, `highlight-foreground`/`highlight`, `accent-foreground`/`accent`).
- Docs: the action-panel bullet of `frontend-ui.md` and the Story 12.6 note of `epics.md`.

**Deviations from the story text, recorded (no AC changed):**
1. **Names.** `RegistrationOptionsSheet`, `onOpenRegistrationOptions`, `registrationOptionsExpanded` and the locale key `registrationOptionsButton` contain the substring `RegistrationOptions`, which the read ratchet's regex flags in every file that has it (it listed eight files, among them the barrel and `EventActionPanel`). Instead of growing `ALLOWED_READERS` they are `RegistrationSheet` (+ `.types`, `RegistrationSheetLabels`, `useRegistrationSheetLabels`), `onOpenRegistrationSheet`, `registrationSheetExpanded` and `registrationChooseButton`.
2. **AC 5 (the post link).** AC 5 puts the post link above the action, as frame `sheet-phone-two-options` does (and as the bar does); the code matches the AC. It is a sibling of the action anchor, never nested, drawn by `RegistrationStatusBlock` (no new exemption). No deviation.
3. **Task 3.1** did not add a `sheet` variant to `RegistrationStatusBlock`: the `aside` variant already has the right colours for a card.
4. **Test for the visible sibling's focus return** uses the AppShell render (two instances) and stubs `getClientRects` on the opener only (jsdom has no layout); the `h1` fallback is code, not tested separately.
5. **Locale values** are exactly the table of the Dev Notes (gate item 6 with the closed action "Tetap buka tautan"); the `registrationOptionsButton` key is `registrationChooseButton` (point 1).

**Second dev pass, 2026-12-24 (Part A only: Task 8.1 and 8.2; Parts C and B untouched; status stays `in-progress`; nothing committed, pushed or opened by this pass).**

*Parity (AC 12).* Run with `packages/visual-audit` (`parity:new` for the first family, `parity:report` for every entry). The harness ran in this sandbox: the vendored Tailwind CSS is served offline, and the only workaround needed was `--chromium-path=/opt/pw-browsers/chromium_headless_shell-1243/...` because the installed Playwright browser (build 1243) is not the one the package asks for (1234). `scope:classify` was run before editing: every file touched is tier 1 or 2 (`RegistrationOptionRow.tsx`, `EventActionRegisterOptionsButton.tsx` tier 1; `RegistrationSheet.tsx`, `responsive-sheet.tsx` tier 2, edited only for this story's own component); no tier 3 or 4 file was changed and no owner question was needed. Result: 16 registered entries (`registration-sheet:*` and `event-action-panel:registration-sheet-*`), each **0 differences within the limit**, 351 accepted and 117 open ledger entries in total (each pinned to its live and reference value; a registered entry is never red).
- Fixed toward the prototype in app code (Who-wins rule 7, no basis for the live value): host line and action `leading-normal` (were `leading-4`), the deadline chip is the frame's neutral chip with a 2 px border (was the yellow brand chip), the caution box has the frame's 12 px bold 18 px line (was 44 px tall against 38), the drag handle bar is `bg-brand-foreground/35` (it was `bg-ink/35`, which turned light in dark mode on the yellow header: a real defect), the desktop dialog shadow is the 4 px `shadow` (was 6 px) and its height cap is the sheet's 85 dvh (was `100dvh - 4rem`), the options button ends in the frame's arrow-right at 14 px on the bar (was a chevron-up at 16 px) with the frame's line height, the loading state shows the frame's visible caption (the existing label, `aria-hidden`, the container keeps the one spoken name) and the 12 px gap, and the skeleton bars follow the real row's chip and host heights (frontend-ui.md "Keep Skeletons in Sync"). `RegistrationSheet.test.tsx` has a case for the caption. `packages/ui` a11y suites and the row, sheet, button and shell tests pass.
- Accepted, each with its cited rule or owner decision: per-row price and eligibility chips (owner 2026-12-23), the closed row's text and kept link and its "Tetap buka tautan" button (owner 2026-12-23 answer A, gate item 6), the dimmed closed row and the loading caption and skeleton fill from tokens (gate item 5, A-2), the stacked bar, no status on the bar, the 44 px button, the uppercase call to action, the dark coral token (owner 2026-12-20 and 2026-12-23, `frontend-ui.md`), the side card's three short buttons (gate item 4) and its 12 px status under the button (`frontend-ui.md` "Register"), dark tokens (`foreground`, `ink`; DESIGN.md dark mapping), the frame's own composition in `sheet-phone-states` (it stacks the low-confidence row and the skeleton), and shadow format (the empty ring layers, same entry as `event-action-bar-neobrutalism-prototype-parity.ts`).
- **Open, pinned, for the owner (no decision names a winner, so none is `accepted`):** (1) the action's inner padding 8 by 16 px against the frame's padding-less `h-11` (`min-h-11` keeps a wrapped label off the border); (2) the low-confidence line: the frame draws a dashed box with the mark left and the link right, the row reuses `RegistrationStatusBlock` as a plain inline run (matching it needs a new variant of that shared file, tier 2); (3) the side card's padding 16 px against 20 px and the card height that follows; (4) the caption weight and tracking of the side card's status block; (5) the bar button's 4 px shadow (the Register primary, `detail-mobile`) against this frame's 2 px; (6) the arrow in the popup's bar, which the `sheet-popup` frame omits and `sheet-phone-bar` draws. Waiting for Part B (the owner's delivery order): the "Mulai dari" line in the sheet header and the side card, and the title position that follows from it.
- Not covered by the gate (as the skill says): one viewport per entry, hover, focus and pressed states (the harness blurs the close button Radix focuses on open), the glyph shapes, copy (the frames' strings are used), the popup frame's own header (the subject of that frame is the bar and the sheet). The sheet over the popup is the same dialog as the desktop entries. There is no entry for the contact sheet and the message preview frames (Part C) and none for the desktop drawer (not built, owner item 1).
- Existing entries `event-action-bar-neobrutalism-prototype-parity.ts` (live row and register) report 4 differences each in this sandbox, all in `primary` position and in `primary-icon` (reference icon 0 px): the prototype's solid icon is a Font Awesome `<i>` loaded from a CDN, which is blocked here. Not compared against a clean tree, so "pre-existing" is an inference; CI will tell. `test:manifests` (`manifests-proof.spec.ts`) was not run (same browser-build mismatch); the engine is the same as `parity:report`.
- Harness changes: `event-action-panel-entry.ts` now passes a no-op `onOpenRegistrationSheet` (it only matters for a registration with two or more options; every other entry renders as before); the new sheet entry waits for the portal's content and blurs the auto-focused close button; the vendored Tailwind build list (`build:vendor-parity-tailwind`) gained `RegistrationSheet.tsx`, `RegistrationOptionRow.tsx`, `responsive-sheet.tsx` and `EventActionRegisterOptionsButton.tsx`.

*Screenshots (AC 13).* Taken from the BUILT app (local dev servers: `apps/web` `next dev` and `apps/backend`, local Postgres, the seeded fictional event, the registration read mocked at the network as in `apps/web/e2e/registration-sheet-mock.ts`, fake Supabase URL of `test-support/fake-auth` because the sandbox has no Supabase variables), not from the frames. 60 PNGs in `/tmp/claude-0/s/065528010540/scratchpad/shots-a/` (never committed): `{page|popup}-{rows|lowconf|closed}-{390|768|1280}-{light|dark}.png` (sheet open), `{page|popup}-{bar|sidecard}-closedsheet-...` (the page with the sheet closed) and `...-element-...` (the bar or the side card alone). `rows` = two options, one a `bit.ly` shortener with its caution; `lowconf` adds a third option read from an image (fallback title "Pilihan 3"); `closed` ends the event's registration window (a local row added for the run and deleted after). The bar shows below 1024 px, the side card from 1024 px on the page, the popup's bar at every width.
- **Could not be produced:** (a) the sheet's **loading** state in the built app: the sheet cannot open while the read is pending (recorded in AC 7), so it exists only through props (covered by the parity entries `phone-states-loading-*` and unit tests); (b) the low-confidence mark's **link to the original post**: the mock serves no source post, so the row shows the mark without the link (the link is in the parity entry and the unit tests); (c) the 320 px width and the manual device checks (not asked, still NOT done); (d) the screenshots are not placed next to the frames: that comparison is the owner's to ask for (`comparison.png` of every entry is in `packages/visual-audit/.parity-report/`, git-ignored).
- Side effect to know: a harness snapshot commit `5178320` ("wip(12.6): snapshot of the parity pass in progress") appeared on `claude/s-C6` and `origin/claude/s-C6` during this pass; this pass did not run `git commit` or `git push`. It holds the app and parity changes above.

**NOT done in this run (stays open):**
- **Task 8 (AC 12, 13): done in the second pass of 2026-12-24 except the early draft pull request** (see the block "Second dev pass" above; the sentence that stood here, "no parity entry is registered and no screenshot was produced", is replaced).
- Scenarios in `apps/web/e2e/a11y.spec.ts` (page and modal, button and open sheet) and `responsive-popups.spec.ts` (three options, long label), with the fictional mock `registration-sheet-mock.ts`: **written for CI, never run** (no browser run, `a11y-baseline.json` unchanged and still empty). A violation from the first real run is a finding in the new code.
- Measured bar heights (the stacked minimum height is the class of 12.5a; nothing was measured), manual device checks 320 to 1280 px, a real screen reader: **NOT done**.
- Parts C and B: untouched, their tasks are unchecked.
- The `infrastructure` and full `backend` suites (see the Debug Log).

**Review round 1 fixes (2026-12-24, all 15 patches).** The overlay no longer stops `pointerdown` (an overlay click closes the sheet; touch is still stopped), the sheet's header and body stop keys (not Tab) and clicks, and the body keeps the bottom safe-area inset. The focus return finds only the buttons that carry this event's id (`registrationTriggerKey`, the attribute value) and an `h1` in the popup's own scrolling region or the page's `main`, and removes the `tabindex` it added. The row title wraps anywhere. `multiOptions` needs a non-empty `optionsButtonLabel`. A whitespace-only label is no label (domain ordering and the title, trimmed); `selectRegisterPrimary` is the first of `selectRegisterOptions`. New token pair in `token-contrast.test.ts`. New tests: overlay click, key and click isolation, safe-area class, long title, nameless button, whitespace label, failed read, options dropping below two while open, the Tab order (asserted exactly), the dashed box; the two real waits of the wrapper tests are replaced by `queryClient.isFetching() === 0`. **Parity follow-up (owner answer 2026-12-24, "Match #2 only"):** `RegistrationStatusBlock` has a `sheet` variant (the frame's dashed ink box, the mark at the start and the link at the end; still ONE anchor in the file, so the outbound-link ratchet is unchanged); `scope:classify` said tier 2 (component-wide), the fast path may continue. In the ledgers the 25 `LOWCONF` entries are removed (fixed) and the 66 entries of `PAD`, `ASIDE_PAD`, `ASIDE_STATUS_STYLE`, `BAR_SHADOW` and `BAR_ICON` are `accepted`, citing the owner answer. **NOT done:** the parity run (`test:manifests`) needs a browser that the sandbox does not have, so the new box's measured values are not pinned: any remaining difference of the `sheet-phone-states` frame shows up as an unrecorded failure at the owner's next local run and is to be fixed or recorded then. Also not run: the e2e and browser suites (CI is the proof). Unchanged on purpose: `data-variant="footer"` of the `row` variant (the options button is never drawn there).

**Part A parity follow-up, 2026-12-24 (`parity:report` clean again; all 16 registration-sheet entries run, 0 unrecorded differences and 0 stale entries each; nothing committed).** Five entries had gone red after the review fixes. Real causes:
- **`event-action-panel:registration-sheet-bar-light|dark:390x300` and `-popup-bar-light:1280x800` (`primary.box-shadow`): an app regression, fixed in code.** `EventActionRegisterOptionsButton` put `shadow` (4 px) in the bar class *before* `BUTTON_PRESS_CLASS` (`shadow-sm`, 2 px); `tailwind-merge` keeps the later class, so the bar's button drew 2 px instead of the 4 px of the Register primary (AC 1; the pin and `BAR_SHADOW` are right, "Match #2 only" keeps 4 px as built). Fix: `variant === 'bar' && 'shadow'` after the press class (as `EventActionRegisterPrimary` already does). Tier 1 (`scope:classify`: one importer). No ledger change.
- **`registration-sheet:phone-states-lowconf-light|dark:390x844` (`sheet.box.height`, `body.box.height`): stale pins, re-pinned.** The dashed low-confidence box (owner "Match #2 only", 2026-12-24, review round 1) makes the live sheet 48 px taller: 319.13 to 367.13 px and 227.13 to 275.13 px (the frame's 717.39 and 625.39 stay, `FRAMEMIX`, same reason as before).
- **`row1-lowconf` anchor measured the wrapper, now the box.** The selector was `[data-registration-status-block]` (the wrapper: no border, radius, background or padding), so its differences read as 0 against the frame's dashed box. It is now `[data-registration-lowconf-box]`, the element that draws the box; light has no difference left (border, radius, background, padding all match). In dark, three real differences appeared and are ledgered with existing reasons: the box fill is the token `background` (18) against the frame's `surface-alt` (36), `DARKCHIP`; the text and link colour is the token `foreground`, `DARKTOKEN` (owner decision 2026-12-20; gate item 5 of 2026-12-24).
- No tolerance widened, no anchor dropped, no entry registered or unregistered, `design-artifacts/` and Parts B and C untouched, `decisions/s-C6.md` not edited. Files: `packages/ui/src/features/events/EventActionRegisterOptionsButton.tsx`, `packages/visual-audit/manifests/registration-sheet-phone-prototype-parity.ts` (one selector), `registration-sheet-phone-ledgers.ts`. The missing "Mulai dari" line stays open until Part B.

### File List

New:
- `packages/domain/src/events/order-registration-options.ts`, `order-registration-options.test.ts`
- `packages/ui/src/core/responsive-sheet.tsx`, `responsive-sheet.types.ts`, `responsive-sheet.test.tsx`
- `packages/ui/src/features/events/RegistrationOptionRow.tsx`, `RegistrationOptionRow.types.ts`, `RegistrationOptionRow.test.tsx`
- `packages/ui/src/features/events/RegistrationSheet.tsx`, `RegistrationSheet.types.ts`, `RegistrationSheet.test.tsx`
- `packages/ui/src/features/events/EventActionRegisterOptionsButton.tsx`, `EventActionRegisterOptionsButton.test.tsx`
- `apps/web/e2e/registration-sheet-mock.ts`

Modified:
- `packages/domain/src/events/index.ts`, `pick-primary-registration-option.ts`
- `packages/ui/src/index.ts`, `packages/ui/src/features/events/index.ts`
- `packages/ui/src/features/events/registration-window-state.ts`, `registration-window-state.test.ts`
- `packages/ui/src/features/events/EventActionPanel.tsx`, `EventActionPanel.types.ts`, `EventActionPanel.register.test.tsx`
- `packages/ui/src/a11y/event-action-support.tsx`, `wcag-automated.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`
- `apps/web/src/features/events/registration-primary.ts`, `registration-primary.test.ts`, `use-registration-contact-options.ts`, `use-registration-contact-options.test.tsx`, `mapper.ts`, `mapper.test.ts`, `EventDetailWrapper.tsx`, `EventDetailWrapper.test.tsx` (also the move of the `Story 12.5 action panel` block, see the Debug Log)
- `apps/web/locales/en.json`, `apps/web/locales/id.json`
- `apps/web/e2e/a11y.spec.ts`, `apps/web/e2e/responsive-popups.spec.ts`
- `_bmad-output/project-rules/frontend-ui.md`, `_bmad-output/planning-artifacts/epics.md`, this story file
- `_bmad-output/implementation-artifacts/sprint-status.yaml` is **not** changed by this run (the row stays `in-progress`).

Second pass (2026-12-24, Task 8), new:
- `packages/visual-audit/manifests/registration-sheet-phone-prototype-parity.ts`, `registration-sheet-phone-ledgers.ts`, `registration-sheet-bar-prototype-parity.ts`, `registration-sheet-bar-ledgers.ts`, `registration-sheet-aside-prototype-parity.ts`, `registration-sheet-aside-ledgers.ts`, `registration-sheet-parity-reasons.ts`
- `packages/visual-audit/manifests/client-entries/registration-sheet-phone-options-entry.ts` (scaffolded by `parity:new`, then filled)

Second pass, modified:
- `packages/visual-audit/manifests/index.ts`, `manifests/client-entries/event-action-panel-entry.ts`, `package.json` (the Tailwind build list), `vendor/tailwind.parity.generated.css` (rebuilt)
- `packages/ui/package.json` (the `./features/events/RegistrationSheet` export that `parity:new` adds)
- `packages/ui/src/core/responsive-sheet.tsx`, `packages/ui/src/features/events/RegistrationSheet.tsx`, `RegistrationSheet.test.tsx`, `RegistrationOptionRow.tsx`, `EventActionRegisterOptionsButton.tsx` (parity fixes, see the Completion Notes)
- This story file. Screenshots are outside the repository.

Files outside the owned list of the story: none beyond the above (`index.ts` barrels and `registration-primary.ts` are the usual wiring).

### Change Log

- 2026-12-24 (Part A, second `bmad-dev-story` pass, Task 8): 16 parity entries registered and recorded (351 accepted, 117 open ledger entries), app-code fixes toward the frames (chip, line heights, caution box, drag handle in dark, dialog shadow and height, button arrow, loading caption and skeleton), 60 screenshots of the built app outside the repo. Draft pull request not opened (not allowed in this pass). Status stays `in-progress`.
- 2026-12-24 (Part A, `bmad-dev-story`): ordering rule and window status (pure), `ResponsiveSheet`, the row, the sheet, the trigger button, the panel and wrapper wiring for the bar, the popup's bar and the side card, 12 locale keys, a11y suite cases, e2e scenarios (unrun), docs. Status stays `in-progress`; Task 8 and Task 10 open; Parts C and B untouched.
