---
baseline_commit: 4d5e07341ec5bd9b0bc2e84645dd119ee9cd1de3
---

# Story 11.22: Replace the temporal toggle with a time dropdown with the next 7 days, and use the viewer's date

## Story Details

- Epic: 11 (Extraction and honest dates)
- Story ID: 11.22
- Story key: `11-22-replace-the-temporal-toggle-with-a-time-dropdown-with-the-next-7-days-and-use-the-viewers-date`
- Status: done
- Depends on: none
- Backlog row: BUG-097 (fixed in this story; see Dev Notes "Backlog promotion")
- Pre-Coding Approval Gate: **NOT approved** (owner, 2026-12-01). Two questions are open and the dev must not start coding until the owner answers them (see "Pre-Coding Approval Gate").
- Run mode: the pipeline trial runs WITHOUT `--merge`; nothing merges, the owner merges. Cloud only: local Postgres, no production data, no AWS, no Gemini calls, no migration expected.

## Story

As a visitor,
I want a time dropdown with "Anytime", "Next 7 days" and "Today", counted on my own day,
so that "today" is not UTC's yesterday in the early morning in Jakarta.

## Acceptance Criteria

Items marked **[Q1]** or **[Q2]** follow the recommended answer to the open Pre-Coding Approval Gate question; if the owner picks another option, the dev (or `bmad-create-story validate`) rewrites only those items before coding.

### The dropdown

1. **Given** the home, feed, favorites and account pages in card view, **then** the three-way segmented `TemporalFilterToggle` is replaced by a dropdown `Kapan saja | 7 hari ke depan | Hari ini` (EN `Anytime | Next 7 days | Today`), in that order, first in the facet row (`FilterHub`'s `leadingControl` slot, unchanged: card view only, `w-full sm:w-auto`). It is built as a feature component in `packages/ui/src/features/events/` (`TemporalFilterDropdown`), on a `Popover` whose trigger is the existing facet trigger (`Button` + `PopoverTrigger asChild`, as in `FilterHub.renderFacet`) and whose content is the core `RadioGroup` (one state signal: `aria-checked`; Gate 2 decided against Radix Select, which lives in `apps/web` and would need moving to core first).
2. **And** the trigger shows the selected option's label as its visible text and its accessible name (A-4: no differing `aria-label`), plus a `ChevronDown` icon with `aria-hidden`. Variant: `outline` for "Anytime" (the null value), `default` for "Next 7 days" and "Today" (as the other facets read when active). The trigger contains **no nested interactive element** (no clear "x" like `FilterHub`'s active facet: "Anytime" is always one click away); test: axe `nested-interactive` reports zero.
3. **And** the radio group has an accessible name (`groupLabel`, the existing `temporalFilterGroupLabel`). Opening moves focus to the selected option; Arrow keys move between options; Enter or Space selects; selecting an option closes the popover and returns focus to the trigger, **including re-selecting the option that is already selected** (Radix `onValueChange` does not fire then, so handle it on the item); Escape closes and returns focus to the trigger; Tab never leaves focus stranded. Every option row and the trigger are at least 44 px high (`min-h-11`), with the visible `focus-visible` ring; colours come only from semantic tokens (A-1, A-2).
4. **And** `TemporalFilterValue` (UI type) is `'TODAY' | 'NEXT_7_DAYS' | null`; `null` means "Anytime" (today's "Semua"/"All"). `TemporalFilterToggle.tsx`, its `.types`, its test and its export in `packages/ui/src/features/events/index.ts` are removed or replaced; `EventDiscoveryPanel` / `EventDiscoveryPanel.types.ts` take the new labels shape `{ anytime, next7Days, today, groupLabel }`. The design tokens `components.temporal_filter` in `DESIGN.md` stay, because `CalendarRangeFilterToggle` shares them: its rendering and tests are unchanged (test: its existing suite still passes untouched).

### Copy, analytics, URL

5. **Locale keys (AD-6).** In `apps/web/locales/en.json` and `id.json`, namespace `DiscoveryPage`: add `temporalFilterAnytimeLabel` (EN `Anytime`, ID `Kapan saja`) and `temporalFilterNext7DaysLabel` (EN `Next 7 days`, ID `7 hari ke depan`); keep `temporalFilterTodayLabel` (EN `Today`; ID changes from `Hari Ini` to `Hari ini`) and `temporalFilterGroupLabel` (unchanged); remove the now unused `temporalFilterUpcomingLabel` and `temporalFilterAllLabel` after a repo-wide grep shows no other reader. The label is never "Minggu ini" (that phrase belongs to the AI filter's Monday-to-Sunday week). The locale parity ratchet passes.
6. **PostHog (AD-5).** `temporal_filter_changed` is fired on a user change with payload `{ value: 'ALL' | 'TODAY' | 'NEXT_7_DAYS' }` (`ALL` stays the name of the null value, as the existing `home-content.test.tsx` case pins). It is not fired for the legacy-URL rewrite (AC 8). The old `UPCOMING` value stops appearing in the event; say so in the PR description so the analytics owner can adjust any dashboard.
7. **One copy of the URL state.** `apps/web/src/app/[locale]/home-content.tsx` has its own copy of the `?temporal=` state, its labels and the PostHog capture: it is moved onto `useTemporalFilter` (`apps/web/src/features/events/use-temporal-filter.ts`), so that file's own `temporal` / `temporal_filter_changed` / label code is gone (test: a source-scan or code review finds no `'temporal'` query-state key and no `temporal_filter_changed` in `home-content.tsx`). Feed, favorites and account already use the hook.
8. **Legacy link.** The URL state accepts `?temporal=TODAY|NEXT_7_DAYS`. Given `?temporal=UPCOMING` (any old link), the page opens without error with "Anytime" selected, the list unfiltered by time, and the URL rewritten without the `temporal` key and **without a new history entry** (`history: 'replace'`; test: after the rewrite the Back button leaves the page, it does not return to `?temporal=UPCOMING`; owner answer Q11). Any other unknown value behaves the same way.

### Domain and API

9. **`NEXT_7_DAYS` in the vocabulary.** It is added to the domain enum `TemporalFilter` (`buildEventsQueryCondition.ts`), to the `'TODAY' | 'UPCOMING'` literal unions beside it (`EventFilterInput.temporalFilter`, `BuildEventsQueryConditionInput.temporalFilter`, and the aliases in `buildFeedQueryCondition.ts` / `buildAccountEventsQueryCondition.ts`), to the GraphQL `enum TemporalFilter` in `apps/backend/src/schema/events.graphql`, to the generated types of both apps (`pnpm --filter backend codegen`, `pnpm --filter web codegen`) and to the URL parser. `UPCOMING` stays in the domain and GraphQL with its meaning (tomorrow onward).
10. **The condition.** `buildTemporalCondition('NEXT_7_DAYS')` = `and` of `overlaps` {from: today, to: today + 6} (seven calendar days, today included) and the same `notEnded` condition `TODAY` uses; no new SQL, no new DSL operator, no new field-map entry. Domain tests (100% coverage, c8): a schedule that ended earlier today is excluded; one on today + 6 is included; one starting on today + 7 is excluded; a multi-day schedule that started before today and runs into the window is included; `today + 6` is computed from the viewer's day across a month and a year end (for example 2026-12-28 gives 2027-01-03).
11. **Backend integration tests** on the local Postgres (seeded, through `Query.events` with a pinned `context.now`, as `resolvers.test.ts` does for TODAY): the four cases of AC 10 against real schedule rows, plus the same four through the `filter` path (`filter.temporalFilter: NEXT_7_DAYS`). They must clean up what they create (row-count ratchet).
12. **The AI vocabulary is unchanged and pinned.** The AI paths are derived from the domain enum today (`Object.values(TemporalFilter)`), so adding `NEXT_7_DAYS` would widen them. Pin them to TODAY and UPCOMING through one exported constant in `packages/domain` (for example `AI_TEMPORAL_FILTER_VALUES = [TemporalFilter.TODAY, TemporalFilter.UPCOMING]`, same order) used by: `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts` (prompt text, line 27, and the response schema enum, line 121), `packages/domain/src/ai-event-filters/filter-node-schema.ts` (line 114: `z.nativeEnum(TemporalFilter)` becomes `z.enum` of the pinned values) and `packages/domain/src/ai-event-filters/transform-gemini-response-to-event-filter.ts` (line 159: a `NEXT_7_DAYS` from the model is dropped with the existing "not recognised" caveat). The prompt text and the response schema stay byte-identical (the golden prompt and `measureGeminiSchemaComplexity` tests stay green untouched). **A test fails if `NEXT_7_DAYS` reaches any of the three** (prompt contains no `NEXT_7_DAYS`; the response schema enum equals the pinned pair; `filterNodeSchema` rejects a leaf with `NEXT_7_DAYS`; the transform drops it and reports the caveat). The summary label maps (`temporalStatus` in `use-ai-filter.ts`, `ai-filters-content.tsx`) are not extended.

### The viewer's day (BUG-097)

13. **One zone function for both sides [Q1].** A pure function in `packages/domain/src/users/` (next to `validateTimezone.ts`), for example `resolveViewerTimezone({ requested, stored, browser })`, returns the first valid IANA zone of `requested`, `stored` (`users.timezone`), `browser`, else the exported constant `DEFAULT_VIEWER_TIMEZONE = 'Asia/Jakarta'`, validated with the existing `isValidIanaTimezone`. The server and the pages both call it, so the order cannot drift (100% tested: each source wins when valid, an invalid or empty value is skipped, all missing gives Jakarta).
14. **The zone reaches the server as an argument [Q1].** `Query.events` gains `timezone: String` (nullable; the list queries the four pages use are all `Query.events`: the feed, account and favorites lists and the favorites id snapshot `GetFavoritedEventIds` are aliases of it). A non-null value that is not a valid IANA zone is refused with `BAD_USER_INPUT` (a test). The resolver resolves the viewer zone with `resolveViewerTimezone`: the argument when sent; when it is absent, for a signed-in user the stored `users.timezone` (one `select` by user id, issued **only** when the argument is absent: no new unconditional secondary query on this hot endpoint), then `Asia/Jakarta`. It is used for: the next-upcoming sort key (`resolvers.ts` line 3625, `today` becomes `resolveTodayISO(now, viewerTimezone)`, instead of the UTC date), the `filter` path (`buildEventsQueryCondition({ filter, currentDate: now, timezone })`) and the `expression` path (`compileFilterNodeToQueryCondition(..., { currentDate: now, timezone })`). **This is a behaviour change for every caller that sends no zone** (calendar views and any API client): their sort key and `filter`/`expression` "today" move from the UTC date to Jakarta (or the user's stored zone). Update the tests that pinned UTC with a one-line reason each. The BUG-096 past cutoff (`pastCutoff`, migration 0090, `schedule_past_cutoff_date`) is not touched.
15. **The pages send the same zone they compute with [Q1].** A hook `useViewerTimezone()` (`apps/web/src/features/events/`) returns `resolveViewerTimezone({ stored: me.timezone, browser: Intl.DateTimeFormat().resolvedOptions().timeZone })`, where `me.timezone` comes from the new nullable field `Me.timezone` (`apps/backend/src/schema/auth.graphql`, read from `users.timezone`; only the caller's own value; `me` already authorizes) through the existing `useMeQuery` cache (no new request on pages that already have it; a signed-out visitor has no `me` and uses the browser zone). Home, feed, favorites and account (a) pass `timezone` into `buildEventsQueryCondition` / `buildFeedQueryCondition` / `buildAccountEventsQueryCondition` (the last two gain a `timezone` input and forward it, today they drop it), (b) send `timezone` as a variable of `GetEvents` and `GetFavoritedEventIds`, and (c) include it in the React Query keys and the pagination `filterKey`. The zone is never rendered in the DOM (no hydration mismatch). When `me.timezone` arrives after the first request and differs from the browser zone, one extra fetch is accepted.
16. **`notEnded` compares the viewer's clock [Q2].** The `now` the `notEnded` condition receives is the viewer's wall-clock instant in the viewer zone (`YYYY-MM-DDTHH:mm:ss`, no offset), not the UTC instant: a new pure function `resolveZonedNowISO(instant, timezone)` next to `resolveTodayISO` (uses `Intl.DateTimeFormat` with `hourCycle: 'h23'` so midnight is `00`, never `24`; degrades to the UTC ISO string when the zone is missing or invalid, as `resolveTodayISO` does). `drizzle-where.ts`'s `notEnded` SQL is **unchanged** (its trailing `Z`/offset strip is then a no-op); update its comment and the doc comments of `buildTemporalCondition` and `resolveZonedToday` that say "never for the `notEnded` instant". `today` and the `now` of one request come from the same zone, so the pair cannot disagree. **Known, documented residual:** a schedule whose own resolved zone differs from the viewer's is compared on the viewer's clock, as before this story it was compared on UTC; the card's `isEventEnded` uses the schedule's own RESOLVED zone, so for such a schedule the filter and the card badge can still disagree for a few hours. Record this in the `ended-cases` fixture header and the rules file (AC 21), and carve it into a backlog child row of BUG-097 (see Dev Notes).
17. **The shared ended-cases fixture agrees (AD-20 Rule 4).** `ENDED_CASE_FIXTURES` gains an optional `timezone` per case (absent = today's UTC-pinned behaviour, so every existing case is unchanged) and at least these cases, asserted by both consumers (`format-event-date.test.ts` with that `timezone`, and the seeded SQL test in `apps/backend/src/schema/resolvers.test.ts` with the same viewer zone through the page-style `query` condition): (a) `Asia/Jakarta`, end `06:00` on D, `now` = D 00:30 WIB (= D-1 17:30Z): not ended; (b) same schedule, `now` = D 06:30 WIB (= D-1 23:30Z), which is still the UTC day D-1: **ended** (this is the BUG-097 case: with a UTC `now` it would be wrongly kept); (c) end `06:00` on D, `now` = D 07:30 WIB (= D 00:30Z): ended; (d) an `America/Los_Angeles` viewer in its evening (UTC already the next day): a schedule ending that evening is not ended until its local end time. The fixture header comment is updated (it says "NO timezone conversion on either side").
18. **Registration-window fixture and EXPLAIN proof (depends on landing order).** Check `11-13-...` in `sprint-status.yaml` when the dev starts. If 11.13 is **done**: add the registration-window fixture test (a competition with a registration window and an `event` row: `NEXT_7_DAYS` and `TODAY` follow the display date, never the window) and prove with `EXPLAIN` on a volume-seeded local database that `NEXT_7_DAYS` uses 11.13's display date-range index; where the planner prefers another plan at that volume, record the plan and its timing instead of forcing it (`apps/backend/src/explain-events-queries.ts` is the harness to extend). If 11.13 is **not done** (the case at creation time): the filter reads dates through the AD-17 field map and needs nothing of its own; **11.13 carries both the registration-window fixture test and the EXPLAIN proof for `NEXT_7_DAYS`** (record this in the Completion Notes and in the PR, so 11.13's dev sees it). No display columns and no new index here; migration 0090 and `schedule_past_cutoff_date` are not changed.
19. **No other filter-header change.** The shared chevron trigger, the scrolling facet row, the AI button move and the other header items stay in backlog `IDEA-261124-15a`.
20. **Merge `master` first.** PR #270 (`BUG-261126-pwb`) changed `resolveDateRangeFilter` in `buildEventsQueryCondition.ts` (the week-window fix is already in this branch's history as `77c37de`; still run `git merge origin/master` before the first edit). Its week-window tests stay green and untouched.

### Accessibility, docs

21. **Accessibility (`frontend-ui.md` rules 1 to 8; EXPERIENCE.md A-1, A-2, A-4, A-6, A-7).** The new control gets a case in each of the three suites under `packages/ui/src/a11y/` (axe in `wcag-automated.test.tsx` and the `EventDiscoveryPanel` fixture in `wcag-automated-extended.test.tsx`; keyboard in `wcag-keyboard.test.tsx`: open, focus on the selected option, arrows, Enter, Space, Escape returns focus, re-selecting closes; screen reader in `wcag-screen-reader.test.tsx`: trigger name is the visible label, group name, `radio` roles with checked state) replacing the old toggle's cases; `pnpm run test:a11y` passes. A scenario with the popup open is added to `apps/web/e2e/a11y.spec.ts` (light and dark, desktop and phone, with `a11y-baseline.json` left empty) and to `apps/web/e2e/responsive-popups.spec.ts` (the opened content fits the 320 px viewport and its last option is reachable). The trigger's and options' colour pairs are in `apps/web/src/a11y/token-contrast.test.ts` (4.5:1 text, 3:1 UI parts, both themes) or reuse pairs already there. A new `apps/web` file under the covered surfaces is added to `eslint-a11y-scope.mjs` (`use-temporal-filter.ts` is already under `src/features/events`; check any new file).
22. **Docs that state the old behaviour are corrected in the same change:** `_bmad-output/project-rules/frontend-ui.md` (the "Known gap" sentence in the schedule wall-clock rule that says the Today filter still disagrees and "The TODAY/UPCOMING toggles and the next-upcoming sort key still use the UTC date (BUG-099)": it is now the viewer's zone, with the residual of AC 16), the `TemporalFilterToggle` mention in the same file's accessibility scope list (`TemporalFilterDropdown`), the "[PLANNED ... not yet built]" markers of EXPERIENCE.md "Planned: Time Filter Dropdown" and of PRD FR140 (becomes built; the old "Temporal Filter: Today / Upcoming / All" section is marked superseded), and the AD-20 "Planned amendment" paragraph in the architecture spine (becomes an amendment dated the day this lands). Edit nothing else in those documents.

## Tasks / Subtasks

- [x] **Task 0: Start (AC: 18, 20).** Wait for the owner's answers to Q1 and Q2 (Pre-Coding Approval Gate) and rewrite the **[Q1]**/**[Q2]** items if they differ from the recommendation. `git merge origin/master`. Read the rule files named in Global Rules References. Check the status of `11-13-...` (AC 18).
- [x] **Task 1: Domain, vocabulary (AC: 9, 10, 12, 13, 16).** In `packages/domain/src/events/`: add `NEXT_7_DAYS` to `TemporalFilter` and the literal unions; `buildTemporalCondition` branch; `resolveZonedNowISO`; thread `timezone` through `buildFeedQueryCondition` and `buildAccountEventsQueryCondition` (both branches of each); `AI_TEMPORAL_FILTER_VALUES`; `packages/domain/src/users/resolveViewerTimezone.ts` and `DEFAULT_VIEWER_TIMEZONE`; export from the barrels (`src/public-api.test.ts` loads them). Tests to 100% (`pnpm --filter @festgrid/domain test`).
  - [x] 1.1 `buildEventsQueryCondition.test.ts`: the five NEXT_7_DAYS cases of AC 10 on both branches (top-level `temporalFilter` and `filter.temporalFilter`), with and without `timezone`; the `expression` branch ANDs it.
  - [x] 1.2 `ended-cases.ts` fixture: optional `timezone`, the cases of AC 17(a) to (d) with the header comment updated.
  - [x] 1.3 AI pin: `filter-node-schema.ts`, `transform-gemini-response-to-event-filter.ts` use the pinned values; tests of AC 12.
- [x] **Task 2: GraphQL and backend (AC: 9, 11, 12, 14, 15, 16, 17).**
  - [x] 2.1 `events.graphql`: enum value, `Query.events(... timezone: String)`; `auth.graphql`: `Me.timezone: String`; `me` resolver returns it; run both codegens and commit the generated files.
  - [x] 2.2 `resolvers.ts` `Query.events`: validate the argument (`BAD_USER_INPUT`), resolve the zone (AC 14), sort key `today`, `filter` and `expression` paths. Keep the guard first (`auth-surface.ratchet.test.ts` unaffected: `events` is already public).
  - [x] 2.3 `build-filter-extraction-request.ts` uses the pinned constant (output byte-identical).
  - [x] 2.4 `drizzle-where.ts`: comment only (AC 16), no SQL change; `drizzle-where.test.ts` gains a case with a zoned wall-clock `now`.
  - [x] 2.5 Backend tests (AC 11, 14, 17): `resolvers.test.ts` NEXT_7_DAYS through `query` and `filter`; the page-style 00:00-07:00 WIB cases through the real SQL; sort key in Jakarta vs UTC (an event with schedules on D-1 and D+5, `now` = D-1 20:00Z: UTC picks D-1, Jakarta picks D+5); zone argument invalid, absent for a signed-in user with a stored zone, absent for a visitor. Clean up created rows (`user-settings-cleanup.ts`; row-count ratchet).
- [x] **Task 3: UI component (AC: 1, 2, 3, 4, 21).** `packages/ui/src/features/events/TemporalFilterDropdown.tsx` + `.types.ts` + test; remove `TemporalFilterToggle*`; update `index.ts`, `EventDiscoveryPanel.tsx`, `EventDiscoveryPanel.types.ts`, `EventDiscoveryPanel.test.tsx`; check the comments in `CalendarRangeFilterToggle.tsx` that name the old toggle.
- [x] **Task 4: Web wiring (AC: 5, 6, 7, 8, 15).** `use-viewer-timezone.ts`; `use-temporal-filter.ts` (enum `["TODAY","NEXT_7_DAYS"]`, legacy handling, labels, PostHog); `home-content.tsx` onto the hook; feed, favorites (both the id snapshot and the list), account pages pass `timezone` and add it to keys and `filterKey`; `GetEvents` / `GetFavoritedEventIds` documents get `$timezone`; locale keys in `en.json` and `id.json`.
- [x] **Task 5: Accessibility suites and e2e (AC: 21).** Replace the four a11y suite cases (`wcag-automated`, `wcag-automated-extended`, `wcag-keyboard`, `wcag-screen-reader`); add the `a11y.spec.ts` and `responsive-popups.spec.ts` scenarios; `token-contrast.test.ts` pairs; `pnpm run test:a11y`.
- [x] **Task 6: Tests on the web side (AC: 6, 7, 8, 15).** `home-content.test.tsx` (existing `temporal_filter_changed` cases move to the new values: `TODAY`, `NEXT_7_DAYS`, `ALL`); a `use-temporal-filter` test (legacy `UPCOMING` rewrite uses replace, no capture, no history entry); a `use-viewer-timezone` test (stored zone wins, browser fallback, invalid skipped); feed, favorites and account tests assert the `timezone` variable is sent and is part of the query key.
- [x] **Task 7: Docs (AC: 22).** The minimal edits listed in AC 22.
- [x] **Task 8: Verify (all).** `pnpm --filter @festgrid/domain test`; `pnpm --filter backend test` on local Postgres (through the row-count ratchet harness); `pnpm --filter @festgrid/ui test`; `pnpm --filter web test`; `pnpm --filter web build` (type check and shared-types import rule); `pnpm run test:a11y`; the locale parity ratchet; lint of the touched packages; fill the UI checklist of the PR template, and say plainly if no manual keyboard pass was done. State in the PR that the trial ran without `--merge`.

## Dev Notes

### Architecture & UX Gate Findings

- **Gate 1 and Gate 3: sourced from the epic readiness sweep** (`_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md`, `swept: true`), not re-run. Gate 1 finding **G1-2** applies to this story: the server cannot learn the viewer's zone, so a validated IANA `timezone` argument is added to `Query.events` (the other list queries these pages use are aliases of it), with the fallback order `users.timezone`, browser zone, `Asia/Jakarta`; AC 13 to 15 implement it. No Gate 3 finding names 11.22. **Lightweight guard:** the one addition the sweep did not name is the nullable `Me.timezone` field (Q1 option A). It is a new field on an existing type backed by an existing column, with no new service, entity, queue or infrastructure, so the sweep is not re-run for it.
- **Gate 2 (UI complexity and reusability), run for this story (Freya/Sally lens): No gap found.** No prerequisite story. Decisions taken from it: a feature component replaces `TemporalFilterToggle` in place in `packages/ui/src/features/events/` (a generic single-select facet would have one consumer: note it as a follow-up inside `IDEA-261124-15a`, no new story); `Popover` + `RadioGroup`, not Radix Select (Select lives in `apps/web/src/components/ui/select.tsx`; moving it to core is a different story); no nested clear control; `home-content.tsx` is folded onto the hook in this story (a separate story would double the legacy-URL handling and its tests); popover viewport capping and the `OVERLAY_MODAL_Z` tier come from the shared `PopoverContent` (verify they apply in the new content rather than re-implementing).
- No new `sprint-status.yaml` entry and no new `epics.md` section was needed from the gates.

### Open decisions (also in the Pre-Coding Approval Gate)

- **Q1: how the viewer's zone reaches the client and the server.** Traps found: (1) the pages build the `query` condition in the browser and send resolved dates, so the client decides "today"; the server decides again for the sort key and the `filter`/`expression` paths: both must use the same zone; (2) only the mutation `updateUserTimezone` exists, no GraphQL field reads `users.timezone`, and `auth-session-provider.tsx` overwrites it with the browser zone at every session load (`captureTimezone`), so the stored value and the browser value coincide after the first load.
- **Q2: what `notEnded` compares against** once "today" is the viewer's day. Trap 3: `notEnded` (`packages/graphql-select/drizzle-where.ts`) compares the schedule's end date plus end time (a local wall-clock value) with `now` in UTC with the `Z` stripped; if `today` becomes the viewer's day and `now` stays UTC, a schedule that ended at 06:00 today is not excluded for a Jakarta viewer at 06:30 (UTC still says 23:30 of yesterday).

### Current code state, what changes, what must be preserved

- `packages/domain/src/events/buildEventsQueryCondition.ts`: `TemporalFilter { TODAY, UPCOMING }`. `buildTemporalCondition` (UPCOMING = `overlaps {from: tomorrow, to: null}`; TODAY = `and[overlaps {today, today}, notEnded {now: now.toISOString(), today}]`) already takes `timezone` for `today`; `buildEventsQueryCondition` already takes `timezone` and `currentDate`. Preserve: the `expression` branch ANDs the search and the manual temporal condition onto the compiled AI expression; the `filter` branch; PR #270's `resolveDateRangeFilter` THIS_WEEK end-from-start rule and its tests.
- `buildFeedQueryCondition.ts` / `buildAccountEventsQueryCondition.ts`: pass `temporalFilter` but **no `timezone` or `currentDate`** to `buildEventsQueryCondition`: this is why even the existing `timezone` option never reached any page (BUG-097's "no caller passes the `timezone` option DW-074 added").
- `apps/backend/src/schema/resolvers.ts` `Query.events` (around lines 3560 to 3760): one captured `now = resolveRequestNow(context)` (test-pinnable through `context.now`, never client input); `today` (UTC date) feeds only the default ORDER BY (around line 4178); `buildEventsQueryCondition({ filter, currentDate: now })` and `compileFilterNodeToQueryCondition(..., { currentDate: now })` get no zone. Preserve: `pastCutoff`, `buildDefaultEventVisibilityConditions`, `isPastEvent`, the unique-key `ORDER BY ... events.id` tie-break (`events-default-order-tiebreak.test.ts`), the exact-date calendar ordering (`collectExactDates`), and the hot-path rule (no new unconditional secondary query, no new per-row resolver).
- `packages/graphql-select/drizzle-where.ts` `notEnded`: `NOT (end < today OR (end = today AND endTime IS NOT NULL AND end::timestamp + endTime <= naiveNow))`, where `naiveNow` strips a trailing `Z`/offset. Because of that strip, passing a viewer-zone wall-clock string with no offset needs no SQL change.
- `packages/ui/src/features/events/format-event-date.ts` `isEventEnded(now, timezone, ...)`: uses the schedule's RESOLVED zone, else the viewer zone (`ScopedLocaleProvider`); `combineDateTime` and `getLocalDateInTimezone` are the only legal wall-clock conversions (`schedule-time-construction.ratchet.test.ts`). Do not add `new Date('YYYY-MM-DD')` or zoneless template dates in new code.
- `packages/ui/src/features/events/EventDiscoveryPanel.tsx` (lines 106 to 112): renders the toggle as `FilterHub`'s `leadingControl` only when `currentViewId === 'card' && temporalFilterLabels && onTemporalFilterChange`. Preserve that gating.
- `apps/web/src/features/events/use-temporal-filter.ts`: `useQueryState("temporal", parseAsStringEnum(["TODAY","UPCOMING"]))`, PostHog capture, labels from `DiscoveryPage`. `home-content.tsx` (lines 79 to 83, 283 to 293) has an identical private copy.
- `apps/web/src/components/providers/auth-session-provider.tsx`: overwrites `users.timezone` with the browser zone at session load. Not changed here; do not "fix" it in this story.
- Pages: favorites uses the condition twice (the id snapshot `GetFavoritedEventIds` and the list `GetEvents`): both must send the same `timezone` and both query keys must include it.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: no mismatch; `users.timezone` is `text` (nullable) and `Me.timezone` / the `timezone` argument are `String`; `TemporalFilter` gains one enum value in three places (domain TS enum, GraphQL enum, generated types of both apps).
- Impacted contracts: GraphQL `enum TemporalFilter`, `Query.events(timezone: String)`, `Me.timezone: String`; TypeScript `TemporalFilter`, the `'TODAY' | 'UPCOMING'` literal unions, `TemporalFilterValue` (UI and web copies), the `GetEvents` and `GetFavoritedEventIds` operation variables, the DSL value of `scheduleEndedBoundary.notEnded` (`now` is now a zoned wall-clock string, same `string` type).
- Required DB migration changes: **No changes required.** No column, index or SQL function changes; migration 0090 and `schedule_past_cutoff_date` stay as they are; the three Drizzle-kit migration rules do not apply.
- Required TypeScript type changes: as listed above, plus the new labels shape of the dropdown; regenerate both codegens and commit the output.
- Backward compatibility and rollout: all additions are optional (argument, field, enum value). An older web build sends no `timezone` and gets the server fallback chain; an older web build never sends `NEXT_7_DAYS`. Saved AI filters keep `TODAY` and `UPCOMING`. An old `?temporal=UPCOMING` link is rewritten by the page. Deploy order: backend first, then web.
- Verification checks: domain tests; backend integration tests against real rows; `pnpm --filter web build`; both codegens produce no further diff; the shared ended-cases fixture asserted by both consumers (AC 17).

### Package boundaries and categorizations

- **Reusable pure logic in `packages/domain`:** `resolveViewerTimezone`, `DEFAULT_VIEWER_TIMEZONE`, `resolveZonedNowISO`, `AI_TEMPORAL_FILTER_VALUES`. All are pure, with no React, DB, ORM or Node-only dependency (`Intl` only), so they stay frontend- and backend-safe. Do not put the SQL in the domain.
- **Reusable UI in `packages/ui`:** `TemporalFilterDropdown` (feature component, `features/events/`). No `next-intl` import there: labels arrive as props, as for the toggle.
- **State categories:** the selected value is **URL State** (`nuqs`, `?temporal=`, owned by `useTemporalFilter`, committed value as the `useListPaginationController` `filterKey`; AD-18, filters apply immediately, no "Apply"); the viewer zone is derived from **Server State** (`me` through React Query) with a browser fallback; no Client Global State (no zustand). `nuqs`, React Query stay in `apps/web`.
- **Loader category:** **Non-Blocking**. A change re-fetches through the existing list skeleton and pagination controller; no overlay.
- **Query DSL (AD-1/AD-2):** the condition is expressed in the AD-1 DSL and sent to the single `Query.events` endpoint; no new endpoint. No new SETUP_WALKTHROUGH.md step (no cloud or external service).
- **Validation libraries:** the zone argument is checked in the resolver with the domain `isValidIanaTimezone` (no new validation library; `ajv` only in the backend, `zod` only in the web or UI packages).

### Project Structure Notes

- New files: `packages/domain/src/users/resolveViewerTimezone.ts` (+ test), `packages/ui/src/features/events/TemporalFilterDropdown.tsx` (+ `.types.ts`, test), `apps/web/src/features/events/use-viewer-timezone.ts` (+ test). Relative imports in `packages/domain` use the `.js` suffix as its siblings do; `packages/shared-types` is untouched.
- The owner's decision file names `_bmad-output/design-artifacts/UX-festgrid-run-1/EXPERIENCE.md`; the file is at `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md` (the path `frontend-ui.md` uses). The planned section is "Planned: Time Filter Dropdown (Next 7 Days)", about line 435.
- The "locale parity ratchet" is the test that reads `apps/web/locales/en.json` and `id.json` (found by grep: `apps/web/src/features/events/mapper.test.ts`); confirm the exact file when running it.

### Out of scope neighbours (so the dev does not drift)

- No change to `auth-session-provider.tsx`'s zone capture; no per-schedule zone SQL (Q2 option B is a separate story); no display columns, no new index, no migration (11.13); no change to the AI filter UI, prompt or schema; no change to `CalendarRangeFilterToggle`; no filter-header redesign (`IDEA-261124-15a`); the calendar view shows no time dropdown (card view only, as today).

### Backlog promotion (for the on-complete step)

- This story implements backlog row **BUG-097** (the AC names it; the owner's decisions file lists its detail file). Promote it: append this story's key to `stories`, `status: promoted`. Carve out child rows (`parent: BUG-097`) for what this story does not cover: (1) a schedule in a zone other than the viewer's is still compared on the viewer's clock by `notEnded` (the per-schedule zone rule, Q2 option B), if the owner chose option A. The "logged-out viewer's zone" part of the row is covered by the browser/Jakarta fallback.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 11.22"]; [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` G1-2]
- [Source: PRD `prd.md` FR140 (line 262)]; [Source: `design-artifacts/UX-festgrid-run-1/EXPERIENCE.md` "Planned: Time Filter Dropdown", "Accessibility Floor" A-1, A-2, A-4, A-6, A-7]; [Source: `design-artifacts/UX-festgrid-run-1/DESIGN.md` `components.temporal_filter`, `calendar_range_filter`]
- [Source: `_bmad-output/implementation-artifacts/backlog/BUG-097-today-upcoming-toggles-and-the.md`]; [Source: architecture spine AD-20 (lines 1010 to 1087), AD-1/AD-2, AD-17, AD-18]
- [Source: `_bmad-output/project-context.md` and `_bmad-output/project-rules/frontend-ui.md`, `backend-database.md`, `security.md`, `testing.md`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/mailbox/context/11.22_bmad-create-story.md` (owner decisions, 2026-12-01)]
- Code read for this story: `buildEventsQueryCondition.ts`, `buildFeedQueryCondition.ts`, `buildAccountEventsQueryCondition.ts`, `ended-cases.ts`, `drizzle-where.ts` (`notEnded`), `resolvers.ts` (`Query.events`), `events.graphql`, `auth.graphql`, `TemporalFilterToggle.tsx`, `EventDiscoveryPanel.tsx`, `FilterHub.tsx`, `use-temporal-filter.ts`, `home-content.tsx`, feed, favorites and account content files, `auth-session-provider.tsx`, `format-event-date.ts` (`isEventEnded`), the AI filter files named in AC 12.

## Global Rules References

- [x] `_bmad-output/project-context.md` (core, index; "Planned changes in flight: Epic 11 and Epic 12" read: this story is the planned time-filter change and contradicts nothing in it)
- [x] Area rules: `frontend-ui.md` (UI, Accessibility 1 to 8, State Management, i18n, schedule wall-clock), `backend-database.md` (hot endpoint, no new unconditional query, `ORDER BY` unique key), `security.md` (public field stays public; `Me.timezone` returns only the caller's own value), `testing.md` (100% domain coverage, row-count ratchet, trophy)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] Architecture spine: AD-20 (temporal filter, `notEnded`), AD-1/AD-2 (query DSL, single endpoint), AD-17 (field map), AD-18 (filter apply timing), AD-5 (analytics), AD-6 (i18n)
- [x] Infrastructure docs: `docs/infrastructure/index.md` (no backend compute, queue, EventBridge, API Gateway or database provisioning change; `architecture-diagram.md` needs no update)

## Implementation Plan (Rule-Compliant)

- **File Change Plan:**
  - `packages/domain/src/events/buildEventsQueryCondition.ts` (+ `.test.ts`, `.edge-cases.test.ts`), `buildFeedQueryCondition.ts`, `buildAccountEventsQueryCondition.ts` (+ tests), `__fixtures__/ended-cases.ts`, `packages/domain/src/users/resolveViewerTimezone.ts` (new, + test), barrels (`events/index.ts`, `users` index), `src/public-api.test.ts` if needed.
  - `packages/domain/src/ai-event-filters/filter-node-schema.ts`, `transform-gemini-response-to-event-filter.ts` (+ tests).
  - `apps/backend/src/schema/events.graphql`, `auth.graphql`, `resolvers.ts` (`Query.events`, `me`), `resolvers.test.ts`, `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts` (+ test), `apps/backend/src/generated/resolvers-types.ts` (codegen), `apps/backend/src/explain-events-queries.ts` only if 11.13 is done (AC 18).
  - `packages/graphql-select/drizzle-where.ts` (comment only) and `drizzle-where.test.ts`.
  - `packages/ui/src/features/events/TemporalFilterDropdown.tsx`, `.types.ts`, test (new); `TemporalFilterToggle.tsx`, `.types.ts`, test (removed); `index.ts`, `EventDiscoveryPanel.tsx`, `.types.ts`, `.test.tsx`, `CalendarRangeFilterToggle.tsx` (comments only); `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-automated-extended.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`.
  - `apps/web/src/features/events/use-temporal-filter.ts`, `use-viewer-timezone.ts` (new), their tests; `apps/web/src/app/[locale]/home-content.tsx`, `feed/feed-content.tsx`, `favorites/favorites-content.tsx`, `[platformSlug]/[username]/account-content.tsx` and their tests; the `GetEvents` and `GetFavoritedEventIds` `.graphql` documents and `apps/web/src/generated/graphql.ts` (codegen); `apps/web/locales/en.json`, `id.json`; `apps/web/e2e/a11y.spec.ts`, `responsive-popups.spec.ts`; `apps/web/src/a11y/token-contrast.test.ts` (if a new pair); `apps/web/eslint-a11y-scope.mjs` (if a new covered file).
  - Docs (AC 22): `_bmad-output/project-rules/frontend-ui.md`, EXPERIENCE.md, PRD FR140, architecture spine AD-20.
- **Rule Mapping:** pure logic in `packages/domain`, 100% tested, no React or DB (project-context Code Organization); reusable UI in `packages/ui/src/features/events/`; condition through the AD-1 DSL on `Query.events` only (AD-1/AD-2); URL state in `nuqs`, filter applies immediately and feeds the pagination `filterKey` (AD-18, State Management); EN and ID keys through next-intl (AD-6); PostHog event with its payload listed (AD-5); the hot-endpoint rules (no unconditional secondary query; `ORDER BY` ends in `events.id`); schedule wall-clock rule (viewer-zone conversions only through `Intl`-based helpers, `ended-cases` shared by both sides, AD-20 Rule 4); Accessibility rules 1 to 8 with a case per control in all three suites; no migration (so the Drizzle-kit rule is not triggered); backend tests leave no rows.
- **Verification Plan:** the Task 8 command list; plus manual checks the cloud run can do: start the web app against the local backend and, with the browser zone set to `Asia/Jakarta` and the server clock pinned at 23:30Z, see that "Today" excludes a schedule that ended at 06:00 WIB; click through the dropdown with the keyboard only (or state "not done" in the PR); open `?temporal=UPCOMING` and see the URL rewritten and Back leaving the page. No production data, no AWS, no Gemini call.

## Pre-Coding Approval Gate

State: **PENDING. NOT approved** (owner, 2026-12-01: the gate is the owner's and is not delegated to the batch; the decider must escalate it with the two questions below).

- [ ] Scope confirmation (the ACs above; the shapes marked [Q1] and [Q2] depend on the answers)
- [ ] Architecture and boundary confirmation (domain functions, `Query.events(timezone)`, `Me.timezone`, feature component in `packages/ui`)
- [ ] Testing plan confirmation (domain 100%, backend on local Postgres, `pnpm --filter web build`, `pnpm run test:a11y`, locale parity ratchet, PR template UI checklist)
- [ ] Explicit human approval state: **pending approval**
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: no prerequisite story; G1-2 is implemented inside this story; Gate 2 found no gap.

### Question 1 for the owner: how the viewer's time zone reaches the client and the server

Facts: the pages compute "today" in the browser and send resolved dates in the `query`; the server computes it again for the sort key and the `filter`/`expression` paths; only `updateUserTimezone` exists (nothing reads `users.timezone`), and `auth-session-provider.tsx` overwrites `users.timezone` with the browser zone at each session load.

- **Option A (recommended): keep the approved order (`users.timezone`, then the browser zone, then `Asia/Jakarta`, owner answer Q12) and send the zone as an argument.** A new nullable `Me.timezone` lets the page read the stored zone; one shared domain function `resolveViewerTimezone` picks the zone on both sides; the page sends it as `Query.events(timezone)` and uses it for its own condition; the server uses the argument, and without one reads `users.timezone` (only then) and then `Asia/Jakarta`. Cost: one new nullable field and one extra fetch in the rare case `me` arrives later with a different zone. Why recommended: it follows G1-2, FR140 and the epic AC to the letter, so no permanent document changes, and it makes the server and the client agree by construction.
- **Option B: browser zone first** (drop the stored zone from the client's choice; the server's fallback chain stays). Simpler (no `Me.timezone`, no second fetch) and, because the session load already copies the browser zone into `users.timezone`, almost always the same result; it is also the only source that says where the viewer is right now when they travel with an unrefreshed profile. Cost: it contradicts the approved order in FR140, the epic AC and the AD-20 paragraph, so those three texts would be amended with your approval.
- **Option C: the server decides alone** (the client sends no zone). Rejected: the client builds the `query` dates in the browser, so the two would disagree again, which is trap 1.

Either A or B also changes the sort key and the `filter`/`expression` "today" of every caller that sends no zone from the UTC date to Jakarta (or the user's stored zone). Please confirm that is wanted.

### Question 2 for the owner: what `notEnded` compares against once "today" is the viewer's day

Facts: `notEnded` compares the schedule's end date and time (a wall-clock value) with a `now` that is UTC with the `Z` removed. With `today` on the viewer's day and `now` still UTC, a schedule that ended at 06:00 today is kept in "Today" and "Next 7 days" for a Jakarta viewer until 07:00 WIB. The card's `isEventEnded` uses the schedule's own resolved zone, else the viewer's zone.

- **Option A (recommended): the viewer's wall clock.** `now` is formatted in the viewer's zone (`resolveZonedNowISO`) and the SQL is unchanged (it already strips an offset). It fixes the Jakarta case, needs no migration and no new SQL (as you asked), and the shared ended-cases fixture gains the 00:00-07:00 WIB cases for both sides. Residual: a schedule in a zone other than the viewer's is judged on the viewer's clock (before this story: on UTC), so for such a schedule the filter and the card badge can disagree for a few hours; it is recorded and carved into a BUG-097 child row.
- **Option B: per-schedule zone**, like the BUG-096 cutoff: exact agreement with the card for every schedule, but it needs a new SQL function or a change to the BUG-096 one and so a migration, which you said not to expect, and it touches the hot query's cost. A separate story.
- **Option C: keep `now` in UTC and change only `today`.** Rejected: it leaves the early-morning bug in place for the "Today" and "Next 7 days" filters.

## Testing Requirements

- [ ] Domain unit tests, 100% coverage (`pnpm --filter @festgrid/domain test`): NEXT_7_DAYS (AC 10), `resolveViewerTimezone`, `resolveZonedNowISO` (midnight is `00`, invalid zone degrades to UTC, DST-free zones and a +14 / -11 zone), the AI pin (AC 12), the fixture cases (AC 17)
- [ ] Backend integration tests on local Postgres (AC 11, 14, 17): seeded rows through `Query.events`, `query` and `filter` paths, sort key in two zones, invalid zone refused, absent zone fallbacks; no rows left behind
- [ ] UI tests: `TemporalFilterDropdown`, `EventDiscoveryPanel`, `home-content`, `use-temporal-filter` (legacy URL with replace and no capture), `use-viewer-timezone`, feed, favorites, account
- [ ] Accessibility: the three suites under `packages/ui/src/a11y/` and `pnpm run test:a11y` (AC 21)
- [ ] E2E: `apps/web/e2e/a11y.spec.ts` and `responsive-popups.spec.ts` scenarios (run with `E2E_FAKE_AUTH=1` on a local stack if the sandbox allows; otherwise say so in the PR)
- [ ] Unhappy path (Definition of Done b): invalid zone argument; invalid or legacy `?temporal=` value; invalid or missing browser zone; the model returning `NEXT_7_DAYS` to the AI filter

## Deliverables Checklist

- [ ] `TemporalFilterDropdown` in `packages/ui`, the old toggle removed, `EventDiscoveryPanel` updated
- [ ] `NEXT_7_DAYS` in the domain enum, GraphQL enum, UI type and URL parser; `buildTemporalCondition` branch
- [ ] `resolveViewerTimezone`, `resolveZonedNowISO`, `Query.events(timezone)`, `Me.timezone` (per Q1), pages send the zone
- [ ] `notEnded` on the viewer's clock (per Q2) and the extended shared fixture
- [ ] AI vocabulary pinned with the failing-if-widened test
- [ ] EN and ID copy, parity ratchet green; PostHog payload; legacy-URL rewrite
- [ ] Accessibility suite, e2e and token-contrast cases
- [ ] Docs of AC 22; PR description with the UI checklist, the trial note (no `--merge`), the 11.13 handoff (AC 18) and the analytics note (AC 6)

## Out of Scope

- Display columns, a new index, any migration, any change to migration 0090 or `schedule_past_cutoff_date` (11.13 owns the display date-range index and, if it lands second, the EXPLAIN proof and the registration-window fixture)
- Any other filter-header change (`IDEA-261124-15a`: shared chevron trigger, scrolling facet row, AI button move)
- A per-schedule zone for `notEnded` (Q2 option B), a generic single-select facet primitive, moving Radix Select to core
- Changing the zone capture in `auth-session-provider.tsx`; extending the AI filter vocabulary or its summary labels
- A prerequisite story: none was needed (Gate 2: no gap)

## Definition of Done

- [ ] AC satisfaction
- [ ] Required tests passing
- [ ] Lint and type checks passing for touched packages
- [ ] Accessibility: the new control has a case in each of the three suites under `packages/ui/src/a11y/` (axe, keyboard, screen reader; `pnpm run test:a11y`), uses a Radix primitive for the popup, and meets `_bmad-output/project-rules/frontend-ui.md` "Accessibility" rules 1 to 8; the PR template UI checklist is filled and a manual keyboard pass is reported as done or "not done"
- [ ] Pre-Coding Approval Gate answered by the owner before the first code change

## Completion Status

- [ ] Not started. Ultimate context engine analysis completed - comprehensive developer guide created. Waiting for the owner's answers to Q1 and Q2.

## Dev Agent Record

### Agent Model Used

Story created by claude-sonnet-5-5 (bmad-create-story). Implemented by claude-sonnet-5-5 (bmad-dev-story, 2026-12-01).

### Implementation Plan

- Gate: the owner's decisions file (2026-12-01) approved the Pre-Coding Approval Gate for this story but did not name the options. Asked the owner in the session: **Q1 option A** (stored zone, then browser, then Asia/Jakarta; `Me.timezone`; `Query.events(timezone)`), **Q2 option A** (viewer wall-clock `now`, `resolveZonedNowISO`, SQL unchanged). The ACs were implemented as written. (The story file's own Gate section still reads "pending": the dev may not edit it; the approval is the owner's, recorded here.)
- Domain: `NEXT_7_DAYS`, `AI_TEMPORAL_FILTER_VALUES`, `resolveZonedNowISO`, `resolveViewerTimezone` / `DEFAULT_VIEWER_TIMEZONE` (`@festgrid/domain/users`, an existing sub-path), `timezone` and `currentDate` threaded through the feed and account builders.
- Backend: `Query.events(timezone)` validated with `isValidIanaTimezone` (`BAD_USER_INPUT`), stored `users.timezone` read only when the argument is absent, sort key `today` from `resolveTodayISO(now, viewerZone)`, same zone to the `filter` and `expression` paths; `Me.timezone`; both codegens run.
- UI: `TemporalFilterDropdown` (Popover + core RadioGroup). Arrow keys only move focus (Radix clicks the newly focused radio on an arrow key; the item `onClick` ignores a click that follows an arrow key), choice is committed by click, Space or Enter, re-selecting closes without an `onChange`.
- Web: `useViewerTimezone`, `useTemporalFilter` (raw `parseAsString` state, typed to TODAY / NEXT_7_DAYS, unknown values rewritten with `history: 'replace'` and no analytics event), `home-content.tsx` folded onto the hook, `timezone` in every events/id-snapshot request, query key and pagination `filterKey`.

### Debug Log

- Domain test coverage first fell below 100% on the `catch` of `resolveZonedNowISO`: `isValidIanaTimezone` also builds an `Intl.DateTimeFormat`, so the test lets the first call through and throws on the second.
- A request with no zone now counts "today" in Jakarta (AC 14). `resolvers.test.ts` cases pinned to UTC send `timezone: 'UTC'` explicitly (fixture cases with no `timezone`); the Story 1.3j query-count test sends the zone, as the pages do (without it a signed-in caller costs one more select, by design).
- Zoned fixture cases seed the schedule with the viewer's zone as its own RESOLVED zone: otherwise the (untouched) BUG-096 past cutoff, judged in the schedule's default zone, hides the America/Los_Angeles evening row before `notEnded` is reached.
- A stray duplicate `./users` export in `packages/domain/package.json` and `src/index.ts` was added and reverted (the sub-path already existed).

### Completion Notes List

- All 22 ACs implemented. Q1 and Q2 answered by the owner as option A (see Implementation Plan).
- **Verification commands run (results):** `pnpm --filter @festgrid/domain test` 2052 tests pass, 100% coverage gate met, coverage badge current. `pnpm --filter backend test` (row-count ratchet harness, local Postgres): 3208 tests, 3170 pass, 34 fail, **all 34 in the scraper lambda and scrape-target tests (`scraper.test.ts`, `get-scrape-targets`, `scrape-backoff`, `trigger-brightdata-for-target`: `RangeError: Invalid time value` while building batch scrape targets)**; the same files fail identically on the untouched baseline (stashed this change: 32 of 48 fail there), so they pre-date this story and are not caused by it. Every events, resolver, `events-viewer-timezone` and AI-request test passes and the row-count ratchet reports no leftover rows from this story's tests. `@festgrid/graphql-select` 69 pass. `@festgrid/ui` 87 test files pass (incl. `test:a11y`: 60 tests). `pnpm --filter web test` 1098 pass (116 files). `pnpm run test:a11y` pass (ui 60, web 35). Locale parity ratchet (`mapper.test.ts`) passes inside the web run. `pnpm lint` (unfiltered, includes web `lint:a11y`): all pass. Both codegens re-run with no further diff.
- **Not green in this sandbox, unrelated to the change (environment):** (1) `pnpm build` fails in `web#build` at `next/font` fetching `Inter` from Google Fonts (`self-signed certificate in certificate chain` through the agent proxy) before any code compiles; all other packages build. Instead, `tsc --noEmit` on `apps/web` reports no error in any non-test source file and none in the new or edited test files (the remaining errors are in older e2e and `posts` tests this story does not touch). (2) `apps/infrastructure` tests fail: 23 on the same proxy TLS error fetching `sharp` from the npm registry (clear with `NPM_CONFIG_CAFILE=/root/.ccr/ca-bundle.crt`), 2 left on an env-var type mismatch in the stack test (`Expected 12 but received "12"`), a file this story does not touch. The full `pnpm test` therefore exits non-zero on `infrastructure` only; web, backend, ui, domain and graphql-select were run directly.
- **Not run:** the Playwright scenarios added to `apps/web/e2e/a11y.spec.ts` and `responsive-popups.spec.ts` (no local browser stack in this run); they follow the existing scenarios' shape and need a run with `E2E_FAKE_AUTH=1`. **No manual keyboard pass was done**; the keyboard behaviour is covered by the jsdom keyboard suite only.
- AC 18: `11-13-...` is `backlog` (not done), so **11.13 carries both the registration-window fixture test and the EXPLAIN proof for `NEXT_7_DAYS`**; no display columns, no index, no migration here (put this in the PR).
- AC 6 / PR note: the PostHog `temporal_filter_changed` value `UPCOMING` no longer occurs; `NEXT_7_DAYS` is new (analytics owner to adjust dashboards). The trial ran without `--merge`.
- Token contrast: the dropdown reuses pairs already in `token-contrast.test.ts` (`popover-foreground`/`popover`, `accent-foreground`/`accent`, `primary-foreground`/`primary`, `ring`/`background`), so no new pair was added.
- Test gap, stated plainly: the feed, favorites and account tests assert the `timezone` request variable; that `timezone` is part of the React Query key and `filterKey` is by code (visible in the diff), not by a dedicated test.
- `navigation-hook.ts` (detail-page Next/Previous) still sends no `timezone`, so its list uses the server fallback chain (stored zone, then Jakarta). It is outside the story's task list; a follow-up if the zones ever differ.
- Backlog: BUG-097 was already `promoted` to this story and its child row BUG-261201-r71 (per-schedule zone for `notEnded`) already exists; nothing to add.

### File List

- _bmad-output/implementation-artifacts/11-22-replace-the-temporal-toggle-with-a-time-dropdown-with-the-next-7-days-and-use-the-viewers-date.md
- _bmad-output/implementation-artifacts/sprint-status.yaml
- _bmad-output/planning-artifacts/festgrid-architecture-spine.md
- _bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md
- _bmad-output/project-rules/frontend-ui.md
- design-artifacts/UX-festgrid-run-1/EXPERIENCE.md
- apps/backend/src/generated/resolvers-types.ts
- apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.test.ts
- apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.ts
- apps/backend/src/schema/auth.graphql
- apps/backend/src/schema/events.graphql
- apps/backend/src/schema/events-viewer-timezone.test.ts (new)
- apps/backend/src/schema/resolvers.test.ts
- apps/backend/src/schema/resolvers.ts
- apps/web/e2e/a11y.spec.ts
- apps/web/e2e/responsive-popups.spec.ts
- apps/web/locales/en.json
- apps/web/locales/id.json
- apps/web/src/app/[locale]/[platformSlug]/[username]/account-content.test.tsx
- apps/web/src/app/[locale]/[platformSlug]/[username]/account-content.tsx
- apps/web/src/app/[locale]/favorites/favorites-content.test.tsx
- apps/web/src/app/[locale]/favorites/favorites-content.tsx
- apps/web/src/app/[locale]/feed/feed-content.test.tsx
- apps/web/src/app/[locale]/feed/feed-content.tsx
- apps/web/src/app/[locale]/home-content.test.tsx
- apps/web/src/app/[locale]/home-content.tsx
- apps/web/src/features/auth/queries.graphql
- apps/web/src/features/events/queries.graphql
- apps/web/src/features/events/use-temporal-filter.ts
- apps/web/src/features/events/use-temporal-filter.test.ts (new)
- apps/web/src/features/events/use-viewer-timezone.ts (new)
- apps/web/src/features/events/use-viewer-timezone.test.ts (new)
- apps/web/src/generated/graphql.ts
- packages/domain/src/ai-event-filters/ai-temporal-vocabulary.test.ts (new)
- packages/domain/src/ai-event-filters/filter-node-schema.ts
- packages/domain/src/ai-event-filters/transform-gemini-response-to-event-filter.ts
- packages/domain/src/events/__fixtures__/ended-cases.ts
- packages/domain/src/events/buildAccountEventsQueryCondition.ts
- packages/domain/src/events/buildEventsQueryCondition.next-7-days.test.ts (new)
- packages/domain/src/events/buildEventsQueryCondition.test.ts
- packages/domain/src/events/buildEventsQueryCondition.ts
- packages/domain/src/events/buildFeedQueryCondition.ts
- packages/domain/src/users/index.ts
- packages/domain/src/users/resolveViewerTimezone.ts (new)
- packages/domain/src/users/resolveViewerTimezone.test.ts (new)
- packages/graphql-select/drizzle-where.test.ts
- packages/graphql-select/drizzle-where.ts
- packages/ui/src/a11y/wcag-automated-extended.test.tsx
- packages/ui/src/a11y/wcag-automated.test.tsx
- packages/ui/src/a11y/wcag-keyboard.test.tsx
- packages/ui/src/a11y/wcag-screen-reader.test.tsx
- packages/ui/src/features/events/CalendarRangeFilterToggle.tsx
- packages/ui/src/features/events/EventDiscoveryPanel.test.tsx
- packages/ui/src/features/events/EventDiscoveryPanel.tsx
- packages/ui/src/features/events/EventDiscoveryPanel.types.ts
- packages/ui/src/features/events/TemporalFilterDropdown.tsx (new)
- packages/ui/src/features/events/TemporalFilterDropdown.types.ts (new)
- packages/ui/src/features/events/TemporalFilterDropdown.test.tsx (new)
- packages/ui/src/features/events/TemporalFilterToggle.tsx (deleted)
- packages/ui/src/features/events/TemporalFilterToggle.types.ts (deleted)
- packages/ui/src/features/events/TemporalFilterToggle.test.tsx (deleted)
- packages/ui/src/features/events/format-event-date.test.ts
- packages/ui/src/features/events/index.ts

### Change Log

- 2026-12-01 (PR #293 review): owner decision, ONE PR for backend and web, not two. Known risk, accepted: Vercel production can go live about 2.4 to 3 minutes before the AWS deploy finishes (six latest merges), and in that window the old API rejects the `timezone` argument and `Me.timezone` for every list and `me`. Merge at a quiet hour and watch the deploy. Two non-blocking review findings became backlog rows under BUG-097: BUG-261201-w44 (two schedules satisfy `overlaps` and `notEnded` separately; pinned by a seeded test in `resolvers.test.ts`) and BUG-261201-f7g (modal previous/next ignores the time filter, pre-existing). The `post-scraper-adapter.test.ts` budget flake is not touched here.
- 2026-12-01: Story 11.22 implemented. Time dropdown (Anytime / Next 7 days / Today) replaces the temporal toggle; `NEXT_7_DAYS` in the domain, GraphQL and URL parser; the viewer's zone reaches client and server (`Me.timezone`, `Query.events(timezone)`, `resolveViewerTimezone`); `notEnded` receives the viewer's wall clock (`resolveZonedNowISO`); AI vocabulary pinned to TODAY and UPCOMING; ended-cases fixture extended with viewer-zone cases; docs of AC 22 corrected.

### Review Findings

Code review 2026-12-01; all patches applied the same day on the owner's choice (range `4d5e073..HEAD`; Blind Hunter, Edge Case Hunter, Acceptance Auditor). No acceptance criterion is violated and the owner decisions (stored zone then browser; viewer's wall clock for `notEnded`) are applied as stated.

- [x] [Review][Patch] A user's filter change writes the URL with `history: 'replace'` (it used the default push), so Back no longer undoes a filter change. Owner decision 2026-12-01: push for user changes; replace stays only for the legacy `?temporal=UPCOMING` rewrite (AC 8). Update `use-temporal-filter.test.ts` to match. Medium. [apps/web/src/features/events/use-temporal-filter.ts]
- [x] [Review][Patch] List queries fire before `me` settles: for a signed-in user whose stored zone differs from the browser zone, the first request uses the browser zone, then `timezone` in the key and `filterKey` flips, so the list refetches and resets to page 1 with a scroll reset. Gate the list queries on the zone being settled (`enabled`). Medium. [apps/web/src/features/events/use-viewer-timezone.ts:17, used by home, feed, favorites, account]
- [x] [Review][Patch] Feed, favorites and account memoize `queryCondition` with `now` and `today` baked in, so a tab open past midnight (or for hours) refetches and pages with a stale day and wall clock (ended events appear, the 7-day window drifts). Build the condition inside `queryFn` as `home-content` does. Medium. [apps/web/src/app/[locale]/feed/feed-content.tsx:140, favorites-content.tsx, account-content.tsx]
- [x] [Review][Patch] `getEventsForCalendar`, `getEventsForMyCalendar` and `getArchivedEvents` send no `timezone` although Dev Notes require it "in every events/id-snapshot request". Each signed-in call now costs the extra `users` select, and their next-upcoming sort key moved from the UTC date to the stored zone or Asia/Jakarta. Send the viewer zone from these callers (and the post-events and navigation-hook callers if they hit `Query.events`). Medium. [apps/web/src/features/events/queries.graphql:240,278,317]
- [x] [Review][Patch] `lastKeyRef` is cleared only inside `onClick`, so an arrow press that Radix does not turn into a click (a modifier arrow) swallows the next genuine click. Clear it on `onKeyUpCapture` and `onPointerDownCapture`. Low. [packages/ui/src/features/events/TemporalFilterDropdown.tsx:69]
- [x] [Review][Patch] An unlisted `value` string (a legacy `UPCOMING` through an untyped caller) shows "Anytime" but styles the trigger as active (`variant` tests `value === null`). Derive the variant from the effective value. Low. [packages/ui/src/features/events/TemporalFilterDropdown.tsx:49]
- [x] [Review][Patch] AC 15c has no test that `timezone` is in the React Query key and the pagination `filterKey` (home, feed, favorites, account); the Completion Notes say "by code, not by a dedicated test". Low. [apps/web/src/app/[locale]/*-content.test.tsx]
- [x] [Review][Patch] `wcag-keyboard.test.tsx` has no case for Tab inside the open popover (AC 3 "Tab never leaves focus stranded"; the old toggle's Tab assertion was dropped). Low. [packages/ui/src/a11y/wcag-keyboard.test.tsx]
- [x] [Review][Patch] The EXPERIENCE.md time-dropdown note still opens "Not built: today's control is the Today / Upcoming / All toggle above" and now contradicts itself (AC 22). Low. [design-artifacts/UX-festgrid-run-1/EXPERIENCE.md]
- [x] [Review][Patch] Stale references: `radio-group.tsx:8` cites `TemporalFilterToggle`; `EventDiscoveryPanel.types.ts` still says Feed, Favorites and account "don't pass these yet". Low. [packages/ui/src/core/ui/radio-group.tsx:8, packages/ui/src/features/events/EventDiscoveryPanel.types.ts]
- [x] [Review][Patch] Confirm `docs/badges/domain-coverage.json` is current after the new domain code (`resolveViewerTimezone`, `resolveZonedNowISO`): run `node scripts/coverage-badge.mjs --check` and regenerate if stale. Low. [docs/badges/domain-coverage.json]
- [x] [Review][Defer] An AI-applied TODAY or UPCOMING filter still applies while the dropdown shows "Anytime" when `?temporal=` is absent; the user cannot see or clear it from the control — deferred, design follow-up (IDEA-261124-15a) [packages/ui/src/features/events/EventDiscoveryPanel.tsx]
- [x] [Review][Defer] `NEXT_7_DAYS` is not mapped in the AI filter summary labels (`summary-clause-formatters.ts:118`); it shows the raw string if a flat filter ever carries it. Unreachable from the AI paths today (pinned) — deferred
- [x] [Review][Defer] The documented residual (a schedule zone different from the viewer's zone can disagree on Ended for a few hours) is asserted by no test; the old PostHog `UPCOMING`/`ALL` values are not migrated — deferred, known residual

Dismissed as noise (12): HIGH-rated double fetch re-rated medium and kept above; server rejecting a zone its ICU does not know (G1-2 asks for a validated argument); `resolveZonedNowISO` non-Latin digits (en-CA formatter, fixed locale); popover `role="dialog"` unnamed and trigger name without a group hint (matches `FilterHub` facets and label-in-name 2.5.3); `readFileSync` AC 7 test style; Intl constructor-count test coupling; `AI_TEMPORAL_FILTER_VALUES` has no subset ratchet (pinned by tests that fail on NEXT_7_DAYS); Indonesian label casing; deleted locale keys; the other `ai-filters-content` Upcoming label; unrun e2e scenarios (the story states it); NEXT_7_DAYS reaching `EventFilterInput` (AC 9 mandates the enum).
