# Slice review 1 of C6 (Story 12.6, Part B API, diff `origin/master...HEAD`)

Mode: full (spec: the Story 12.6 file). Diff: 19 files, +732 / -17 (Parts A and C are already on master; this diff is the tiers API, `s-C6-partb-api`). Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor.
Rules read: this session: `_bmad-output/project-context.md`, `project-rules/backend-database.md`, `project-rules/security.md`, `project-rules/testing.md` (`frontend-ui.md` not needed: the only `apps/web` file is a generated one). Blind Hunter, Edge Case Hunter and Acceptance Auditor: each reported all four files.
Owner decisions applied from `C6_review1.md`: the gate approval of Part B (tiers include `VENDOR` and `SPONSOR` for the detail page; the "from" rule; spine wording only).
Cross-story check: no web or UI code on master reads `eventTiers`, `fromPrice` or `EventTier` yet (only the regenerated `graphql.ts`), so Parts A and C do not contradict this API. Per-story review's six patches were checked as applied.

## Patches

1. `packages/graphql-select/optimized-select.ts:~115` (the `dependencies` loop, via `getRequestedFieldNames` which reads `Object.keys(fields)`): the keys of `fieldsByTypeName` are response aliases, not field names. `{ cheapest: fromPrice }` never selects `eventTiers` or `fromPriceTimezone`, so `Event.fromPrice` returns `null` silently (and aliasing another field as `fromPrice` selects the dependencies for nothing). Fix: read `ResolveTree.name` for the dependency lookup and add a test with an aliased `fromPrice` in `optimized-select.test.ts` and one resolver test.
2. `apps/backend/src/schema/resolvers.ts:~5331` (`Event.fromPrice`) and `events-graphql-event-tiers.test.ts:146,167,190`: the resolver calls `new Date()` although `resolveRequestNow(context)` (`resolvers.ts:209`) is the existing seam that pins "now" under `NODE_ENV=test`. The three tests bracket the real clock instead of pinning `context.now` (testing.md "Time in Tests"). Fix: use `resolveRequestNow(context)` (pass the context to `resolveFromPriceToday`) and pin `context.now` in the tests.
3. `packages/domain/src/events/event-from-price.ts:~19` (`tier.endDate < todayISO`) fed by `readStoredEventTiers` (`event-tiers.ts:~207`, which accepts any string): an empty, unpadded or non-ISO `endDate` compares wrongly (`""` is "ended", `2026-12-5` and `30/12/2026` compare lexically). Fix: treat an `endDate` that does not match `YYYY-MM-DD` as "no end date" (the same `DATE_RE` the extraction uses) and add the cases to `event-from-price.test.ts` (100% domain coverage).
4. `apps/backend/src/schema/events-graphql-event-tiers.test.ts:230-270`: values of `eventTiers` and `fromPrice` are asserted only through `Query.eventBySlug`; for `Query.events` (flat and windowed `perDayLimit` branch), `Query.event`, `Report.event`, `restoreEvent`, `undoEventMerge` and the batched path the tests assert only an unchanged SELECT count, which stays equal when the field silently returns `[]` or `null`. The source-scan test (`buildOptimizedDrizzleSelect\(\s*events\b` plus a 600-character window) can pass a call without the options when `EVENT_SELECT_OPTIONS` appears in the next call. Fix: one value assertion each for the flat list, the windowed list and `event(id)`; make the scan check the arguments of each call.
5. `_bmad-output/planning-artifacts/festgrid-architecture-spine.md:~4131` (AD-60 rule 2 amendment): says "the first RESOLVED schedule timezone, main schedule first"; the code (`resolvers.ts:359`) also needs a non-empty zone and orders `is_display DESC, stage = 'event' DESC, is_main_schedule DESC, event_start_date, id`. Fix: update the spine text (the story Dev Notes already match the code); the comment above the subquery in `resolvers.ts:~355` ("display and event stage before main") is right, keep it.
6. `apps/backend/src/schema/event-tiers-list-documents.ratchet.test.ts:35`: `id.split('#')[1] in ALLOWED_DOCUMENTS` on a plain object also matches prototype keys. Fix: `Object.hasOwn(ALLOWED_DOCUMENTS, name)`.

## Decisions needed

None open.

## Deferred

Written to `deferred-work.md`, section "Deferred from: slice review 1 of C6 (Story 12.6 Part B API) (2026-12-24)"; backlog row `FIND-261224-yey` (7 findings; `backlog-check.py --only 17` clean, no failure names the row beyond the board's older truth-debt line it shares with every row).

- `resolvers.ts` `EVENT_FIELD_DEPENDENCIES.fromPrice`, ratchet scope: the only guard against `fromPrice` on list paths is a scan of `apps/web/src/**/*.graphql`; inline `gql` strings and `packages/ui` are not scanned, the server accepts the field on a 1000-row list, and an index on `schedules (event_id)` was not checked.
- `resolvers.ts:359` `fromPriceTimezone`: only `RESOLVED` zones count (fallback Asia/Jakarta, off by 1 to 2 hours for WITA/WIT at the day boundary); `is_display DESC` sorts before `stage = 'event'`.
- `resolvers.ts` `toServedEventTiers`: a dropped out-of-range price is not logged.
- `resolvers.ts:5329-5331`: tiers parsed twice per row and `new Date()` read per row when both fields are requested.
- `computeFromPrice` and `computeDisplayFromPrice` share a concept name with different rules; PRD 4.23 and `epics.md` Stories 11.4 and 11.8 still describe only the PUBLIC rule (the gate named the spine only: owner to say whether to add a pointer).
- `EventTier.label` and `conditions`: free caption text on an uncached public field with no phone-number check or retention window; not verified that extraction can put a number there.
- `slice-ledgers/C6.md`, Part B entry: "Shared surfaces touched" omits `packages/graphql-select`, and the range ends before `56b141b1` (pipeline-written).

## Dismissed

- `Event.eventTiers` serves `VENDOR` and `SPONSOR` tiers (price, conditions) on a public field (Blind Hunter 2): the owner approved exactly this at the Pre-Coding Approval Gate of Part B (`decisions/s-C6-partb-api.md:46`, "vendor and sponsor tiers included, for the detail page only", answer "Approve").
- Mutations that return an `Event` from `db.select().from(events)` (`resolvers.ts:1745,2044,2155,2346`) get the default zone for `fromPrice` (Blind Hunter 1): those sites do not return an `Event` selection to a client; every Event-returning select (`event`, `eventBySlug`, `events` flat and windowed, `restoreEvent`, `undoEventMerge`, `Report.event`, `batchEventRowsForIds`) takes the dependencies (Edge Case Hunter verified each).
- Unqualified `${events.id}` inside the `schedules` subquery: all Event selects join `posts`, so the column is qualified; the two-zone DB tests would catch it.
- `dependencies` keyed by field name only, with `if (!(alias in select))` order dependence (Blind Hunter 5): `eventTiers` is the same column under the same key and `fromPriceTimezone` is not a GraphQL field; no collision exists today.
- `startDate` and `endDate` typed `String` (Blind Hunter 10): the same as the other date fields of the schema.
- `resolveFromPriceToday` `isValidIanaTimezone` against the `resolveTodayISO` fallback (Edge Case Hunter 6): an `Intl` throw for a zone the validator accepts is not reachable in practice.
- Per-row `isValidIanaTimezone` cost (Blind Hunter 9): negligible next to the row select, and the field is detail-only by the ratchet.

Result: patches
