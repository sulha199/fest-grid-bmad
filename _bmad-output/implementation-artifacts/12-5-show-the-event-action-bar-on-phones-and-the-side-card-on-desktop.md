---
baseline_commit: 768a34ae57fbcd521a1dff87041f423de4bfc259
---

# Story 12.5: Show the event action bar on phones and the side card on desktop

## Story Details

- Epic: 12
- Story ID: 12.5
- Status: ready-for-dev (**dev must not start: it waits for Story 12.5b, the app-shell slot**; see the Pre-Coding Approval Gate)
- Depends on: Stories 12.3, 12.4 (merged) and **12.5b** (`backlog`, not built)

<!-- Created 2026-12-04 by bmad-create-story in an orchestrated batch (p-12-5: one story, one pull request). Decisions from the batch file `mailbox/context/12.5_bmad-create-story.md` (tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-5.md`, including its section "Amendments of 2026-12-04") are applied. The Gate 2 questions S1 to S4 were put to the owner's local session and answered the same day (section "Owner answers at creation"): the story was SPLIT, so this file is Story 12.5 only (the layout, with zero registration options); the registration read and the Register button are the new Story 12.5a (added to `epics.md` and `sprint-status.yaml` as backlog, no backlog row). The plan was then put to the Pre-Coding Gate and the owner approved it ADJUSTED by two points (section "Pre-Coding Approval Gate"): the time state counts only `stage = event` rows (temporary), and the bar replaces the tab bar through an app-shell slot built first by the new Story 12.5b. Nothing in this story merges, touches production, AWS, a secret or Gemini. -->

## Story

As a visitor,
I want the main action for an event always in reach,
so that I can act on an event (get there, save it, share it) without hunting through the page.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 12.5" as narrowed by the owner's split (2026-12-04) plus the owner answers at creation (below) and the readiness corrections G1-1 and G1-10. The dev agent changes neither `epics.md` nor the wording of an AC on its own. **Changed against the earlier text of this story** (shown at the gate): the registration read, the Register call to action, the `/go/` links with the trust line, the low-confidence mark, the dead-field cleanup and the `ALLOWED_READERS` entries moved to Story 12.5a; the condition "Story 12.1b is done before it ships" moved with them; row 5 of the handoff's table is changed (AC 9); Join online is deferred (AC 3). **Changed by the gate answers of 2026-12-04:** the bar replaces the tab bar through the slot of Story 12.5b (AC 1, 10); the time state counts only `stage = event` rows, temporarily (AC 4).

1. **Placement and tier.** **Given** the event detail, **then** on the page route (`events/[slug]`) a bottom action bar shows below `lg` (1024 px), **in place of the app's tab bar** (D11, followed literally), through the bottom-bar slot of `AppShell` that Story 12.5b delivers (this story does not edit `AppShell`); at `lg` and up a sticky side card shows; on the `@modal` route (`@modal/(.)events/[slug]`) a sticky modal footer shows at **every** width and neither of the other two renders (D11). All three sit on the `z-overlay-sticky` tier (AD-33), spelled as the token, never `z-45`.
2. **One variant in the accessibility tree.** **And** only the active variant is exposed: the inactive page variant is `display: none` (Tailwind `hidden`/`lg:hidden`, as `AppShell` does for its nav), so it is neither read by a screen reader nor focusable; each visible variant is one `role="region"` with a localized name. No action appears twice in the tree at any width.
3. **One primary action, by a pure state table, first match wins.** **And** a pure function in `packages/domain` (`resolveEventActions`, 100% unit tested, no clock inside) picks the primary action and the icons:

   | # | Condition | Primary | Icons |
   |---|---|---|---|
   | 1 | registration open | **not in this story (Story 12.5a)** | - |
   | 2 | live, or starts within 24 hours, and the event has a real place | Directions | favorite, add to calendar, share |
   | 3 | online event live | **deferred** (no classified online link exists; owner, 2026-12-04) | - |
   | 4 | any other event that has not ended and has a schedule | Add to calendar | favorite, share |
   | 5 | ended | **none** (AC 9) | favorite, share |

   An event with no schedule and no place has no primary and shows favorite and share. A "real place" is the event's own location, else the first schedule location, that is not unfilled (`isUnfilledValue` with `LOCATION_NOT_SPECIFIED`) and not online-only (`isOnlineOnlyPlace`), the same tests `EventDetailView` already applies. No kebab is rendered in this story (nothing would be in it: the header keeps Correct data and Report).
4. **Time state is computed in the event's own zone, from event-stage rows only, and stays fresh.** **And** `ENDED | LIVE | STARTS_SOON | UPCOMING` comes from one function in `packages/ui` that reuses `combineDateTime` and `isEventEnded` (the same "ended" as the card badge; no second definition) with the schedule's own zone when `resolveScheduleTimezone` trusts it, else the viewer zone (`useViewerTimezoneState`); a date with no time is 00:00 in that zone. `ENDED` means every schedule (of any stage) has ended, unchanged. **Only schedule rows that `classifyEventStages` (`packages/domain`, Story 11.5, called once with all rows of the one event) classifies as stage `event` may make the state `LIVE` or `STARTS_SOON`**; rows classified `registration`, `submission`, `announcement` or `preparation` never trigger either; if the event has no `event` row the result is neither (it is `UPCOMING` unless `ENDED`). Among the `event` rows: `LIVE` means one has started and not ended; `STARTS_SOON` means the earliest upcoming start is at most 24 hours away (exactly 24 h is inside). **This stage filter is TEMPORARY** (owner, 2026-12-04): the stored schedule stage (Story 11.4) is not readable by the web yet and every stored row is still `stage = event`, so the title rule stands in for it; a read-only production count by the owner's local session (aggregates only, rough title matching, estimates that may overlap) found, among 1086 events not yet ended, 39 whose non-main schedule is running while the main schedule starts more than a day later (38 of them titled like registration or tickets) and 13 whose running main schedule is titled like a registration window. The story that lets the web read the stored stage removes the classifier call (record it in Dev Notes and the code comment). The caller passes `now`; the host re-reads it every 60 seconds so a bar does not stay wrong after a start or an end.
5. **Directions** is a plain `<a target="_blank" rel="noopener noreferrer">` to the map search built from the same place and keywords as `LocationLine` (`buildLocationSearchQuery`), through one pure URL builder shared with `LocationLink` (no second copy of the Google Maps URL); a muted trust line names the destination ("Opens Google Maps", EN and ID) and the link text says it opens in a new tab. This is first-party navigation (FR132: map links are not outbound organizer links) and is **not** a `/go/` link.
6. **Add to calendar** opens the existing add-to-calendar dialog and keeps the whole existing flow unchanged: the batched `setCalendarAdditions` set, the `.ics` download of every schedule toggled on, the optimistic flip with rollback, the sign-in redirect for a visitor with no session, the live-region announcements. The dialog is controlled from the page (not from inside the carousel slide) and focus returns to the control that opened it.
7. **Favorite and the header move (D10).** **And** the heart leaves the title row of `EventDetailView` and the "Add to calendar" item leaves its "More actions" menu; both live in the bar, side card and footer. The per-schedule calendar toggle buttons stay where they are (they are per schedule, not header). The favorite keeps its behaviour: optimistic flip and rollback, the count next to the heart, the sign-in redirect, the analytics events `event_favorited` and `event_unfavorited`, and the accessible name that changes with the state ("Add to Favorites" / "Remove from Favorites", with the count appended as today) and **no** `aria-pressed` (project rule 3: exactly one state signal). The menu keeps Correct data and Report with its existing keyboard behaviour.
8. **Share (new).** **And** a Share icon uses the native share sheet when the browser has one (`navigator.share`, feature-detected) and otherwise copies the link and announces it ("Link copied", in a live region; EN and ID). The payload is only the event's title and its own first-party page URL (`origin + /{locale}/events/{slug}`): never a registration option, a phone number, a destination link or the description. A cancelled native share (the user dismisses the sheet) is not an error and announces nothing; a failure announces "Could not share this event". Analytics: `event_shared` with `{ eventId, method: 'native' | 'copy' }` only.
9. **Ended events (owner deviation from row 5 of the handoff table, 2026-12-04).** **And** an ended event shows a slim bar or card with the favorite and share icons and no primary action, so the header move does not remove those controls from past events. Nothing else is shown (no status text, no "ended" banner).
10. **The bar never covers content.** **And** the bar's height is reserved (`EXPERIENCE.md` A-6; it applies to ended events too, which still show the slim bar): below `md` the slot of Story 12.5b reserves it in place of the tab bar's height, from `md` to `lg` it sits at the bottom edge beside the left rail; the last content row is reachable at 320, 390, 768 and 1023 px (a test per width); the bar clears the home-indicator safe area. While the bar is in the slot no link or button of the tab bar is in the tab order or the accessibility tree (12.5b proves it; this story's tests re-check it on the event page). In the modal the footer is `sticky bottom-0` inside the dialog's own scroll box, on an **opaque** fill (A-3: no translucent or blurred fill carries text), with a top border, and the dialog's focus trap, Escape and focus return are unchanged.
11. **Loading is non-blocking and without layout shift.** **And** before the first client render (no `now` yet, so server and client cannot disagree) and while the viewer zone is not settled, each variant shows a fixed-size skeleton: `role="status"`, `aria-busy="true"`, a localized `aria-label` (the "Non-Blocking (Initial Load)" rule); it is replaced by the real panel of the same height. There is no spinner and no blocking overlay.
12. **Analytics (readiness G1-10).** **And** every variant carries the class `ph-no-capture` (PostHog autocapture records element text and `href`); `event_shared` is the one new event (AC 8) and `event_directions_opened` with `{ eventId }` is the other; no event carries a URL, a host, a place name or a destination.
13. **Accessibility** (`EXPERIENCE.md` A-1 to A-8, project rule "Accessibility (WCAG 2.2 AA)"). **And** every icon control is an `IconButton` (or a control with the same typed guarantee) with a spoken EN and ID name, the icon `aria-hidden`; targets are at least 44 px; the visible focus ring is kept; nothing interactive sits inside another control (axe `nested-interactive` reports zero); colours come from semantic tokens and every new pair is in `token-contrast.test.ts` (A-1, A-2: no `text-slate-400`, no opacity-faded text, no white on `bg-emerald-600`); the trust line is `text-muted-foreground` at full opacity. **Test cases** (a ratchet case per control, A-7): axe, keyboard and screen-reader cases in `packages/ui/src/a11y/` for each variant, the browser axe run `apps/web/e2e/a11y.spec.ts` for the event detail as page and as modal on desktop and phone in light and dark, with `a11y-baseline.json` left empty. No claim of "WCAG compliant" is made anywhere.
14. **i18n.** **And** every new string exists in `en` and `id` under `EventDetailsPage` (keys listed in Dev Notes); existing keys are reused where the text is the same; no hard-coded text.
15. **Nothing of Story 12.5a, nothing server side.** **And** no `.graphql` document, no query hook for registration options, no `/go/` link, no `ALLOWED_READERS` entry, no change to `queries.graphql` (the dead `ticketUrl`/`registrationUrl` selection is 12.5a), no API change and no migration; no file this story adds or changes mentions `registrationOptions`, `RegistrationOptions` or `RegistrationOptionDescriptor` (the exclusion ratchet scans `apps/web/src`, `packages/ui/src` and `packages/analytics/src`, with its allow-list unchanged); `pnpm --filter web run check:graphql-skew` passes with no added exception.
16. **Records.** **And** the markers this story ships are updated (PRD FR131 action-bar sentence, spine AD-33 amendment; what stays planned is said plainly), and the owner deviations (rows 1, 3, 5 and the button-text map) stay recorded in `epics.md` and the spine (done at creation).

**Behaviour the ACs imply and the dev agent owns** (the system must work end to end, not only satisfy the lines above):
- The page renders the same `EventDetailWrapper` for the page and the `@modal` routes (`isModal`): the placement is chosen by that prop, never by a second wrapper.
- The panel is rendered **outside** the carousel. `EventDetailView` sits inside `Carousel` (`overflow-hidden` wrapper plus Embla's `translate3d` container): a `fixed` child would be positioned against the transformed container and a `sticky` child would stick to a box that never scrolls. Both the bar and the side card therefore live in the wrapper, beside the carousel, not in `EventDetailView`.
- With the heart and the menu item gone from the view, nothing in `packages/ui` may keep dead props: `isFavorited`, `favoriteCount` and `onFavoriteToggle` leave `EventDetailViewProps`, and their callers and tests move with them.
- Existing specs that select the heart or the menu item by name keep working in the browser (the names are unchanged and only one variant is visible); the unit tests that mount both page variants must scope by region.

## Owner answers at creation (2026-12-04)

Put to the owner's local session as the Gate 2 questions of the create step. S1, S3 and S4 were chosen by the owner in a popup of the local session; S2 was answered by the local session under the owner's delegation. None was typed in the orchestrating session and none approves the Pre-Coding Gate (request `79a92aa2-695f-466d-8669-8aa18549c1cd`, relayed into `decisions/p-12-5.md`, section "Amendments of 2026-12-04").

| Question | Answer |
|---|---|
| S1 Gate 2 split | **Two stories.** Story 12.5 = pure resolver, `EventActionPanel`, Share, the page, side card and modal footer, the header move, `ph-no-capture`, a11y, with zero registration options. New lettered Story 12.5a = `Query.registrationOptions`, the Register button, the `/go/` links with the host, the low-confidence mark, the dead-field cleanup and the `ALLOWED_READERS` entries. Only 12.5a waits for Story 12.1b. `epics.md` (12.1b text, 12.5, new 12.5a, 12.6 dependency, Epic 12 order) and `sprint-status.yaml` (12.5a `backlog`) are updated; **this batch builds Story 12.5 only.** |
| S2 fetch states | Belong to 12.5a: a client query after hydration, never in the cached read; a skeleton per `frontend-ui.md` (`role="status"`, `aria-busy`, localized label); an error is treated as no options; tests for pending, error and empty. |
| S3 primary rule | Register stays when registration has closed (the web cannot know); Join online is deferred; the button text is a local map per event type with the fallback "Register", not the extraction's label as D8 reads; other options go to the bar's kebab until Story 12.6. The deterministic rank is `packages/domain` and is built in 12.5a. **Recorded** in `epics.md` (12.5 and 12.5a) and the spine (AD-33 amendment). |
| S4 ended events | An ended event keeps a slim bar or card with favorite and share and no primary action (deviation from row 5). The reserved height still applies (A-6). The header kebab keeps Correct data and Report; a bar kebab exists only with two or more options (12.5a). **Recorded** in `epics.md` and the spine. |
| G1 Pre-Coding Gate, overall | **Approve with a change** (chosen by the owner in a popup of the owner's local session, 2026-12-04, relayed). Points 2 to 8 accepted as recommended; point 1 replaced by G2; **AC 4 corrected** (stage `event` rows only, temporary; reason: the production count in AC 4). Recorded in the story, not started. |
| G2 Gate point 1 (D11) | **Replace the tab bar**, D11 followed literally (same popup). The bottom-bar slot in `AppShell` is built **first** by the new lettered **Story 12.5b**; Story 12.5 depends on it and is delayed; 12.5b has its own plan and gate (this answer is not its approval). Its plan must answer how the global navigation stays reachable on a phone on the event page and that no link stays focusable behind the bar (WCAG 2.4.11). The stack-above-the-tab-bar design (`bottom-14`, about 120 px of chrome) is removed from this plan. |

## Tasks / Subtasks

- [ ] **Task 1: The pure resolver in `packages/domain` (AC: 3, 4, 5, 9)**
  - [ ] 1.1 `packages/domain/src/events/resolve-event-actions.ts` + `.test.ts`, exported from `events/index.ts`: `resolveEventActions({ timeState, hasPlace, canAddToCalendar })` and `pickDirectionsPlace({ location, locationKeywords, schedules })` (Dev Notes, "The domain rules"). 100% lines, statements, functions and branches; regenerate `docs/badges/domain-coverage.json` with `pnpm coverage:badge` if coverage moves; `src/public-api.test.ts` if it lists exports.
  - [ ] 1.2 `packages/domain/src/geolocation/build-location-map-url.ts` + `.test.ts` (exported from `geolocation/index.ts`): the one Google Maps search URL builder, taken from `LocationLink` unchanged in output.
- [ ] **Task 2: Time state and the panel in `packages/ui` (AC: 1 to 5, 9, 11, 13)**
  - [ ] 2.1 `packages/ui/src/features/events/event-action-time-state.ts` + test: `getEventActionTimeState(schedules, now, viewerTimezone)` (Dev Notes). Matrix across zones UTC-11 to UTC+14, both the schedule zone and the viewer zone, fixed `now`, both sides of the 24 h boundary, a date-only schedule, several schedules, none, **and the stage filter**: a running registration or ticket row never makes `LIVE`, a registration row starting within 24 h never makes `STARTS_SOON`, an event with no `event` row is `UPCOMING` unless every schedule ended; a code comment and a Dev Notes line mark the filter TEMPORARY until Story 11.4's stored stage is readable.
  - [ ] 2.2 `EventActionPanel.tsx`, `EventActionPanel.types.ts`, `EventActionPanel.test.tsx`, export from `index.ts`: one presentation-only component, `variant: 'bar' | 'aside' | 'footer'`, plus its skeleton. No fetching, no `next-intl`, labels as props.
  - [ ] 2.3 `LocationLink.tsx` takes its href from the shared builder of 1.2 (output byte-identical; its tests unchanged).
- [ ] **Task 3: Move the header controls out of `EventDetailView` (AC: 6, 7)**
  - [ ] 3.1 Remove the heart and its three props; remove the "Add to calendar" menu item; add the controlled calendar-dialog props (Dev Notes, "Add to calendar"); keep the per-schedule toggles, the dialog and the menu's keyboard pattern. Update `EventDetailView.types.ts`, `EventDetailView.test.tsx`, and every caller found by grep.
- [ ] **Task 4: Wire it in `apps/web` (AC: 1, 2, 5 to 8, 10 to 12, 14)**
  - [ ] 4.0 **Precondition (do not start before it):** Story 12.5b is `done` and merged; read its story file for the slot API, how it reserves height and releases on unmount, and how the global navigation stays reachable. If any of that differs from this plan, stop and ask.
  - [ ] 4.1 `EventDetailWrapper.tsx`: compute `now` (client, 60 s), the time state and the resolver output once; put the `bar` into the app-shell slot of Story 12.5b (page route, below `lg`), render `aside` beside the carousel on the page route and `footer` after the moderator panel on the modal route; own the calendar-dialog state, the share handler and the directions analytics. The wrapper does not reserve the bar's height itself below `md` (the slot does); it reserves nothing at `lg` and up.
  - [ ] 4.2 `apps/web/src/features/events/share-event.ts` + test: the share payload builder and the `share | copy` decision (pure; browser objects injected).
  - [ ] 4.3 `mapper.ts` (`useEventActionPanelLabels`), `apps/web/locales/en.json` and `id.json` (keys in Dev Notes); the locale parity test.
- [ ] **Task 5: Tests (AC: all)**, written with each task, not at the end: Testing Requirements below, including the three `packages/ui/src/a11y/` suites, `apps/web/src/a11y/wcag-automated.test.tsx`, `token-contrast.test.ts` pairs and the e2e specs.
- [ ] **Task 6: Records (AC: 16)**
  - [ ] 6.1 PRD FR131 action-bar sentence and spine AD-33 amendment: say what is built (bar, side card, footer, rows 2 and 4, ended variant, Share, the header move) and what stays planned (Register, the options kebab, the sheet, WhatsApp and phone, prices); add the "built" note to `_bmad-output/project-rules/frontend-ui.md` (one rule: the action panel is rendered outside the carousel, three variants, one visible; `ph-no-capture`).
  - [ ] 6.2 Do **not** edit `design-artifacts/` (its markers belong to the next `bmad-ux` run); list in the Dev Agent Record which "PLANNED" lines of `EXPERIENCE.md` and `DESIGN.md` the story makes true.
  - [ ] 6.3 Architecture docs (CLAUDE.md section 4): no service, queue, Lambda, scraper, database, host or library is added, so `architecture-diagram.md` and `high-level-overview.md` do not change; record that check.
- [ ] **Task 7: Verification (AC: all)**: run V1 to V8 of the Verification Plan and record the output in the Dev Agent Record.

## Dev Notes

### Architecture & UX Gate Findings

Gate 1 and Gate 3 were run epic-wide on 2026-12-01 (`epic-readiness/epic-12-readiness.md`, `swept: true`) and are cited, not re-run. Findings that apply here: **G1-1** (12.5 is web only; no split needed as long as 12.3 and 12.4 part A are deployed; they are: the API and `/go/` are deployed), **G1-10** (autocapture records text and `href`: `ph-no-capture` on every variant), **AC corrections for 12.5** (`ph-no-capture`; the dead-field cleanup is now 12.5a). Nothing of Epic 12's data work is read here.

**Gate 2 (UI complexity and reusability): ran 2026-12-04 (Freya persona subagent, read-only, with the UX excerpts and the current code facts pasted in). Result: SPLIT.** The story rebuilds the layout of the 1205-line `EventDetailView`, adds a component, a new control (Share) and a data read, with two risk profiles (cheap pure logic against a risky page integration). The gate proposed three stories (resolver and panel unmounted; page integration; options and Register). **The owner chose two stories** (S1): this story (resolver, panel, Share, page integration, rows with no option) and 12.5a (the read and Register). The gate's third piece was merged back because a panel that nothing mounts is dead code with no exit criterion. The split was not done by the create agent: it was asked and answered (above). Reusable pieces: `resolveEventActions` and `pickDirectionsPlace` to `packages/domain`; `EventActionPanel` and the time-state function to `packages/ui/src/features/events/`; the share payload builder stays in `apps/web` (it needs `window.location` and the locale route); a generic `StickyFooterBar` primitive was proposed and **not** built (one consumer; `summary-bar.tsx` is not migrated; do not copy its classes, it ignores the rail).

**Lightweight guard (what the sweep did not anticipate):** (1) the browser Share and Clipboard APIs are new capabilities, not an external service, a data entity or an infrastructure dependency: nothing to set up, no `SETUP_WALKTHROUGH.md` step; (2) the sticky and fixed placement collides with the carousel's transform (see AC implications): solved inside this story (the side card lives in the wrapper beside the carousel; the bar lives in the app-shell slot), no new story; (3) `isEventEnded` and `combineDateTime` live in `packages/ui`, not `packages/domain`, so the pure resolver cannot compute time itself: it takes a precomputed `timeState`; (4) **a foundational dependency the sweep did not name: the global app shell has no slot for a page's bottom bar** (Gate 3 type finding, "global app shell"). It was not absorbed into this story: the owner's gate answer (G2) made it **Story 12.5b**, added to `epics.md` and `sprint-status.yaml` as `backlog`, and Story 12.5 depends on it. (5) The title rule (`classifyEventStages`) is used as a temporary stand-in for the unreadable stored stage (AC 4).

### Current code state, what changes, and what must be preserved

Read in full before writing this section (UPDATE files):

- **`packages/ui/src/features/events/EventDetailView.tsx` (1205 lines, presentation only).** Today: a `lg:grid-cols-5` grid, media left (3), details right (2). The details column starts with a row holding `SubscribedAccountCard` and the hand-rolled "More actions" kebab (menu items built in `menuActions`: Correct data, Report, Add to calendar), then a `<header>` with the `<h1>` and the **heart** (`onFavoriteToggle`, `favoriteCount`; the name changes with the state, no `aria-pressed`). Each schedule has a per-schedule calendar toggle button (`aria-pressed`, flips only its own schedule against the full selection). `AddToCalendarDialog` is a private component with a hand-rolled focus trap, opened by `isDialogOpen` state set from the menu item (`handleTriggerClick`: for a visitor with no session it calls `onAddToCalendar([])`, which the wrapper turns into a sign-in redirect). Its `triggerEl` for focus return is `triggerRef.current || menuTriggerRef.current`; `triggerRef` is never attached, so today focus returns to the kebab. **Changes here:** heart, its three props and the menu item go; the dialog becomes controllable from outside. **Preserve:** the menu's WAI-ARIA keyboard pattern (focus to first item, arrows, Home, End, Escape, Tab wrap), the per-schedule toggles, the batched dialog confirm, the `/go/` link list of part B (do not touch), the `Phone`/private-contact block, every `OVERLAY_MODAL_Z` use.
- **`apps/web/src/features/events/EventDetailWrapper.tsx` (1100 lines, `"use client"`).** Owns the event query, the favorite mutation (optimistic, patches `getEventBySlug`, `events` and `favoriteEvents` caches), the batched `setCalendarAdditions`, `.ics` download through `window.location.assign('/api/calendar/ics?...')`, subscribe toggles, the navigation header (prev/next/close inside the carousel region), the live region (`liveMessage`), `isModal`. It renders `<Carousel><div class="space-y-4"> live region, cap dialog, navigationHeader, CarouselContent...` and, for the page route, `PageContainer fullWidth={false} className="max-w-full lg:max-w-5xl mx-auto"` inside a bordered card. The modal branch returns a fragment (`detailViewContent`, `moderatorSourcePostsPanel`, the two dialogs) that is the direct content of the Radix `DialogContent` (`max-w-5xl max-h-[85vh] overflow-y-auto overflow-x-hidden p-6`). **Changes here:** the panel host, the dialog state, share, time state. **Preserve:** every mutation and cache patch, `handleAddToCalendar` and its `.ics` rule, the hidden-after-report and not-found views, the live region, the prefetch of previous and next, the swipe-commit logic.
- **`apps/web/src/features/events/mapper.ts`:** `useEventDetailViewLabels` maps `EventDetailsPage` keys one to one onto `EventDetailViewLabels`, and `mapper.test.ts` has a parity ratchet (a locale key must equal the label property name). Adding the panel's labels follows the same rule (own hook, own type).
- **`packages/ui/src/core/LocationLink.tsx`:** builds the Google Maps URL inline (`https://www.google.com/maps/search/?api=1&query=...`); the shared builder replaces that line.
- **`apps/web/locales/en.json`, `id.json`:** flat `EventDetailsPage` namespace; `locales.test.ts` enforces EN and ID parity.
- **`apps/web/src/app/[locale]/@modal/layout.tsx`:** `DialogContent` is the scroll box of the modal; it is **not** edited (the footer is its last child).
- **Not touched:** `get-event-by-slug-cached.ts`, both route `page.tsx` files, `queries.graphql`, `apps/web/src/app/go`, `apps/web/src/features/go`, `apps/infrastructure`, `apps/backend` (except nothing: the ratchet allow-list is unchanged), `AppShell`.

### The domain rules (`packages/domain/src/events/resolve-event-actions.ts`)

Pure: no React, no DB, no `Date.now()`, no `Intl` of its own (time is precomputed by the caller). Event-specific, so it lives in `events/`.

```ts
export type EventActionTimeState = 'ENDED' | 'LIVE' | 'STARTS_SOON' | 'UPCOMING';
export type EventPrimaryAction = 'DIRECTIONS' | 'ADD_TO_CALENDAR';
export type EventIconAction = 'FAVORITE' | 'CALENDAR' | 'SHARE';
export interface ResolvedEventActions { primary: EventPrimaryAction | null; icons: EventIconAction[] }
resolveEventActions(input: { timeState: EventActionTimeState; hasPlace: boolean; canAddToCalendar: boolean }): ResolvedEventActions
pickDirectionsPlace(input: { location?: string | null; locationKeywords?: readonly string[] | null; schedules: ReadonlyArray<{ location?: string | null; locationKeywords?: readonly string[] | null }> }): { name: string; keywords: readonly string[] | null } | null
```

- **`resolveEventActions`** (first match wins, in this order): `ENDED` gives `{ primary: null, icons: ['FAVORITE','SHARE'] }`; `LIVE` or `STARTS_SOON` with `hasPlace` gives `DIRECTIONS` and `['FAVORITE','CALENDAR','SHARE']` (the `CALENDAR` icon is dropped when `canAddToCalendar` is false); otherwise, with `canAddToCalendar`, `ADD_TO_CALENDAR` and `['FAVORITE','SHARE']`; otherwise `primary: null` and `['FAVORITE','SHARE']`. `canAddToCalendar` is "the event has at least one schedule and the page has an add-to-calendar handler". There is a documented extension point for row 1 (Register) and row 3 (Join online) in a comment only: no placeholder code, no unused union member (12.5a adds `REGISTER` with its own tests; this keeps 100% coverage honest).
- **`pickDirectionsPlace`:** the event's own `location` when it is not unfilled (`isUnfilledValue(location, [LOCATION_NOT_SPECIFIED])`) and not online-only (`isOnlineOnlyPlace(name, keywords)`); else the first schedule whose own location passes the same two tests (its own keywords, else the event's); else `null`. `hasPlace` is `pickDirectionsPlace(...) !== null`. Reuse `isUnfilledValue`, `isOnlineOnlyPlace` and `LOCATION_NOT_SPECIFIED` from `@festgrid/domain/events`; do not write a second test for either.
- **Tests (each its own case):** every row and its precedence (a live event with a place beats Add to calendar; an ended event with a place gets no Directions; a live event with no place falls to Add to calendar; no schedule and no place has no primary), the icon sets, the `canAddToCalendar` false variants, `pickDirectionsPlace` for the event's own place, a schedule fallback, an unfilled placeholder, an online-only place ("Zoom"), an empty string, keywords passed through, all `null`. Fictitious names only.

`build-location-map-url.ts`: `buildLocationMapUrl(query: string): string` returns `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`, trimming nothing else; `LocationLink` keeps its own "searchQuery or name" fallback and calls it.

### The time state (`packages/ui/src/features/events/event-action-time-state.ts`)

```ts
getEventActionTimeState(
  schedules: ReadonlyArray<{ title?: string | null; eventStartDate: string; eventStartTime?: string | null; eventEndDate?: string | null; eventEndTime?: string | null; timezone?: string | null; timezoneStatus?: string | null }>,
  now: Date,
  viewerTimezone: string | undefined
): EventActionTimeState
```

- Per schedule: `tz = resolveScheduleTimezone(schedule) ?? viewerTimezone`; `start = combineDateTime(eventStartDate, eventStartTime, tz)`; `ended = isEventEnded(now, tz, eventStartDate, eventStartTime, eventEndDate, eventEndTime)`.
- **Stage filter (AC 4, TEMPORARY):** call `classifyEventStages(schedules.map((s) => ({ title: s.title ?? null, startDate: s.eventStartDate, endDate: s.eventEndDate ?? null })))` **once** with all rows of the event (the function needs the whole event: a lone ticket-sale row becomes `event` only when no other row is), import it from `@festgrid/domain/events` (do not copy the regexes), and let only rows whose stage is `'event'` take part in the `LIVE` and `STARTS_SOON` decisions. `ENDED` looks at every row. A row with a null title is `event` (the rule's own default). Mark the call with a code comment ("temporary until the web reads the stored stage, Story 11.4; remove with it") and keep the filter in one small named step so removing it is one edit.
- No schedule gives `UPCOMING`. All schedules ended gives `ENDED`. Any `event` row with `start <= now` and not ended gives `LIVE`. Else the smallest `start - now` over `event` rows that have not started: at most `24 * 3600 * 1000` ms gives `STARTS_SOON`, more gives `UPCOMING`. No `event` row gives `UPCOMING` (unless `ENDED`).
- It never builds a date with `new Date(<date string>)` or a zoneless template: `schedule-time-construction.ratchet.test.ts` (project rule, "Schedule wall-clock to instant") must stay green; add the new file to its reasoned reading, not its allow-list.
- The "ended" meaning is the card badge's (`isEventEnded`), so a card that says Ended and a bar with no primary agree. The known residual of Story 11.22 (viewer zone against the schedule's zone for a few hours) is **inherited** and not widened here.
- Tests: fixed `now`; schedule zones Asia/Jakarta (UTC+7), America/New_York, Pacific/Kiritimati (UTC+14) and Pacific/Pago_Pago (UTC-11) with `RESOLVED`, and a `NEEDS_CLARIFICATION` zone judged in the viewer zone; both sides of the 24 h boundary (24 h exactly inside, 24 h + 1 ms outside), `start == now` live, `end == now` with an end time, a date-only schedule today, two schedules (one ended, one upcoming), none; **stage filter, each its own case** (fictitious titles in the project's own two languages): a running "Registration"/"Pendaftaran" row beside a main row that starts in 3 days is `UPCOMING`, not `LIVE`; a registration row that starts in 2 hours with the main row in 3 days is `UPCOMING`, not `STARTS_SOON`; a running `event` row is `LIVE` whatever the other rows are; a lone ticket-sale row with one date is the event day (the classifier's fix 1) and can be `LIVE`; a row with a null title counts as `event`; an event whose rows are all registration with a registration-process word is `UPCOMING`; every schedule ended is `ENDED` even if the ended rows are registration rows; `pnpm --filter @festgrid/ui test:tz` still passes.

### The panel (`packages/ui/src/features/events/EventActionPanel.tsx`)

Presentation only, props only, no `next-intl`, no fetching, no router. `EventActionPanel.types.ts` follows the `EventCard.types.ts` convention.

- **Props (shape, names may be refined):** `variant: 'bar' | 'aside' | 'footer'`; `actions: ResolvedEventActions` (from the domain); `directionsHref?: string | null`; `favorite?: { isFavorited: boolean; count?: number; onToggle: () => void }`; `onAddToCalendar?: () => void` and a `calendarTriggerRef` so focus returns to the right button; `onShare: () => void`; `onDirectionsOpen?: () => void` (analytics); `labels: EventActionPanelLabels`; `className?`.
- **Markup:** one `role="region"` named by `labels.regionLabel`; the primary is a native `<a>` (Directions) or `<button>` (Add to calendar), at least 44 px high, full width in the bar and the footer, the icons `IconButton`s (`core/ui/icon-button.tsx`, 44 px built in) after it; the aside is the same list stacked in a card. The favorite icon is an `IconButton` whose **name changes with the state** and has **no** `aria-pressed` (it must keep the names "Add to Favorites"/"Remove from Favorites" that the end-to-end specs select by); if `IconButton` cannot carry the visible count, build the control from the same `Button` base with the same name rule and say so in a code comment (do not render a count outside the control that a screen reader reads twice).
- **Classes:** `ph-no-capture` on the root of every variant; `z-overlay-sticky` as the token on all three; `bg-background` (opaque), `border-t` for bar and footer, `border` and `rounded-xl` for the aside; text `text-foreground`/`text-muted-foreground`; the trust line `text-xs text-muted-foreground`. No raw `z-40`, `z-45`, `z-50`, no `slate-400`, no opacity on text, no hard-coded colours (the prototype's classes are never copied, A-8).
- **Positions:** `bar`: rendered **inside the app-shell slot of Story 12.5b**, which owns where it sits (bottom edge, rail offset from `md`, replacing the tab bar below `md`, the `z-overlay-sticky` tier and the reserved height); the panel's own root is in-flow with a fixed height (a `h-16` row) plus the home-indicator inset (`pb-[env(safe-area-inset-bottom)]`) and `lg:hidden`; **do not** write `fixed`, `bottom-14` or any offset for the bar here (that would fight the slot). If 12.5b's slot already applies the inset, drop it from the panel. `aside`: `hidden lg:block sticky top-6 self-start`; `footer`: `sticky bottom-0 -mx-6 -mb-6 mt-6 px-6 py-3` (matches the dialog's `p-6`). The stack-above-the-tab-bar design of the first draft was **removed** by the gate answer G2.
- **Skeleton:** `EventActionPanelSkeleton` with the same height per variant, `role="status"`, `aria-busy="true"`, `aria-label` from `labels.loadingLabel`, no text.
- **Reusable?** The panel is a domain feature component, so it lives in `packages/ui/src/features/events/` (not `core/`), as the project rule says; Story 12.5a extends it (a Register primary and a kebab) instead of forking it.

### Add to calendar (the dialog is controlled from outside)

The dialog is inside `EventDetailView`, which is inside the carousel; the panel is outside. Recommended and minimal: `EventDetailView` gets one optional prop `addToCalendarDialog?: { open: boolean; onOpenChange: (open: boolean) => void; triggerRef?: React.RefObject<HTMLElement | null> }`; when it is absent the view keeps its own state (other callers and tests keep working); when it is present the view renders `AddToCalendarDialog` from it. The wrapper owns `open`, sets it from the panel's calendar control (a visitor with no session goes to `/login` first, as `handleTriggerClick` does) and passes the panel's button ref so `triggerEl` is the control that opened it. Extracting the dialog into its own file is an acceptable alternative only if `formatScheduleDate` is also extracted as a pure function with the same tests; do not duplicate it. Whichever is chosen: focus trap, Escape and outside click, the `OVERLAY_MODAL_Z` tier and the batched confirm are unchanged, and the `AddToCalendarDialog` stays above the bar (modal tier 50 over sticky 45).

### The wrapper host (`EventDetailWrapper.tsx`)

- **State categories (project rule).** Server State: nothing new (no query). URL State: none. Client Global State: none (no zustand). Local component state: `now` (client only, `useState(null)` set in an effect and refreshed every 60 s with a cleanup), `isCalendarDialogOpen`, and the announcement text (the existing `liveMessage`).
- **Loader category:** **Non-Blocking** (skeleton) until `now` is set and the viewer zone is `settled` (`useViewerTimezoneState`); never a blocking overlay. The viewer zone is never rendered as text (it differs between server and client).
- **Placement:** the page route renders `[ <PageContainer> grid: carousel column | aside ]` and puts the `bar` into the app-shell slot of Story 12.5b (it is rendered through the slot, so it is outside the carousel by construction); the modal route renders `footer` last, after `moderatorSourcePostsPanel`. The slot reserves the bar's height (12.5b), so the wrapper adds no bottom padding of its own below `lg`; verify the last content row at 320, 390, 768 and 1023 px. The slot is released on unmount and on route change (Story 12.5b); a test mounts, unmounts and checks that the tab bar is back.
- **Side-card layout (decision to confirm at the gate, point 4):** the card is a second grid column beside the carousel (`lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-6`), outside the carousel. At `lg` the page's current `lg:max-w-5xl` leaves the media and details columns of `EventDetailView` too narrow once the card takes 18rem, so the plan is: the page container widens to `lg:max-w-6xl`, and `EventDetailView`'s inner `lg:grid-cols-5` moves to `xl:` **only** on the page route (through a prop, default unchanged), so between 1024 and 1279 px media and details stack as on a tablet. `responsive-overflow.spec.ts` must pass at 1024, 1280 and 1440 px, and the modal (which has no card) keeps today's grid.
- **Handlers:** `onShare` builds the payload with `share-event.ts`, calls `navigator.share` when present (an `AbortError` is silent), else `navigator.clipboard.writeText` with the same URL, announcing `shareCopiedAnnouncement` in the live region and capturing `event_shared`; any other failure announces `shareErrorAnnouncement`. `onDirectionsOpen` captures `event_directions_opened`. Favorite and calendar reuse `toggleFavorite` and `handleAddToCalendar` as they are.
- **Event name in analytics:** the existing favorite events keep their payload (`eventId`, `eventName`); the two new events carry `eventId` only.

### Share (`apps/web/src/features/events/share-event.ts`)

```ts
buildEventSharePayload({ origin, locale, slug, title }): { title: string; url: string }   // url = `${origin}/${locale}/events/${slug}`
```

Pure, tested with fictitious values: the URL has no query string and no hash; a `slug` with a character that needs encoding is `encodeURIComponent`-ed; `title` is the event name only. The file name contains "share", so it is in the exclusion ratchet's banned-concern paths: it must not mention registration options (it never needs to). Never pass the description, a destination or a phone to `navigator.share` (AD-55 rule 4, readiness G1-10). Clipboard needs a secure context: when `navigator.clipboard` is missing, announce the error text, never a silent success.

### Locale keys (EN and ID, `EventDetailsPage`, flat as the project does)

New: `actionRegionLabel` ("Event actions" / "Aksi acara"), `actionBarLoadingLabel` ("Loading event actions" / "Memuat aksi acara"), `directionsButtonLabel` ("Directions" / "Petunjuk arah"), `directionsTrustLine` ("Opens Google Maps" / "Membuka Google Maps"), `shareButtonLabel` ("Share event" / "Bagikan acara"), `shareCopiedAnnouncement` ("Link copied" / "Tautan disalin"), `shareErrorAnnouncement` ("Could not share this event" / "Tidak dapat membagikan acara ini"). **Reused unchanged:** `favoriteButtonLabel`, `removeFavoriteButtonLabel`, `addToCalendarButtonLabel`, `linkOpensNewTabLabel`, `moreActionsButtonLabel`, `correctDataMenuItemLabel`, `reportMenuItemLabel`. The ID wording above is the plan's proposal: keep the existing register of the file (check the neighbouring keys) and flag any doubt in the pull request. The panel's label type is its own interface, and its keys equal its property names (the parity ratchet in `mapper.test.ts`).

### Analytics (AD-5)

Exact events and payloads (no URL, host, place name, number or destination in any):
- `event_shared` `{ eventId: string, method: 'native' | 'copy' }` (new)
- `event_directions_opened` `{ eventId: string }` (new)
- Unchanged and still emitted from the same handlers: `event_favorited`, `event_unfavorited` (`eventId`, `eventName`), `event_added_to_calendar`, `event_removed_from_calendar` (`eventId`, `scheduleId`), `calendar_ics_downloaded` (`eventId`, `scheduleIds`).
`ph-no-capture` is on every variant, so PostHog autocapture records neither the text nor the `href` of the bar.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding:** no mismatch; no database change, no GraphQL change, no migration. This story reads only fields the event query already selects (`schedules` dates, times, zones, locations, keywords, `location`, `locationKeywords`, `slug`, `isFavorited`, `favoriteCount`).
- **Contracts that must line up:** `ScheduleDetail` (UI props) carries `eventStartDate`, `eventStartTime`, `eventEndDate`, `eventEndTime`, `timezone`, `timezoneStatus`, `location`, `locationKeywords` already, so the time-state input is a structural subset (no new field, no mapper change). `timezoneStatus` is `'RESOLVED' | 'NEEDS_CLARIFICATION' | null` in the UI and the domain helper takes `string | null`: assignable.
- **Required TypeScript changes:** the domain module and its export; the UI time-state function, panel and types and their export; `EventDetailViewProps` loses `isFavorited`, `favoriteCount`, `onFavoriteToggle` and gains `addToCalendarDialog?`; `EventDetailViewLabels` is **not** changed (the heart and menu labels it already carries stay in use by the panel's mapper or become unused: remove an unused label only with its locale key and parity test in the same change, or keep it; do not leave a key with no reader and no test).
- **Backward compatibility and rollout:** web only, one deploy, no data. Deploy order (G1-1): no schema or document change, so nothing waits on `deploy-infrastructure`; `check:graphql-skew` has nothing to compare beyond the unchanged documents. A stale open tab keeps working (no document changed).
- **Verification checks:** V1 to V5 below; `git diff` shows no `.graphql`, no `generated/`, no migration.

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- **Reusable logic to `packages/domain`** (`resolveEventActions`, `pickDirectionsPlace`, `buildLocationMapUrl`; pure). **Reusable UI to `packages/ui`** (`EventActionPanel`, the skeleton, the time-state function). **Browser and route glue to `apps/web`** (share payload, handlers, analytics, layout). No React in `packages/domain`; no DB or Node-only import there.
- **Package rules:** no new dependency anywhere; no `zod`, `ajv`, state library or Firebase import; Vitest and `msw` as the neighbours (`@festgrid/testing-config`); Playwright stays in `apps/web`.
- **i18n:** AC 14 and the key list above. **Analytics:** above. **Cloud/external service:** none; `SETUP_WALKTHROUGH.md` is not touched.
- **Event query DSL (AD-1/AD-2):** no event collection is retrieved. **Three-queue architecture / adapter pattern (Gate 1 fact):** untouched, no queue message, no AI call.
- **Windows:** source-scan tests use forward-slash paths and never spawn `pnpm` without a shell (the owner works on Windows).

### Previous story intelligence

- **12.4 part B (merged):** the event links render as `<a href="/go/{id}" target="_blank" rel="noopener noreferrer">` from a whitelist mapper; keep that block untouched. Its dev record lists three lessons for this work: a locale key must equal the label property name (parity ratchet in `mapper.test.ts`); `EventDetailWrapper.test.tsx` has old tests that leave trees mounted (a mounted `InstagramEmbed` timer fired after teardown): new tests here **unmount**, and the 60-second interval must clear on unmount; the browser axe run `a11y.spec.ts` needs a seeded event, so say plainly in the Dev Agent Record if it could not be run.
- **12.3:** the read is not cached and not in `Query.events`; its first web reader is 12.5a now. The exclusion ratchet scans `packages/ui/src`, so the panel and the wrapper must avoid the three names (`registrationOptions`, `RegistrationOptions`, `RegistrationOptionDescriptor`), even in comments.
- **12.1a:** the moderator preview's two readers are the only entries of `ALLOWED_READERS`; this story adds none.
- **Open items (stated, not part of this story):** BUG-261204-fxc and BUG-261204-h1g are open. **Story 12.1b is still `backlog`**; it must be done before **Story 12.5a** ships, not before this story (owner, 2026-12-04).
- **Git (last commits):** `d09b788` owner decisions for p-12-5, `7e0f929` merge of PR #311 (12.4 part C), `1cb623e` 12.4 status line; no other work touches these files.

### Project Structure Notes

- New domain files beside `registration-option-descriptor.ts` and `computeLatestScheduleEnd.ts` in `packages/domain/src/events/`; the URL builder beside `build-location-search-query.ts`. New UI files beside `EventDetailView.tsx` in `packages/ui/src/features/events/` (`.types.ts` and `.test.tsx` per file, as `EventCard`). Web files beside `EventDetailWrapper.tsx` in `apps/web/src/features/events/` (already inside the `eslint-a11y-scope.mjs` surfaces, so jsx-a11y runs on them with errors).
- Domain tests use `tsx --test` under c8 (100% gate); UI and web tests use Vitest with Testing Library.
- Variance: none.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 12.5" (narrowed), "Story 12.5a" (new), "Story 12.6", "Story 12.1b", Epic 12 header]
- [Source: `_bmad-output/planning-artifacts/event-registration-cta-handoff-2026-11-20.md` sections 1, 2 (D8, D10, D11), 4 (state table)]
- [Source: `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md` "Planned: Event Registration and Call to Action" (lines 474-498) and "Planned: Epic 11 and Epic 12 surfaces" A-1 to A-10 (lines 558-607); `DESIGN.md` "Planned components" (lines 253-275); prototypes `prototypes/registration-cta/event-detail/*.html` (translated, not copied)]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-12-readiness.md` G1-1, G1-10, "AC corrections"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-33 (lines 2322-2425, with the 2026-12-04 note), AD-55 rule 4 (lines 3990-4000), AD-57]
- [Source: PRD §3.19 FR131 (line 381, the action bar), FR132 (line 384)]
- [Source: `_bmad-output/project-context.md` and `project-rules/frontend-ui.md` (loaders, layering, accessibility rule 1 to 8, state management), `testing.md`, `security.md` (checked: no auth or API route is touched)]
- [Source: `packages/ui/src/features/events/EventDetailView.tsx`, `format-event-date.ts` (`combineDateTime`, `isEventEnded`), `packages/ui/src/core/ui/icon-button.tsx`, `packages/ui/src/core/LocationLink.tsx`, `apps/web/src/features/events/EventDetailWrapper.tsx`, `mapper.ts`, `use-viewer-timezone.ts`, `apps/web/src/features/post-selection/components/summary-bar.tsx` (precedent for the tier, not for the offsets)]
- [Source: batch decisions `_bmad-output/specs/ritual-session-orchestrator/decisions/p-12-5.md` (with "Amendments of 2026-12-04")]

## Global Rules References

- [x] `_bmad-output/project-context.md` (core; "Planned changes in flight: Epic 11 and Epic 12" block applied: extraction, schedules, list query, event card, registration read, `/go/` and geocoding untouched)
- [x] Area rules: `project-rules/frontend-ui.md` (loaders, layering AD-33, accessibility, state management, i18n), `testing.md`; `security.md` read and found not applicable (no auth, user data or API route is touched; the link rules are applied)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] `_bmad-output/planning-artifacts/story-split-gate.md` and the Epic 12 readiness sweep (Gate 2 run, result: split, owner decided)
- [x] Architecture spine: AD-33 (tiers, with the owner note of 2026-12-04), AD-55 rule 4 (exclusion from meta, share, analytics), AD-57 (nothing here changes `/go/`), AD-5 (analytics events listed), AD-6 (i18n keys listed)
- [x] Infrastructure docs: `docs/infrastructure/index.md` read; no shard changes (frontend only, no infra change)
- [x] PRD: §3.19 FR131 (action bar), FR132 (map links are first-party navigation)
- [x] UX: `EXPERIENCE.md` "Planned: Event Registration and Call to Action" and rules A-1 to A-8; `DESIGN.md` "Planned components"

## Implementation Plan (Rule-Compliant)

- **File Change Plan** (the dev agent stages these by name, nothing else)
  - `packages/domain/src/events/resolve-event-actions.ts` (new) + `resolve-event-actions.test.ts` (new); `packages/domain/src/events/index.ts`; `packages/domain/src/geolocation/build-location-map-url.ts` (new) + `.test.ts` (new); `packages/domain/src/geolocation/index.ts`; `src/public-api.test.ts` only if it lists exports; `docs/badges/domain-coverage.json` (regenerate with `pnpm coverage:badge` when coverage moves).
  - `packages/ui/src/features/events/event-action-time-state.ts` (new) + `event-action-time-state.test.ts` (new); `EventActionPanel.tsx`, `EventActionPanel.types.ts`, `EventActionPanel.test.tsx` (new); `EventDetailView.tsx`, `EventDetailView.types.ts`, `EventDetailView.test.tsx`; `index.ts`; `packages/ui/src/core/LocationLink.tsx`.
  - `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-automated-extended.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx` (cases per variant; `EventDetailView` cases lose the heart and the menu item).
  - `apps/web/src/features/events/EventDetailWrapper.tsx`, `EventDetailWrapper.test.tsx`; `share-event.ts` (new) + `share-event.test.ts` (new); `mapper.ts`, `mapper.test.ts`; `apps/web/locales/en.json`, `id.json`; `apps/web/src/a11y/wcag-automated.test.tsx`, `token-contrast.test.ts` (only if a new colour pair appears).
  - e2e: `apps/web/e2e/a11y.spec.ts`, `responsive-overflow.spec.ts`, `event-details.spec.ts`, `favorites.spec.ts`, `add-to-calendar-batch.spec.ts` (the specs that select the heart or the menu's calendar item by name); `a11y-baseline.json` stays empty and is not edited.
  - Docs and records: PRD (FR131 sentence), spine (AD-33 note: "built"), `_bmad-output/project-rules/frontend-ui.md` (one rule), this story file, `_bmad-output/implementation-artifacts/sprint-status.yaml` (status moves only).
  - **Not touched:** any `.graphql` document, `queries.graphql`, `apps/web/src/generated/`, `get-event-by-slug-cached.ts`, the two route `page.tsx` files, `@modal/layout.tsx`, `apps/web/src/app/go`, `apps/web/src/features/go`, `apps/infrastructure`, `apps/backend` (including `registration-options.read.ratchet.test.ts`), `packages/database`, `AppShell` (Story 12.5b), `design-artifacts/`, `SETUP_WALKTHROUGH.md`, `docs/infrastructure/*`.
- **Rule Mapping**
  - Pure state table in the domain, 100% tested, `now` passed in → project-context "Code Organization" and `testing.md` (domain gate; "Time in Tests").
  - Reuse `combineDateTime`/`isEventEnded`, no `new Date(<date>)` → "Schedule wall-clock -> instant" rule and `schedule-time-construction.ratchet.test.ts`.
  - Panel in `packages/ui/src/features/events/`, props only → "UI Components & Scalability".
  - Token `z-overlay-sticky`; no raw 40/45/50 → AD-33 and its ratchet.
  - `ph-no-capture`, no URL or host in events → AD-55 rule 4, readiness G1-10, AD-5.
  - Skeleton, `role="status"`, no blocking overlay → "Loaders" and "Keep Skeletons in Sync".
  - Native elements, `IconButton`, one state signal, 44 px, ring, no nesting → "Accessibility (WCAG 2.2 AA)" rules 1 to 7; A-1 to A-8.
  - Favorite name changes with state and no `aria-pressed` → accessibility rule 3.
  - Existing batched calendar flow untouched → "Add-to-Calendar Writes Are Batched".
  - Event links list untouched; no outbound URL in an `href` here (Directions is a first-party map link) → "Event links render only as `/go/` links" and FR132.
  - No `.graphql`, no read of registration options → AD-55 rule 3, Story 12.3 (never through the cached read), the exclusion ratchet.
  - Server State / URL State / Client State categories stated in Dev Notes; EN and ID keys listed → persistent rules.
  - Nothing merges; no production database, AWS, writer credential, secret or Gemini call; no real caption, name, URL or number in any file; stage named files only; merge `origin/master` before every push; no `--merge`, no auto-merge → batch rules.
- **Verification Plan** (all local, all offline)
  - **V1** `pnpm --filter @festgrid/domain test` (c8 100% gate), `pnpm --filter @festgrid/domain build`, `pnpm coverage:badge` and `node scripts/coverage-badge.mjs --check`.
  - **V2** `pnpm --filter @festgrid/ui test` (including the a11y suites) and `pnpm --filter @festgrid/ui test:tz`; `pnpm --filter @festgrid/ui lint` (`--max-warnings 0`).
  - **V3** `pnpm --filter web test` (the wrapper, mapper, locale parity, share and a11y files); `pnpm --filter web lint` (includes `lint:a11y`); `pnpm test:a11y` (the named CI step).
  - **V4** `pnpm --filter web run check:graphql-skew` (no exception ever added; if it fails, stop and ask the owner); `git diff --stat` shows no `.graphql`, no `generated/` file, no migration.
  - **V5** `tsc --noEmit` for domain, ui and web (compare with the web baseline of 37 errors recorded in Story 12.4 part B: no new error in a touched file) and `pnpm --filter web build`.
  - **V6** the exclusion ratchet, run singly: `registration-options.read.ratchet.test.ts` still passes with the allow-list unchanged (this story adds no mention).
  - **V7** the browser: `pnpm --filter web exec playwright test e2e/a11y.spec.ts e2e/responsive-overflow.spec.ts e2e/event-details.spec.ts e2e/favorites.spec.ts e2e/add-to-calendar-batch.spec.ts` against a local stack with `E2E_FAKE_AUTH=1`; if a seeded event is missing or the browser cannot run, say so plainly in the Dev Agent Record and do not claim a pass. A manual check at 320, 390, 768, 1023, 1024, 1280 and 1440 px in light and dark: one variant visible, the last row reachable, below `md` the bar in place of the tab bar (no tab-bar link reachable by Tab), from `md` the bar clear of the rail.
  - **V8** merge `origin/master` into the branch before every push; re-run V1 to V6 after the merge.
  - **Not run, by design:** anything against production, AWS, a secret, the writer credential or Gemini; a merge of the pull request (the owner decides).

## Pre-Coding Approval Gate

**Approval state: APPROVED, ADJUSTED, 2026-12-04, by the owner (relayed). DEV NOT STARTED: dev waits for Story 12.5b.** Provenance: the gate question was put by the create step to the owner's local session (as the batch decisions require); the owner chose "Approve with a change" himself/herself in a popup of that session on 2026-12-04 and the choice was relayed (not typed in the orchestrating session; not decided by the decider or by the local session; request recorded in `decisions/p-12-5.md`). The approval is of **this plan as adjusted by two points**: (1) AC 4 is corrected (only schedule rows classified as stage `event` by `classifyEventStages` may make the state `LIVE` or `STARTS_SOON`; temporary until Story 11.4's stored stage is readable by the web; tests added; reason in AC 4); (2) gate point 1 is replaced: D11 is followed literally, the bar replaces the tab bar through an app-shell slot built **first** by the new Story 12.5b (`backlog`, its own plan and its own gate: this approval is **not** its approval); the first draft's stack-above-the-tab-bar design is removed. Points 2 to 8 are accepted as recommended. **This is not the pipeline's own gate**, which has not been answered; the dev step must not start from this record alone. **The owner is told that Story 12.5 is delayed** until Story 12.5b is done (see the final report).

- [x] Scope confirmation (AC 1 to 16, as adjusted; web only; Story 12.5 without registration options; Story 12.5a and Story 12.5b added to `epics.md` and `sprint-status.yaml` as backlog)
- [x] Architecture and boundary confirmation (resolver and URL builder in `packages/domain`; time state, panel and skeleton in `packages/ui`; handlers and layout in `apps/web`; the bar in the app-shell slot of Story 12.5b, the side card beside the carousel, the footer inside the dialog; no GraphQL change)
- [x] Testing plan confirmation (Testing Requirements, with the stage-filter cases; V1 to V8)
- [x] Explicit human approval state: approved with the two adjustments above, by the owner, 2026-12-04 (relayed)
- [ ] Gate 1/2/3 prerequisites: **one is open: Story 12.5b** (the app-shell slot; Gate 3 type finding made by the owner's answer). Dev of 12.5 starts only when it is `done` and merged. Gate 2 ran (split, owner decided); no other prerequisite
- [x] Records edited by this story and shown here: `epics.md` (12.5 narrowed with the slot and the stage rule, 12.5a new, 12.5b new, 12.1b text, 12.6 dependency, Epic 12 order), `sprint-status.yaml` (12.5a and 12.5b `backlog`), spine AD-33 note (owner deviations, D11 literal, the temporary stage rule); PRD FR131 and `frontend-ui.md` follow at the dev step

**Changed acceptance criteria, shown at the gate (owner, 2026-12-04):** the earlier AC text of 12.5 had four bullets. Bullet 1 (placement, one primary, up to three icons **and a kebab**, label per event type) lost the Register label map (12.5a), the kebab (12.5a) and row 1 (12.5a) and gained the rows with no option and Share, and now says the bar replaces the tab bar through the slot of 12.5b; bullet 2 (every action through `/go/` with the host, the low-confidence mark) moved whole to 12.5a; bullet 3 (tokens, icons, copy, UX flow) stayed; bullet 4 (the `ALLOWED_READERS` entries and the file list) moved whole to 12.5a. New here: row 5 deviation (ended events keep favorite and share), Join online deferred, the reserved height for the slim bar, the 24-hour rule **counted on `stage = event` rows only (temporary)**, the freshness timer, Share's payload limits.

**Points put to the owner at the gate**, with the recommendation and the answer:
1. **D11, the bar and the tab bar.** The first draft stacked the bar above the tab bar (`bottom-14`). **Answer: replace the tab bar (D11 literally), through an `AppShell` slot built first by Story 12.5b.** 12.5b's plan must say how the main navigation stays reachable on a phone on the event page and prove that no tab-bar link stays focusable behind the bar (WCAG 2.4.11).
2. **Row 4 also covers a live event that has no usable place** (the table says "upcoming"; a live event with no place would match no row). *Accepted as recommended.*
3. **The add-to-calendar dialog is controlled from outside through one optional prop**, the view keeping its own state when the prop is absent. *Accepted as recommended.*
4. **The side card is a second column of the page (outside the carousel); the page container widens to `lg:max-w-6xl` and the media and details grid moves to `xl:` on the page route only.** The modal keeps today's grid. *Accepted as recommended.*
5. **CSS `display: none` for the inactive page variant, not a JavaScript breakpoint** (the `AppShell` precedent; no hydration flash). Component tests that mount both scope by region. *Accepted as recommended.*
6. **Time state lives in `packages/ui`; the pure resolver in `packages/domain` takes it precomputed** (the project's one "ended" definition is `isEventEnded` in `packages/ui`). *Accepted as recommended.*
7. **The favorite keeps the changing name and no `aria-pressed`; the per-schedule calendar toggles stay; the menu loses only "Add to calendar".** *Accepted as recommended.*
8. **Share: native share else copy link; the payload is the title and the page URL only.** *Accepted as recommended.*

## Testing Requirements

Domain: `tsx --test` under c8, 100% lines, statements, functions and branches. UI and web: Vitest with Testing Library, and `msw` only where the wrapper test already uses it (this story adds no request). E2E: Playwright for the critical flows only. Each case below is its own test. No network, no real clock for an exact value (a fixed `now` everywhere; the 60-second refresh is tested with fake timers), every mounted tree unmounted. **Fictitious data only:** event names, places and slugs invented, no real URL, caption or number.

- **Domain (AC 3, 4, 5, 9):** the cases listed in Dev Notes, "The domain rules"; `buildLocationMapUrl` encodes `&`, `#`, spaces, a non-ASCII name, and equals the string `LocationLink` produced before the change.
- **Time state (AC 4):** the matrix in Dev Notes, "The time state".
- **Panel (AC 1, 2, 3, 7, 9, 11, 13), `EventActionPanel.test.tsx`:** per variant: renders the region by its name; the primary is a link (Directions: `target="_blank"`, `rel="noopener noreferrer"`, the href is the map URL, the trust line is present) or a button (Add to calendar); the icon sets for rows 2, 4 and 5; the ended variant has no primary; no two controls share a name inside one region; each icon control has an accessible name and a 44 px class; the favorite name changes with the state and has no `aria-pressed`, the count is announced once; `ph-no-capture` on the root of each variant; the skeleton is `role="status"` with `aria-busy` and the same height class as the real variant; `z-overlay-sticky` present and no `z-45`, `z-40`, `z-50` string in the file.
- **View (AC 7):** `EventDetailView` no longer renders a heart and its menu has Correct data and Report only (and keeps its keyboard pattern: first item focus, arrows, Home, End, Escape, Tab wrap); the per-schedule toggles still flip only their schedule against the full selection; the controlled dialog opens from the prop and returns focus to the given trigger; uncontrolled use still works.
- **Wrapper (AC 1, 6, 7, 8, 10, 11, 12), `EventDetailWrapper.test.tsx`:** the page route renders the `bar` and the `aside` regions and no footer; the modal route renders the footer and neither; the skeleton shows before `now` is set and is replaced by the panel; with an ended event only favorite and share show; the panel is **not** a descendant of the carousel; on the page route the bar is rendered through the app-shell slot of Story 12.5b (a test with the real slot provider: the tab bar's links are not in the tab order or the accessibility tree while the bar is mounted, and are back after unmount or a route change); the calendar control opens the dialog for a signed-in visitor and redirects to `/login` otherwise (the existing assertion moved); the existing favorite assertions (optimistic flip, rollback, count, analytics) pass through the panel's control; a share with `navigator.share` captures `event_shared` with `method: 'native'`, an `AbortError` announces nothing, a missing `navigator.share` copies and announces "Link copied" with `method: 'copy'`, a clipboard failure announces the error; the share payload contains the title and the page URL and no other field; the 60-second refresh moves a bar from `STARTS_SOON` to `LIVE` across a fixed boundary (fake timers) and clears on unmount; no URL, host or place name appears in any captured event payload.
- **Share builder (AC 8):** URL shape, encoding, no query or hash, title only.
- **Locale (AC 14):** the parity test passes (EN and ID have the same keys) and every new key has a reader.
- **Accessibility suites (AC 13, A-7):** `packages/ui/src/a11y/wcag-automated(.extended).test.tsx`: axe with zero violations for each variant (ended and live), the skeleton and the view without the heart; `wcag-keyboard.test.tsx`: Tab order through the primary and the icons, Enter and Space on each, the calendar dialog's focus move, trap and return to the control that opened it, the menu's pattern; `wcag-screen-reader.test.tsx`: what is spoken (region name, "Directions, link", "Add to Favorites, button", no "graphics-document", no duplicate names); `apps/web/src/a11y/wcag-automated.test.tsx`: a case for the host region; `token-contrast.test.ts`: any new pair. Browser: `apps/web/e2e/a11y.spec.ts` gains the bar (phone), the side card (desktop) and the modal footer, light and dark, `a11y-baseline.json` still empty; `responsive-overflow.spec.ts`: no horizontal overflow at 320 to 1440 px with the bar and the card, and the last content row reachable (content-clearance check at 320 and 390 px); `event-details.spec.ts`, `favorites.spec.ts` and `add-to-calendar-batch.spec.ts` select the favorite and the calendar action in the bar, in the card and in the modal footer.
- **Exclusion ratchet (AC 15):** `registration-options.read.ratchet.test.ts` passes with its allow-list unchanged.
- **Unhappy paths (`testing.md`, Definition of Done):** share cancelled, share failed, clipboard missing, an event with no schedule and no place, an online-only place, an unfilled place, a viewer zone not yet settled, a signed-out favorite, a signed-out calendar.
- **Definition of Done for Testing:** a happy path and an unhappy path exist for each new rule; coverage does not drop; the domain coverage badge is regenerated if it moved.

## Deliverables Checklist

- [ ] `resolve-event-actions` and `build-location-map-url` (domain) with tests at 100% and the exports
- [ ] `event-action-time-state` with the timezone matrix
- [ ] `EventActionPanel` (three variants, skeleton) with tests
- [ ] The header move: heart and menu item out of `EventDetailView`, controlled calendar dialog, callers and tests updated
- [ ] The wrapper host: bar, side card, modal footer, reserved height, share, directions analytics, 60-second refresh
- [ ] EN and ID keys, parity green
- [ ] axe, keyboard and screen-reader cases; browser a11y and responsive scenarios (or the plain statement that they could not run)
- [ ] Exclusion ratchet unchanged and green; `check:graphql-skew` green with no exception
- [ ] Records: PRD FR131 sentence, spine AD-33 "built" note, `frontend-ui.md` rule, sprint status
- [ ] Dev Agent Record with V1 to V8 output; the pull request opened with a description that states: web only, no API change, no migration; Story 12.5a is `backlog`; **Story 12.1b is still `backlog` and must be done before Story 12.5a ships (not before this story)**; BUG-261204-fxc and BUG-261204-h1g are open; no merge

## Out of Scope

- The registration read, the Register button and its label map, the rank of several options, the kebab list of other options, the `/go/` links with the trust line for registration, the low-confidence mark, the `ALLOWED_READERS` entries and the dead `Schedule.ticketUrl`/`registrationUrl` cleanup: **Story 12.5a** (waits for Story 12.1b).
- The sheet for several options (12.6), prices (12.7), phones and WhatsApp (12.8 to 12.10), QR (12.2), the moderator blocklist page (12.4a), the backfill (12.1b).
- Join online (row 3): no classified online link exists; deferred by the owner.
- Exposing a registration window or a schedule stage on the web (so that "registration closed" can be known): a later story; until then Register stays (12.5a).
- The `AppShell` bottom-bar slot, the tab bar's removal from the tree while the slot is filled, the reserved height below `md` and how the main navigation stays reachable on a phone: **Story 12.5b** (this story consumes the slot and does not edit `AppShell`); migrating `summary-bar.tsx`; a generic `StickyFooterBar` primitive.
- Prev/next buttons, "Remind me", "Follow organizer" in the page (D9 and the handoff's other rows).
- Any change to `get-event-by-slug-cached.ts`, `Query.events`, the event card, the extraction prompt or schema, geocoding, `/go/`.
- BUG-261204-fxc and BUG-261204-h1g (open; not this story).
- Merging the pull request, any production database access, AWS, a secret, Gemini calls; creating backlog rows or notes.

## Definition of Done

- All sixteen ACs satisfied, with the four owner answers applied.
- All tests of Testing Requirements pass, including the 100% domain gate, the three accessibility suites and `pnpm test:a11y`; V1 to V8 recorded, with anything that could not run stated plainly.
- Lint (`--max-warnings 0` for `packages/ui`, `lint:a11y` for web) and type checks pass for the touched packages (web `tsc` shows no new error in a touched file).
- `git status` shows only the files of the File Change Plan; no `.graphql`, no generated file, no migration; `origin/master` merged before every push; the exclusion ratchet and `check:graphql-skew` green with no exception.
- The story file's status, gate state, File List and Change Log are updated before the pull request is opened; the pull request is opened (no `--merge`, no auto-merge); the owner decides about the merge in the orchestrating session.

## Completion Status

Status: ready-for-dev on paper; **the Pre-Coding Approval Gate is approved, adjusted (2026-12-04, owner, relayed), but dev must not start until Story 12.5b is done**. Context analysis completed on 2026-12-04: the batch decisions and their amendments, the epic and the readiness report, the handoff (sections 1, 2, 4), `EXPERIENCE.md` and `DESIGN.md` for Epic 12, the PRD FR131 and FR132 lines, spine AD-33, AD-55 and AD-57, Stories 12.1, 12.1a, 12.3 and 12.4 (their code facts and review lessons), the area rules, and the code this story changes (`EventDetailView.tsx` and its types, `EventDetailWrapper.tsx`, `mapper.ts`, `LocationLink.tsx`, the carousel, the modal layout, the app shell, the exclusion ratchet) were read. Gate 2 ran and recommended a split; the owner's local session chose two stories, so this file holds Story 12.5 only and Story 12.5a was added as backlog. Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5), orchestrated batch p-12-5, 2026-12-04 (create step).

### Debug Log References

- Create step only; nothing was built or run. The Gate 2 subagent was read-only.

### Implementation Plan

See "Implementation Plan (Rule-Compliant)" above.

### Completion Notes List

- Create step (2026-12-04): story written; Gate 2 split recorded; `epics.md`, `sprint-status.yaml` and the spine updated; no code, no test, no migration.
- To fill at the dev step: V1 to V8 output; the "PLANNED" lines of `EXPERIENCE.md` and `DESIGN.md` that this story makes true (for the next `bmad-ux` run); the architecture-docs check (CLAUDE.md section 4).

### File List

- `_bmad-output/implementation-artifacts/12-5-show-the-event-action-bar-on-phones-and-the-side-card-on-desktop.md` (new)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (Story 12.5a added as `backlog`; Story 12.5 status moves only)
- `_bmad-output/planning-artifacts/epics.md` (Story 12.5 narrowed, Story 12.5a added, Story 12.1b text, Story 12.6 dependency, Epic 12 order)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (AD-33 amendment: the owner deviations of 2026-12-04)
- The dev step adds the files of the File Change Plan above.

### Change Log

- 2026-12-04: Story 12.5 created (ready-for-dev). Gate 2 ran and recommended a split; the owner chose two stories (S1 to S4); Story 12.5a added to `epics.md` and `sprint-status.yaml` as backlog; the 12.1b condition moved to 12.5a.
- 2026-12-04: Pre-Coding Approval Gate put to the owner's local session; the owner chose "Approve with a change" in a popup of that session (relayed). Plan adjusted: AC 4 counts only `stage = event` rows through `classifyEventStages` (temporary until Story 11.4's stored stage is readable by the web; tests added); the bar replaces the tab bar (D11 literally) through an `AppShell` slot built first by the new Story 12.5b (`epics.md` section and `sprint-status.yaml` `backlog`; no backlog row); the stack-above-the-tab-bar design and its `bottom-14` positions removed; Story 12.5 now depends on 12.5b and dev waits. Spine AD-33 note and `epics.md` (Epic 12 order, 12.5 AC and Depends on) updated. Dev not started.
