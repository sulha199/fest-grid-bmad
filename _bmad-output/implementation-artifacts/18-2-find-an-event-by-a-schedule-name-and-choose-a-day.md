# Story 18.2: Find an event by a schedule name and choose a day

## Story Details

- Epic: 18 (Search and Filter Redesign)
- Story ID: 18.2 (carries the former Story 18.3)
- Story key: `18-2-find-an-event-by-a-schedule-name-and-choose-a-day`
- Status: in-progress
- Process tier: Full
- Slice: C28 (batch `s-C28`). UI story: working branch `claude/s-C28-preview` (`CLAUDE.md` section 7). A pipeline child does not open or merge the code pull request.
- Depends on: 18.1 **deployed** (AD-77 rule 5). 18.1 is merged (PR 624); the owner or the slice root confirms the API deploy of master with migration 0121 is green **before this story's pull request is merged**.
- Later stories that read this one: 18.4 (replaces the drawer and restyles the chips; reads `useTemporalFilter`), 18.5.

## Story

As a user,
I want typing the name of a session or a performer to find its event,
so that I do not have to remember the event's own name.

As a user,
I want to jump straight to the day I mean,
so that I do not scroll past earlier days.

## Acceptance Criteria

From `epics.md` "Story 18.2" (PRD FR171, FR172; AD-77, AD-78, AD-58, AD-71; readiness G3-1, G3-2). Numbered so tasks can cite them.

**Keyword (FR172)**

1. **Given** a keyword without `#`, **then** `buildKeywordCondition` returns the single leaf `{ field: 'textSearch', operator: 'contains', value: <trimmed keyword> }` (18.1 serves it), and `buildSearchCondition` returns the same by calling it (no second copy). Event lists, Scout filters (including an excluded keyword) and the AI filter's keyword widen together. A `#` phrase still matches hashtags only; an empty or blank keyword still gives `undefined`.
2. **And** a match in a schedule that is not an event day (for example a registration) finds the event but does not change which dates the time choices and the order use: those stay the event-day display dates (AD-58). Shown by a DB-backed test (see Testing).
3. **And** the placeholder reads "Search events, schedules, places…" / "Cari acara, jadwal, tempat…" on **all four lists** (Discovery, Feed, Favorites, account page; owner, 2027-01-02). Result cards are unchanged and do not say what matched. The widget keeps its own hard-coded field text (out of scope).
4. **And** the end-to-end specs cover finding an event by a schedule name and by a performer of a schedule that is not the main one.
5. **And** `SCOUT_CONDITION_FIELDS` lists `textSearch` in place of `eventName`, `performers` and `location`, `catalogue-version.columns.test.ts` passes, and the same pull request raises `EVENT_SEARCH_RULES_VERSION` by 1 (AD-71 rule 3): every Scout list stored on a device rebuilds once. The short gap between the API and web deploys is accepted; **no rules token goes into `buildScoutListKey`** (owner, 2026-12-31: "Terima celahnya").

**Time choices (FR171, AD-78; former 18.3)**

6. **Given** an event list, **then** the time choices are Any, Today, Tomorrow, Weekend and Date (one day, today or later, never a range), in the existing filter control (`TemporalFilterToggle`); "Next 7 days" is not offered. Scout and saved AI filters keep their own values.
7. **And** `?temporal=` accepts `TODAY`, `TOMORROW`, `WEEKEND` or `yyyy-mm-dd` (a real calendar date, today or later in the viewer's zone); any other value, an impossible date, a past date and `NEXT_7_DAYS` open as Any and the key is dropped with `history: 'replace'`, with no analytics event (AD-78 rule 1).
8. **And** one domain builder makes the conditions. Weekend is Scout's weekend rule, moved to where both use it. Days are the viewer's (FR140).
9. **And** every header time condition, Today included, is wrapped in a one-child `or`, so the list keeps the default order (FR162) with running events first. A test asserts that no header value pins an exact date. The calendar's own day fetch is unchanged, and a calendar view hides the time choices as today.
10. **And** only Any and Today read a Discovery bucket; Tomorrow, Weekend and a date show the date-ordered list; no unknown value falls through to Any.
11. **And** the server still builds and serves the Next 7 days bucket for older clients (`IDEA-261230-n7d`): no backend change to it.
12. **And** moving the weekend rule leaves Scout's conditions unchanged: the Scout time-window tests pass without edits (readiness G3-2).

**Control behaviour and accessibility (Gate 2)**

13. **And** the five-choice control: radios (`RadioGroup`, arrow keys), 44 px targets, no category colour. Choosing Date reveals a native `<input type="date">` with `min` = the viewer's today, a visible label and an Indonesian accessible name; it is **not** auto-focused (no focus theft) and comes right after the group in tab order. The Date choice then shows the chosen day as localized text (not colour alone) with an accessible name that includes it. A value earlier than today (iOS ignores `min`) falls back to Any with a polite live-region message. On a 320 px screen and at 200% text zoom the page does not scroll sideways: the chips scroll inside their own box, the focused chip scrolls into view and its focus ring is not clipped. Dropping an invalid URL value moves neither focus nor scroll.
14. **And** analytics: the existing `temporal_filter_changed { value }` keeps its name and shape; `value` is one of `TODAY`, `TOMORROW`, `WEEKEND`, `DATE`, `ALL`. A picked date is never sent.
15. **And** `CLAUDE.md` section 8 is checked (expected `Legal docs: no change`, see Dev Notes).

## Tasks / Subtasks

Order matters: Task 1 is done and its tests run **before** Task 3 changes the Scout keyword (AC 12).

- [x] Task 1: Domain, header time and the moved weekend rule (AC 6 to 9, 12)
  - [x] 1.1 New `packages/domain/src/events/header-time.ts`: `HeaderTimeValue`, `parseHeaderTime(raw, todayISO)`, `buildHeaderTimeCondition(value, now, timezone)`; move Scout's weekend builder there (exported), `scout-time-window.ts` imports it. Avoid an import cycle with `buildEventsQueryCondition.ts` (see Dev Notes).
  - [x] 1.2 Run the existing Scout tests unedited (`scout-time-window.test.ts`, `build-scout-condition.test.ts` time cases).
  - [x] 1.3 `headerTime` input on `buildEventsQueryCondition`, `buildFeedQueryCondition`, `buildAccountEventsQueryCondition` (all three branches); `temporalFilter` keeps the AI vocabulary.
  - [x] 1.4 Domain tests, 100% coverage; the no-exact-date test; export through `public-api.test.ts`.
- [x] Task 2: Web wiring (AC 6, 7, 10, 14)
  - [x] 2.1 `use-temporal-filter.ts`: new values, viewer zone, drop rule, analytics values.
  - [x] 2.2 `use-discovery-list-mode.ts`: bucket only for Any and Today.
  - [x] 2.3 `home-content.tsx`, `feed-content.tsx`, `favorites-content.tsx`, `account-content.tsx`: pass `headerTime` (keys, `filterKey`, counts).
- [x] Task 3: Keyword leaf and Scout (AC 1, 2, 5)
  - [x] 3.1 Both keyword builders; update their tests and the AI-filter compile tests.
  - [x] 3.2 `SCOUT_CONDITION_FIELDS`, its tests, `public-api.test.ts` count; `EVENT_SEARCH_RULES_VERSION` +1; `catalogue-version.columns.test.ts` (drop `EXTRA_READ_FIELDS`, `textSearch` now comes from the Scout list).
  - [x] 3.3 DB-backed test for AC 2.
- [x] Task 4: Control and copy (AC 3, 6, 13)
  - [x] 4.1 `TemporalFilterToggle` (+ types, `EventDiscoveryPanel.types.ts`, `FilterHub.tsx` comment): five choices, date input, live region.
  - [x] 4.2 Locale keys in `en.json` and `id.json`; placeholder in four namespaces.
  - [x] 4.3 A11y cases (`packages/ui/src/a11y/`) and e2e (`a11y.spec.ts`, `search.spec.ts`, new `time-choices.spec.ts`) written; parity manifest props updated. **Open, needs a browser (none here):** the e2e runs and the measured `acceptedDeviations` pins; see the record file.
- [x] Task 5: Docs and closing (AC 5, 15): spine AD-71, AD-77, AD-78 status lines; `CLAUDE.md` section 8 result in Completion Notes; `python3 scripts/story-size-check.py` on this file is already green.

## Dev Notes

### Planned-changes block and read-before-edit list

`project-context.md` block "Planned changes in flight: Epic 11 and Epic 12" applies (list query, temporal filter). Nothing here contradicts it: no sort, schedule-column, card or extraction change. Area rules read for this story: `frontend-ui.md` (FE-12, FE-13, FE-17, FE-25, FE-26, FE-33, FE-36, FE-38 to FE-42), `backend-database.md` (BD-13, BD-27: no backend code changes except tests), `testing.md`, `security.md` (nothing new: no field, no API route). Read in full before editing (all UPDATE files): `packages/domain/src/events/buildEventsQueryCondition.ts` (+ feed and account builders), `packages/domain/src/scout/{build-scout-condition,scout-time-window}.ts` and tests, `packages/domain/src/ai-event-filters/compile-filter-node.ts`, `apps/backend/src/lib/events/{catalogue-version.ts,catalogue-version.columns.test.ts}`, `packages/ui/src/features/events/{TemporalFilterToggle(.types).tsx,EventDiscoveryPanel(.types).tsx,FilterHub.tsx}`, `apps/web/src/features/events/use-temporal-filter.ts`, `apps/web/src/features/discovery/use-discovery-list-mode.ts`, the four `*-content.tsx` pages, `apps/web/e2e/{search,a11y}.spec.ts`, `packages/visual-audit/manifests/event-filter-drawer-prototype-parity.ts`.

### Current code state, what this story changes, what must be preserved

- **Keyword today.** `buildKeywordCondition` and `buildSearchCondition` (`buildEventsQueryCondition.ts`) each build the same `or` of `eventName`, `performers`, `location`. Change both to the one leaf; keep the `#` branch and trimming exactly. The old leaves stay valid on the server for older clients (AD-77 rule 5); do not remove them from the field map.
- **Time today.** `useTemporalFilter` accepts `TODAY | NEXT_7_DAYS`; the pages pass it as `temporalFilter` into the builders, where `buildTemporalCondition` makes `and[overlaps, notEnded]` (Today: `from == to`, which the `events` resolver's `collectExactDates` reads as a pinned day and switches to the calendar order). The flat AI-filter branch today lets the header value **override** `filter.temporalFilter`; keep that override when a header value is set. `resolveDiscoveryListMode` maps `TODAY` to the Today bucket and `NEXT_7_DAYS` to the Next 7 days bucket.
- **Weekend today** is `buildThisWeekendCondition` in `scout-time-window.ts` (from the later of today and Saturday to Sunday, plus `notEnded`). It moves unchanged; Scout output must stay byte-identical.
- **Preserve:** `TemporalFilter` enum, `AI_TEMPORAL_FILTER_VALUES`, `buildTemporalCondition` (AI and Scout still use it), the GraphQL `TemporalFilter` and `DiscoveryList` enums, Scout's time values, the calendar view's fetch and its hiding of the time control, the Discovery bucket build on the server, the widget.

### Design decisions already taken (do not reopen; ask the owner before changing any)

1. **Leaf value.** The builder sends the trimmed keyword as is (no escaping, as 18.1). The server fails closed on a blank value; the builder never sends one.
2. **New input `headerTime`** (type `HeaderTimeValue = 'TODAY' | 'TOMORROW' | 'WEEKEND' | <yyyy-mm-dd>`) on the three builders, separate from `temporalFilter`, so the AI vocabulary and `NEXT_7_DAYS` of older clients keep their meaning. In the `expression` branch and the top-level branch the header condition is ANDed on like today's manual temporal; in the flat `filter` branch a set `headerTime` replaces `filter.temporalFilter` (today's override).
3. **Conditions** (all wrapped as `{ operator: 'or', conditions: [X] }`, AD-78 rule 3): `TODAY` = today's `buildTemporalCondition('TODAY')`; `TOMORROW` = `overlaps(tomorrow, tomorrow)`; `WEEKEND` = the moved weekend builder; a date = `overlaps(date, date)`, and **when the date equals the viewer's today, the same `X` as `TODAY`** (so running-today rules hold). A date never reads a bucket.
4. **`parseHeaderTime(raw, todayISO)` is pure** in `packages/domain` (no `Date` parsing of `yyyy-mm-dd` with `new Date('…')`, FE-42.3; use `Date.UTC` parts, reject `2027-02-30`). It returns the value or `null`; "past" means `< todayISO`. The hook only wraps it, so the four pages share one parser.
5. **The viewer's zone decides "today" only once it is known.** `useViewerTimezoneState()` has `settled` false while a signed-in viewer's stored zone loads; the hook **must not drop a past-looking date while `settled` is false** (browser zone could call today's date "past"). Unknown strings and `NEXT_7_DAYS` may be dropped at once.
6. **Import cycle.** `buildEventsQueryCondition.ts` must call the header builder, and the header builder needs `resolveTodayISO` and `buildNotEndedCondition` from it. Move those two (and only those) into a small module both import and re-export them from the old path, so no public export changes; do not create an ESM cycle.
7. **Date control.** Native `<input type="date">` inside `TemporalFilterToggle`, not a new component and not `core/ui/calendar.tsx` (Gate 2). The chip label for a chosen date is formatted with `Intl.DateTimeFormat` (viewer's locale, `timeZone: 'UTC'` on `Date.UTC(y, m-1, d)`), short enough for one line.
8. **Layout.** The RadioGroup keeps its Radix semantics and arrow keys; the five chips sit in a horizontally scrollable row (`overflow-x-auto`, last one partly visible at 320 px), each `min-h-11`, with padding or an inset ring so the focus ring is not clipped, and `scrollIntoView` on focus. Keep the existing `aria-checked` styling; check it does not diverge from Radix `data-state`. 18.4 restyles the chips later: do not extract a generic chip component now.
9. **Parity gate.** `event-filter-drawer-prototype-parity.ts` pins three `time-segment-*` anchors against the old prototype. Five choices differ on purpose (this story's AC 6, owner 2026-12-30): update the anchors and list each new difference in `acceptedDeviations`, pinned to its `live`/`reference` values and citing AC 6; never widen a tolerance or delete an anchor. 18.4 replaces these frames.
10. **No new endpoint, GraphQL field, column, migration, dependency, service or backend code.** The leaf and indexes are 18.1's. The only `apps/backend` edits are `EVENT_SEARCH_RULES_VERSION` and tests.

### State and loader categories

- URL state (`nuqs`): `temporal` (FE-36). Server state (React Query): the list keys gain `headerTime` in place of the old `temporalFilter` value, plus `timezone` as today. No `zustand`. The date input's open state is local component state.
- Loaders: **Non-Blocking** only (the existing list skeleton and bottom spinner). No blocking overlay.

### i18n: exact keys (`next-intl`, `en` and `id`, namespace `DiscoveryPage`)

| Key | en | id |
| --- | --- | --- |
| `temporalFilterAnytimeLabel` (changed) | Any | Semua |
| `temporalFilterTodayLabel` (kept) | Today | Hari ini |
| `temporalFilterTomorrowLabel` (new) | Tomorrow | Besok |
| `temporalFilterWeekendLabel` (new) | Weekend | Akhir pekan |
| `temporalFilterDateLabel` (new) | Date | Tanggal |
| `temporalFilterDateInputLabel` (new) | Pick a date | Pilih tanggal |
| `temporalFilterPastDateNotice` (new) | That date has passed, so all dates are shown. | Tanggal itu sudah lewat, jadi semua tanggal ditampilkan. |
| `temporalFilterNext7DaysLabel` | remove | remove |
| `searchPlaceholder` in `DiscoveryPage`, `AccountPage`, `FeedPage`, `FavoritesPage` (changed) | Search events, schedules, places… | Cari acara, jadwal, tempat… |

`temporalFilterGroupLabel` and `temporalFilterCaption` stay. Scout's own `NEXT_7_DAYS` label (`en.json` ~1894) is untouched.

### Analytics (AD-5)

`temporal_filter_changed { value }`, values `TODAY | TOMORROW | WEEKEND | DATE | ALL`, sent only from the user's own choice (not from the URL rewrite). No date, no typed text. `search_submitted` and `filter_applied` are not touched.

### Architecture & UX Gate Findings

- **Gate 1 and Gate 3:** sourced from `epic-readiness/epic-18-readiness.md` (swept 2026-12-31): no gap; G3-1 and G3-2 are AC 5 and AC 12. Lightweight guard: this story adds no service, entity or dependency beyond the report.
- **Gate 2 (Freya, run for this story):** no split. A separate DatePicker component is not warranted (one consumer, native input); no generic chip component (18.4 restyles); the parser is pure domain logic (decision 4). Accessibility risks are written into AC 13.
- New prerequisite stories: none. `sprint-status.yaml` gets no new key.

### Data Type Compatibility & Migration Requirements

No changes required to the database or GraphQL. Types: new `HeaderTimeValue` in `packages/domain`; `TemporalFilterValue` in `packages/ui` and `apps/web` widens from `'TODAY' | 'NEXT_7_DAYS' | null` to the new set (a date is a `yyyy-mm-dd` string); `TemporalFilter` (domain and generated GraphQL) is unchanged. Old `?temporal=NEXT_7_DAYS` links and older clients: see AC 7 and 11. Verification: domain parser tests, hook tests, type checks of `packages/domain`, `packages/ui`, `apps/web`.

### Package boundaries

`packages/domain` (pure builder and parser, no React, no DB), `packages/ui` (the control), `apps/web` (hook, pages, locales, e2e), `apps/backend` (constant and tests only). No zod, no new library.

### Previous story intelligence (18.1, done)

18.1 built the server leaf (`containsCondition` in `drizzle-where.ts`, `event-text-search.ts`), the indexes, `schedules.title` in the catalogue trigger and `CATALOGUE_CHANGE_COLUMNS`, and a column-test list `EXTRA_READ_FIELDS = ['textSearch']` that this story removes when `textSearch` enters `SCOUT_CONDITION_FIELDS`. `events.location` is `NOT NULL` (no location is `''`); the negated leaf keeps such events. The leaf answers `textSearch` in every field map and drops nothing silently. Timings: rare word 0.5 ms, common about 330 ms, two characters about 415 ms on 30,000 events; no further tuning here. Stories 13.2 and 13.4 (backlog) also raise the rules version: merge `origin/master` first and add 1 to the value then on master.

### Project Structure Notes

New: `packages/domain/src/events/header-time.ts` (+ test), the small shared date module of decision 6. Changed files are listed below.

### References

`epics.md` Epic 18, Story 18.2; `epic-readiness/epic-18-readiness.md` G3-1, G3-2, G3-4; spine AD-77, AD-78, AD-58, AD-71, AD-20; PRD 3.25 (FR170 to FR173), FR140; `ux-designs/ux-festgrid-2026-12-30/EXPERIENCE.md` (Time, Voice and Tone, State Patterns), `DESIGN.md`, `mockups/search-filter-mode.html` (native date input); story 18.1 file, Completion Notes.

## Global Rules References

- [ ] `_bmad-output/project-context.md` and area files `frontend-ui.md`, `backend-database.md`, `security.md`, `testing.md`
- [ ] `_bmad-output/planning-artifacts/story-content-structure.md`
- [ ] Architecture spine AD-77, AD-78, AD-71, AD-58, AD-20; AD-1/AD-2 (no new endpoint)
- [ ] `docs/infrastructure/index.md` (no infrastructure change)
- [ ] `CLAUDE.md` sections 6, 7 (`claude/s-C28-preview`), 8

## Implementation Plan (Rule-Compliant)

### File Change Plan

| File | Change |
| --- | --- |
| `packages/domain/src/events/header-time.ts` (+ `.test.ts`), shared date module, `events/index.ts` | parser, builder, moved weekend rule |
| `packages/domain/src/events/buildEventsQueryCondition.ts`, `buildFeedQueryCondition.ts`, `buildAccountEventsQueryCondition.ts` (+ tests) | `headerTime` input; one-leaf keyword in both keyword builders |
| `packages/domain/src/scout/scout-time-window.ts`, `build-scout-condition.ts` (+ tests), `public-api.test.ts` | import moved weekend; `SCOUT_CONDITION_FIELDS` (9 to 7 names) |
| `packages/domain/src/ai-event-filters/__tests__/*` | keyword leaf expectations |
| `apps/backend/src/lib/events/catalogue-version.ts`, `.columns.test.ts`, DB test for AC 2 | rules version +1; column list; registration-schedule match test |
| `packages/ui/src/features/events/TemporalFilterToggle.tsx`, `.types.ts`, `.test.tsx`, `EventDiscoveryPanel.types.ts`, `FilterHub.tsx` (comment) | five choices, date input, live region |
| `packages/ui/src/a11y/*` (5 files naming Next 7 days) | new cases |
| `packages/visual-audit/manifests/event-filter-drawer-prototype-parity.ts` | anchors and pinned deviations |
| `apps/web/src/features/events/use-temporal-filter.ts` (+ test), `features/discovery/use-discovery-list-mode.ts` (+ test) | values, zone, bucket rule |
| `apps/web/src/app/[locale]/{home,feed,favorites,[platformSlug]/[username]}/…-content.tsx` and their tests | pass `headerTime` |
| `apps/web/locales/{en,id}.json` | keys above |
| `apps/web/e2e/search.spec.ts`, `a11y.spec.ts`, a new time-choice spec | schedule-name and performer search, choices |
| spine AD-71, AD-77, AD-78 | status lines |

### Rule Mapping

FE-33 (filters apply on change) and FE-36 (URL state) map to the hook; FE-42.3 to the date parsing; FE-25 and FE-26 to AC 13; FE-12 and FE-13 (drawer follows the prototype) to decision 9; BD-13 and BD-27 to AC 9 (default order kept); AD-71 rule 3 to AC 5; AD-77 rule 5 to the deploy condition; i18n rules to the key table; testing rules: 100% domain coverage, fixed clocks in tests, row-count ratchet for backend DB tests.

### Verification Plan

`pnpm --filter @festgrid/domain test` (100%), `pnpm --filter @festgrid/ui test`, `pnpm --filter web test`, `pnpm --filter backend test` (ratchet), lint (including `lint:invariants`) and type checks of touched packages, `pnpm --filter @festgrid/visual-audit` parity run, Playwright `search`, `a11y` and the new spec, a manual check at 320 px and 200% zoom, the preview deploy of `claude/s-C28-preview` read from its Vercel status.

## Pre-Coding Approval Gate

- [x] Scope confirmation: keyword leaf, Scout fields and rules version, header time choices (former 18.3); no panel, no chips restyle (18.4)
- [x] Architecture and boundary confirmation: pure logic in `packages/domain`, control in `packages/ui`, no backend code, no new dependency
- [x] Testing plan confirmation: section below
- [ ] API deploy of Story 18.1 (migration 0121) confirmed green on production, or the owner accepts merging without it (a condition of the code pull request's merge, checked by the slice root, not of coding)
- [x] Human approval state: approved by delegate: decider, 2027-01-02 (decisions file, slice C28)

## Testing Requirements

- **Domain (`node --test`, c8 100%):** `parseHeaderTime` (each value; `NEXT_7_DAYS`, `UPCOMING`, empty, `2027-02-30`, `2027-1-5`, a past date, today, a future date); `buildHeaderTimeCondition` for every value in several zones and at a month or year boundary, with a fixed `now`; every result is a one-child `or`; the walk of the no-exact-date rule (descend only through `and`, as `collectExactDates`: no `overlaps` with `from == to` reachable); a date equal to today equals the Today condition; `headerTime` in all three builders and all three branches, including the flat-filter override; keyword builders (`jazz`, padded, `#tag`, blank, `#` alone); AI compile of a `keyword` node gives the leaf.
- **Scout:** weekend and time-window tests pass **unedited** after Task 1; then the keyword tests change on purpose; `SCOUT_CONDITION_FIELDS` sorted content and length 7, `found` equals listed.
- **Backend:** `catalogue-version.columns.test.ts` green with `textSearch` from the Scout list; `catalogue-version.test.ts` uses the constant. DB-backed test (fictional unique names, cleanup registered before inserts): an event whose only match is a registration-stage schedule is found by the keyword, and a Today or Tomorrow window still selects by event-day display dates only. If the resolver can be driven as `events-default-order-tiebreak.test.ts` does, assert that a header Today condition keeps the default order; otherwise the domain walk test is the proof.
- **Hook (vitest):** each accepted value leaves the URL alone; rejected values rewrite once with `replace` and no capture; a past date is **not** dropped while the zone is unsettled; own choices capture `TODAY | TOMORROW | WEEKEND | DATE | ALL`, never the date. `use-discovery-list-mode.test.ts`: bucket for Any and Today only; `TOMORROW`, `WEEKEND`, a date give `isDiscoveryList` with the filtered list path, and `NEXT_7_DAYS` gives Any.
- **UI and a11y:** five radios, arrow keys, Date reveals the input without focus, past value falls back with the live-region text, chosen-day text and accessible name, axe and keyboard and screen-reader cases (light and dark, 320 px and desktop), no page overflow (`responsive-overflow*.spec.ts` stay green).
- **E2E:** search by a schedule title and by a performer of a non-main schedule (read `global-setup.ts` and the existing seeding first; fictional names, clean up); choose Tomorrow, Weekend and a date and see `?temporal=`; an old `?temporal=NEXT_7_DAYS` opens as Any with the key dropped; placeholder text in both locales.
- **Unhappy path:** blank keyword gives no leaf; every invalid `?temporal=` opens as Any.

## Deliverables Checklist

- [x] Domain builder, parser, moved weekend rule, tests at 100%
- [x] Keyword leaf in both builders; Scout fields; rules version +1
- [x] Five-choice control with date input; locale keys; placeholder on four lists
- [x] Hook, mode resolver and four pages wired; analytics values
- [x] Parity manifest props and a11y cases updated; e2e written (parity pins and e2e runs open: no browser here)
- [x] Spine AD-71, AD-77, AD-78 status lines updated
- [x] `Legal docs: no change` (or the documents updated) recorded
- [ ] Preview URL from the Vercel status of the pushed `-preview` commit in the pull request notes (the slice root opens the pull request)

## Out of Scope

- The search panel, header, tags, history hook, panel footer, filter rows (18.4, 18.5); restyling chips; a generic chip component.
- Removing the Next 7 days bucket build (`IDEA-261230-n7d`); Scout's time values; the AI filter vocabulary; the widget's field text.
- Escaping `%` and `_` in the keyword; any server or index change (18.1).

## Definition of Done

- All 15 ACs shown by tests or Completion Notes evidence; required tests, lint and type checks pass; `drizzle-kit` not involved (no schema change).
- Code pull request from `claude/s-C28-preview` is opened by the slice root, not by the child; it is merged only after the 18.1 API deploy is green.
- `CLAUDE.md` section 8 result recorded.

## Completion Status

Implemented and in review. All tasks done; open for the reviewer and the owner: the e2e runs, the parity ledger pins, the 320 px and 200% zoom check and the preview URL, none of which can run without a browser (record file).

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`bmad-dev-story`, pipeline run, slice C28).

### Debug Log References

`_bmad-output/implementation-artifacts/story-records/18-2-find-an-event-by-a-schedule-name-and-choose-a-day.md`

### Completion Notes List

- AC 1 to 3, 5 to 12, 14: done and tested. Domain `header-time.ts` (parser, builder, moved weekend rule), `zoned-date.ts` (shared date helpers), one-leaf keyword in both keyword builders, `headerTime` on the three list builders, `SCOUT_CONDITION_FIELDS` 7 names, `EVENT_SEARCH_RULES_VERSION` 1 to 2 (no rules token in `buildScoutListKey`).
- AC 2 shown by `event-text-search-display-dates.db.test.ts` (keyword finds an event by a registration schedule; Today does not; Tomorrow does). AC 9 walk test in `header-time.test.ts`.
- AC 13 control: five `RadioGroup` chips in a scrolling box, native date input after the group (not focused), live region, chosen-day text and name. a11y cases added (axe, keyboard, screen reader).
- Placeholder on all four lists (owner, 2027-01-02). Scout time-window tests passed unedited after Task 1.
- AC 4 and the `time-choices.spec.ts` e2e are WRITTEN but NOT RUN (no browser in this environment); the 320 px / 200% zoom check and the preview URL are also open. The parity `acceptedDeviations` for the five-chip layout are NOT re-pinned (needs a browser run of `parity:report`); props were updated. The reviewer or the owner must close these before merge.
- Verification: lint and build exit 0 (`run-check.ts`, unfiltered). Tests: domain (c8 100%, badge current), ui, web, visual-audit and the other packages green under turbo. Backend green with `GEOAPIFY_API_KEY=test-geoapify-key` (as CI sets) except scraper tests that only fail when run by bare `pnpm test` (they passed under turbo). `apps/infrastructure` tests FAIL here (52, CDK Lambda bundling needs `pnpm install` network access; not touched by this story) and must be confirmed in CI.
- Legal docs: no change (no new data, vendor, cookie, storage key or AI use; the analytics event keeps its name and shape and never carries the date).

### File List

- `packages/domain/src/events/zoned-date.ts` (new), `header-time.ts` (new), `header-time.test.ts` (new), `header-time-builders.test.ts` (new), `index.ts`, `buildEventsQueryCondition.ts`, `buildFeedQueryCondition.ts`, `buildAccountEventsQueryCondition.ts` and their tests (`buildEventsQueryCondition.test.ts`, `.edge-cases.test.ts`, `buildFeedQueryCondition.test.ts`, `buildAccountEventsQueryCondition.test.ts`, `buildAccountCalendarQueryCondition.test.ts`, `buildWeeklyCalendarQueryCondition.test.ts`)
- `packages/domain/src/scout/scout-time-window.ts`, `build-scout-condition.ts`, `build-scout-condition.test.ts`; `packages/domain/src/public-api.test.ts`
- `apps/backend/src/lib/events/catalogue-version.ts`, `catalogue-version.columns.test.ts`, `apps/backend/src/schema/catalogue-version.test.ts`, `event-text-search-display-dates.db.test.ts` (new)
- `packages/ui/src/features/events/TemporalFilterToggle.tsx`, `.types.ts`, `.test.tsx`, `EventDiscoveryPanel.tsx`, `.types.ts`, `.test.tsx`, `FilterHub.tsx`; `packages/ui/src/a11y/wcag-automated.test.tsx`, `wcag-automated-extended.test.tsx`, `wcag-keyboard.test.tsx`, `wcag-screen-reader.test.tsx`
- `packages/visual-audit/manifests/event-filter-drawer-prototype-parity.ts`
- `apps/web/src/features/events/use-temporal-filter.ts`, `.test.ts`; `apps/web/src/features/discovery/use-discovery-list-mode.ts`, `.test.ts`
- `apps/web/src/app/[locale]/home-content.tsx`, `feed/feed-content.tsx`, `favorites/favorites-content.tsx`, `[platformSlug]/[username]/account-content.tsx`, `home-content.test.tsx`, `page.test.tsx`
- `apps/web/locales/en.json`, `id.json`; `apps/web/e2e/search.spec.ts`, `a11y.spec.ts`, `time-choices.spec.ts` (new)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (AD-71, AD-77, AD-78 status lines)
- `_bmad-output/implementation-artifacts/story-records/18-2-find-an-event-by-a-schedule-name-and-choose-a-day.md` (new), this story file, `sprint-status.yaml`

## Change Log

- 2027-01-02: Story 18.2 created (`bmad-create-story`), status ready-for-dev.
- 2027-01-02: Implemented by `bmad-dev-story`: domain header time and one-leaf keyword, Scout fields and rules version 2, five-choice control with date input, web hook and list mode, locales, tests; status review. Open items (no browser): e2e runs, parity ledger pins, 320 px check, preview URL.

### Review Findings

Code review 2027-01-02 (`bmad-code-review`, commit 8950c3c, layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor). Detail and dismissed items: the story record file.

- [x] [Review][Decision] Date chip "pending" state: owner chose "clear pending on reset, keep the rest" (2027-01-02); now the patch below
- [x] [Review][Decision] Open gates: owner chose status `in-progress` until the gates run; the follow-up round runs the browser checks in the cloud container (Chromium, Playwright) and unticks any task or check that does not run; the Vercel preview look stays with the owner
- [ ] [Review][Patch] Pending Date state must end on another chip, a Reset that leaves `value` null, or blur with no day chosen; add a test for Reset while pending [`TemporalFilterToggle.tsx:43-50`]
- [ ] [Review][Patch] Follow-up round: run parity pins (`parity:report`), e2e (`search`, `a11y`, `time-choices`), 320 px and 200% zoom; add a test that dropping an invalid `?temporal=` moves neither focus nor scroll; untick tasks 4.3/5 and Deliverables that do not run
- [ ] [Review][Patch] Typing a year by hand (`0002`, `0202`) passes `isCalendarDate` and is `< today`, so it drops to Any and closes the input mid-edit; ignore years below 1000 [`TemporalFilterToggle.tsx:77-89`]
- [ ] [Review][Patch] Past-day fallback unmounts the focused date input and focus falls to body; move focus to the checked chip and add a test [`TemporalFilterToggle.tsx:79-85`]
- [ ] [Review][Patch] A second identical past-date notice is not announced (same string in the live region); clear then set it [`TemporalFilterToggle.tsx:82`]
- [ ] [Review][Patch] Chosen day text has no year, so `5 Jan` in 2028 is ambiguous; add the year when it differs from today's [`TemporalFilterToggle.tsx:19`]
- [ ] [Review][Patch] `catalogue-version.test.ts` builds its pattern from the constant and no longer pins the value; keep a literal `2` [`apps/backend/src/schema/catalogue-version.test.ts:32`]
- [ ] [Review][Patch] Completion Notes say visual-audit is "green"; the manifests were not run (no browser). Correct the claim [story file, Completion Notes]
- [ ] [Review][Patch] Nits: static import in `header-time-builders.test.ts` AI-keyword test; unused `'2037-04-07'` in the DB test's `withTime` type; scope the DB test's cleanup to created ids [`header-time-builders.test.ts`, `event-text-search-display-dates.db.test.ts`]
