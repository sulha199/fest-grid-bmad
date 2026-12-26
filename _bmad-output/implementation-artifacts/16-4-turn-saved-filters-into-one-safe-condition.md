# Story 16.4: Turn saved filters into one safe condition

## Story Details

- Epic: 16 (Scout)
- Story ID: 16.4
- Story key: `16-4-turn-saved-filters-into-one-safe-condition`
- Status: done
- Process tier: Light (pure domain code)
- Slice: C20 part A (batch `s-C20-parta`, first of three stories: 16.4, then the API half of 16.5, then 16.7)
- Depends on: 16.1 (done: the shared types `ScoutFilterParts` and friends exist). Waits for nothing else.
- Used by: 16.3 (`SCOUT_CONDITION_FIELDS` in its column test), 16.6 (cap rule, validation), 16.8 (editor validation), 16.9 (condition, list key, device move).

## Story

As a Scout user,
I want a broken filter to match nothing instead of everything,
so that I can trust the list.

## Acceptance Criteria

Source: `epics.md`, "Story 16.4" (AC 1 to 5, kept in meaning); `scout-shared-contracts.md` 4.1, 5, 6 and 11 (names, signatures, shapes); AD-73 rules 1 to 5, AD-72 rule 5. Where this file and the contracts differ, the contracts win; a change to a shape is made in the contracts first, in the same pull request (contracts, opening paragraph). AC 4 to 9 spell out what the epic's AC leave to the developer.

1. **The condition.** Given filters, places, an instant and a zone, `buildScoutCondition({ filters, places, now, timezone })` returns `and [ or [ one and-group per usable filter ], notEnded ]` (contracts 6.1), the groups in the order types, categories, keyword, time, location. The worked example of contracts 6.3 (Friday 2026-12-25 14:00 in `Asia/Jakarta`, the two filters) is a test and the result is compared with the JSON of 6.3 by `assert.deepEqual`. The `or` group is there for **one** filter too: a test builds a single `TODAY` filter and shows that (a) the root's first child is an `or` group holding exactly one `and` group, and (b) a walker with the rule of `collectExactDates` (descend `and` groups only, collect an `overlaps` on `scheduleDateRange` with `from === to`) finds **no** exact date in it, so `Query.events` does not switch to the calendar's single-date order. The walker is a test-local copy with a comment naming its source (`apps/backend/src/schema/resolvers.ts`, the `collectExactDates` closure inside `Query.events`); the closure is not exported and this story does not touch the backend.
2. **A broken filter is left out whole, never widened.** `findScoutFilterProblem(filter, places)` returns `null` for a usable filter and otherwise exactly one of: `DEVICE_POSITION_MISSING` (kind `CURRENT_POSITION` and `places.devicePosition` is `null`), `SAVED_LOCATION_MISSING` (kind `SAVED_LOCATION` and the id is `null`, blank, or not a key of `places.savedLocations`; a soft-deleted saved location is not in that map, so it lands here), `NOTHING_TO_MATCH` (the filter has no part at all, or a part that is filled but compiles to nothing, for example the keyword `#`, an unknown `time` value, or any issue `validateScoutFilterParts` reports). Check order: the two location problems first, then `NOTHING_TO_MATCH`. `buildScoutCondition` leaves out every filter with a problem and returns `null` when none is left (empty list included). A filter with `types: ['X']` and the keyword `#` is left out whole: the keyword part must never be silently dropped while the other parts widen the match. A device position **still being captured** is not a problem here: the caller waits before it calls (contracts 5).
3. **Keywords.** A keyword needs at least one letter or digit (Unicode `\p{L}` or `\p{N}`) after its leading `#`, otherwise `KEYWORD_INVALID`; so `#`, `# `, `%`, `_`, `%%` cannot be saved, and a plain keyword that has a letter or digit (`100%`, `#tag`, `#Jazz`) can. `#Jazz` compiles through `buildKeywordCondition` to `hashtags in ['jazz']`; a plain word to the `or` of `contains` on `eventName`, `performers`, `location` (the existing leaf builder, reused, not copied).
4. **Time windows follow contracts 6.2** and are tested on a Monday, a Friday, a Saturday and a Sunday, on the last day of a month (28 February) and of a year (31 December), on both sides of local midnight (Sunday to Monday and 31 December to 1 January in `Asia/Jakarta`, where the UTC date lags), and for a month-only event (table "Time matrix" in Dev Notes). `TODAY` and `NEXT_7_DAYS` come from `buildTemporalCondition` unchanged. `THIS_WEEKEND` is `and [ overlaps { from: later of today and Saturday, to: Sunday of the Monday-based week }, notEnded ]` (on a Sunday `from` equals `to`). `THIS_MONTH` is `and [ overlaps { from: first day, to: last day, pastCutoff: { instant: now.toISOString(), hidePastEventsAfterDays: 0 } }, notEnded ]`. A month-only event (the SQL rule of `drizzle-where.ts`: matches only when `to` is `null` or the window contains the whole month) is **found by `THIS_MONTH` on its last day and never by `THIS_WEEKEND`**, shown by a test-local copy of that one rule applied to both windows. Both days and the "now" of `notEnded` come from the viewer's zone (`resolveTodayISO`, `resolveZonedNowISO`), never from the UTC date.
5. **One rule set for the editor and the server.** `normalizeScoutFilterParts` and `validateScoutFilterParts` (contracts 5) are the only validation of the five parts. `normalize`: trims the keyword and the picked-place label, turns an empty keyword into `null`, removes repeats from `types` and `categories` keeping the first occurrence order, returns a new object and never changes its argument. `validate` runs `normalize` itself first (so a caller that did not normalize gets the same answer) and returns the issues in the order of the `ScoutFilterIssue` list, `[]` meaning "can be saved": `EMPTY_FILTER` (nothing filled, the DB check `scout_filters_not_empty_check`), `KEYWORD_INVALID`, `KEYWORD_TOO_LONG` (more than `SCOUT_KEYWORD_MAX_LENGTH`), `RADIUS_OUT_OF_RANGE` (a location whose `radiusMeters` is not an integer from 1,000 to 50,000), `PLACE_INVALID` (a picked place with an empty or too long label, or a latitude outside -90..90 or a longitude outside -180..180 or a coordinate that is not a finite number), `LOCATION_SHAPE_INVALID` (an unknown kind, a field the kind must not carry, a `SAVED_LOCATION` without an id: see Dev Notes "Shape rules"). `LOCATION_NOT_FOUND` stays in the type for the server and is never returned here. Lengths are counted in **code points** (`[...text].length`), because the database checks use `char_length`; a string that passes here must pass `scout_filters_keyword_check` and `scout_filters_place_check`. The radius bounds are not written a second time: they come from `validateRadiusMeters` of `@festgrid/domain/user-locations` (contracts 2).
6. **The cap rule is pure.** `evaluateScoutFilterCap({ isModerator, activeCount, cap })` returns `{ allowed: true }` for a moderator or when `activeCount < cap`, otherwise `{ allowed: false, activeCount, cap }`; an existing count above a lowered cap is therefore refused for a new one and nothing else is decided here. `ScoutFilterCapReachedError` extends `Error`, has `name` `'ScoutFilterCapReachedError'`, carries `activeCount` and `cap`, and its message holds the cap number only (no filter part). A `cap` that is `NaN` refuses (fail closed), tested.
7. **List key and device move are pure.** `buildScoutListKey({ filters, places, timezone })` returns the canonical text of the **usable** filters (those `buildScoutCondition` would use), sorted, with the coordinates of saved and picked places, the radii and the zone. It is the same for reordered filters and for reordered `types` and `categories` values, different for a moved saved location, a changed radius or time or keyword or zone, and **never holds the device position**: a test builds two keys with different `devicePosition` values and checks they are equal and that the device coordinates do not occur in the text. A filter left out (problem) is not in the key. `hasDeviceMoved({ from, to, filters })` is `true` only when the distance between the two points (`computeDistanceKm` times 1,000) is **more than** the larger of `SCOUT_MOVE_MIN_METERS` and `SCOUT_MOVE_RADIUS_SHARE` of the smallest `radiusMeters` among the `CURRENT_POSITION` filters; with no `CURRENT_POSITION` filter it is `false` (AD-72 rule 5). Tested at the threshold (equal is not moved), just over it, with a large and a small radius, and with several device filters (the smallest radius counts).
8. **`buildNotEndedCondition` is taken out.** In `buildEventsQueryCondition.ts` the `notEnded` leaf written twice inside `buildTemporalCondition` becomes the exported `buildNotEndedCondition(now: Date, timezone?: string | null): QueryCondition`, used there (both places) and by the Scout builder. **Output unchanged**: every existing test of `buildEventsQueryCondition`, `buildTemporalCondition`, the feed, account and calendar builders and the AI-filter compiler passes without an edit (one guard test of the AI filters, `ai-event-filters/__tests__/filter-consumer-no-bypass.ratchet.test.ts`, does get two entries in the allowlist of its Check 1 for the two Scout builder files, because this story reuses the leaf builders), and one new test shows `buildNotEndedCondition(now, tz)` equals the `notEnded` child of the `TODAY` and `NEXT_7_DAYS` results.
9. **Public surface and coverage.** `packages/domain/src/scout/` exports `config.ts` (the constants of contracts 5), `scout-filter-input.ts`, `scout-filter-cap.ts`, `build-scout-condition.ts` (including `SCOUT_CONDITION_FIELDS`, the nine fields of contracts 6.3, as a `readonly` tuple), `scout-list-key.ts` and an `index.ts` barrel. `package.json` `exports` gets `./scout` (`./dist/scout/index.js` and `.d.ts`, the shape of its neighbours). `public-api.test.ts` (it finds every barrel by itself) gets one explicit case that `./scout` is declared in `package.json` `exports`, points at `dist/scout/index.js`, and that the loaded barrel exposes the functions and constants named above. A test walks the condition built from a fixture that uses every part and every keyword form and shows its set of `field` values equals `SCOUT_CONDITION_FIELDS` (so Story 16.3's column test has a true list). `packages/domain` coverage stays at 100% lines, statements, functions and branches (`.c8rc.json`); `docs/badges/domain-coverage.json` is regenerated if the numbers move. **Nothing else ships:** no backend, web, `packages/ui`, GraphQL, database, locale, analytics or documentation change except this story's own file and `sprint-status.yaml`, the records the review adds (`backlog.yaml`, `deferred-work.md`) and the pipeline's decisions record.

## Tasks / Subtasks

- [x] **Task 1: Start from a current master** (AC 8, 9)
  - [x] `git fetch origin master` and merge `origin/master` into the working branch (merge, never rebase). Story 16.2 changed `packages/domain/src/events` (sort day, `selectDisplaySchedule`); do not touch those files. (Done: `origin/master` had no commit the branch lacked, so there was nothing to merge.)
  - [x] Run `pnpm --filter @festgrid/domain test` once before any edit and note the baseline (all green, coverage 100%). (Baseline: green, 100% on every file.)
- [x] **Task 2: Extract `buildNotEndedCondition`** (AC 8)
  - [x] In `packages/domain/src/events/buildEventsQueryCondition.ts` add `export function buildNotEndedCondition(now, timezone)` returning `{ field: 'scheduleEndedBoundary', operator: 'notEnded', value: { now: resolveZonedNowISO(now, timezone), today: resolveTodayISO(now, timezone) } }`; replace the two inline leaves in the `TODAY` and `NEXT_7_DAYS` branches of `buildTemporalCondition` (their `today` is `todayISO`, the same value). Do not edit any other branch, the leaf builders or `compile-filter-node.ts`.
  - [x] Add the equality test to `buildEventsQueryCondition.next-7-days.test.ts` or a new `buildEventsQueryCondition.not-ended.test.ts` (both zone and no zone). Run the whole `events` and `ai-event-filters` tests: no existing test file is edited, except the allowlist of the ratchet test `ai-event-filters/__tests__/filter-consumer-no-bypass.ratchet.test.ts` (Dev Notes, "As built" (1)).
- [x] **Task 3: Constants and cap** (AC 6, 9)
  - [x] `scout/config.ts` (all constants of contracts 5, as written), `scout/config.test.ts` pinning each value. `scout/scout-filter-cap.ts` and its test (moderator, below, equal to and above the cap, zero cap, `NaN` cap, the error's fields and name).
- [x] **Task 4: Normalize and validate** (AC 3, 5)
  - [x] `scout/scout-filter-input.ts`: `ScoutFilterIssue`, `normalizeScoutFilterParts`, `validateScoutFilterParts`, plus an exported helper for the keyword rule that the builder also uses (one definition of "has a letter or digit after the leading `#`"). Test every issue with a failing and a passing limit value (keyword 100 and 101 code points including an emoji case, radius 999, 1,000, 50,000, 50,001 and 1,500.5, label 0, 1, 200, 201 code points, latitude 90 and 90.01, longitude 180 and 180.01, `NaN`), the shape rules, idempotence of `normalize`, and that the argument is not mutated.
- [x] **Task 5: Time windows** (AC 4)
  - [x] `scout/scout-time-window.ts` (or inside `build-scout-condition.ts` if small): `THIS_WEEKEND` and `THIS_MONTH` from `resolveTodayISO`, using `buildNotEndedCondition`. Tests: the "Time matrix" of Dev Notes, one case per row, with the exact `from`, `to`, `now` and `today` values.
- [x] **Task 6: The builder and the problem finder** (AC 1, 2, 3, 9)
  - [x] `scout/build-scout-condition.ts`: `ScoutPlaces`, `ScoutFilterProblem`, `findScoutFilterProblem`, `buildScoutCondition`, `SCOUT_CONDITION_FIELDS`. One internal function compiles a filter's group and is used by both exports, so the problem finder and the builder cannot disagree. Reuse `buildTypesCondition`, `buildCategoriesCondition`, `buildKeywordCondition`, `buildLocationCondition`, `buildTemporalCondition` from `../events/buildEventsQueryCondition.js`; write no second leaf builder.
  - [x] Tests: the worked example (deepEqual with the JSON of 6.3, copied as a fixture), the single-`TODAY`-filter walker test, each problem value, a filter left out among usable ones, `null` for `[]` and for all-broken, a filter with a valid part and a broken keyword left out whole, a deleted/soft-deleted saved location (id absent from the map), a picked place and a saved location with the same coordinates compile to the same leaf, `radiusKm` is metres divided by 1,000, the `SCOUT_CONDITION_FIELDS` equality walk.
- [x] **Task 7: List key and device move** (AC 7)
  - [x] `scout/scout-list-key.ts`: `buildScoutListKey`, `hasDeviceMoved`; import `computeDistanceKm` from `../geolocation/computeDistanceKm.js` (the file, not the barrel). Tests as in AC 7.
- [x] **Task 8: Export and public API** (AC 9)
  - [x] `scout/index.ts` barrel; `package.json` `exports` `./scout`; the explicit `public-api.test.ts` case. Do **not** add `scout` to the root `src/index.ts` (sub-path only, like `discovery`, `geolocation`, `shared`).
  - [x] `pnpm --filter @festgrid/domain build` so the `dist/scout` folder exists for later consumers.
- [x] **Task 9: Verify** (AC 1 to 9) see the Verification Plan. Regenerate the coverage badge if it moves.

## Dev Notes

### Planned-changes block and read-before-edit list

- Read before editing: `_bmad-output/project-context.md` (index: `packages/domain` and `packages/shared-types` need this file only) and `_bmad-output/project-rules/testing.md` (100% domain coverage, `c8 tsx --test`, no excluded production file). The Epic 11 and 12 block is touched in one respect only: the list query's temporal filter. `buildTemporalCondition` keeps its output byte for byte (AC 8); the planned extraction, schedule, card, registration, outbound-link and geocoding changes are not in play.
- PRD: Section 3.23 (FR157 to FR166; this story serves FR158 to FR160) and 4.25 (`ScoutFilter`); the contracts already carry the shapes. Spine: AD-73 rules 1 to 5, AD-72 rules 4 and 5, AD-20 (the `notEnded` clock).
- Decisions (owner, 2026-12-25 and 2026-12-26, `decisions/s-C20-parta.md`): the contracts' conventions come first; the defaults of contracts 13 are accepted; **only a place picked by hand is stored, never the current position** (so a `CURRENT_POSITION` filter carries a kind and a radius only, and the builder reads the device position from `places`, in memory); **an account is not a part of a Scout filter**; the repository is public (fictional names in every fixture).

### Current code state, what this story changes, what must be preserved

- `packages/domain/src/events/buildEventsQueryCondition.ts` (UPDATE, the only edited existing production file): holds `resolveTodayISO`, `resolveZonedNowISO`, the leaf builders and `buildTemporalCondition`, whose `TODAY` and `NEXT_7_DAYS` branches each write `{ field: 'scheduleEndedBoundary', operator: 'notEnded', value: { now: resolveZonedNowISO(now, timezone), today: todayISO } }` inline. **Changes:** those two literals call the new exported `buildNotEndedCondition`. **Preserve:** `export { buildTemporalCondition }`, the `UPCOMING` branch, every other export and the output of every function (existing tests are the proof; `filter-consumer-no-bypass.ratchet.test.ts` and `compile-filter-node.ts` use `buildTemporalCondition`).
- `packages/domain/package.json` (UPDATE): `exports` has one object per sub-path, each `{ types, default }` pointing into `./dist/<dir>/index`. Add `./scout` after `./discovery`. The package is consumed through `dist` (`main`, `exports`), so a consumer sees the new path only after `pnpm --filter @festgrid/domain build`.
- `packages/domain/src/public-api.test.ts` (UPDATE): finds every `index.ts` under `src` and imports it; the new barrel is picked up automatically. Add one explicit case (AC 9); keep the existing ones.
- `packages/domain/src/scout/` (NEW). Imports allowed: `@festgrid/shared-types` (value imports of the enums are fine, other domain files do it), `../query/queryDsl.js` (type), `../events/buildEventsQueryCondition.js`, `../user-locations/validateLocationInput.js`, `../geolocation/computeDistanceKm.js`. No React, no `drizzle-orm`, no Node-only module (no `crypto`: the SHA-256 of the key is Story 16.9's), no `Date.now()` or `new Date()` without an argument anywhere (the clock is the `now` parameter, contracts 1).
- `packages/shared-types/src/scout.ts` (READ ONLY, from 16.1): `ScoutFilterParts`, `ScoutFilterLocation`, `SCOUT_TIME_WINDOWS`, `SCOUT_LOCATION_KINDS`. Do not edit it; a needed change to a shape is made in the contracts first.
- Must not change: any file under `apps/`, `packages/ui`, `packages/database`, `packages/graphql-select`, `docs/`, locale files, `epics.md`, the contracts.
- **As built (added at hand-over to review):** (1) `filter-consumer-no-bypass.ratchet.test.ts` (Story 9.9z) confines the leaf-builder names to two files and failed on the Scout builder, which the story requires to reuse them; its allowlist `CHECK1_ALLOWED_FILES` now also holds `scout/build-scout-condition.ts` and `scout/scout-time-window.ts`. That is the one existing test file edited (not an `events` or `ai-event-filters` builder test), and it is listed in the File List. (2) The closed list `SCOUT_LOCATION_KINDS` is **not** imported as a value in `packages/domain`: under `tsx --test` Node reads `shared-types` as CommonJS and cannot see the names it re-exports from `scout.ts` (`SyntaxError: does not provide an export named 'SCOUT_LOCATION_KINDS'`). `scout-filter-input.ts` uses type-only imports and a `Record<ScoutLocationKind, ...>` table, so the compiler fails if a kind is added to the list. The enums (`EventType`, `EventCategory`) still import as values. (3) Helpers beyond the contracts' list, all inside `scout/`: `keywordHasLetterOrDigit` (the one keyword rule, exported from the barrel), `compileScoutFilter` (the one per-filter compile that the problem finder, the builder and the list key share; exported from its file, **not** from the barrel), `buildScoutTimeCondition` (`scout-time-window.ts`, not in the barrel) and the `ScoutFilterCapDecision` type. (4) List key: the location part is `['CURRENT_POSITION', radius]` or `['POINT', radius, lat, lng]`, so a saved location and a picked place at the same point, and a renamed saved-location id at the same point, give the same key (they give the same condition). (5) An unknown `time` value is not a `ScoutFilterIssue` (the list has none for it); it is caught as `NOTHING_TO_MATCH` because a filled part compiled to nothing, and `UPCOMING` is refused the same way.

### The builder, step by step

1. For each filter: compile its parts to leaves in the order types, categories, keyword, time, location, using the existing leaf builders; collect a problem (AC 2) instead of a leaf when a part cannot be resolved. A filter with a problem contributes nothing; a usable filter contributes `{ operator: 'and', conditions: [leaf, ...] }` (a group with one leaf stays a group: the shape is the same for every filter).
2. No usable filter: return `null`. Otherwise return `{ operator: 'and', conditions: [ { operator: 'or', conditions: groups }, buildNotEndedCondition(now, timezone) ] }`.
3. Location leaf: resolve the point (`CURRENT_POSITION`: `places.devicePosition`; `SAVED_LOCATION`: `places.savedLocations.get(id)`; `PICKED_PLACE`: its own `coordinates`) and call `buildLocationCondition({ coordinates: { lat: point.latitude, lng: point.longitude }, radiusMeters })`; it yields `withinRadius { latitude, longitude, radiusKm: radiusMeters / 1000 }`. The saved location is sent as coordinates, never as an id (contracts 6.1), so a list and every card read use the same point.
4. `now` and `timezone` reach `buildTemporalCondition`, `buildNotEndedCondition` and the two new windows unchanged. The inner `notEnded` of a time window and the outer one are the same value; both stay (the worked example has both).

### Time matrix (expected values to write into the tests; `tz` is the zone, `now` the instant)

| Case | now (UTC) / tz | today | `THIS_WEEKEND` from..to | `THIS_MONTH` from..to |
|---|---|---|---|---|
| Monday | 2026-12-21T05:00Z / Asia/Jakarta | 2026-12-21 | 2026-12-26..2026-12-27 | 2026-12-01..2026-12-31 |
| Friday (contracts 6.3) | 2026-12-25T07:00Z / Asia/Jakarta (14:00 local) | 2026-12-25 | 2026-12-26..2026-12-27 | 2026-12-01..2026-12-31 |
| Saturday | 2026-12-26T05:00Z / Asia/Jakarta | 2026-12-26 | 2026-12-26..2026-12-27 | 2026-12-01..2026-12-31 |
| Sunday | 2026-12-27T05:00Z / Asia/Jakarta | 2026-12-27 | 2026-12-27..2026-12-27 | 2026-12-01..2026-12-31 |
| Last day of a month (a Saturday) | 2026-02-28T05:00Z / UTC | 2026-02-28 | 2026-02-28..2026-03-01 | 2026-02-01..2026-02-28 |
| Last day of a year (a Thursday) | 2026-12-31T05:00Z / UTC | 2026-12-31 | 2027-01-02..2027-01-03 | 2026-12-01..2026-12-31 |
| Local Sunday 23:59:59 | 2026-12-27T16:59:59Z / Asia/Jakarta | 2026-12-27 | 2026-12-27..2026-12-27 | 2026-12-01..2026-12-31 |
| Local Monday 00:00:00 | 2026-12-27T17:00:00Z / Asia/Jakarta | 2026-12-28 | 2027-01-02..2027-01-03 | 2026-12-01..2026-12-31 |
| Local 31 Dec 23:59:59 | 2026-12-31T16:59:59Z / Asia/Jakarta | 2026-12-31 | 2027-01-02..2027-01-03 | 2026-12-01..2026-12-31 |
| Local 1 Jan 00:00:00 | 2026-12-31T17:00:00Z / Asia/Jakarta | 2027-01-01 | 2027-01-02..2027-01-03 | 2027-01-01..2027-01-31 |

Every case also shows `notEnded` with `now` = `resolveZonedNowISO(now, tz)` (for example `2026-12-27T23:59:59` in the Sunday case) and `today` as in the column. `THIS_MONTH` always carries `pastCutoff { instant: now.toISOString(), hidePastEventsAfterDays: 0 }`. The weekday of each date was worked out from 2026-12-25 being a Friday; the developer checks them with a quick `Date` computation before writing the expected values, and a value that disagrees with this table is a reason to stop and read the table again, not to change the code to fit.

Month-only event: a month row stands for `2026-12-01..2026-12-31`. Test-local rule (copy of `precisionSql` in `packages/graphql-select/drizzle-where.ts`, with a comment naming it): `matches(window, row) = window.to === null || (window.from <= row.start && window.to >= row.end)`. On 2026-12-31 `THIS_MONTH` matches it (`2026-12-01 <= 2026-12-01`, `2026-12-31 >= 2026-12-31`) and `THIS_WEEKEND` (`2027-01-02..2027-01-03`) does not; the same holds on a Friday of the month. This is a pure-domain stand-in for the SQL; the SQL itself is covered by `drizzle-where` tests and is not edited.

### Shape rules for `LOCATION_SHAPE_INVALID` (mirror the database CHECK `scout_filters_location_check`, contracts 3.1)

- `kind` not in `SCOUT_LOCATION_KINDS`: invalid.
- `CURRENT_POSITION` must not carry `locationPreferenceId`, `label` or `coordinates` (a runtime object can carry extras; the type does not forbid them after a spread). This is the owner's rule "never store the current position" kept at the validation layer too.
- `SAVED_LOCATION` must not carry `label` or `coordinates`, and **must carry a non-blank `locationPreferenceId` on a write**. The type allows `null` ("the location row is gone"), which is a stored state to show and to leave out of the list (`SAVED_LOCATION_MISSING`), not a state to write: Story 16.6 requires "a saved location must be the caller's and active". So `validateScoutFilterParts` reports `LOCATION_SHAPE_INVALID` for it, and the editor (16.8) keeps Save off until the user picks another place. (Choice recorded in the Pre-Coding gate.)
- `PICKED_PLACE` must not carry `locationPreferenceId`; its `label` and `coordinates` problems are `PLACE_INVALID`, not shape.
- A radius problem is `RADIUS_OUT_OF_RANGE` whatever the kind.

### List key format

Any canonical text that is stable and injective for the fields listed in AC 7 is correct. Recommended: `JSON.stringify` of an array with one tuple per usable filter, in a fixed field order (`types` sorted, `categories` sorted, normalized keyword, time, location as `[kind, radiusMeters, latitude, longitude]` with the coordinates of the saved or picked place and nothing for `CURRENT_POSITION`), the tuples sorted by their own text, then the zone. Do not round coordinates. `buildScoutListKey` and `buildScoutCondition` call the same per-filter resolution, so a filter is "in the key" exactly when it is in the condition. The key is not hashed here: only its SHA-256 leaves memory (contracts 8.2, Story 16.9); it must not be logged or put in a URL (AD-73 rule 10), which is a rule for the callers and is stated in the function's comment.

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-16-readiness.md` exists and is `swept: true` (2026-12-25), so Gate 1 and Gate 3 were not re-run. This story **is** the answer to findings **G1-5** (the column test is limited to `SCOUT_CONDITION_FIELDS`, which this story exports), **G1-6** (a keyword needs a letter or digit) and **G3-5** (`buildNotEndedCondition`). The report lists no new prerequisite story.
- **Gate 2 (UI complexity and reusability):** not applicable. The story has no UI, component, hook, locale key or analytics event; no subagent call was made (same treatment as Stories 15.2 and 16.1).
- **Lightweight guard (anything outside the sweep?):** the story adds no external service, queue, Lambda, schedule, library, table, environment variable or infrastructure. The only existing production file it edits is `buildEventsQueryCondition.ts`, as G3-5 planned. **No gap found; no prerequisite story, no `sprint-status.yaml` entry and no `epics.md` section added.**
- **Infrastructure shard check** (`docs/infrastructure/index.md`): no shard applies (no compute, queue, schedule, API Gateway or database change); the three-queue and AI Gateway rule is not touched. `architecture-diagram.md` and `high-level-overview.md` need no change.
- **Cloud or external service setup:** none, so `SETUP_WALKTHROUGH.md` is not touched.
- **Epic 15 / Epic 16 overlap (contracts 11 and 12.1):** `packages/domain/src/scout/` and the `notEnded` leaf are owned by this story; no other story edits them. Story 16.2 (done) edits other files of `events/`. If Epic 13 changes which events a list matches later, it raises `EVENT_SEARCH_RULES_VERSION` (16.3's concern), not this builder's output.
- **Backlog finding `FIND-261225-q7v`** ("Scout filter pointing at a soft-deleted saved location") names this story as one reader of that state. It is handled here by AC 2: the saved locations in `places` are the user's **active** ones, so a soft-deleted location's filter gets `SAVED_LOCATION_MISSING` and is left out. The row is not promoted by this story (it also names 16.6 and 16.8 to 16.10).

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch to repair, no migration.** The shapes already exist (Story 16.1): `ScoutFilterParts` in `shared-types` equals the columns of `scout_filters` as the contracts map them. Alignment points the code must keep:

| Thing | Database | TypeScript | Query condition |
|---|---|---|---|
| keyword length | `char_length` 1 to 100 | counted in code points here | n/a |
| label length | `char_length` 1 to 200 | counted in code points here | n/a |
| radius | `integer` metres, CHECK 1,000 to 50,000 | `radiusMeters: number`, must be an integer here | `radiusKm = radiusMeters / 1000` |
| coordinates | `double precision` `latitude`, `longitude` | `Coordinates { latitude, longitude }` | `withinRadius { latitude, longitude, radiusKm }` |
| time | `text` + CHECK of four values | `ScoutTimeWindow` | `TODAY`, `NEXT_7_DAYS` via `buildTemporalCondition`; `THIS_WEEKEND`, `THIS_MONTH` by the Scout builder |
| not filled | `'{}'` and `NULL` | `[]` and `null` | the part has no leaf |

- **Required DB migration changes:** none. **Required TypeScript changes:** the new `scout` files only; `shared-types` unchanged. **Backward compatibility and rollout:** purely additive; nothing imports the new sub-path yet, so a merge changes no behaviour. The one edited function keeps its output.
- **Verification checks:** the tests of Tasks 2 to 7; the existing `events` and `ai-event-filters` suites unchanged and green.

### State management and async loaders

None. No web code: no Server State (React Query), URL State (nuqs) or Client Global State (zustand) is added, and no loader (Blocking or Non-Blocking) applies. The functions are pure and synchronous; the hook that calls them (Story 16.9) owns state and loading. No analytics event (AD-5) and no `next-intl` key (AD-6) is added; Scout's analytics rule (no filter content, place, position or id list reaches analytics, a log or a URL, AD-73 rule 10) is respected by returning data only and logging nothing.

### Package boundaries

- **Reusable function or mechanism:** all of it is reusable by the backend (16.6: validate, cap) and the web (16.8, 16.9: validate, condition, key, device move), so it lives in `packages/domain/src/scout` as the contracts say. The code is pure and dependency-free of any DB or ORM module and of any Node-only module, so it is frontend-safe as well as backend-safe; no Gate 3 "backend-only" note is needed. It is Scout-specific, not a generic mechanism, so it correctly sits in its own `scout/` folder, not in `query/`.
- **No `packages/ui` component** is created. zod, ajv, Firebase, react-query, nuqs, zustand, Playwright are not touched; no new dependency is added to `packages/domain`.
- **Schema changes:** none (so the "Drizzle-kit generated migration" rule does not apply).
- **Query DSL rule:** the story builds a `QueryCondition` for the single event query endpoint (AD-1, AD-2); it adds no endpoint. The condition is sent as `query`; `filter` and `expression` stay empty (AD-73 rule 1).

### Previous story intelligence

- **Story 16.1 (done)** created the types this story consumes and set the working conventions: closed lists are `text` plus CHECK with the list in `shared-types`; "not filled" is `[]` / `null`; no account in a filter; a `CURRENT_POSITION` filter stores no place. Its review rounds were mostly about tests that checked one side of a comparison; here, compare both directions where two lists must agree (for example `SCOUT_CONDITION_FIELDS` against the fields found by walking, in both directions).
- **Story 16.2 (done)** changed `selectDisplaySchedule`, added `event-sort-day.ts` and `schedule-sort-key.ts` and passes the viewer's zone; it shows the zone-boundary test style (`Asia/Jakarta` east of UTC, `Pacific/Honolulu` west) used in `selectDisplaySchedule.viewer-day.test.ts`. Reuse that style for the local-midnight rows of the Time matrix. Nothing of it is edited here.
- **Story 11.22 (NEXT_7_DAYS)** is the precedent for a time window that is not in the AI vocabulary: `buildEventsQueryCondition.next-7-days.test.ts` has the helper shape (`and [ overlaps, notEnded ]`) the new windows copy.
- Test style in this package: `node:test` + `node:assert/strict`, `describe`/`it` or flat `test`, files next to the code, run by `c8 tsx --test "src/**/*.test.ts"`; fixtures use fictional names only.

### Git intelligence

Latest commits on the branch: `84cac7b` (decisions for slice C20 part A), `6afd8b4` (merge of PR 485, slice C15 API), `b8acbb9` (merge of PR 486, slice C19: Stories 16.1 and 16.2). `origin/master` is at `6afd8b4` when this story was created. `buildEventsQueryCondition.ts` last changed in the merge of PR 428; the file is stable. Merge `origin/master` before starting.

### Latest technical information

No new library or version. Everything uses what `packages/domain` already has: `Intl.DateTimeFormat` through `resolveTodayISO` / `resolveZonedNowISO` (they degrade to the UTC date for a missing or invalid zone; a Scout caller always passes the viewer's real zone, but the degradation stays tested through the existing functions). Unicode property escapes (`/[\p{L}\p{N}]/u`) are fine: the base tsconfig targets ES2022, and `venue-text-match.ts`, `select-registration-options.ts` and `normalize-location-keywords.ts` in this package already use `\p{L}`. `contains` in the SQL layer is an **unescaped `ILIKE`** (G1-6): that is why `%` or `_` alone must never be accepted as a keyword; the rule of AC 3 is the only guard, so do not "improve" it by escaping in the domain (the SQL layer is out of scope).

### Project Structure Notes

- New: `packages/domain/src/scout/{config,scout-filter-input,scout-filter-cap,build-scout-condition,scout-list-key,index}.ts` and a `*.test.ts` for each (plus optional `scout-time-window.ts` and its test), kebab-case names (contracts 1).
- Updated: `packages/domain/src/events/buildEventsQueryCondition.ts`, `packages/domain/package.json`, `packages/domain/src/public-api.test.ts`, one test file for `buildNotEndedCondition`, `docs/badges/domain-coverage.json` if the coverage numbers move.
- Conflicts or variances: none found. The word is `Scout filter` / `ScoutFilter`, never "saved filter" (that is the AI filter) and never `EventFilter` (contracts 1); the title of this story keeps "saved filters" from the epic text as is.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 16 (Scout)" and "Story 16.4"; "Story 16.3" (uses `SCOUT_CONDITION_FIELDS`); "Story 16.9" (uses the key and the move rule)]
- [Source: `_bmad-output/planning-artifacts/scout-shared-contracts.md`, sections 1, 2, 4.1, 5, 6 (6.1 to 6.3), 11, 12, 13]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-73 rules 1 to 5 and 10, AD-72 rules 4 and 5, AD-20]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`, G1-5, G1-6, G3-5]
- [Source: PRD `prd.md`, 3.23 (FR158 to FR160), 4.25]
- [Source: `_bmad-output/project-context.md` (Code Organization: pure domain logic, no React, no DB/Node-only dependency) and `_bmad-output/project-rules/testing.md` (100% domain coverage)]
- [Source: `packages/domain/src/events/buildEventsQueryCondition.ts`; `packages/graphql-select/drizzle-where.ts` (`overlaps`, `precisionSql`, `pastCutoff`); `apps/backend/src/schema/resolvers.ts` (`collectExactDates`)]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C20-parta.md` (batch decisions, owner 2026-12-26)]
- [Source: `_bmad-output/implementation-artifacts/16-1-fix-the-scout-data-structure-tables-and-shared-types.md`, `16-2-sort-events-by-start-time-inside-a-day.md`]

## Global Rules References

- [x] `_bmad-output/project-context.md` (Code Organization: `packages/domain` pure, no React, no DB/Node-only dependency; Technology Stack) and `_bmad-output/project-rules/testing.md` (100% domain coverage)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-73 (rules 1 to 5, 10), AD-72 (rules 4, 5), AD-20, AD-1 and AD-2 (single query endpoint, DSL)
- [x] `_bmad-output/planning-artifacts/scout-shared-contracts.md` sections 1, 2, 4.1, 5, 6, 11
- [x] Infrastructure docs: `docs/infrastructure/index.md` (read: no shard applies)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `packages/domain/src/events/buildEventsQueryCondition.ts`: `buildNotEndedCondition` added and used twice inside `buildTemporalCondition`.
- `packages/domain/src/events/buildEventsQueryCondition.not-ended.test.ts` (new, or a case added to the NEXT_7_DAYS test file).
- `packages/domain/src/scout/config.ts`, `scout-filter-input.ts`, `scout-filter-cap.ts`, `build-scout-condition.ts`, `scout-list-key.ts`, `index.ts` (optionally `scout-time-window.ts`), each with its `.test.ts` (new).
- `packages/domain/package.json`: `exports` `./scout`.
- `packages/domain/src/ai-event-filters/__tests__/filter-consumer-no-bypass.ratchet.test.ts`: allowlist of Check 1 gets the two Scout builder files (found while building; see Dev Notes, "As built").
- `packages/domain/src/public-api.test.ts`: the explicit `./scout` case.
- `docs/badges/domain-coverage.json`: regenerated only if the numbers move.
- Not touched: everything under `apps/`, `packages/ui`, `packages/database`, `packages/shared-types`, `packages/graphql-select`, `packages/domain/src/index.ts` (root barrel), `docs/infrastructure/`, locale files, the contracts, `epics.md`, `SETUP_WALKTHROUGH.md`, the architecture diagram, the legal documents.

### Rule Mapping

- Contracts 5 and 6 (names, signatures, shapes) -> Tasks 3 to 7; AC 1, 2, 4 to 7.
- AD-73 rule 1 (one pure builder reusing the leaf builders, `null` when nothing is usable) -> Task 6; AC 1, 2. Rule 2 (the `or` stays for one filter) -> AC 1 walker test. Rule 3 (a broken filter is left out whole, a saved location is sent as coordinates) -> AC 2, Builder step 3. Rule 4 (outer `notEnded` on the viewer's clock) -> AC 1. Rule 5 (time windows) -> AC 4. Rule 10 (no filter content in analytics, logs, URLs) -> no logging, key not hashed or logged here.
- AD-72 rule 5 (device-moved threshold) -> AC 7.
- `project-context.md` Code Organization (pure domain, no React, no DB/Node-only dependency; domain folder by area) -> Package boundaries; `scout/` folder.
- `testing.md` 100% domain coverage -> AC 9, Verification Plan. Fixtures with fictional names only -> all tests.
- Contracts 1 ("`now` is a parameter of every pure function", the viewer's day is `resolveTodayISO(now, timezone)`, distance in metres, `radiusKm` only inside the condition) -> Builder steps 3 and 4; AC 4, 7.
- Persistent rule "a retrieved event collection is expressed through the AD-1 Unified Query DSL against the single event query endpoint" -> Package boundaries.

### Verification Plan

- Local, from the repository root: `pnpm --filter @festgrid/domain test` (runs `c8 tsx --test` with the 100% gate; every file of `scout/` appears in the report at 100%), `pnpm --filter @festgrid/domain lint` (`--max-warnings 0`), `pnpm --filter @festgrid/domain build` (`tsc`; also creates `dist/scout`), then `node scripts/coverage-badge.mjs --check` (regenerate with `pnpm coverage:badge` and commit the file if it reports a stale badge).
- Unchanged-output proof for Task 2: the `events` and `ai-event-filters` test files run green **with no edit to them**, except two allowlist entries in `ai-event-filters/__tests__/filter-consumer-no-bypass.ratchet.test.ts`; apart from that file and `public-api.test.ts`, `git diff` shows only new test files.
- Boundary proof: `git diff --stat origin/master` lists only the files of the File List (which includes this story file, `sprint-status.yaml`, the review records and the pipeline's decisions record).
- Not needed: database, backend, web build and E2E (nothing outside `packages/domain` changes). The first end-to-end use of this code is Story 16.10's test; say so in the Completion Notes.

## Pre-Coding Approval Gate

State: **approved** by the owner on 2026-12-26 (source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C20-parta.md`, section "Story 16.4", "Gate approval 2026-12-26").

- [x] Scope confirmation: AC 1 to 9 as written; pure code in `packages/domain/src/scout`, one extraction in `buildEventsQueryCondition.ts`, one `exports` entry, tests; no backend, web, UI, database, GraphQL, locale, analytics or documentation change.
- [x] Architecture and boundary confirmation: names and signatures exactly as contracts 5 and 6; leaf builders reused; the `or` group kept for one filter; a saved location sent as coordinates; sub-path export only (root barrel untouched); no new dependency.
- [x] Testing plan confirmation: the Time matrix, the worked example, the single-`TODAY` walker, every problem and issue value, both-direction field comparison, 100% coverage, existing suites green without edits.
- [x] Choices that go beyond the epic's wording, each with its source:
  1. **`validateScoutFilterParts` normalizes first** and `normalizeScoutFilterParts` also trims the picked-place label. Source: contracts 5 ("trims"), and the DB check on `char_length` needs the same text on both sides.
  2. **Lengths are counted in code points**, not UTF-16 units. Source: `scout_filters_keyword_check` and `scout_filters_place_check` use `char_length`.
  3. **A `SAVED_LOCATION` without an id is `LOCATION_SHAPE_INVALID` on write** (and `SAVED_LOCATION_MISSING` when read for the list). Source: Story 16.6's AC "a saved location must be the caller's and active"; the consequence is that the editor keeps Save off until the user picks another place. If the owner prefers that a filter whose location is gone can still be saved (for example only its keyword changed), this one rule changes, in `validateScoutFilterParts` only.
  4. **The radius must be an integer** as well as in range, because the column is `integer`; the bounds come from `validateRadiusMeters` (contracts 2).
  5. **`NOTHING_TO_MATCH` covers a filled part that compiles to nothing and any validation issue**, so a filter is never widened by dropping a broken part (AD-73 rule 3, "a broken filter matches nothing instead of everything").
  6. **The list key covers exactly the filters the condition uses** (usable ones), so a filter that is left out changes the key and drops the cached entry; the device position stays out of it (AD-72 rule 4).
  7. **`hasDeviceMoved` is `false` when no filter uses the device position**, and "moved more than" is a strict comparison (AD-72 rule 5).
  8. **The "single Today filter" test uses a test-local copy of the `collectExactDates` rule**, because that function is a closure inside the backend resolver; no backend file is edited. **The month-only test uses a test-local copy of the SQL rule** of `drizzle-where.ts` for the same reason.
  9. **`scout` is a sub-path export only**, not added to the root `src/index.ts` (the rule of `discovery`, `geolocation`, `shared`), and `public-api.test.ts` gets one explicit case.
- [x] Explicit approval state: approved (owner, 2026-12-26).
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep (`epic-16-readiness.md`, swept) found no prerequisite story for 16.4 (it answers G1-5, G1-6, G3-5); Gate 2 not applicable (no UI). Confirm only that no gap was found.

## Testing Requirements

- [x] Unit tests (the only tier that applies, `testing.md`): one `*.test.ts` per new file in `packages/domain/src/scout/`, the `buildNotEndedCondition` test, the `public-api.test.ts` case. Unhappy paths: every `ScoutFilterIssue`, every `ScoutFilterProblem`, a broken filter among usable ones, `null` for no usable filter, `NaN` cap, an unknown time value, a filter with extra fields on a location, `%` and `#` keywords, a device position missing, a saved location absent from the map.
- [x] Limit values: keyword 100 and 101 code points; label 200 and 201; radius 999, 1,000, 50,000, 50,001, 1,500.5; latitude and longitude at and past their bounds; move distance equal to and just over the threshold.
- [x] Integration and E2E tests: none; no database, API or page exists for this code yet (the first end-to-end test is Story 16.10's). State this in the Completion Notes.
- [x] Time in tests: every test passes a fixed `now` and a fixed zone; none reads the real clock.
- [x] Coverage: 100% lines, statements, functions and branches for `packages/domain` (`.c8rc.json`); do not write a defensive branch that no test can reach.
- [x] Existing suites: `events` and `ai-event-filters` tests pass; the only edit is two allowlist entries in `ai-event-filters/__tests__/filter-consumer-no-bypass.ratchet.test.ts`.

## Deliverables Checklist

- [x] `packages/domain/src/scout/` with its tests, exported as `@festgrid/domain/scout` (`package.json` `exports`, barrel, `public-api.test.ts`)
- [x] `buildNotEndedCondition` exported from `buildEventsQueryCondition.ts`, output unchanged, with its test
- [x] `SCOUT_CONDITION_FIELDS` exported and proven equal to the fields the builder produces
- [x] `pnpm --filter @festgrid/domain test`, `lint` and `build` clean; coverage 100%; badge current
- [x] Completion Notes record: the pre-coding choices as approved, the commands run with results, that no E2E applies yet, "Legal docs: no change", and that the architecture diagram needed no change

## Out of Scope

- Everything that calls these functions: the GraphQL API and the use of the cap and validation on the server (Story 16.6), the editor and its Save rule (16.8), the list hook, store, hash of the key, and the position wait (16.9), the page (16.10).
- The hash (SHA-256) of the list key and any storage of it: Story 16.9 (contracts 8.2).
- The column test that compares `SCOUT_CONDITION_FIELDS` with `CATALOGUE_CHANGE_COLUMNS` and the triggers: Story 16.3.
- Any change to the SQL layer (`drizzle-where.ts`, `contains` escaping), the order functions of Story 16.2, `shared-types`, the database or the GraphQL schema.
- Promoting backlog row `FIND-261225-q7v` (it also names 16.6 and 16.8 to 16.10).
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [x] AC satisfaction (AC 1 to 9)
- [x] Required tests passing (`@festgrid/domain`, with the 100% coverage gate)
- [x] Lint and type checks passing for the touched package (`@festgrid/domain`: `lint`, `build`)
- [x] Accessibility: not applicable (no navbar, list, detail or control change)
- [x] Legal docs: checked against `CLAUDE.md` section 8; expected `Legal docs: no change` (no data is collected, stored or sent by pure functions)

## Completion Status

- [x] Implementation complete. Status `done`; the Pre-Coding Approval Gate was approved by the owner on 2026-12-26.

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`), `bmad-dev-story`, 2026-12-26.

### Implementation Plan

- Task 2 first (the extraction), then constants and cap, normalize and validate, the two time windows, the builder, the list key, the barrel and the `exports` entry, in the order of the Tasks.
- One internal function, `compileScoutFilter`, compiles a filter's group and reports its problem; `findScoutFilterProblem`, `buildScoutCondition` and `buildScoutListKey` all call it, so they cannot disagree about which filters take part. The problem finder passes a fixed clock (`new Date(0)`, zone `UTC`): which filters are usable never depends on the clock.
- Check order inside it: the two location problems, then any `validateScoutFilterParts` issue, then "a filled part compiled to nothing" (the unknown `time` value). All three end in the same result: the filter is left out whole.
- Time windows from `resolveTodayISO` only: the Monday-based week from `getUTCDay()` of the zoned day, the month end from `Date.UTC(year, month, 0)`.

### Debug Log References

- `SyntaxError: does not provide an export named 'SCOUT_LOCATION_KINDS'` from `scout-filter-input.ts` under `tsx --test`: `shared-types` is read as CommonJS and its `export * from './scout'` is not seen by Node's export detection. Fixed with type-only imports (Dev Notes, "As built" (2)).
- `filter-consumer-no-bypass.ratchet.test.ts` Check 1 failed on the two Scout files: allowlist extended (Dev Notes, "As built" (1)).
- `tsc` failed on three tuple casts in `build-scout-condition.test.ts` (the root `pnpm test` runs the domain build first): replaced by a small `Tree` view type in the test.
- Time matrix values were computed first with a `Date` check of the weekdays (a test pins them); every row of the story's table matched.

### Completion Notes List

- Pre-coding choices 1 to 9 were implemented as written in the gate (approved by the owner, 2026-12-26). Extra choices are in Dev Notes, "As built".
- Added: `packages/domain/src/scout/` (`config`, `scout-filter-input`, `scout-filter-cap`, `scout-time-window`, `build-scout-condition`, `scout-list-key`, `index`, each with its test), `buildNotEndedCondition` in `buildEventsQueryCondition.ts` (output unchanged: no existing `events` or `ai-event-filters` builder test was edited, and a new test shows it equals the `notEnded` child of `TODAY` and `NEXT_7_DAYS`), the `./scout` entry in `package.json` `exports`, and the explicit `./scout` case in `public-api.test.ts`.
- Worked example of contracts 6.3 passes by `assert.deepEqual`; the single-`TODAY`-filter walker test, every `ScoutFilterProblem`, every `ScoutFilterIssue` with limit values, the ten rows of the Time matrix, the month-only case and the both-direction `SCOUT_CONDITION_FIELDS` walk are tests.
- Verification Plan commands run: `pnpm --filter @festgrid/domain test` (3133 tests, 0 fail, 100% lines, statements, functions and branches, every `scout/` file at 100%), `run-check --kind lint` (8 of 8 tasks passed), `run-check --kind build` (8 of 8 passed, `dist/scout` exists and `import('@festgrid/domain/scout')` works in plain Node), `node scripts/coverage-badge.mjs --check` ("Coverage badge is current (100%)", so `docs/badges/domain-coverage.json` is unchanged).
- **Not green, not mine:** `run-check --kind test` (the whole repo, `pnpm test`) reports 41 failures, all in the `infrastructure` package (CDK stack tests; the log shows `FetchError ... self-signed certificate in certificate chain` fetching from the npm registry through this sandbox's proxy). `pnpm --filter infrastructure test` fails the same 2 tests with this story's changes stashed, so it is not caused by it; nothing in `apps/infrastructure` was touched. Every other package's tests pass.
- No integration or E2E test applies: no database, API or page uses this code yet. The first end-to-end use is Story 16.10's test.
- Legal docs: no change (pure functions; no data is collected, stored or sent). The architecture diagram and `high-level-overview.md` need no change (no service, queue, Lambda, scraper, database, host or library added).
- Boundary: `git diff --stat origin/master` lists only the files of the File List below.

### Follow-up round (review of 2026-12-26)

- ✅ Resolved review finding [Patch]: `public-api.test.ts` asserted 2 of 9 constants; now every entry of `config.ts` is compared with the barrel (`assert.equal(scout[name], value)`), the count of 9 is pinned, and every runtime export of `scout-filter-input`, `scout-filter-cap`, `build-scout-condition` and `scout-list-key` must be on the barrel (`compileScoutFilter` is internal on purpose). Fails if any `export` line is dropped from `scout/index.ts`.
- ✅ Resolved review finding [Patch]: `scout-list-key.test.ts` got "keeps the 500 m floor tight on the small-radius side", for radius 1,000 m and 5,000 m (10% equals the floor). Exact equality at 500 m is not constructible: `computeDistanceKm` (law of cosines, `acos` near 1) is quantised to about 0.00001 m near 500 m, and a bisection over 3,000 start points and directions never gave exactly 500. The test pins the nearest points on each side (0.000002 m under = not moved, 0.000007 m over = moved) and asserts those gaps, so a shifted floor or a changed comparison direction fails it; a `>` to `>=` mutation cannot be told apart at this resolution, and the existing large-radius case (`d / 0.1`) still proves strict `>` at exact equality.
- Same cause, other places: searched the story diff. Other barrel assertions: only the `./scout` case asserted a sample, now fixed for all five modules. Other boundary tests: the large-radius equal case and the cap, keyword and label limits already test both sides; no other instance.
- Legal docs: no change. Verification: `pnpm --filter @festgrid/domain test` 3134 tests, 0 fail, 100% coverage; `run-check --kind lint` and `--kind build` 8 of 8 passed; badge current. The whole-repo `pnpm test` still fails only in `infrastructure` (sandbox certificate, unrelated, see above).

### File List

- `packages/domain/package.json` (modified: `exports` `./scout`)
- `packages/domain/src/events/buildEventsQueryCondition.ts` (modified: `buildNotEndedCondition`)
- `packages/domain/src/events/buildEventsQueryCondition.not-ended.test.ts` (new)
- `packages/domain/src/ai-event-filters/__tests__/filter-consumer-no-bypass.ratchet.test.ts` (modified: allowlist of Check 1)
- `packages/domain/src/public-api.test.ts` (modified: the `./scout` case, all constants and exports checked)
- `packages/domain/src/scout/config.ts`, `config.test.ts` (new)
- `packages/domain/src/scout/scout-filter-cap.ts`, `scout-filter-cap.test.ts` (new)
- `packages/domain/src/scout/scout-filter-input.ts`, `scout-filter-input.test.ts` (new)
- `packages/domain/src/scout/scout-time-window.ts`, `scout-time-window.test.ts` (new)
- `packages/domain/src/scout/build-scout-condition.ts`, `build-scout-condition.test.ts` (new)
- `packages/domain/src/scout/scout-list-key.ts`, `scout-list-key.test.ts` (new)
- `packages/domain/src/scout/index.ts` (new)
- `_bmad-output/implementation-artifacts/16-4-turn-saved-filters-into-one-safe-condition.md` (this story)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status row)
- `_bmad-output/implementation-artifacts/backlog.yaml`, `deferred-work.md` (the three round 1 deferrals, FIND-261226-yux)
- `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C20-parta.md` (pipeline record)

## Change Log

- 2026-12-26: Story created (`bmad-create-story`, slice C20 part A), status `ready-for-dev`.
- 2026-12-26: Implemented (`bmad-dev-story`): `buildNotEndedCondition` extracted; `packages/domain/src/scout/` added with tests at 100% coverage; `./scout` export and `public-api.test.ts` case; ratchet allowlist extended for the two Scout builder files. Gate approved by the owner (2026-12-26). Status `review`.

- 2026-12-26: Addressed code review findings, 2 items resolved (`bmad-dev-story` follow-up round): barrel test covers every export; `hasDeviceMoved` floor test tightened. Status `review`.
- 2026-12-26: Second review: one text item (the ratchet edit and the record files were not stated). Fixed by the root session on the owner's decision, no third review. Status `done`.

### Review Findings

Code review 2026-12-26 (layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three ran; 0 decision-needed, 2 patch, 3 defer, 9 dismissed).

- [x] [Review][Patch] The explicit `./scout` case in `public-api.test.ts` checks only 2 of the 9 constants; assert that the barrel re-exports every constant of `config.ts` [packages/domain/src/public-api.test.ts:152-171] — fixed: the case now compares all 9 values of `config.ts` with the barrel and checks every runtime export of the other four modules (all but the module-internal `compileScoutFilter`) is present
- [x] [Review][Patch] `hasDeviceMoved` tests do not cover equality at the `SCOUT_MOVE_MIN_METERS` floor (only about 489 m and 511 m); add an equal-is-not-moved case on the small-radius side [packages/domain/src/scout/scout-list-key.test.ts:1084-1102] — fixed as tightly as the formula allows: exactly 500 m cannot be built (see Dev Agent Record), so the new case uses the two neighbouring points 0.000002 m under and 0.000007 m over the floor
- [x] [Review][Defer] `hasDeviceMoved` takes the radius of every `CURRENT_POSITION` filter, including filters the condition leaves out (and a malformed radius makes the threshold NaN); the spec text says "among the `CURRENT_POSITION` filters", so the code follows it, but Story 16.9 should decide whether unusable filters count [packages/domain/src/scout/scout-list-key.ts:70-80] — deferred, spec-literal behaviour, low
- [x] [Review][Defer] `buildScoutListKey` holds the symbolic `time` value, so `TODAY`, `THIS_WEEKEND` and `THIS_MONTH` give the same key across local midnight; Story 16.9 must not use the key alone to skip a refresh [packages/domain/src/scout/scout-list-key.ts:30-40] — deferred, belongs to the consumer (16.9)
- [x] [Review][Defer] A keyword such as `a%` or `_a` passes the letter-or-digit rule and `contains` still treats `%` and `_` as ILIKE wildcards (narrower than the lone `%` this story closes); the leaf builder is existing code [packages/domain/src/scout/build-scout-condition.ts:500] — deferred, pre-existing leaf behaviour

Dismissed (9): non-string or `undefined` parts throwing in `normalize` (parts are typed and come from checked rows); `validate` returning `[]` for an unknown `time` value (the issue list has no time issue by contract, the compile side leaves such a filter out); key not case-folding keywords or merging duplicate filters (extra refresh only); the ratchet allowlist edit (recorded in Dev Notes "As built" (1), needed by AC 6); test-local copies of `collectExactDates` and `precisionSql` (AC 1 and 4 ask for them); `config.test.ts` pinning every constant (intended); `evaluateScoutFilterCap` with infinite or negative input (fails closed or is by contract); `Date(NaN)` as `now` (callers own the clock); unvalidated saved-location coordinates (rows come from checked data).

Rules read: this session: `_bmad-output/project-context.md`, `_bmad-output/project-rules/testing.md`. Blind Hunter, Edge Case Hunter, Acceptance Auditor: each reported both of those files.

### Review Findings (round 2)

Code review 2026-12-26, whole story diff `e5fddcc..HEAD` (layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three ran; 0 decision-needed, 1 patch, 0 defer, 17 dismissed). Round 1's two patches are really fixed: `public-api.test.ts` compares all 9 constants and every runtime export with the barrel; the 500 m floor test pins the two nearest points on each side (the Auditor searched 14.4 million point pairs and none gave exactly 500 m, so the dev's claim is true; strict `>` at equality is proved by the large-radius case). All nine ACs are met in code and tests; the domain suite is green at 100% and the badge is current.

- [x] [Review][Patch] The story text says no existing test file is edited and nothing else ships, but the diff edits the ratchet test and carries review-workflow files. One text fix, every place: AC 8 ("passes without an edit"); Task 2 second sub-task ("no existing test file is edited"); AC 9 ("Nothing else ships ... except this story's own file and `sprint-status.yaml`"); Testing Requirements, "Existing suites" ("pass with no edit"); Verification Plan, "Unchanged-output proof" ("`git diff` shows only additions to test files") and "Boundary proof"; Completion Notes ("no existing `events` or `ai-event-filters` builder test was edited" and "Boundary: `git diff --stat origin/master` lists only the files of the File List"). The code is right: `ai-event-filters/__tests__/filter-consumer-no-bypass.ratchet.test.ts` (allowlist of Check 1 gets `scout/build-scout-condition.ts` and `scout/scout-time-window.ts`, needed because the story requires reusing the leaf builders; recorded only in Dev Notes "As built" (1)) is edited, and the range also holds `backlog.yaml`, `deferred-work.md` (the three round 1 deferrals, FIND-261226-yux) and `decisions/s-C20-parta.md` (pipeline record), none of them in the File List. Say so plainly in those places and list the files in File List [_bmad-output/implementation-artifacts/16-4-turn-saved-filters-into-one-safe-condition.md:31,32,41,218,219,249,305,311,322-335]

Dismissed (17), grouped: `undefined` instead of `null` for `keyword` or `location` throwing (same family as round 1's dismissed "non-string parts"; the server input mapping of 16.6 owns it); non-finite or out-of-range device or saved-location coordinates (the device position comes from the browser geolocation, saved rows from checked data; no reachable caller today); `hasDeviceMoved` with a NaN radius or NaN points (the deferred round 1 item on unusable device filters, same cause); duplicate filters and invalid-zone spellings giving different keys (extra refresh only, same class as round 1's dismissed key points); `#foo bar` and `##foo` passing validation (the leaf matches nothing, so the filter is never widened); `{ ...location }` keeping unknown extra fields (harmless, the database check cannot hold them); invalid `now` throwing (the server clock); the comment "found on the last day of the month" (accurate, the month-only event is also found on other days and the story AC only fixes the last day); test-local `collectExactDates` copy drifting (AC 1 asks for the copy); the magic number 9 in `public-api.test.ts` (intended pin); barrel extras not checked (round 1 asked for missing exports only); `SCOUT_CONDITION_FIELDS` walk building only the `THIS_WEEKEND` window (the other windows use the same two fields); no leap-year row (28 February is tested, as AC 4 asks); wrong line numbers and "needed by AC 6" in round 1's lines (left as they are, by instruction); the List key format recommendation versus "As built" (4) (advisory, disclosed); `validate` not refusing an unknown `time` (recorded in "As built" (5); Story 16.6 should rely on the database check for it).

Rules read: this session: `_bmad-output/project-context.md`, `_bmad-output/project-rules/testing.md`. Blind Hunter, Edge Case Hunter, Acceptance Auditor: each reported both of those files.
