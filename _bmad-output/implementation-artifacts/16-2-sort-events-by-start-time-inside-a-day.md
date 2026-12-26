# Story 16.2: Sort events by start time inside a day

## Story Details

- Epic: 16 (Scout)
- Story ID: 16.2
- Story key: `16-2-sort-events-by-start-time-inside-a-day`
- Status: done
- Process tier: Full (it changes the order of the most used query for every list)
- Slice: C19 (wave 1, second of two: 16.1, then 16.2). 16.1 is `done`; this story shares no file with it (contracts 11).
- Depends on: none. Best merged before Story 15.7 (contracts 12.1). Stories 16.9 and 16.10 read the day rule (`resolveEventSortDay`) later.

## Story

As a user,
I want the events of one day in order of start time,
so that the nearest event comes first.

## Acceptance Criteria

Source: `epics.md`, "Story 16.2" (AC 1 to 5, kept in meaning); `scout-shared-contracts.md` 6.4, 11 and 12.1; spine AD-70; PRD FR162 (3.1 and 3.23). Where this file and the contracts differ, the contracts win, and a change to a shape is made in the contracts first (contracts, opening paragraph). AC 6 and 7 only spell out what the epic and the contracts already require.

1. **The default order is date, then start time, then id.** Given any list in the default order (Discovery search, Feed, account pages, Archive, the post's event list, and the date order of `Query.discovery`), events come by date, then start time, then event id. An event without a time comes after the timed events of its day. A month-only event (`date_precision = 'month'`) comes after the dated events of its month (AD-70 rule 1). Each of the three subqueries (next upcoming, main, earliest) returns **one timestamp**, so the time always belongs to the schedule that gives the date. This is tested with an event whose next schedule has no time and whose main schedule has one: it sorts as an untimed event of the next schedule's day, never at the main schedule's time (no second `COALESCE` for the time).
2. **Lists with their own order do not change.** The calendar's single-date order (the pinned-date branch, `collectExactDates`), favorites (`sortByFavoritedAt`), History, and the ranked Discovery lists (stored or shared order) keep their order; their existing tests stay green **without edits**. `nextDateSortSql` stays, because the Discovery candidate loader (`load-candidates.ts`) uses it.
3. **One day rule in code and in SQL.** `selectDisplaySchedule(schedules, now?, viewerTimezone?)` takes the viewer's zone (absent zone = the UTC day, as today) and learns the month rule. `resolveEventSortDay(schedules, now, viewerTimezone)` exists in `packages/domain` (contracts 6.4, exact shape). `SelectableSchedule` gains `datePrecision?: string | null`. A **parity test** runs both against the SQL order on shared fixtures, with instants just before and after local midnight in `Asia/Jakarta` and in a zone west of UTC.
4. **The date on a card is the date the list is sorted by.** Every page that renders `EventListView` passes the viewer's zone through a new `viewerTimezone?: string` prop (the six pages listed in Task 6). `EventListView` does not read it from `useScopedTimezone()`. The correction of `selectCardDisplaySchedule` for flagged label rows (Story 11.14) is kept.
5. **Paging is stable.** Paging over events with equal date and equal time (two or more events with the same key) repeats and skips none (`events.id` stays the last key). The existing `events-default-order-tiebreak.test.ts` stays green and a new case covers equal date **and** equal time.
6. **The cost is recorded and bounded.** This story file records an `EXPLAIN (ANALYZE, BUFFERS)` of the real resolver's order query **before and after** the change, on about 30,000 events (about 60,000 schedules), in the Completion Notes. If the "after" is more than 20% slower than the "before", the story stops and goes to the owner (no merge, no workaround).
7. **Nothing else ships.** No migration, no new index (AD-70 rule 4), no GraphQL type or field, no new endpoint, no locale key, no analytics event, no new component or hook. The request documents of the lists are not changed (see Dev Notes, "Archive").

## Tasks / Subtasks

- [x] **Task 1: Start from a current master and record the "before" cost** (AC 6)
  - [x] `git fetch origin master` and merge `origin/master` into the working branch (merge, never rebase). Then `git log origin/master -5 -- apps/backend/src/lib/events/event-list-conditions.ts "apps/web/src/app/[locale]/home-content.tsx"`: contracts 12.1 says 16.2 edits the order function alone; if Story 15.6 or 15.7 touched either file, read its change first.
  - [x] Build the synthetic data set **in a scratch database or scratch schema only** (never the shared test database, never production): about 30,000 events with about 60,000 schedules, three quarters active, many sharing a date and some a time, a few `month` rows, some with several schedules. Keep the seed script outside the repository (`private/` is gitignored) or delete it after.
  - [x] Capture the order query the real resolver builds (`Query.events`, default order, `limit` 20 and 1,000, ids only, and the Discovery date read) and run `EXPLAIN (ANALYZE, BUFFERS)` **before any code change**. Record plan shape, planning and execution time, buffers.
- [x] **Task 2: Domain: `resolveEventSortDay` and the new `selectDisplaySchedule`** (AC 1, 3)
  - [x] `packages/domain/src/events/selectDisplaySchedule.ts`: third optional parameter `viewerTimezone`, the day is `resolveTodayISO(now, viewerTimezone)` when a zone is given, else the UTC day (as today). Add `datePrecision?: string | null` to `SelectableSchedule`. The month rule: a `month` row sorts by `COALESCE(display end, display start)` with the `23:59:59.999999` marker; a row without a time uses `23:59:59.999998`. Mirror the SQL by `datePrecision === 'month'` alone (do not call `getMonthDateParts`; it returns `null` for a malformed month row, the SQL does not).
  - [x] `packages/domain/src/events/event-sort-day.ts` (new): `EventSortDay` and `resolveEventSortDay` exactly as contracts 6.4 (`kind`, `date` = the display start date, for a month its first day, `startTime`, `sortKey`). Export it from `packages/domain/src/events/index.ts`.
  - [x] Time text shapes: Postgres `time` reaches the web as `HH:MM:SS` and may carry fractions; fixtures also use `HH:MM`. Normalise to one comparable shape inside the module so `18:30` and `18:30:00` sort alike; an unreadable string counts as "no time". One function builds the sort key for both exports (no second copy).
  - [x] Tests (100% lines, statements, functions and branches, `packages/domain/.c8rc.json`): `event-sort-day.test.ts` and new cases in the `selectDisplaySchedule.*.test.ts` files (zone given and absent, day just before and after local midnight, month row, untimed row, `HH:MM` vs `HH:MM:SS`, no flagged row, invalid zone, no schedules). Existing expectations stay as they are, **except** a case whose chosen row changes because a month row now sorts by its last day: that change is AD-70's, edit the expectation with a comment and list it in the Dev Agent Record. (`home-content.test.tsx` also had one expectation changed; see the Implementation record.)
  - [x] `pnpm --filter @festgrid/domain build` before running backend or web tests: they read the built `dist`.
- [x] **Task 3: `selectCardDisplaySchedule` passes the zone on** (AC 3, 4)
  - [x] `packages/domain/src/events/select-card-display-schedule.ts`: the existing third parameter (`fallbackTimezone`) is also the viewer's zone handed to the base chooser, `select(pool, now, fallbackTimezone)`; the type of `select` follows the new signature. Where the correction compares a row's end with `utcToday`, it uses the **same day the chooser used** (the viewer's day when a zone is given, else the UTC day), so the two cannot disagree. Keep the label-row logic as it is (skip an over label row, rescue an active one).
  - [x] Existing tests in `select-card-display-schedule.test.ts` pass without a zone as before; add cases with a zone (east and west of UTC, around local midnight), including a month row beside a day row.
- [x] **Task 4: SQL: `nextSortTimestampSql` and the default order** (AC 1, 2, 5)
  - [x] `apps/backend/src/lib/events/event-list-conditions.ts`: add `nextSortTimestampSql(alias)` beside `nextDateSortSql` (which stays unchanged): `nextDateSortSql(alias)` plus `time '23:59:59.999999'` for a `month` row, else plus `COALESCE(alias.event_start_time, time '23:59:59.999998')`. `date + time` is a `timestamp` (no zone): it is only ordered, never compared with a `timestamptz`.
  - [x] `buildDefaultEventDateOrder(today)`: each of the three subqueries selects and orders by `nextSortTimestampSql(sN) ASC` (drop the separate `event_start_time ASC NULLS LAST` key), the outer `COALESCE(s2, s3, s4) ASC, events.id ASC` is unchanged. Rewrite the comment block (it still says "date" and points at the old tie-break) and keep `selectDisplaySchedule.ts`'s header comment in sync.
  - [x] Do **not** touch the pinned-date branch in `resolvers.ts` (`s5` to `s7`), `sortByFavoritedAt`, `load-candidates.ts` or the ranked Discovery code. The change reaches `Query.events` and the date order of `Query.discovery` only through `buildDefaultEventDateOrder`. (One comment elsewhere in `resolvers.ts` was reworded; no code changed there.)
  - [x] Update `event-list-conditions.test.ts` (it pins the old SQL text of the order on purpose; the new text is pinned the same way: three timestamp subqueries, the markers, `events.id` last).
  - [x] Real-database order cases (AC 1): timed before untimed of one day; next schedule untimed and main schedule timed; a month row after the dated rows of its month; `HH:MM` and `HH:MM:SS` rows in one day; an event that is still running (start before today, end today or later) stands under its start date, above today's events (owner, 2026-12-25, approval of the prototype).
- [x] **Task 5: Parity test and paging test** (AC 3, 5)
  - [x] `apps/backend/src/lib/events/event-sort-order.parity.test.ts` (name may differ): the same fixture events are sorted by the database (`buildDefaultEventDateOrder(resolveTodayISO(now, zone))`) and by the domain (`resolveEventSortDay(...).sortKey`, then event id) and the two id sequences must be equal. Instants: just before and just after local midnight in `Asia/Jakarta` (UTC+7: 16:59:59Z and 17:00:00Z) and in a zone west of UTC with no daylight saving (`Pacific/Honolulu`, UTC-10: 09:59:59Z and 10:00:00Z). A fixture event ends on the boundary day so the viewer's day changes which schedule is the next one. Clean up what the test created (row-count ratchet, see Testing Requirements).
  - [x] `events-default-order-tiebreak.test.ts`: a new case with several events of equal date **and** equal time, paged with a small `limit`: every event once, none skipped; the old case stays.
  - [x] Read `load-candidates.test.ts` case "startDate is the date the list sorts by": it compares the loader's (start date, id) order with `buildDefaultEventDateOrder`. If its fixtures give two day-rows the same date and different times it turns red because the list now sorts by time too. That is the only test of this file allowed to change, and only its comparator (date, time, id); say so in the Dev Agent Record. Every other discovery test stays green without edits (AC 2).
- [x] **Task 6: Web: the viewer's zone reaches every list** (AC 4)
  - [x] `packages/ui/src/features/events/EventListView.types.ts` and `EventListView.tsx`: new prop `viewerTimezone?: string`; remove `useScopedTimezone()` from this component; call `selectCardDisplaySchedule(event.schedules ?? [], new Date(), viewerTimezone, selectDisplaySchedule)`. Update its doc comment (contracts 6.4: "no page sets that zone today").
  - [x] Pass `viewerTimezone={timezone}` (the value of the existing `useViewerTimezoneState()` / `useViewerTimezone()` hook of the page, a string) in: `home-content.tsx`, `feed/feed-content.tsx`, `favorites/favorites-content.tsx`, `archive/archive-content.tsx`, `[platformSlug]/[username]/account-content.tsx`, `posts/.../events/post-events-content.tsx` (under `apps/web/src/app/[locale]/`).
  - [x] `home-content.tsx` (line about 405): the distance pick `selectCardDisplaySchedule(event.schedules ?? [], new Date(), cardTimezone)` must pick the same row as the card, so it passes the viewer's zone (`timezone`) and `cardTimezone` (`useScopedTimezone()`) is removed if nothing else uses it. Contracts 12.1: 16.2 goes before Story 15.7; if 15.7 has rewritten this list, it keeps the zone argument.
  - [x] A source-scan ratchet in `apps/web/src` (precedent: `registration-contact.ratchet.test.ts`, helper `test-support/ratchet-ast.ts`): every `<EventListView` in `apps/web/src` passes `viewerTimezone`. It fails for a page that forgets it, and it names the file.
  - [x] `EventListView` test: with a fixed `now` (`vi.setSystemTime`) just after local midnight in `Asia/Jakarta` and a schedule that ended on the previous local day plus a later schedule, the card shows the later schedule's date when `viewerTimezone="Asia/Jakarta"` and the earlier one when the prop is absent. Existing `EventListView*.test.tsx` and `EventCard.timezone.test.tsx` stay green (`home-content.test.tsx` had one expectation changed, see the Implementation record); the case at `EventListView.test.tsx` that wraps the list in `ScopedLocaleProvider timezone="UTC"` still passes as it is.
- [x] **Task 7: Cost check and documentation** (AC 6, 7)
  - [x] Run the same `EXPLAIN (ANALYZE, BUFFERS)` as in Task 1 after the change, on the same data. Write both results into the Completion Notes (plan shape, planning and execution times, the ratio). More than 20% slower: stop, do not merge, report to the owner. Note that AD-70 rule 4 records that the date-only query already grows with the number of active matching events; compare like with like.
  - [x] `docs/infrastructure/2-backend.md`: change the sentence(s) that say the list's default order is a date (the Discovery read paragraph, "the default date order") so they say date, then start time, then id. No new section, no diagram change (no service, queue, Lambda or library is added).
  - [x] Drop the scratch database or schema and the seed script.
- [x] **Task 8: Verify** (AC 1 to 7): see the Verification Plan.

### Review Findings

Code review 2026-12-25 (`bmad-code-review`, range `d538d09c..84eacf53`, three layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor). No decision-needed finding; no high or medium finding remains. 2 patch (low), 4 defer, 20 dismissed as noise or by-design.

- [x] [Review][Patch] Parity test: add a fixture whose flagged row has display dates different from its real dates (a registration label row: `display_end_date` null, real end date set) and a month row with no end date, so AC 3 covers the one place where `scheduleEndDate` could differ from `COALESCE(display_end_date, display_start_date)` [apps/backend/src/lib/events/event-sort-order.parity.test.ts:20] — fixed: fixtures `registration-label-ends-06-10` (stage `registration`, real end 06-10, ends on the boundary day) and `month-no-end-date`
- [x] [Review][Patch] Misleading comment: the parity test header says `EventListView` uses `resolveEventSortDay` (it calls `selectCardDisplaySchedule`, which calls `selectDisplaySchedule`); say so [apps/backend/src/lib/events/event-sort-order.parity.test.ts:10] — fixed: header now says so
- [x] [Review][Defer] The label-row rescue sort in `selectCardDisplaySchedule` still orders by `localeCompare` on the start date and the raw `eventStartTime` (`'99'` for none), not by the shared sort key (`09:00` and `09:00:00` compare unequal, no month rule) [packages/domain/src/events/select-card-display-schedule.ts:59] — deferred, the Story 11.14 logic that AC 4 says to keep as it is; only reached when a flagged label row is rescued
- [x] [Review][Defer] A page left open past the viewer's midnight renders cards with `new Date()` while the loaded order used the day of the fetch, so a card can show the next schedule before the list is refetched [packages/ui/src/features/events/EventListView.tsx] — deferred, the same gap existed with the UTC day; fixing it needs a shared "list instant"
- [x] [Review][Defer] A schedule payload without `datePrecision` (a list document that does not select it) reads a month row as a day row at its first day [packages/domain/src/events/schedule-sort-key.ts:44] — deferred, AC 7 keeps the list documents unchanged; the Archive card shows a date only
- [x] [Review][Defer] A stored time of `24:00:00` is valid in Postgres (SQL: next midnight) and counts as "no time" in the domain; no writer produces it [packages/domain/src/events/schedule-sort-key.ts:25] — deferred, not reachable from extraction today

### Review Findings (round 2)

Code review 2026-12-25 (`bmad-code-review`, round 2, the last; range `a2a2e29c..HEAD`, whole story diff; three layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor). No decision-needed finding; no high or medium finding remains. Round 1's two patches are really fixed (checked in the code: parity fixtures `registration-label-ends-06-10` and `month-no-end-date` exist and the generated columns make `scheduleEndDate` equal `COALESCE(display_end_date, display_start_date)` for a label row; the header comment now names `selectCardDisplaySchedule`). Nothing new is deferred, so no `deferred-work.md` or backlog entry. 2 patch (1 low, 1 nit), 0 new defer, about 30 dismissed.

Rules read: this session: `project-context.md`, `backend-database.md`, `security.md`, `testing.md`, `frontend-ui.md`. Blind Hunter: `project-context.md`, `backend-database.md`, `testing.md`, `frontend-ui.md` (no `security.md`, not required for its scope). Edge Case Hunter: `project-context.md`, `backend-database.md`, `testing.md`, `security.md`. Acceptance Auditor: `project-context.md`, `backend-database.md`, `testing.md`, `frontend-ui.md`.

- [x] [Review][Patch] Text that contradicts the code or the diff, one finding for every place (low): (1) `resolvers.ts` is said to be untouched but the diff rewords one comment in it (disclosed only in the Implementation record and the File List): Dev Notes "Current code state" ("read, **not edited**"), File Change Plan ("Not touched: `resolvers.ts`"), Task 4 ("Do **not** touch ... `resolvers.ts`"); say "comment only" in each place, or drop the hunk. (2) The File Change Plan and Project Structure Notes omit four files that are in the diff and the File List: `packages/domain/src/events/schedule-sort-key.ts`, `selectDisplaySchedule.viewer-day.test.ts`, `apps/backend/src/schema/events-default-order-start-time.test.ts`, `apps/web/src/app/[locale]/home-content.test.tsx`. (3) Task 6 and the Verification Plan say existing `EventListView*`/page tests "stay green without edits" and Task 2 names the month-row case as the one allowed change; `home-content.test.tsx` was edited too (a second changed expectation, recorded only in the Implementation record). (4) `_bmad-output/project-rules/frontend-ui.md` ("Dummy-date label", Story 11.14) still says `selectCardDisplaySchedule` corrects `selectDisplaySchedule`'s "UTC-day choice" and "the backend sort stays on UTC"; since this story the chooser counts the viewer's day when a zone is given (and the backend sort counts the viewer's day), so reword it in the same pull request. [story file, `frontend-ui.md`] — fixed by the root (owner, 2026-12-25): the statements now say "comment only", the four files and the changed `home-content` expectation are recorded, and the `frontend-ui.md` sentence is reworded.
- [x] [Review][Patch] Ratchet comment is wrong about its own behaviour (nit): in `event-list-view-viewer-timezone.ratchet.test.ts`, the comment on `EXPECTED_PAGES` says a page added later "is found by the scan", but the first case asserts exact equality, so a seventh page fails that case until the list is edited; and `viewerTimezone={undefined}` passes the scan (attribute present). Reword the comment (and optionally reject an `undefined` literal) [apps/web/src/event-list-view-viewer-timezone.ratchet.test.ts:709] — fixed by the root (owner, 2026-12-25): the comment is reworded; no logic change.

Dismissed, with the reason (none is raised again):

- Blind Hunter "the web may never receive `datePrecision` or `eventStartTime`": wrong, `getEvents`, `getEventsForCalendar`, `getEventsForMyCalendar` and `getArchivedEvents` select `datePrecision`; `getArchivedEvents` has no `eventStartTime` by design (Dev Notes "Archive", AC 7). "Possible import cycle through `buildEventsQueryCondition.js`": checked, it imports none of the chooser files.
- Label-row rescue sort still on the old key, and its test not exercising the rescue: already deferred in round 1 (Story 11.14 logic kept by AC 4); the domain coverage gate covers the branch through the older tests.
- `24:00:00` / `23:59:60` differs between SQL and domain: already deferred in round 1.
- A card re-picked with `new Date()` after the viewer's midnight, and paging across the viewer's midnight: the same class as the round 1 defer ("list instant"); the date key had the same gap before this story.
- Pinned-date branch (`s5` to `s7`) keeps `event_start_time ASC NULLS LAST`: required by AC 2 (calendar single-date order unchanged).
- Wall-clock times of different venue zones tie in the sort: AD-70 rule 1 chooses a zone-less timestamp; not a defect of this story.
- A running event stands under its start date, so a later day label could show a past date: owner decision of 2026-12-25 (approval of the prototype); the day labels are Stories 16.9 and 16.10.
- Domain `scheduleEndDate` against SQL when a flagged row has a null display end and a different display start: the generated columns give a label row `display_start_date = COALESCE(event_end_date, event_start_date)`, the case the round 1 fixture now pins; the old chooser read the same fields.
- Same-key rows inside one event: input order in the domain, arbitrary in SQL; the event order is unaffected and the old code had the same property.
- No performance evidence: wrong, AC 6 `EXPLAIN` before and after (ratios 0.91 and 0.99) is in the Completion Notes; the Discovery date read shares the one fragment.
- Parity test circular on `resolveTodayISO`, SQL text pin restating the implementation, the spy-shaped two-argument call, `EventListView` dropping the scoped zone, `t.after` registered after the inserts, tests assuming an empty 2033 window: by design (contracts 6.4, Task 3, pre-clean by name prefix) or test hygiene below the bar; the row-count ratchet would flag a leftover.
- Legal docs: no change (no trigger applies to this round's review; the story's own Completion Notes record it).

## Dev Notes

### Planned-changes block and read-before-edit list

- Read before editing: `_bmad-output/project-context.md` and the area files `backend-database.md` and `security.md` (`apps/backend`), `frontend-ui.md` (`apps/web`, `packages/ui`), `testing.md` (every test written here). `packages/domain` and `packages/shared-types` fall under the core file only. The story-creation session read all of them.
- **Planned changes in flight: Epic 11 and Epic 12 (CC-261124-vjh).** This story touches the list query's **sorting** and the event list, so its block in `project-context.md` applies: read `sprint-change-proposal-2026-11-24-registration-extraction.md` only if a rule below seems to contradict it. Nothing here touches the extraction prompt, schedule columns, registration, outbound links or geocoding. The date-precision and display-flag rules it relies on are already built (Stories 11.13 and 11.33; `date-precision-month-write.ratchet.test.ts` is not affected, nothing writes `'month'`).
- PRD: FR162 and Section 3.1 ("Default Order: Nearest Time First", line 39) and 3.23 (line 527 and 530: an event still running stays under its past start date above today's events; no start time sorts after the timed events of the date `[ASSUMPTION]`; month-only events keep their place after the dated events of their month). Grep `FR162`; do not read the whole file.
- Spine: AD-70 (all four rules), AD-65 rule 3 (the order ends in the unique `events.id`), AD-58 (display rows and month precision), AD-2 (no new endpoint).
- **Decisions (owner, 2026-12-25, `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C19.md`, section "Story 16.2"):** event search sorts by the nearest time by default; an event that is still running stands under its start date (approval of the prototype). Both are what AD-70 and the PRD already say, so they are rules here, not open choices. Batch decisions that touch this story: the shared-contracts conventions come first; the account is not part of a Scout filter (not relevant here).

### Current code state, what this story changes, what must be preserved

- `apps/backend/src/lib/events/event-list-conditions.ts` (UPDATE, 226 lines): `nextDateSortSql(alias)` gives a date (a `month` row: the last day of its month, else the display start date). `buildDefaultEventDateOrder(today)` is `COALESCE(s2, s3, s4) ASC, events.id ASC`, where s2 is the next upcoming row (`is_display` and `COALESCE(display_end_date, display_start_date) >= today`), s3 the main flagged row, s4 the earliest flagged row; each subquery orders by the date and then `event_start_time ASC NULLS LAST`, but **returns only the date**, so the time never reaches the outer key (this is why today's order is date only). Change: each subquery returns the timestamp of `nextSortTimestampSql`. Preserve: the three-step chain and its conditions, `is_display` filters, `events.id` last (AD-65 rule 3, BUG-090), the exported names (`flaggedOrNoFlaggedRowSql`, `pastRowRangeSql`, `buildEventFieldMap`, `mainSchedulesOnly`, `eventListRowProjection`, `nextDateSortSql`) and their SQL text.
- `apps/backend/src/schema/resolvers.ts` (comment only: one stale comment was reworded, no code line; contracts 11 gives 16.2 no code line here): `Query.events` uses `buildDefaultEventDateOrder(today)` in the `else` branch (about line 4284), with `today = resolveTodayISO(now, viewerTimezone)`; the pinned-date branch (`s5` to `s7`, about lines 4230 to 4272) and `sortByFavoritedAt` stay as they are. `Query.discovery` reaches the same function through `read-pipeline.ts` (`loadDatePage`).
- `apps/backend/src/lib/discovery/load-candidates.ts` (read, **not edited**): its lateral pick orders by `nextDateSortSql('s'), s.event_start_time ASC NULLS LAST, s.id ASC`; the candidate set and `startDate` are unchanged.
- `packages/domain/src/events/selectDisplaySchedule.ts` (UPDATE, 109 lines): picks the display row: the earliest-start upcoming row (end >= UTC today), else the main row, else the earliest start; ties by `eventStartTime` NULLs last; flagged mode (`isDisplay`) reads `displayStartDate`/`displayEndDate`; it does not know month rows (it sorts a month row by its **first** day, unlike the SQL, which uses the last) and it counts the UTC day. Change: viewer's day, month rule, one sort key shared with `resolveEventSortDay`. Preserve: the three modes (flagged, real-date), the null return rules, and the `T extends SelectableSchedule` generic.
- `packages/domain/src/events/select-card-display-schedule.ts` (UPDATE, 57 lines): wraps the chooser; skips an over label row, rescues an active one (Story 11.14). Preserve all of that.
- `packages/ui/src/features/events/EventListView.tsx` (UPDATE): reads `useScopedTimezone()` (always `undefined` in production, no page sets it) and calls `selectCardDisplaySchedule`. Change: the `viewerTimezone` prop replaces it. Preserve the rest of the card mapping untouched: `Story 16.10` later turns that mapping into a function both lists use, and it owns that change.
- Pages (UPDATE, one prop each): the six files of Task 6; each already holds the viewer's zone from `useViewerTimezoneState()` or `useViewerTimezone()` (`apps/web/src/features/events/use-viewer-timezone.ts`).
- **Archive:** `getArchivedEvents` does not request `eventStartTime` or the schedule zone. The card shows a date only, so choosing between two rows of the **same date** cannot change what the card shows. The document is **not** changed (AC 7); the `queries.graphql.test.ts` pins stay as they are. Feed, Discovery, account and post pages use `getEvents`, which has `eventStartTime` and `datePrecision`.
- No sweep or Lambda reads the default order: only `Query.events` and `Query.discovery` call `buildDefaultEventDateOrder` (checked by grep: `resolvers.ts`, `read-pipeline.ts`, tests).

### The key, in one place

`sortKey` (domain) and the SQL timestamp are the same value: `<sort date>T<time>`.

| Row | Sort date | Time |
|---|---|---|
| day row with a start time | `display_start_date` | its `event_start_time` |
| day row without a start time | `display_start_date` | `23:59:59.999998` |
| `month` row | `COALESCE(display_end_date, display_start_date)` (the last day) | `23:59:59.999999` |

The three subqueries and their conditions are unchanged (next upcoming, then main, then earliest). `EventSortDay.date` is the **display** date for a label: the display start date, for a month its first day; `sortKey` uses the sort date above. Known and unchanged (contracts 6.4): an event with one schedule that ended earlier today and a later one is still sorted under today.

### Implementation record (Story 16.2, dev)

Where the code differs from the plan above (no AC changed in meaning):

- **One new internal domain file, `packages/domain/src/events/schedule-sort-key.ts`** (not in the File Change Plan; not exported from the barrel): it holds the one sort key (`scheduleSortKey`), the time normaliser, the start/end/sort-date readers and `compareSortKeys`. `selectDisplaySchedule` and `resolveEventSortDay` both use it, which is how "one function builds the sort key for both exports" (Task 2) is met without an import cycle. Keys are compared by code unit (`<`), never `localeCompare`.
- **Month fallback in flagged mode** reads `displayEndDate ?? displayStartDate ?? eventEndDate ?? eventStartDate`: the SQL's `COALESCE(display_end_date, display_start_date)`, with the real dates only for a payload that has no display columns.
- **`selectCardDisplaySchedule` calls the base chooser with two arguments when no zone is given** and with three when one is, so an existing caller's spy (`EventListView.display-schedule.test.tsx`, `toHaveBeenCalledWith([...], expect.any(Date))`) stays green without an edit.
- **`resolvers.ts`:** only a stale comment (the `Query.events` default-order block said "tie-break on event_start_time ASC NULLS LAST") was reworded. Contracts 11 gives 16.2 no code line there; no code changed, so the file's other owners are not affected.
- **Existing expectations changed on purpose (both are consequences of the story, not of a free choice):** (1) `select-card-display-schedule.test.ts`, "Story 11.33 part B review: a mixed list": a displayed month row (2027-05-01 to 2027-05-31) beside a day row on 2027-05-20 used to win (sorted by its first day); under AD-70 it sorts by its last day, so the day row wins (comment added in the test). (2) `apps/web/src/app/[locale]/home-content.test.tsx`, "a row without a resolved zone is picked in the card zone": its premise was a scoped provider's zone, which `EventListView` no longer reads (AC 4); the case now sets the viewer's zone through a mock of `useViewerTimezoneState` and expects the same line. `ScopedLocaleProvider` is no longer imported there.
- **Unchanged, no edit needed:** `load-candidates.test.ts` (its fixtures do not give two day rows one date with different times, so the comparator was not touched), `EventListView*.test.tsx` (existing), `EventCard.timezone.test.tsx`, the calendar single-date, favorites and ranked Discovery tests.
- **Discovery date read:** `read-pipeline.ts` calls the same `buildDefaultEventDateOrder` fragment, so its plan is the plan measured below.

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-16-readiness.md` exists and is `swept: true` (2026-12-25), so Gate 1 and Gate 3 were not re-run for this story. It is that report's finding **G3-6** ("the cards call `selectCardDisplaySchedule`, not `selectDisplaySchedule` as AD-70 says, and get no viewer zone: zone passed by every page", assigned to 16.2). The report lists no new prerequisite story: "No gap without an owning story".
- **Gate 2 (UI complexity and reusability):** not applicable, no subagent call was made (same treatment as Stories 15.2 and 16.1). The only UI change is one optional prop on an existing component and the pages that pass it; no component, hook, label, locale key or visual change is added, and nothing here is reusable beyond `resolveEventSortDay`, which is domain logic (below).
- **Lightweight guard (anything outside the sweep?):** no new external service, queue, Lambda, schedule, library, table, column, endpoint or environment variable. The order function is one existing function; the day rule is a pure domain function (no DB, no Node-only import) and is frontend-safe. **No gap found; no prerequisite story, no `sprint-status.yaml` entry and no `epics.md` section added.**
- **Infrastructure shard check** (`docs/infrastructure/index.md`, `2-backend.md`): only the list-order sentence of the backend shard changes (Task 7). No SQS queue, Lambda, EventBridge or API Gateway change, so the three-queue and AI Gateway rule is not touched. `architecture-diagram.md` and `high-level-overview.md` need no change.
- **Cloud or external service setup:** none, so `SETUP_WALKTHROUGH.md` is not touched.
- **Epic 15 overlap (contracts 12.1):** the order function is edited by this story only; Stories 15.6 and 15.7 run the order tests afterwards. `home-content.tsx` and `feed-content.tsx` get one prop each; Story 15.7 rewrites the list in `home-content.tsx` and must keep the zone argument if it lands after this story.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch to repair, no migration.**

| Thing | Database | TypeScript | GraphQL / API |
|---|---|---|---|
| start time | `schedules.event_start_time` `time` (nullable) | `eventStartTime?: string \| null` (`HH:MM:SS`, may have fractions) | `getEvents` selects it; `getArchivedEvents` does not (not needed, see Dev Notes) |
| display dates | `display_start_date`, `display_end_date` `date` (generated, null for an unflagged row) | `displayStartDate`, `displayEndDate: string \| null` (`yyyy-mm-dd`) | selected by every list document |
| precision | `date_precision` `text`, CHECK `day` or `month` | `datePrecision?: string \| null` (new on `SelectableSchedule`; `DATE_PRECISIONS` in shared-types) | selected by every list document (pinned in `queries.graphql.test.ts`) |
| sort key | `date + time` = `timestamp` (no zone), only in `ORDER BY` | `sortKey: string` (`yyyy-mm-ddTHH:MM:SS.ffffff`), compared as text | never sent |
| viewer's day | `today` string argument of `buildDefaultEventDateOrder` | `resolveTodayISO(now, zone)` | the `timezone` argument of `Query.events` (unchanged) |

- **Impacted fields/contracts:** `SelectableSchedule` (one optional field), `selectDisplaySchedule` and `selectCardDisplaySchedule` signatures (an optional parameter each: every existing call still compiles), `EventListViewProps` (one optional prop), the new `EventSortDay`.
- **Required DB migration changes:** none. `date + time` is exact to the microsecond (`time` and `timestamp` both have microsecond precision), so the two markers `...999998` and `...999999` are representable and cannot collide with a stored time except `23:59:59.999998` or later, which no schedule has.
- **Backward compatibility and rollout:** the order changes at once for every list; there is no flag. The web and the API are independent here: an old web with a new API shows the same date with a different order inside a day, a new web with an old API shows the viewer's day. Both are harmless, so this is **one pull request**; the "two pull requests, API first" rule of the epic does not apply (no new API field).
- **Verification checks:** the parity test (database order equals `resolveEventSortDay` order on shared fixtures, around local midnight in two zones), the real-database order cases, the paging case, and the `EXPLAIN` before and after.

### State management and async loaders

- **State:** none added. The viewer's zone is **Server State (React Query)** already (`useMeQuery` inside `useViewerTimezoneState`); it only becomes a prop. No URL State (nuqs) and no Client Global State (zustand) is added.
- **Loaders:** none added. The lists keep their Non-Blocking skeleton for the first load and the localized spinner for infinite scroll; `EventListView` changes no loading state. No Blocking loader applies.
- No analytics event (AD-5) and no `next-intl` key (AD-6) is added.

### Package boundaries

- **Reusable function or mechanism:** `resolveEventSortDay` and the shared sort key are pure (no DB, ORM or Node-only import, no React), so they live in `packages/domain/src/events/` as the contracts say. Stories 16.9 and 16.10 reuse them for day labels. 100% unit coverage applies (testing.md).
- **The SQL stays in `apps/backend`** (`event-list-conditions.ts`): it needs `drizzle-orm`, so it never moves to `packages/domain`. Domain holds the portable rule, the backend holds its SQL form, and the parity test is what keeps them equal.
- State management stays in `apps/web`. No `packages/ui` component is created (the prop is on an existing one); zod, ajv, Firebase, react-query, nuqs, zustand and Playwright are not touched.
- `packages/domain` is built to `dist`: relative imports end in `.js` there; run `pnpm --filter @festgrid/domain build` before the backend or web tests (the backend and `packages/ui` read the built package).

### Previous story intelligence

- **Story 16.1 (done, same slice)** shares no file with this story (contracts 11). Its lessons that apply: rolled-back or cleaned-up writes in every database test (row-count ratchet), a fixed clock in tests, extensionless imports in `packages/shared-types` (not touched here), and a pipeline checkpoint before code.
- **Story 11.33 (month precision) and Story 11.13 (display flags)** define what the three subqueries read; `nextDateSortSql` is Story 11.33's. **Story 11.14** owns the label-row correction that Task 3 keeps. **BUG-090** (`events-default-order-tiebreak.test.ts`) is why `events.id` stays last. **Story 15.4** moved the order into `event-list-conditions.ts`; `discovery-read-pipeline.ratchet.test.ts` pins that no other file defines the default visibility, so do not copy the order elsewhere.
- Existing tests to run and keep green: `event-list-conditions.test.ts` (edited), `events-default-order-tiebreak.test.ts` (extended), `lib/discovery/*.test.ts` (one comparator at most), `selectDisplaySchedule*.test.ts`, `select-card-display-schedule.test.ts`, `EventListView*.test.tsx`, `EventCard.timezone.test.tsx`, `wcag-automated.test.tsx` (it renders `EventListView`), `queries.graphql.test.ts` (unchanged).

### Git intelligence

Latest commits on this branch: `d93d6b1b` (pipeline ledger, Story 16.1), `0f7a4e25` (16.1 done), `f6c32854` (16.1 follow-up round). The last change to `event-list-conditions.ts` was Story 15.4's move; no commit on this branch touches the files of this story. `origin/master` has moved (status pull requests of Story 15.5 and a user-menu change): merge it first (Task 1).

### Latest technical information

No new library or version. PostgreSQL `date + time` returns `timestamp without time zone`; `time '23:59:59.999998'` is a valid microsecond literal in plain Postgres 16 and Supabase alike. `Intl.DateTimeFormat('en-CA', { timeZone })` (inside `resolveTodayISO`) gives `yyyy-mm-dd` and degrades to the UTC day for an invalid zone: the domain function relies on it and the SQL receives the resulting string, so both sides count the same day. Pick zones without daylight saving for the boundary cases (`Asia/Jakarta`, `Pacific/Honolulu`), so a fixture does not depend on the date of the run.

### Project Structure Notes

- New: `packages/domain/src/events/event-sort-day.ts` and its test, `apps/backend/src/lib/events/event-sort-order.parity.test.ts` (name free), one web ratchet test in `apps/web/src`.
- Updated: `apps/backend/src/lib/events/event-list-conditions.ts` (+ its test), `packages/domain/src/events/selectDisplaySchedule.ts`, `select-card-display-schedule.ts`, `index.ts` of `events` (+ their tests), `packages/ui/src/features/events/EventListView.tsx` and `.types.ts` (+ tests), the six pages, `apps/backend/src/schema/events-default-order-tiebreak.test.ts`, possibly one comparator in `apps/backend/src/lib/discovery/load-candidates.test.ts`, `docs/infrastructure/2-backend.md`.
- Conflicts or variances: the contracts say `EventListView` "does not take it from `useScopedTimezone()`", and `frontend-ui.md` says a component's own `timezone` prop, when passed, wins over the scoped context. The two agree on a prop; this story follows the contracts and reads **no** scoped zone in `EventListView` (a page that forgets the prop is caught by the ratchet of Task 6). Recorded as choice 1 of the approval gate.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 16 (Scout)" and "Story 16.2"]
- [Source: `_bmad-output/planning-artifacts/scout-shared-contracts.md`, sections 1, 2, 6.4, 11, 12, 12.1, 13]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-70, AD-65 rule 3, AD-58, AD-2]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`, G3-6 and "Parallel work"]
- [Source: PRD `prd.md`, FR162 (line 39), 3.23 (lines 527 and 530)]
- [Source: `_bmad-output/project-rules/backend-database.md` ("`Query.events` is the highest-traffic endpoint", "Schedule date precision", every `ORDER BY` ends in `events.id`), `frontend-ui.md` ("Schedule wall-clock -> instant", "Scoped locale/timezone context"), `testing.md` (100% domain coverage, row-count ratchet, time in tests)]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C19.md` (slice decisions, owner 2026-12-25)]
- [Source: `_bmad-output/implementation-artifacts/16-1-fix-the-scout-data-structure-tables-and-shared-types.md` (previous story, same slice)]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `frontend-ui.md`, `testing.md` (highest-traffic endpoint rule, order ends in `events.id`, month precision rule, schedule wall-clock rule, 100% domain coverage, row-count ratchet, time in tests)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-70, AD-65 rule 3, AD-58, AD-2
- [x] `_bmad-output/planning-artifacts/scout-shared-contracts.md` sections 1, 2, 6.4, 11, 12.1
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `packages/domain/src/events/selectDisplaySchedule.ts`, `select-card-display-schedule.ts`, `event-sort-day.ts` (new), `index.ts` (one export line); their tests; `docs/badges/domain-coverage.json` regenerated if coverage moves (`pnpm coverage:badge`).
- `apps/backend/src/lib/events/event-list-conditions.ts` and `event-list-conditions.test.ts`; `event-sort-order.parity.test.ts` (new); `apps/backend/src/schema/events-default-order-tiebreak.test.ts`; at most the comparator in `lib/discovery/load-candidates.test.ts`.
- `packages/ui/src/features/events/EventListView.tsx`, `EventListView.types.ts` and an `EventListView` test.
- `apps/web/src/app/[locale]/home-content.tsx`, `feed/feed-content.tsx`, `favorites/favorites-content.tsx`, `archive/archive-content.tsx`, `[platformSlug]/[username]/account-content.tsx`, `posts/[platformSlug]/[postType]/[platformPostId]/events/post-events-content.tsx`; one ratchet test.
- `docs/infrastructure/2-backend.md` (order sentence).
- Also changed, found during development: `packages/domain/src/events/schedule-sort-key.ts` (new), `packages/domain/src/events/selectDisplaySchedule.viewer-day.test.ts` (new), `apps/backend/src/schema/events-default-order-start-time.test.ts` (new), `apps/web/src/app/[locale]/home-content.test.tsx` (one changed expectation).
- `resolvers.ts`: comment only (one stale comment reworded).
- Not touched: `load-candidates.ts`, `read-pipeline.ts`, any `.graphql` document or schema file, `packages/database` (no migration), `packages/shared-types`, `apps/infrastructure`, `ci.yml`, locale files, `SETUP_WALKTHROUGH.md`, the architecture diagram, `epics.md`, the spine.

### Rule Mapping

- AD-70 rule 1 (one timestamp per subquery, markers, `events.id` last, no second `COALESCE` for the time) -> Task 4; AC 1.
- AD-70 rule 2 (the change is made in that one function; calendar pinned date, favorites, History and ranked lists unchanged) -> Task 4; AC 2.
- AD-70 rule 3 (day labels and cards take the date from `selectDisplaySchedule`, given the viewer's day and the month rule; parity test including local midnight) -> Tasks 2, 3, 5; AC 3, 4.
- AD-70 rule 4 (no new index; repeat `EXPLAIN` with the real resolver) -> Tasks 1 and 7; AC 6, 7.
- AD-65 rule 3 / BUG-090 (every `ORDER BY` on `Query.events` ends in `events.id`) -> Task 4, 5; AC 5.
- Contracts 6.4 (exact signatures, `viewerTimezone?: string` from every page, not from `useScopedTimezone()`) and 11 (file owners: only 16.2 edits the order, `selectDisplaySchedule.ts`, `select-card-display-schedule.ts`, `EventListView.tsx` zone prop; `feed-content.tsx` zone) -> Tasks 2 to 6.
- `backend-database.md`, "`Query.events` is the highest-traffic endpoint": no new per-row query or unconditional secondary query; the cost check is the `EXPLAIN` -> Task 7.
- `backend-database.md`, "Schedule date precision": a month row is never sorted by its first day -> Tasks 2, 4.
- `frontend-ui.md`, schedule wall-clock rule and scoped timezone context: the viewer's zone is a string from the existing hook, never rendered server-side -> Task 6.
- `testing.md`: 100% domain coverage (Task 2); row-count ratchet and no leftover rows (Tasks 4, 5); fixed `now` in every test (Tasks 2, 5, 6).
- Persistent rule "state management categorised": Server State only (State section). "Reusable mechanism in `packages/domain`": `resolveEventSortDay`. "Retrieving an event collection goes through the AD-1 DSL and AD-2 endpoint": unchanged, no new endpoint.

### Verification Plan

- Local: `pnpm --filter @festgrid/domain build`, then `pnpm --filter @festgrid/domain test` (c8, 100%), `pnpm --filter backend test` (through the row-count ratchet) or at least `npx tsx scripts/run-tests-with-row-count-ratchet.ts <file>` from `apps/backend` with `GEOAPIFY_API_KEY=test-geoapify-key` for each changed or new backend test, `pnpm --filter @festgrid/ui test` (and `test:tz` for the `EventListView` timezone case), `pnpm --filter web test`, `tsc` and lint for `@festgrid/domain`, `backend`, `@festgrid/ui`, `web`, and `pnpm --filter web build`.
- Order cases (real database): timed before untimed of one day; next schedule untimed with a timed main schedule; month row after the dated rows of its month; `HH:MM` and `HH:MM:SS` in one day; a running event under its start date above today's; equal date and time paged with a small `limit`.
- Parity: database order equals domain order on the shared fixtures at the four instants (Jakarta and Honolulu, just before and after local midnight).
- Unchanged: the calendar single-date, favorites and ranked Discovery tests pass with no edit (AC 2); list them in the Dev Agent Record with their result.
- `EXPLAIN` before and after on about 30,000 events (Tasks 1 and 7); the ratio is in the Completion Notes; over 20% slower stops the story.
- After the merge (owner step, not this story): open Discovery and one account page and check that two events of one day appear in time order, and that the date on a card is the date of its place in the list.

## Pre-Coding Approval Gate

State: **approved** by delegate: decider on 2026-12-25 (recorded in `decisions/s-C19.md`, Story 16.2, "Gate approval 2026-12-25"; source: spine AD-70, "The Default Event Order Is One Scalar Key per Event: Date, Then Start Time, Then ID"). The seven choices below were accepted as written.

- [x] Scope confirmation: AC 1 to 7 as written; one SQL function, one domain rule, one UI prop and its six callers, tests and one docs sentence; no migration, GraphQL, document, index, locale key, analytics event, new component or infrastructure change.
- [x] Architecture and boundary confirmation: one timestamp per subquery, `events.id` last, the SQL stays in `apps/backend` and the portable rule in `packages/domain`, the calendar pinned-date branch, favorites, History and the ranked lists untouched, no new endpoint (AD-2), no new index (AD-70 rule 4).
- [x] Testing plan confirmation: the Verification Plan, with 100% domain coverage, the parity test around local midnight in two zones, a clean row-count ratchet, and the `EXPLAIN` gate.
- [x] Choices that go beyond the epic's wording, each with its source (for the approver to accept or change):
  1. **`EventListView` reads no scoped zone:** the prop `viewerTimezone` is the only source. Source: contracts 6.4 and 11; `frontend-ui.md` agrees that a passed prop wins. A ratchet test pins that every page passes it.
  2. **The Archive document is not changed** (it does not request `eventStartTime`): the card shows only a date, so the same-date choice cannot show. Source: AC 7 ("no GraphQL ... change") and `queries.graphql.test.ts` pins.
  3. **The domain mirrors the SQL month rule by `datePrecision === 'month'` alone**, not by `getMonthDateParts` (which rejects a malformed month row). Source: AD-70 rule 3 (parity with the SQL).
  4. **The third parameter of `selectCardDisplaySchedule` doubles as the viewer's zone for the chooser**, and the label-row correction compares with the chooser's own day. Source: contracts 6.4 ("passes the viewer's zone on and keeps its own correction").
  5. **`load-candidates.test.ts` may get a comparator change (date, time, id)** if its fixtures need it; no other discovery test is edited. Source: AC 2 (the loader's set and `nextDateSortSql` stay; only the date-order list gained a key).
  6. **The `EXPLAIN` runs on a synthetic scratch database**, as AD-70 rule 4 did; the numbers go in the Completion Notes, not in a committed script. Source: AC 6.
  7. **One pull request** (no new API field, so no "API first" split). Source: Data Type Compatibility, rollout.
- [x] Explicit approval state: **approved** by delegate: decider, 2026-12-25 (before coding started).
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep (`epic-16-readiness.md`, swept) found no prerequisite story for 16.2 (it is the answer to G3-6); Gate 2 not applicable (no new UI component or hook). Confirm only that no gap was found.

## Testing Requirements

- [x] Unit tests (`packages/domain`, 100%): `event-sort-day.test.ts`; new cases in `selectDisplaySchedule.*.test.ts` and `select-card-display-schedule.test.ts`. Unhappy paths: no schedules, no flagged row, invalid zone, unreadable time text, month row with a missing end date.
- [x] Integration tests: the real-database order cases, the parity test and the paging case (`apps/backend`); the `EventListView` timezone case and the page ratchet (`packages/ui`, `apps/web`). Unhappy path: a list item with no schedule still renders; a page without the prop fails the ratchet.
- [x] E2E tests: none new. The order is a data property proven in the database; `testing.md` keeps E2E for critical user flows. State this in the Completion Notes.
- [x] Existing suites stay green without edits (AC 2): calendar single-date, favorites, ranked Discovery, `EventCard.timezone.test.tsx`, `wcag-automated.test.tsx`.
- [x] Row-count ratchet: tests that insert events or schedules clean up what they created (snapshot-then-delete-created-since or a rolled-back transaction); `pnpm --filter backend test` leaves no row.
- [x] Time in tests: every test passes a fixed `now`; the boundary instants are written as ISO strings, never read from the clock.

## Deliverables Checklist

- [x] `nextSortTimestampSql`, the new `buildDefaultEventDateOrder`, and its tests
- [x] `resolveEventSortDay`, the new `selectDisplaySchedule` and `selectCardDisplaySchedule`, 100% covered (badge regenerated if it moved)
- [x] Parity test, paging test, order cases: all green
- [x] `viewerTimezone` on `EventListView` and on the six pages, the page ratchet and the timezone test
- [x] `EXPLAIN` before and after recorded, ratio within 20%
- [x] `docs/infrastructure/2-backend.md` order sentence updated
- [x] `tsc`, lint and `pnpm --filter web build` clean
- [x] Completion Notes record: the approved choices, the `EXPLAIN` numbers, the unchanged-list tests that stayed green, any test expectation that changed on purpose, and that the architecture diagram needed no change

## Out of Scope

- The Scout day labels, day groups and the card-mapping function (Stories 16.9 and 16.10 reuse `resolveEventSortDay`); the catalogue version and its triggers (16.3).
- A new index, a new column, a migration, a change to the pinned-date calendar order, favorites, History, or the ranked Discovery order (AD-70 rule 2).
- Collapsing a series in the list (Epic 13) and the known case of an event with one schedule that ended earlier today (contracts 6.4, "Known and unchanged").
- Adding `eventStartTime` or the schedule zone to `getArchivedEvents`, or any other list document.
- Showing the start time on a card, new labels, or any visual change.
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [x] AC satisfaction (AC 1 to 7)
- [x] Required tests passing (`packages/domain` with 100% coverage, `apps/backend` through the row-count ratchet, `packages/ui`, `apps/web`)
- [x] Lint and type checks passing for touched packages (`@festgrid/domain`, `backend`, `@festgrid/ui`, `web`), and `pnpm --filter web build` passing
- [x] Accessibility: no new UI and no change to markup, focus or text; `wcag-automated.test.tsx` and the list tests stay green
- [x] The `EXPLAIN` ratio recorded and within 20%, or the story stopped and sent to the owner

## Completion Status

- [x] Implementation complete. Status `done` (review rounds 1 and 2 closed, root fixes applied, 2026-12-25); the Pre-Coding Approval Gate was approved (delegate: decider, 2026-12-25). All 8 tasks done, all verification commands run (see Completion Notes).

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`), `bmad-dev-story`, slice C19.

### Implementation Plan

- Domain first: `schedule-sort-key.ts` (one key), `selectDisplaySchedule(schedules, now?, viewerTimezone?)`, `resolveEventSortDay`, `selectCardDisplaySchedule` passes its zone on and compares with the chooser's own day.
- SQL: `nextSortTimestampSql(alias)`; each of the three subqueries of `buildDefaultEventDateOrder` selects and orders by it (the separate `event_start_time` key is gone); `events.id` stays last.
- Web: `viewerTimezone?: string` on `EventListView` (no `useScopedTimezone()`), passed by the six pages; `home-content.tsx`'s distance pick uses the same zone; a source-scan ratchet pins every `<EventListView>`.
- Tests: domain 100%, SQL text pin, real-database order cases, parity test at four instants, paging with equal date and time, `EventListView` zone test, page ratchet.

### Debug Log References

- Merge of `origin/master` (Task 1) conflicted in `sprint-status.yaml`, the 16.1 story file, `deferred-work.md` and `backlog.yaml`; the owner approved the resolution in this session (ours for the status rows and the 16.1 file, both sides kept in the two append-only files). `git log origin/master -- event-list-conditions.ts home-content.tsx`: last touched by Story 15.4 (`d3a80ef7`); Stories 15.6 and 15.7 had not touched them.
- `pnpm install --frozen-lockfile` was needed once: `react-markdown` (from the merged legal-pages change) was not installed, so `web#build` failed on a missing module. The lockfile already had it; no dependency was added by this story.
- First `Query.events` test run failed only because `context.now` is honoured under `NODE_ENV=test`; the test script sets it.

### Completion Notes List

- **Approved choices (gate, delegate: decider, 2026-12-25):** all seven were applied as written: no scoped zone in `EventListView`; Archive document not changed; month rule by `datePrecision === 'month'` alone; third parameter of `selectCardDisplaySchedule` doubles as the viewer's zone; `load-candidates.test.ts` comparator allowed (not needed); `EXPLAIN` on a scratch database; one pull request. Owner rules applied: nearest time first by default; a running event stands under its start date (real-database case `running` sorts before `today`).
- **AC 1:** real-database order cases (`events-default-order-start-time.test.ts`): running event above today's; timed before untimed; `HH:MM` and `HH:MM:SS` equal (id breaks the tie); next schedule untimed with a timed past main schedule sorts as untimed of the next day; month row after the dated rows of its month. Paging with small limits walks the same sequence.
- **AC 2:** `nextDateSortSql` and its text unchanged; the pinned-date branch, `sortByFavoritedAt`, `load-candidates.ts` and the ranked Discovery code are untouched. Their existing tests pass with no edit (full backend suite, through the row-count ratchet).
- **AC 3:** `resolveEventSortDay` (exact contracts 6.4 shape), `SelectableSchedule.datePrecision`, `selectDisplaySchedule` third parameter. Parity test `event-sort-order.parity.test.ts`: 15 fixture events, database order equals domain order at `2033-06-10T16:59:59Z` and `17:00:00Z` (Asia/Jakarta) and `09:59:59Z` and `10:00:00Z` (Pacific/Honolulu), plus a check that the fixture changes order across Jakarta midnight (follow-up round: 17 fixture events, two more added).
- **AC 4:** `EventListView` takes `viewerTimezone`; six pages pass it; `home-content.tsx` distance pick passes the viewer's zone and `cardTimezone` is removed; ratchet `apps/web/src/event-list-view-viewer-timezone.ratchet.test.ts` (names the file of a page that forgets it, with negative controls); `EventListView.viewer-timezone.test.tsx` (just before and after Jakarta midnight, no prop = UTC day, a scoped provider's zone is ignored). The Story 11.14 label correction is kept and now compares with the chooser's own day.
- **AC 5:** new case in `events-default-order-tiebreak.test.ts` (8, 4 and 3 events of equal date and time, paged with sizes 1, 3, 5, 7); the old case is unchanged.
- **AC 6, cost:** `EXPLAIN (ANALYZE, BUFFERS)` of the real resolver's list query (built by the real code: `buildEventListVisibilityConditions`, field map, `mainSchedulesOnly`, joins, `buildDefaultEventDateOrder`, ids only) on a scratch database (local PostgreSQL 16, schema copied from the dev database, never the shared test database or production): 30,000 events, 59,925 schedules (75 `month` rows, one extra non-main schedule per day event, about three quarters upcoming), 22,423 events visible. Five interleaved runs each, execution time in ms, sorted:
  - limit 20 (21 rows): before 230.9, 238.5, 251.7, 269.3, 361.1 (median 251.7); after 221.1, 222.1, 228.8, 234.4, 370.6 (median 228.8). Ratio after/before 0.91.
  - limit 1000 (1,001 rows): before 226.2, 231.9, 232.2, 237.9, 242.9 (median 232.2); after 228.2, 230.0, 230.1, 231.6, 237.4 (median 230.1). Ratio 0.99.
  - Planning time 1.6 to 2.6 ms in both. Plan shape identical: top-N heapsort over a nested loop of the visibility semi-join (bitmap scan on `schedule_display_range_gist_idx`) with three correlated sub-plans for the key; buffers 224,756 (after) against 224,761 (before) shared hits at limit 1000. Well inside the 20% limit, so the story does not stop. No index was added (AD-70 rule 4). The scratch database and the seed script were dropped; the raw outputs are in the gitignored `private/16-2/`. The Discovery date read uses the same fragment.
- **AC 7:** no migration, index, GraphQL type or field, endpoint, locale key, analytics event, new component or hook. The Archive document is unchanged.
- **Verification commands run (Verification Plan):** `pnpm --filter @festgrid/domain build` and `test` (c8, 100% lines, statements, functions and branches; `node scripts/coverage-badge.mjs --check` says the badge is current, no regeneration needed); backend tests through the row-count ratchet (the root `pnpm test` includes `pnpm --filter backend test`; each new or changed backend test also run alone with `npx tsx scripts/run-tests-with-row-count-ratchet.ts <file>`), all pass and no row is left; `pnpm --filter @festgrid/ui test` and `test:tz` (9 files, 1,027 tests, five zones) pass; `web` tests pass; `run-check --kind lint` (8 of 8) and `--kind build` (8 of 8, includes `pnpm --filter web build`) pass.
- **Not green, not caused by this story:** `apps/infrastructure` tests (`FestgridBackendStack ...`, invariant sweep) fail in this environment on missing prod deploy variables (`Missing required environment variables for prod deploy: SUPABASE_URL, ...`); the same two failures (of 65) appear on the branch before any change of this story, and no infrastructure file was touched. Flagged for the owner; not fixed here.
- **E2E:** none new. The order is a data property proven in the database; `testing.md` keeps E2E for critical user flows.
- **Architecture diagram:** no change needed (no service, queue, Lambda, scraper, database, hosting provider or major library added). `docs/infrastructure/2-backend.md`: the two sentences that said the list's default order is a date now say date, then start time, then event id.
- **Owner step after merge (not this story):** open Discovery and one account page and check that two events of one day appear in time order and that a card's date is the date of its place in the list.

### Review follow-up round (2026-12-25, `bmad-dev-story`)

- ✅ Resolved review finding [low]: parity test gained a registration label row whose display dates differ from its real dates and a month row with no end date (17 fixtures now); the database and domain orders agree at all four instants. ✅ Resolved review finding [low]: the parity test header no longer says `EventListView` uses `resolveEventSortDay`.
- **Class search:** the false "`EventListView` uses `resolveEventSortDay`" claim appears nowhere else (grep over `apps`, `packages`, `docs`). The fixture gap (a row whose display dates differ from its real dates) is the only parity-test input class missing; no other test or production code changed.
- **Test that fails without the fix:** the new fixtures are the test. Checked by a temporary mutation (domain `scheduleStartDate` ignoring `displayStartDate`): 3 of 4 instant cases failed, then reverted. The comment fix has no behaviour, so no test is possible for it.
- Final runs: lint 8/8 and build 8/8 pass; the full test run of the backend (re-run 2026-12-25 in the slice review patch round) shows 4,168 of 4,226 passing and 53 failing, all in scraper batch targeting (`get-scrape-targets`, scrape backoff, scraper lambda daily-batch) and in geolocation / account default location / user locations resolvers (no network in this sandbox), none in a file this story touched; this corrects the earlier statement that only `[infrastructure]` failed. The `[infrastructure]` failures are recorded in the Completion Notes above and in Story 16.1; they were not re-run in this round, and the cause there (missing prod deploy variables here, `Failed to bundle asset` in 16.1) is not settled by this round. Legal docs: no change. No production code, AC, scope or architecture changed.

### File List

- `packages/domain/src/events/schedule-sort-key.ts` (new)
- `packages/domain/src/events/event-sort-day.ts` (new)
- `packages/domain/src/events/event-sort-day.test.ts` (new)
- `packages/domain/src/events/selectDisplaySchedule.viewer-day.test.ts` (new)
- `packages/domain/src/events/selectDisplaySchedule.ts`
- `packages/domain/src/events/select-card-display-schedule.ts`
- `packages/domain/src/events/select-card-display-schedule.test.ts`
- `packages/domain/src/events/index.ts`
- `apps/backend/src/lib/events/event-list-conditions.ts`
- `apps/backend/src/lib/events/event-list-conditions.test.ts`
- `apps/backend/src/lib/events/event-sort-order.parity.test.ts` (new; follow-up round: two fixtures, header comment)
- `apps/backend/src/schema/events-default-order-start-time.test.ts` (new)
- `apps/backend/src/schema/events-default-order-tiebreak.test.ts`
- `apps/backend/src/schema/resolvers.ts` (comment only)
- `packages/ui/src/features/events/EventListView.tsx`
- `packages/ui/src/features/events/EventListView.types.ts`
- `packages/ui/src/features/events/EventListView.viewer-timezone.test.tsx` (new)
- `apps/web/src/app/[locale]/home-content.tsx`
- `apps/web/src/app/[locale]/home-content.test.tsx`
- `apps/web/src/app/[locale]/feed/feed-content.tsx`
- `apps/web/src/app/[locale]/favorites/favorites-content.tsx`
- `apps/web/src/app/[locale]/archive/archive-content.tsx`
- `apps/web/src/app/[locale]/[platformSlug]/[username]/account-content.tsx`
- `apps/web/src/app/[locale]/posts/[platformSlug]/[postType]/[platformPostId]/events/post-events-content.tsx`
- `apps/web/src/event-list-view-viewer-timezone.ratchet.test.ts` (new)
- `docs/infrastructure/2-backend.md`
- `_bmad-output/implementation-artifacts/16-2-sort-events-by-start-time-inside-a-day.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml`
- (merge of `origin/master`: `deferred-work.md`, `backlog.yaml` and the 16.1 story file resolved, no change of their own)

## Change Log

- 2026-12-25: Story created (`bmad-create-story`, slice C19). Status `ready-for-dev`.
- 2026-12-25: Implemented (`bmad-dev-story`, slice C19): shared sort key and `resolveEventSortDay` in `packages/domain`, one timestamp per subquery in `buildDefaultEventDateOrder`, `viewerTimezone` on `EventListView` and its six pages, parity, paging, order and ratchet tests, `EXPLAIN` before and after (ratio 0.91 and 0.99), docs sentence. Status `review`.
- 2026-12-25: Addressed code review findings - 2 items resolved (follow-up round, `bmad-dev-story`): parity fixtures for a registration label row and a month row without an end date; parity test header comment corrected. Status `review`.
- 2026-12-25: Code review round 2 (`bmad-code-review`): 2 text findings; the root fixed both (the text that contradicted the diff, and the ratchet comment) and moved the story to `done`.
- 2026-12-25: Slice review round 1 patches (`bmad-quick-dev`): the card chooser added to the parity test, a `Query.discovery` read added to the order test, the real cause of the failing suites corrected in Completion Notes. Status `done`.
