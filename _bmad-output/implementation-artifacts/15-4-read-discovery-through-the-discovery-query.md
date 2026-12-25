# Story 15.4: Read Discovery through the discovery query

## Story Details

- Epic: 15 (Personalized Discovery)
- Story ID: 15.4
- Story key: `15-4-read-discovery-through-the-discovery-query`
- Status: done
- Process tier: Full
- Slice: C14 (wave 1, lane B, after Story 15.2); API only, no migration
- Depends on: 15.2 (done: tables, `readDiscoverySettings`, `isDiscoveryPersonalizationOn`). Story 15.1 runs in slice C13 at the same time, run by the owner; nothing here touches `packages/domain/src/discovery`, and nothing here imports it (it does not exist on this branch)

## Story

As a signed-in user,
I want the list served from a stored order,
so that paging is stable.

## Acceptance Criteria

Source: `epics.md`, "Story 15.4" (AC 1 to 5 are its five criteria; AC 6 to 12 only spell out what AD-64 rule 1, AD-65 and AD-69 already require of the same story, so that the contract is complete and testable).

1. **The new query.** `Query.discovery(input: DiscoveryInput!, limit: Int, offset: Int, timezone: String): EventConnection!` exists (AD-65 rule 1). `Query.events` stays for search and gets **no** `discovery` argument. `input` holds `list` (`ANYTIME | TODAY | NEXT_7_DAYS`) and optionally `ids`, `excludeIds`, `latitude`, `longitude`, `personalized` (default true). The query takes no other argument.
2. **Input limits.** `limit` is at most 50 (default 50; above 50 is `BAD_USER_INPUT`, not a silent cut), `ids` at most 50, `excludeIds` at most 1,000, all UUIDs (a malformed id is `BAD_USER_INPUT`), `timezone` a valid IANA zone when sent (as `Query.events`), `latitude` in -90..90 and `longitude` in -180..180 and both or neither. `offset` is at least 0. Every limit is rejected before any database read.
3. **Sources `OWN` and `DATE`.** The connection carries `EventConnection.discovery` (`ids`, `generatedAt`, `stale`, `source`), `source` being `OWN | MERGED | ANONYMOUS | DATE` in the schema, of which this story returns only `OWN` and `DATE` (`MERGED` and `ANONYMOUS` are returned by Stories 15.12 and 15.6, which add no schema change for them). Signed-out callers, the server switch off (`isDiscoveryPersonalizationOn()` false), the user's personalization off (`readDiscoverySettings`), `personalized: false`, and a signed-in user with no stored row all get `DATE` (a missing row is built by Story 15.5, not here). `DATE` returns `ids: []` and `generatedAt: null`.
4. **The call kinds (AD-65 rules 2 and 3).** A call with `ids` returns exactly those events in the order sent, after the pipeline (AC 6), never reordered; a short page is normal. A call with no `ids`, `offset` 0 and no `excludeIds` is the **first call**: for `OWN` it returns the first page of the stored list, the whole surviving ordered list in `discovery.ids` (at most 600), `generatedAt` (the row's `generated_at`) and `stale: false`; for `DATE` it returns the first page in date order. Any other call with no `ids` (an `excludeIds` list, even empty, or `offset` above 0) is the **date continuation**: date order, the events of `excludeIds` and their merge winners left out, `offset` counting within the continuation, `source: DATE`, `ids: []`. `hasMore` refers to the date order only (always false for a call with `ids` and for a first `OWN` call).
5. **Total count.** The first call (and only it) returns `totalCount`: all events of the list's time window that pass the pipeline (AC 6), so an event the caller marked Not interested is not counted. A call with `ids`, and a date continuation, return `totalCount: 0` (as `Query.events` does when it is not requested). The count query runs only when `totalCount` is requested (AD-17: no unconditional secondary query).
6. **One pipeline (AD-64 rule 1).** Every read (stored ids, date order, continuation, personalization off) runs one function, in this order: resolve merged ids to the winner (following the chain, depth capped at 5), drop duplicates (first position wins), drop the caller's `event_not_interested` events (a row on a merged event excludes its winner), then the default Discovery visibility rules with past events hidden at once whatever the user's "hide after N days" setting, and for `TODAY` and `NEXT_7_DAYS` the time window in the request timezone. A ratchet test pins the pipeline (AC 10).
7. **The time window reuses the list query's date condition (AD-64 rule 9).** `TODAY` and `NEXT_7_DAYS` come from the same `buildEventsQueryCondition({ temporalFilter, currentDate, timezone })` the list uses, evaluated through the same field map, so display dates, `is_display` and `date_precision` are read as `Query.events` reads them. No second time filter is written, and a month-only event matches the same days it matches in the list (Story 11.33).
8. **Visibility is shared, not copied.** The visibility rules, the date condition and the field map they need move out of the `events` resolver in `resolvers.ts` into a shared module that both `Query.events` and `apps/backend/src/lib/discovery` call (G3-1 of the readiness report). They are not copied. **List results do not change**: every existing `events-*.test.ts` passes unchanged, and the SQL of the default order, the temporal filters and the visibility conditions is the same text as before.
9. **The candidate loader.** `apps/backend/src/lib/discovery` has a loader whose returned objects have exactly the fields of `DiscoveryCandidate` (Story 15.1) and no other: `id`; `categories` and `types` as `string[]` (empty, never null); `accountId` (the primary post's account id, or null); `postedAt` (the post's full ISO 8601 time in UTC, or null); `startDate` (`yyyy-mm-dd`, the display start date the list sorts by, or null: an event with no displayed schedule); `datePrecision` (`'day' | 'month'`, that of the same schedule row); `venues` (`{ latitude, longitude }[]`, only venues with both numbers). This story adds nothing under `packages/domain/src/discovery` and returns `stale: false`; Story 15.5 wires `isStale`. Nothing in this story calls the loader from a request.
10. **Ratchet.** A source-scan ratchet test pins that `Query.discovery` reaches the database for events only through the one pipeline function, that the pipeline function applies the steps of AC 6 (merge winner, not interested, default visibility, time window), and that no file other than the shared visibility module defines the default visibility condition (the same style as `dedup-tier-single-derivation.ratchet.test.ts`; not a full guarantee, with a negative control).
11. **Two files for the stored ids.** The read pipeline takes the stored ids from **two separate files** in `apps/backend/src/lib/discovery`: `read-own-bucket.ts` (the signed-in bucket, built and refreshed by Story 15.5) and `read-anonymous-bucket.ts` (the anonymous bucket, filled by Story 15.6), so that the two parallel stories do not edit the same file. In this story the first reads the user's `discovery_buckets` row and returns the list's ids, or `null` when there is no row; the second returns `null` always (no anonymous row is built before Story 15.6), which gives signed-out callers `DATE`. A caller sees both through one small interface `{ ids, generatedAt, source } | null` and the pipeline does not change when 15.5 or 15.6 fills them.
12. **The settings field.** `mySettings.personalizationAvailable: Boolean!` exists, read-only, true when the server switch is on (AD-69 rule 1). It is a field resolver on `UserSettings` that calls `isDiscoveryPersonalizationOn()` and does no database access; it is not in `UpdateUserSettingsInput`. The generated types of the backend and the web are regenerated and committed.

## Tasks / Subtasks

- [x] Task 1: Extract the shared visibility module (AC: #6, #7, #8, #10)
  - [x] 1.1 Read `Query.events` in `apps/backend/src/schema/resolvers.ts` (about l. 3743 to 4489) and its helpers (`nextDateSortSql`, `pastRowRangeSql`, `flaggedOrNoFlaggedRowSql`, `UUID_PATTERN`, `EVENT_FIELD_DEPENDENCIES`) completely before moving anything
  - [x] 1.2 New `apps/backend/src/lib/events/event-list-conditions.ts` (name may vary; it stays under `lib/events`, which the account-match ratchet already scans): the field map as a factory `buildEventFieldMap({ userId, pastCutoff })`, the default-visibility `QueryCondition` list through `buildDefaultEventVisibilityConditions`, the default date-order `ORDER BY` fragment (the non-pinned-date branch, `today` as input), and the row projection (the object spread into `db.select` after `requestedFields`: `id`, `postId`, the five `posts` columns, `isImageStorageOptedIn`)
  - [x] 1.3 `resolvers.ts` calls the module in the flat and the windowed paths; the pinned-date `ORDER BY`, the windowed week fetch and `includeMyArchived` logic stay where they are (only their use of the field map changes to the factory)
  - [x] 1.4 Move the helpers that only the moved code uses with it; leave a helper in `resolvers.ts` when another resolver uses it. Lower the `BASELINE` of `explicit-any.ratchet.test.ts` if the move removes `any`; never add one
  - [x] 1.5 Run every `events-*.test.ts`, `resolvers.test.ts`, `event-account-match-ratchet.test.ts`, `derived-fields-writers.ratchet.test.ts` and `auth-surface.ratchet.test.ts` unchanged. A test that reads `resolvers.ts` as text and looks for a moved snippet is updated to read the new file, with the same assertion (record each in Completion Notes)
- [x] Task 2: Schema and generated types (AC: #1, #3, #12)
  - [x] 2.1 `apps/backend/src/schema/events.graphql` (or a new `discovery.graphql` beside it): `enum DiscoveryList`, `enum DiscoverySource`, `input DiscoveryInput`, `type DiscoveryInfo { ids: [ID!]!, generatedAt: String, stale: Boolean!, source: DiscoverySource! }`, `EventConnection.discovery: DiscoveryInfo` (nullable: `Query.events` returns none), `extend type Query { discovery(...) }`; `UserSettings.personalizationAvailable: Boolean!`
  - [x] 2.2 `pnpm --filter backend codegen` and `pnpm --filter web codegen`; commit `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts`; add the `DiscoveryInfo` and connection parents to `apps/backend/src/lib/graphql-mappers.ts` only if codegen needs them
- [x] Task 3: The read pipeline and the resolver (AC: #2 to #6, #10, #11)
  - [x] 3.1 `apps/backend/src/lib/discovery/read-pipeline.ts`: `readDiscoveryPage(...)` as the one pipeline function (see "Query plan"); queries run **one after another**, never four at once (one connection per Lambda)
  - [x] 3.2 `read-own-bucket.ts` and `read-anonymous-bucket.ts` (AC 11); `index.ts` exports the public surface of the folder
  - [x] 3.3 `Query.discovery` in `resolvers.ts`: input validation first, then the silent auth probe exactly as `Query.events` (`eventsAuthProbe`, swallow only `UNAUTHENTICATED`), the zone and the request `now` as `Query.events` resolves them (`resolveRequestNow`, `resolveViewerTimezone`), then `readDiscoveryPage`. Never accept a `userId` argument; the user id comes only from the context
  - [x] 3.4 `UserSettings.personalizationAvailable` field resolver (AC 12)
  - [x] 3.5 `auth-surface.ratchet.test.ts`: `Query.discovery` is declared with a reason and the source AD-65 rule 7 (it is public with an optional session). **As built it is in `PUBLIC_ROOT_FIELDS`, not `OPTIONAL_AUTH_ROOT_FIELDS`**: the ratchet's own test requires an `OPTIONAL` entry to call `requireAuth` somewhere in its body (as `Query.events` does for `withinRadius`), and `Query.discovery` never does (it only probes silently), so the `OPTIONAL` entry failed with "never calls requireAuth/requireModerator, so it is public". Same reason and source; see Completion Notes
- [x] Task 4: The candidate loader (AC: #9)
  - [x] 4.1 `apps/backend/src/lib/discovery/load-candidates.ts`: `loadDiscoveryCandidates({ userId, now, timezone })`, one statement, the field list of AC 9, a local exported type `DiscoveryCandidateRow` with exactly those fields and a comment that it equals `DiscoveryCandidate` of Story 15.1 and that Story 15.5 replaces it by the import
  - [x] 4.2 Candidate set = events still open in the next 60 days (PRD 3.21 "Composition and Order"): default visibility, minus the caller's Not interested events when `userId` is set, window `[today, today + 60]` through the shared date condition; the window length is one named constant (`DISCOVERY_CANDIDATE_WINDOW_DAYS = 60`, an untested start value) that Story 15.5 moves into the ranking `config`
- [x] Task 5: Tests (AC: all), see "Testing Requirements"
- [x] Task 6: Docs (AC: #8, #11)
  - [x] 6.1 `docs/infrastructure/2-backend.md`: a short section "Discovery read path (Story 15.4)" (the query, the pipeline, the two bucket files, no write)
  - [x] 6.2 `architecture-diagram.md` and `high-level-overview.md` are NOT changed: no service, queue, Lambda, schedule, scraper, database or library is added. Say so in the Completion Notes
- [x] Task 7: Verify: `pnpm --filter backend test` (through the row-count ratchet), `tsc` and lint of `apps/backend`, `pnpm --filter web build` (the web generated file changed)

### Review Findings

Code review 2026-12-24 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; diff `d3a80ef^..HEAD`). Rules read in the review session and by each reviewer: `project-context.md`, `backend-database.md`, `security.md`, `testing.md`.

- [x] [Review][Patch] A stored bucket row whose list is empty, or whose ids all drop out of the pipeline, serves an empty page with `source: OWN`. Owner decision (2026-12-25): fall back to `DATE` (first page in date order, `ids: []`, `generatedAt: null`) when no stored id survives; add tests [apps/backend/src/lib/discovery/read-pipeline.ts:228-233]
- [x] [Review][Patch] `notInterestedCondition` runs a correlated `WITH RECURSIVE` per event row x Not interested mark, and `events.merged_into_event_id` has no index, so each run scans `events`; it sits in every read (date page, count, id filter). Rewrite uncorrelated: the marked ids plus their winners (walk up `merged_into_event_id`, depth cap 5, primary-key lookups) as one `NOT IN` set, same result, no migration [apps/backend/src/lib/discovery/read-pipeline.ts:75-88]
- [x] [Review][Patch] The "no writes" test runs a `Promise.all` of 5 count queries on the one `db` connection (four or more in flight is unsafe, `backend-database.md`); run them one after another [apps/backend/src/schema/discovery.test.ts:324]
- [x] [Review][Patch] Tests the story asks for are missing or weaker: loser of a loser and a chain over the cap (also a Not interested mark through a chain), `totalCount` not requested runs no count statement, a month-only event matching a window that holds its month, loader `startDate` equal to the list's sort date, the 60-day boundary of the loader [discovery.test.ts, load-candidates.test.ts]
- [x] [Review][Patch] The comment above `Query.discovery` still names `OPTIONAL_AUTH_ROOT_FIELDS`; it is declared in `PUBLIC_ROOT_FIELDS` [apps/backend/src/schema/resolvers.ts:4332]
- [x] [Review][Patch] Completion Notes say no existing test was edited except `auth-surface.ratchet.test.ts`, but `schedule-display-columns-write-ratchet.test.ts` also got two allowlist entries; add it to the notes and the File List [this file]
- [x] [Review][Patch] `read-anonymous-bucket.ts` imports its types from `read-own-bucket.ts`, so a 15.5 edit of that file reaches the 15.6 file; move `DiscoveryListName` and `StoredDiscoveryBucket` to a small shared types file [apps/backend/src/lib/discovery/read-anonymous-bucket.ts]

Dismissed as noise or by design (13): `hasMore` false on a stored first call (AC 4); `stale` always false and `for_day` unread (spec: 15.5 wires it); `ids` call served in full, ignoring `limit` and `offset`, and `source` without a settings read (spec, disclosed); `offset` with `excludeIds` counting inside the continuation (AC 4); `readDiscoverySettings` outside the try/catch (spec guards the bucket read only); expired token served as signed out (same as `Query.events`); loader without a row cap, venues not de-duplicated, month-row start date (15.5 measures and ranks); ratchet slice fragility and presence-only order check (stated limit of this ratchet style); `totalCount` 0 on `ids` and continuation (AC 5); the 1,000 `excludeIds` cap (AC 2); `PUBLIC_ROOT_FIELDS` instead of `OPTIONAL_AUTH_ROOT_FIELDS` is sound (the ratchet demands a `requireAuth` call for the latter; the approved behaviour is unchanged).

## Dev Notes

### Planned-changes block and read-before-edit list

- Read the block "Planned changes in flight: Epic 11 and Epic 12" in `_bmad-output/project-context.md`. This story touches **the list query (`Query.events`), sorting and the temporal filter** (a move, not a change) and the month-only date rule (Story 11.33, done), so the block applies: no extraction, schedule column, event card, registration, outbound link or geocoding code changes. Epic 11 and 12 stories that edit `resolvers.ts` at the same time must merge `origin/master` (CLAUDE.md section 6).
- Area rules read at creation: `project-context.md`, `project-rules/backend-database.md` (one connection per Lambda, `Query.events` highest traffic, unique `ORDER BY` tail, optimized select), `security.md` (every root field authorizes up front or is declared; no user id from arguments), `testing.md` (row-count ratchet, time in tests). `frontend-ui.md` is not needed: no web or UI path (only the generated web file changes). Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`.

### Current code state, what this story changes, what must be preserved

| File | Today | This story | Must be preserved |
| --- | --- | --- | --- |
| `apps/backend/src/schema/resolvers.ts` `Query.events` (l. 3743 to 4489) | One resolver builds auth, `hidePastEventsAfterDays`, `now`, the viewer zone, `today`, `defaultVisibilityConditions`, the DSL, the inline `fieldMap` (l. 3928 to 4033: columns, `scheduleDateRange`, `scheduleEndedBoundary`, `isFavorited`, `isAddedToCalendar`, `isPastEvent`, `isHiddenByModeration`...), the flat `ORDER BY` (l. 4422 to 4440), the select projection (l. 4309 to 4325) and the count (l. 4475 to 4482) | The field map becomes a factory call; the visibility list, the default date-order fragment and the row projection come from the shared module; `Query.discovery` is added beside it | Every output of `Query.events`; the unique `events.id` tail of the order; the single `now` for the request (`isPastEvent` and the visibility cutoff agree); the silent auth probe and its test seam `setEventsAuthProbe`; `totalCount` only when requested; `perDayLimit`, `includeMyArchived`, `includeSoftDeleted` and the pinned-date order untouched |
| `apps/backend/src/schema/events.graphql` | `EventConnection { items, hasMore, totalCount }`; `Query.events(...)`; `TemporalFilter` | `DiscoveryInfo`, enums, input, `discovery` field on the connection, `Query.discovery` | `Query.events` arguments (no `discovery` argument) |
| `apps/backend/src/schema/user-settings.graphql` | `UserSettings` (no discovery field); `mySettings` resolver (l. 3447) returns the row | `personalizationAvailable: Boolean!` by field resolver | `updateUserSettings` and its input unchanged |
| `apps/backend/src/schema/auth-surface.ratchet.test.ts` | `Query.events` is in `OPTIONAL_AUTH_ROOT_FIELDS` | one entry for `Query.discovery` | both lists stay honest (reason and source on every entry) |
| `apps/backend/src/lib/user-settings/read-discovery-settings.ts` and `env.ts` `isDiscoveryPersonalizationOn()` | Built by Story 15.2, no caller yet | The first callers | Both unchanged; the switch is read through the function only (`discovery-switch-single-read.ratchet.test.ts`) |
| `apps/backend/src/lib/discovery/` | does not exist | created: pipeline, two bucket readers, loader, index | nothing under `packages/domain/src/discovery` |
| `apps/backend/src/lib/events/` | has `event-account-match.ts` and others | adds `event-list-conditions.ts` | `buildEventAccountMatchCondition` is the only account join (`event-account-match-ratchet.test.ts` scans `resolvers.ts` and `lib/events/**`) |

### The shared module (AD-64 rule 1, AD-65 "Prevents", readiness G3-1)

- What moves: (a) the **field map** as `buildEventFieldMap({ userId, pastCutoff })`: it needs `userId` (for `isFavorited`, `isAddedToCalendar`, `isFromSubscribedAccount`, `isReportedByCurrentUser`) and `pastCutoff` (`{ instant, hidePastEventsAfterDays }` for `isPastEvent`); (b) the **default visibility** conditions, built by the existing domain function `buildDefaultEventVisibilityConditions` with the `now` of the request; (c) the **default date order** `ORDER BY` of the non-pinned branch (it must be the same text, because the `DATE` source and the continuation are the list's date order, AD-65 rule 3); (d) the **row projection** used by the flat path (so the discovery items are the same `Event` rows, selected with `buildOptimizedDrizzleSelect(events, info, { path: 'items', dependencies: EVENT_FIELD_DEPENDENCIES, virtualFields })`, with `batchScheduleRowsForEvents` and `attachHighlightItems` as the list does).
- `buildDrizzleWhere(condition, fieldMap)` (package `@festgrid/graphql-select`) stays the one translator from a `QueryCondition` to SQL.
- **Not** in scope to move: the windowed (`perDayLimit`) stage queries and the pinned-date `ORDER BY`. A small duplication of the projection in the windowed path is left as it is (do not change what is not needed).
- The temporal windows are `buildEventsQueryCondition({ temporalFilter: 'TODAY' | 'NEXT_7_DAYS', currentDate: now, timezone })` of `@festgrid/domain/events`, the same call the list uses; `ANYTIME` adds no window. Never read `schedules` dates in a second place.
- Beyond the epic's wording but inside "list results do not change" and AD-65 rule 3: the extraction of (c) and (d). Both are listed in the Pre-Coding Approval Gate for the decider.

### Query plan (AD-64 rule 1, AD-65, one connection per Lambda)

`readDiscoveryPage` issues these statements **in series**, and the test counts them (`enableQueryDebug`, `getExecutedQueryCount`, see `event-merges.test.ts`):

1. Signed in, first call only (as built; a call with `ids` and a date continuation never read it): `readDiscoverySettings(userId)` (one `SELECT`). The server switch, `personalized: false` and a signed-out caller are decided before it, with no query.
2. The stored row, when the source could be `OWN`: `readOwnBucket` (one `SELECT` of the one list column, `generated_at`). No row means `DATE`.
3. The **id filter**, one statement, only for a call that has ids (stored or sent): `unnest(ids) WITH ORDINALITY` joined to the winner of each id (recursive on `merged_into_event_id`, depth 5), `WHERE` default visibility ∧ window ∧ `NOT EXISTS` Not interested on the winner or on any event merged into it, ordered by first ordinal, one row per winner. The result is the surviving ordered ids. The first `limit` of them go to step 4 (for a first call; `ids` calls pass their own slice).
4. The **items** query (the projection of the shared module) `WHERE events.id IN (the page ids)`, rows put back in the order of the ids; then the schedules batch and the highlight attach as the list does. For a date-order page the same projection with the shared date order and `LIMIT limit + 1 OFFSET offset` (the unique `events.id` tail), and the filter conditions in the `WHERE` with `NOT IN` the exclusion set (`excludeIds` plus their winners).
5. `totalCount`, first call only and only when requested: one `count(*)` over the same `WHERE` as the date-order page without exclusions.
6. The stored timezone (`users.timezone`) is read only when the `timezone` argument is absent and the caller is signed in, exactly as `Query.events` does.

A first `OWN` call is at most 6 statements with an id-only selection (up to 9, measured, with the event-card selection: the schedules batch and the highlight attach add statements, slice review 1 of C14); a `DATE` first call at most 5; a call with `ids` at most 4 (as built: the id filter, the items and the stored timezone, so 3; the settings read is not made for `ids`). A test pins these upper bounds. As built, a call with `ids` is served in full (at most 50 ids, so never cut by `limit`), and its `source` is `OWN` for a signed-in caller with the switch on and `personalized` not false, else `DATE`, decided without a read.

### Contract details the epic leaves open (decided here from AD-64 and AD-65; the decider checks them in the gate)

- **First call vs. continuation** is read from the arguments: no `ids` and `offset` 0 and no `excludeIds` means first call. This lets a `DATE` source page by `offset` (the signed-out visitor, personalization off) without re-reading a bucket, and lets the `OWN` continuation (`excludeIds`) never re-read it either. An `excludeIds` of `[]` is a continuation too.
- **`discovery.ids` holds the survivors**, not the raw stored list: the client pins what the server will actually serve, so it does not page through ids that are gone. It is the list **before** the page cut, up to 600.
- **Not interested** applies to every source, including `DATE` and `personalized: false` (AD-69 rule 2: "so Not interested still applies"), and does not depend on the server switch (a stored row is honoured even when the switch is off later).
- **No writes.** `discovered_ids` (Story 15.9), `open_days` and `last_opened_at` (Story 15.5), `inputs_changed_at` and every counter are not touched here; `Query.discovery` is read-only, so a failed read-side step cannot leave state behind.
- **`stale` is `false`** for every source (readiness "Parallel slices"); Story 15.5 wires `isStale`. `latitude`, `longitude` are validated and accepted and are used by Stories 15.5 and 15.6 only; they are never stored or logged.
- **Ids never leave the data path.** No id list in a log line, an analytics property, an error message or a URL (AD-65 rule 4, FR153). Log counts and durations only (`discovery_read` with `source`, `list`, `callKind`, counts, `durationMs`); a test asserts that no log line carries an id.
- **Power of one list:** `ANYTIME` has no time window; `TODAY` and `NEXT_7_DAYS` read their own stored column (`today_ids`, `next7_ids`) and their own window. A stored id that left the window since the build is dropped by the pipeline, not served.

### Candidate loader (AC 9)

- **Fields and where they come from:** `id` = `events.id`; `categories`, `types` = `events.categories` and `events.types` (`text[]`, `COALESCE(..., '{}')`); `accountId` = `posts.account_id` of `events.post_id` (the primary post's account, null with no post); `postedAt` = `posts.published_at` formatted as a UTC ISO 8601 string (`toISOString()`), null with no post; `startDate` and `datePrecision` = `display_start_date` and `date_precision` of **the one schedule row the list sorts by**; `venues` = `latitude` and `longitude` of the event's displayed schedules (`is_display`, not wholly in the past on the viewer's day), only where both are not null.
- **The picked row** is the same three-step pick as the default order (an upcoming displayed row by the earliest sort key, else the main displayed row, else the earliest displayed row; `COALESCE(display_end_date, display_start_date) >= today` is "upcoming"), expressed as one `LEFT JOIN LATERAL ... ORDER BY (tier), nextDateSortSql, event_start_time, id LIMIT 1`. A test builds events with an upcoming row, only a main row, only an ended row and a month row, and asserts that the loader's `startDate` equals the date that `Query.events` sorts that event by (month-only: the first day of the month with `datePrecision: 'month'`; the date order itself sorts it by the last day, which is Story 15.1's concern, not this loader's).
- **Dates are strings:** `startDate` is the `yyyy-mm-dd` of the column (Drizzle `date` in string mode), never a `Date` (time zones shift it). `postedAt` is the one place a `Date` is turned into a string, in UTC.
- **Candidate set and size:** see Task 4.2. The loader returns events, not buckets, and does no ranking. It does not exclude discovered events (the ranker needs them, AD-64 rule 6). The number of rows is logged; Story 15.5 measures the time and decides whether a cap is needed (its AC).
- **A statement without `DiscoveryCandidate` in scope:** `packages/domain/src/discovery` does not exist yet. The loader's local type `DiscoveryCandidateRow` is checked by a test that lists the exact keys (`Object.keys` of a loaded row equals the AC 9 list, in any order). Story 15.5 imports `DiscoveryCandidate` and adds the assignability check.

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-15-readiness.md` exists and is `swept: true` (2026-12-24), so Gate 1 and Gate 3 were not re-run. Its **G3-1** (the visibility rules and date condition that AD-64 rules 1 and 9 reuse sit in the `events` resolver; extract them) is AC 8 of this story, with no new story. Its "Parallel slices" notes are AC 9 (the same candidate fields as Story 15.1), AC 3 (`stale: false`) and AC 11 (one file per bucket kind). It lists no new prerequisite story.
- **Gate 2 (UI complexity and reusability):** not applicable. The story has no UI, no component, no hook and no locale key; no subagent call was made (the same finding as Story 15.2).
- **Lightweight guard (is anything here outside the sweep?):** the story adds no external service, queue, Lambda, schedule, library, table or infrastructure. Three points go beyond the epic's wording and sit inside this story: the extraction of the default date order and of the row projection (needed so the `DATE` source is the list's order and the items are the list's rows), the call-kind rule (first call vs. continuation) and the survivors-only `discovery.ids`. They are listed in the Pre-Coding Approval Gate. Result: **No gap found; no prerequisite story, no `sprint-status.yaml` entry and no `epics.md` section added.**
- Infrastructure shard check (`docs/infrastructure/2-backend.md`): no queue or Lambda change; the three-queue and AI Gateway rule is not touched; the read runs in the API Lambda on the one `db` connection.
- Cross-epic (from the readiness report): Epic 13's Story 13.4 (series collapse) must go into the pipeline function of this story (AD-64 rule 1 already says so); keep the pipeline steps as named, ordered stages so a later stage can be added without moving the others.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: no mismatch, **no migration**. All tables and columns exist (Story 15.2, migration 0113); this story reads `discovery_buckets` (`anytime_ids`, `today_ids`, `next7_ids`, `generated_at`), `event_not_interested` and the existing event tables.
- Impacted contracts and the alignment to keep:
  - `uuid[]` columns read as `string[]`; ids go to GraphQL as `ID!` (strings). Bound as one array parameter (`unnest($1::uuid[]) WITH ORDINALITY`), not as 600 parameters.
  - `date` columns (`display_start_date`) in Drizzle string mode: `yyyy-mm-dd` strings end to end.
  - `timestamptz` `generated_at` and `posts.published_at`: `Date` in Drizzle, ISO 8601 UTC string in GraphQL (`generatedAt: String`, as the other timestamps of the schema) and in `postedAt`.
  - `DiscoveryList` and `DiscoverySource` are GraphQL enums mirrored as TypeScript union types by codegen (`enumsAsTypes: true`); the database stores no list or source name, so no enum or CHECK changes.
  - `DiscoveryCandidateRow` (this story) must equal `DiscoveryCandidate` (Story 15.1) field for field, nullability included (`accountId: string | null`, `postedAt: string | null`, `startDate: string | null`, `datePrecision: 'day' | 'month'`, `venues: { latitude: number; longitude: number }[]`). The schedule columns `latitude` and `longitude` are numbers in Drizzle (check the column mode and convert if they are strings).
- Required TypeScript changes: the new GraphQL types and generated files, the pipeline and loader types, the `UserSettings` parent (no new column: `personalizationAvailable` is computed). Web generated types change by codegen only; no web code reads them yet.
- Backward compatibility and rollout: purely additive. A merge to `master` deploys the API; old web code ignores the new field and query (AD-69 rule 5: the API is deployed before the web). With the server switch off (its default) the query serves date order only.
- Verification checks: the tests below on the real test database; codegen consistency (`codegen-consistency.test.ts`, `schema-consistency.test.ts`); the Query counts of "Query plan".

### State management and async loaders

None: no web code. No Server State, URL State or Client Global State is added and no loader (Blocking or Non-Blocking) applies. The client store that pins `ids` (AD-65 rule 4) and the loaders are Story 15.7. No analytics event (AD-5) is added (impressions are Story 15.7) and no `next-intl` key (AD-6): the story has no text. No external or cloud service is set up, so `SETUP_WALKTHROUGH.md` is not touched.

### Package boundaries

- Everything is DB-coupled (Drizzle, the one `db`), so it lives in `apps/backend/src/lib/discovery` and `apps/backend/src/lib/events`, **not** in `packages/domain` (project-context Code Organization). The only pure logic of the epic (ranking, merge, accumulate) is Story 15.1. No `packages/ui`, no zod (ajv is not needed: the input limits are checked in the resolver and by the GraphQL schema types), no react-query, no Firebase here.
- `@festgrid/graphql-select` is used as it is (`buildOptimizedDrizzleSelect`, `buildDrizzleWhere`, `activeOnly`); no change to it.

### Previous story intelligence

- Story 15.2 (done, same slice) gave the four tables, `readDiscoverySettings` (no row means both true, never creates a row) and `isDiscoveryPersonalizationOn()` (read in `env.ts` only; do not add another `process.env` read). The `@festgrid/database` package must be rebuilt (`pnpm --filter @festgrid/database build`) before the backend tests see the new tables (its Debug Log). Tests that run as a seeded user create a `user_settings` row through `Query.events`'s `getOrCreateUserSettings`: use `lib/test-support/user-settings-cleanup.ts` (row-count ratchet). Note that `Query.discovery` must **not** call `getOrCreateUserSettings` (it would create a row on a read): it uses `readDiscoverySettings`, and `hidePastEventsAfterDays` is not needed (AD-64 rule 1: past events are hidden at once, whatever the setting), so the visibility conditions are built with `hidePastEventsAfterDays: 0`.
- Review findings deferred from 15.2 that matter here: the anonymous bucket upsert target (Story 15.6) and array CHECKs reject rather than trim (Stories 15.5, 15.9): neither is touched by a read.
- Closest finished work to copy from: Story 11.22 (viewer-zone argument on `Query.events`), Story 11.33 (month-only date condition) and `event-merges.test.ts` (query counting).

### Git intelligence

Latest commits on this slice: `1e0dfa5`, `2cdea42`, `71b48db`, `6704851`, `6c0d03f` (Story 15.2: tables, settings, switch, review). The schema last changed in migration 0113. `resolvers.ts` is edited by Epic 11 and 12 stories (the highlight and `fromPrice` in `Query.events`): read the file on `origin/master` immediately before the extraction, because the block moved is long and a stale copy would silently undo a neighbour's change.

### Latest technical information

No new library or version. Drizzle ORM and the `postgres` client are the pinned versions; the transaction pooler uses `prepare: false`, so an array is sent as one parameter with an explicit `::uuid[]` cast and a `unnest(...) WITH ORDINALITY` source (the round trip is the proof on the local database, as in Story 15.2). A recursive CTE is plain PostgreSQL; there is no `WITH RECURSIVE` in the backend yet, so write it as raw `sql` and test the chain case.

### Project Structure Notes

- New: `apps/backend/src/lib/events/event-list-conditions.ts` (+ test), `apps/backend/src/lib/discovery/{index,read-pipeline,read-own-bucket,read-anonymous-bucket,load-candidates}.ts` (+ tests), `apps/backend/src/lib/discovery/discovery-read-pipeline.ratchet.test.ts`, `apps/backend/src/schema/discovery.graphql` (or additions to `events.graphql`), `apps/backend/src/schema/discovery.test.ts`.
- Modified: `apps/backend/src/schema/resolvers.ts`, `user-settings.graphql`, `auth-surface.ratchet.test.ts`, the two generated files, `docs/infrastructure/2-backend.md`.
- Conflicts or variances: none found. `packages/domain/src/discovery` is Story 15.1's (slice C13); this story neither creates nor imports it.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 15: Personalized Discovery" and "Story 15.4"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-64 rules 1, 5, 6 and 9; AD-65 rules 1 to 3, 7; AD-66 rules 1 to 3 (not built here); AD-68 rules 1 and 5; AD-69 rules 1, 2, 4 and 5]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-15-readiness.md`, G3-1 and "Parallel slices"]
- [Source: `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md`, "Epic 15 (Personalized Discovery): two parallel lanes" (shared code, wave 2 overlaps)]
- [Source: PRD `prd.md`, 3.21 (FR148, FR150, FR152, FR153), Section 5 "Personalization Data"]
- [Source: `_bmad-output/project-rules/backend-database.md` (one connection per Lambda; `Query.events`; unique order tail), `security.md` (AD-7 up-front authorization), `testing.md` (row-count ratchet, time in tests)]
- [Source: `_bmad-output/implementation-artifacts/15-2-add-the-discovery-tables-settings-and-the-server-switch.md` (tables, reader, switch)]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C14.md` (slice decisions: Pre-Coding Approval Gate delegated; nothing under `packages/domain/src/discovery`; the code pull request is merged by the root)]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (one connection per Lambda, unique order tail, AD-7 authorization, row-count ratchet)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-64, AD-65, AD-68, AD-69 (AD-1/AD-2: `Query.discovery` is the documented exception of AD-65 rule 1; AD-8 soft delete is honoured through `activeOnly` and the visibility rules)
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `apps/backend/src/lib/events/event-list-conditions.ts` (+ test): field map factory, default visibility, default date order, row projection.
- `apps/backend/src/schema/resolvers.ts`: `Query.events` calls the module; `Query.discovery`; `UserSettings.personalizationAvailable`.
- `apps/backend/src/schema/discovery.graphql` (or `events.graphql`) and `user-settings.graphql`; generated `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts`.
- `apps/backend/src/lib/discovery/`: `read-pipeline.ts`, `read-own-bucket.ts`, `read-anonymous-bucket.ts`, `load-candidates.ts`, `index.ts`, and their tests.
- `apps/backend/src/schema/auth-surface.ratchet.test.ts`: one `OPTIONAL_AUTH_ROOT_FIELDS` entry.
- `apps/backend/src/explicit-any.ratchet.test.ts`: `BASELINE` lowered only if `any` is removed.
- `docs/infrastructure/2-backend.md`.
- Not touched: `packages/database` (no migration), `packages/domain` (nothing under `src/discovery`), `apps/web` code, `packages/ui`, `apps/infrastructure`, `.github/workflows`, `SETUP_WALKTHROUGH.md`.

### Rule Mapping

- AD-64 rule 1 (one pipeline, order of steps) and AD-69 rule 5 (ratchet pins it) -> `readDiscoveryPage`, AC 6 and AC 10.
- AD-64 rule 9 and FR147 (reuse the list's date condition) -> AC 7, `buildEventsQueryCondition`.
- AD-65 rules 1 to 3 and 7 (one query, input limits, call kinds, public field with the user id from the context only) -> AC 1 to 5, Task 3.3, Task 3.5.
- AD-65 "Prevents: a second copy of the visibility rules" and readiness G3-1 -> AC 8, Task 1.
- AD-64 rule 5 and 15.1's field list (same candidate fields, parallel build) -> AC 9, Task 4.
- Readiness "Parallel slices" (`stale: false`; one file per bucket kind) -> AC 3, AC 11.
- AD-69 rule 1 (`mySettings.personalizationAvailable`, switch off means `source: DATE`) -> AC 3, AC 12.
- AD-68 rule 5 (merge does not move rows; reads resolve `merged_into_event_id`) -> AC 6 winner step.
- `backend-database.md` "one connection per Lambda" -> the statements run in series; the test counts them.
- `backend-database.md` "`Query.events` is the highest-traffic endpoint": no new unconditional query and no new per-row field resolver; `totalCount` only when requested; the order keeps the unique `events.id` tail (`events-default-order-tiebreak.test.ts`).
- `security.md` "every GraphQL Query authorizes up front or is declared": the new field is declared in `OPTIONAL_AUTH_ROOT_FIELDS` with its AD source; it never reads `context.user` itself (it calls the same probe as `Query.events`) and takes no user id argument. Nothing reachable from its return type is a user identifier.
- Persistent rule "event collection through the AD-1 DSL against the single query endpoint": the one documented exception is AD-65 rule 1 (`Query.discovery`); the conditions are still `QueryCondition`s run through `buildDrizzleWhere`.
- `testing.md` row-count ratchet and time in tests -> every test that acts as a seeded user cleans up through `user-settings-cleanup.ts`; `now` is pinned through `context.now`.
- AD-3 / persistent rule on schema changes -> not applicable: no schema change; state "No changes required" (see Data Type Compatibility).

### Verification Plan

- `pnpm --filter @festgrid/database build`, then `pnpm --filter backend test` through `scripts/run-tests-with-row-count-ratchet.ts`; `tsc` and lint (including `lint:invariants`) of `apps/backend`; `pnpm --filter web build`.
- **Regression of the list (AC 8):** the whole existing `events-*.test.ts` family and `resolvers.test.ts` unchanged and green; a before/after check of the SQL text of the default order for one fixture (the test reads the generated SQL or compares result order on a 20-event fixture with shared dates).
- **Query cases (real test database, real Yoga harness as `events-default-order-tiebreak.test.ts`), each with far-future uniquely prefixed fixture dates:**
  - Contract: signed-out first call gives `DATE`, `ids: []`, `generatedAt: null`, `stale: false`, `totalCount` of the window; switch off, personalization off (a `user_settings` row with `personalization_enabled = false`) and `personalized: false` give `DATE`; a signed-in user with no row gives `DATE`; a user with a stored row gives `OWN`, `generatedAt` equal to the row's, the stored order.
  - Pipeline: a stored list holding an ended event, a soft-deleted event, a merged loser (and a loser of a loser), a duplicate, an event the caller marked Not interested, an event whose winner is marked Not interested through the loser, and an event outside the `TODAY` window: the page and `discovery.ids` hold the survivors in order, each only once; the same fixtures through `DATE` and the continuation.
  - Call kinds: a call with `ids` returns that order; a short page is normal; `offset` 0 with no `ids` and an `excludeIds` list is a continuation in date order that leaves out the ids and their winners; `offset` above 0 with no `ids` is date order; `hasMore` only for date order; `totalCount` only on the first call and not counted for Not interested events.
  - Windows: `TODAY` and `NEXT_7_DAYS` with a pinned `now` at a boundary in a non-Jakarta zone (the viewer zone decides the day, as Story 11.22), a month-only event matching as in the list.
  - Limits: 51 `limit`, 51 `ids`, 1,001 `excludeIds`, a malformed UUID, a bad zone, one coordinate without the other, a negative `offset`: each `BAD_USER_INPUT` with no database query executed.
  - Query counts: the numbers of "Query plan" with `getExecutedQueryCount`; no step runs concurrently with three others.
  - No writes: the row counts of `user_discovery_state`, `discovery_buckets`, `event_views` and `user_settings` do not change over a call (row-count ratchet and an explicit assertion).
  - Authorization: a field with no session works; `UNAUTHENTICATED` is the only error the probe swallows (the `setEventsAuthProbe` seam, as in `events` tests).
  - Logs: the `discovery_read` line has counts and durations and no id (capture `console.log`).
- **Loader cases:** the exact key list; empty arrays not null; an event with no post (`accountId` and `postedAt` null); `postedAt` is a UTC ISO string; the three-step picked row and the month row; venues with one missing coordinate are dropped; a candidate outside the 60-day window and one the caller marked Not interested are absent; `userId: null` skips the Not interested step.
- **`personalizationAvailable`:** true with the switch on, false off (set `process.env` in the test and restore it); no database query (query count 0 for the field itself); `mySettings` and `updateUserSettings` both return it.
- **Ratchet (AC 10):** passes on the real files and fails on a copy with a step removed or a second definition of the visibility list (negative controls).
- After the merge (owner step, not this story): the API deploys; nothing to switch on; `Query.discovery` answers `DATE` until Stories 15.5 and 15.6 fill the buckets.

## Pre-Coding Approval Gate

State: **approved by the owner on 2026-12-24** (recorded in `decisions/s-C14.md`, "Story 15.4, Gate approval 2026-12-24"; the story was created pending). Per the slice decision (`decisions/s-C14.md`, "For every story in this batch") the decider child approves an item only when a cited file and heading (an acceptance criterion or a spine AD) settles it; an item without such a source, and any change to an acceptance criterion, scope or architecture, goes to the owner.

- [x] Scope confirmation: AC 1 to 12 as written; no migration; no write of any kind; nothing under `packages/domain/src/discovery`; no web code, UI, analytics event or locale key; the loader is not called by a request. Source: `epics.md` Story 15.4; `decisions/s-C14.md`.
- [x] Architecture and boundary confirmation: one new root field with the AD-65 contract; one pipeline in the AD-64 rule 1 order; shared visibility module used by both queries; the stored ids come from two files (15.5 and 15.6 fill them); everything in `apps/backend`, none in `packages/domain`; the field is public with an optional session (`OPTIONAL_AUTH_ROOT_FIELDS`, AD-65 rule 7).
- [x] Testing plan confirmation: the cases of the Verification Plan, with the row-count ratchet kept clean (`testing.md`) and the query counts pinned.
- [x] Choices that go beyond the epic's wording, each with the source that supports it; the decider approves or sends to the owner:
  1. **Extraction of the default date order and of the row projection** into the shared module, not only the visibility rules, the date condition and the field map. Source: `epics.md` Story 15.4 ("list results do not change"), AD-65 rule 3 and AD-64 rule 1 ("date continuation", "date order": the `DATE` source is the list's order), "Previous story" note on `Query.events` in `backend-database.md` (unique `events.id` tail).
  2. **Call kinds read from the arguments** (first call: no `ids`, `offset` 0, no `excludeIds`; otherwise date continuation). Source: AD-65 rules 2 and 3.
  3. **`discovery.ids` holds the survivors of the pipeline, up to 600**, and `totalCount` excludes the caller's Not interested events. Source: AD-64 rule 1 ("every Discovery read ... runs one pipeline"), AD-65 rule 3 ("all visible events of the list's time window"), `epics.md` Story 15.8 ("stays out of every Discovery read").
  4. **Not interested applies to every source** and ignores the server switch. Source: AD-64 rule 1 ("personalization off ... one pipeline"), AD-69 rule 2.
  5. **`hidePastEventsAfterDays: 0` in the Discovery visibility conditions** and `readDiscoverySettings` (no `getOrCreateUserSettings`, so a read never creates a row). Source: AD-64 rule 1 ("past events hidden at once, whatever the user's hide after N days setting"), Story 15.2 AC 5.
  6. **Merge chains followed to a depth of 5** by a recursive statement. Source: AD-64 rule 1 ("resolve merged ids to the winner"), AD-68 rule 5, `merge-events.ts` (a winner can later be merged).
  7. **The candidate set is the next 60 days** (`DISCOVERY_CANDIDATE_WINDOW_DAYS`, an untested start value) and the picked schedule row follows the list's three-step pick. Source: PRD 3.21 "Composition and Order", `epics.md` Story 15.4 ("the display start date the list sorts by").
  8. **`UserSettings.personalizationAvailable` as a field resolver** with no database access. Source: AD-69 rule 1, `epics.md` Story 15.4.
  9. **`Query.discovery` declared as public with an optional session**, reason and source AD-65 rule 7. Source: AD-65 rule 7, `security.md` (the entry's source is an AD). Approved as `OPTIONAL_AUTH_ROOT_FIELDS`; as built it is in `PUBLIC_ROOT_FIELDS` because the ratchet only accepts an `OPTIONAL` entry for a resolver that calls `requireAuth` in a branch (see Task 3.5). The behaviour is the approved one: no session needed, user id from the context only.
- [x] Explicit approval state: **approved by the owner, 2026-12-24**
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep (`epic-15-readiness.md`, swept) found no prerequisite story for 15.4 (its G3-1 is AC 8); Gate 2 not applicable (no UI). Confirm only that no gap was found.

## Testing Requirements

- [x] Integration tests: `Query.discovery` contract, pipeline, call kinds, windows, limits, query counts, no writes, authorization, logs (`apps/backend/src/schema/discovery.test.ts`); the loader (`load-candidates.test.ts`); the two bucket readers; `personalizationAvailable`; the shared module (`event-list-conditions.test.ts`: the default order and the visibility list are the text the list used). Unhappy paths: each rejected input, a missing row, a failed bucket read (an error in `readOwnBucket` serves `DATE`, never an error: AD-66 rule 2 spirit; the test forces it through a seam), a merged chain over the cap.
- [x] Ratchet tests: `discovery-read-pipeline.ratchet.test.ts` with negative controls; `auth-surface.ratchet.test.ts` stays green with the new entry; `discovery-switch-single-read.ratchet.test.ts` stays green.
- [x] Regression: the existing `events-*.test.ts` family, `resolvers.test.ts`, `events-default-order-tiebreak.test.ts`, `event-account-match-ratchet.test.ts`, `explicit-any.ratchet.test.ts`, `codegen-consistency.test.ts` and `schema-consistency.test.ts` unchanged and green.
- [x] E2E tests: none; no user flow exists yet (the first one is Story 15.3, the first Discovery screen is Story 15.7). State this in the Completion Notes (`testing.md`: "E2E for critical user flows only").
- [x] No unit-test item for `packages/domain`: nothing is added there.
- [x] Row-count ratchet: `pnpm --filter backend test` (through `apps/backend/scripts/run-tests-with-row-count-ratchet.ts`) leaves no row; seeded-user tests clean up `user_settings`; the test fixtures it inserts (events, schedules, posts, bucket rows, Not interested rows) are deleted by the test.

## Deliverables Checklist

- [x] `event-list-conditions.ts` and `Query.events` calling it, with the list unchanged
- [x] `Query.discovery`, `DiscoveryInfo`, the enums and the input, `UserSettings.personalizationAvailable`, regenerated types
- [x] `readDiscoveryPage` with the two bucket files and the candidate loader
- [x] The ratchet, the auth-surface entry and the tests listed above, all green
- [x] `docs/infrastructure/2-backend.md` updated
- [x] Completion Notes record: the pre-coding choices as approved, the touched existing tests (if any), the query counts, and that the infrastructure diagram needed no change

## Out of Scope

- Building, storing or refreshing a bucket, the inline build, `refreshDiscoveryBucket`, `isStale`, `open_days`, `inputs_changed_at`: Story 15.5.
- The anonymous bucket, its fixed id and its rebuild on read, `orderByProximity` use: Story 15.6; the daily run and cron rules: Story 15.11; frequent users and `MERGED`: Story 15.12.
- Recording discovered ids and the next batch (`nextDiscoveryBatch`): Story 15.9. Writers of Not interested: Story 15.8. History (`Query.events(history: true)`, `recordEventView`): Story 15.3.
- The ranking module, `DiscoveryCandidate`, `buildBucket`, `mergeBuckets`, `accumulateBucket`: Story 15.1 (slice C13, run by the owner); nothing under `packages/domain/src/discovery` here.
- The Discovery page, the pinned client store, pull-to-refresh, impressions, the PostHog flag helper: Story 15.7.
- The series rules of Epic 13 (AD-63) in the pipeline: Story 13.4 adds them as a stage.
- Throttling of the public read beyond the input limits (AD-69 rule 5: deferred until traffic shows a need).
- Any change to the order, filters or results of `Query.events`.
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [x] AC satisfaction (AC 1 to 12)
- [x] Required tests passing (backend with the row-count ratchet, the ratchets, the unchanged list tests)
- [x] Lint and type checks passing for `apps/backend` (including `lint:invariants`), and `pnpm --filter web build` passing
- [x] Accessibility: not applicable (no navbar, list, detail or control change)
- [x] `Query.events` results unchanged (the regression family is green without edits to its expectations)

## Completion Status

- [x] Implemented 2026-12-24; status `review`. The Pre-Coding Approval Gate was approved by the owner on 2026-12-24.

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Story created by claude-sonnet-5-5 (bmad-create-story, 2026-12-24). Implemented by claude-sonnet-5-5 (bmad-dev-story, 2026-12-24).

### Implementation Plan

- Extracted `apps/backend/src/lib/events/event-list-conditions.ts` (field map factory, default visibility, default date order, row projection, the three SQL helpers); `Query.events` calls it, its SQL text is unchanged.
- `readDiscoveryPage` (`lib/discovery/read-pipeline.ts`) is the one pipeline: steps 1 and 2 (merge winner, first position wins) are one recursive statement (`winnersOfIdsSql`, one `string_to_array` text parameter cast to `uuid[]`, depth cap 5); steps 3 to 5 (Not interested, default visibility with `hidePastEventsAfterDays: 0`, the list's own time window) are `buildPipelineConditions`, used by the id filter, the date-order page and the count. Statements run in series.
- The resolver validates every limit first, runs the silent auth probe and the viewer-zone resolution as `Query.events` does, and passes the items select and the batch hydration (schedules, highlight) to the pipeline as hooks, so `resolvers.ts` keeps `EVENT_FIELD_DEPENDENCIES` and the batch helpers.
- `UserSettings` got a codegen mapper (`UserSettingsParent`) so the computed `personalizationAvailable` field resolver type-checks.

### Debug Log References

- `Query.events` after the move: `events-*.test.ts` (270 tests with the ratchets) green unchanged.
- First `discovery.test.ts` run: only my expected date order was wrong (a day-11 event sorts before a day-12 event); fixed in the test, not in the code.
- `auth-surface.ratchet.test.ts` rejected the `OPTIONAL_AUTH_ROOT_FIELDS` entry ("never calls requireAuth/requireModerator, so it is public"); moved to `PUBLIC_ROOT_FIELDS`.
- `events` row creation in the loader test needs `extraction_ordinal` when a `post_id` is set (CHECK `events_post_id_extraction_ordinal_check`).

### Completion Notes List

- **Pre-coding choices as approved (owner, 2026-12-24):** all nine items of the gate were built as written, with one change in the label of item 9: `Query.discovery` is declared in `PUBLIC_ROOT_FIELDS`, not `OPTIONAL_AUTH_ROOT_FIELDS`, because the ratchet requires an `OPTIONAL` entry to call `requireAuth` in a branch and this resolver never does. Same reason text and source (AD-65 rule 7); the behaviour is the approved one. **Flagged for the owner**: the security rule says a `PUBLIC_ROOT_FIELDS` entry is a product decision; the field being public with an optional session is the approved decision, only the list name differs.
- **Built as specified:** AC 1 to 12. Points the story left open and how they were decided: a call with `ids` is served in full (at most 50 ids, never cut by `limit`) and takes `source` `OWN` for a signed-in caller with the switch on and `personalized` not false, else `DATE`, with no database read; a missing bucket row gives `DATE`, a row with an empty list gives `OWN` with no items (Story 15.5 builds the row); `limit` below 1 is `BAD_USER_INPUT` as well as above 50; the date order pages do not join the main schedule row (no where condition needs it), the order text is unchanged.
- **Query counts (as built, pinned as upper bounds by `discovery.test.ts`):** first `OWN` call at most 6 (card selection at most 9), `DATE` first call at most 5, call with `ids` at most 4 (it makes 3), signed out at most 3.
- **Existing tests touched:** `auth-surface.ratchet.test.ts` (one new entry) and `schedule-display-columns-write-ratchet.test.ts` (two files added to its read-only allowlist: `lib/events/event-list-conditions.ts`, `lib/discovery/load-candidates.ts`). No test read `resolvers.ts` as text for a moved snippet.
- **Code review patches (2026-12-25):** a stored row with no surviving id serves `DATE` (owner's decision); the Not interested condition is one uncorrelated set (marks plus winners above them, no per-row recursion, no index needed); the no-writes test counts one table after another; tests added for chains (two hops, over the cap, Not interested through a chain), the count statement absent without `totalCount`, month rows on the first and last day, the 60-day boundary and the loader's date against the list's order; bucket types moved to `bucket-types.ts`.
- **Tests added:** `src/schema/discovery.test.ts` (contract, pipeline, windows equal to the list's, call kinds, paging, limits with zero queries, query counts, no writes, authorization, log has no id, `personalizationAvailable`), `src/lib/discovery/load-candidates.test.ts`, `src/lib/discovery/read-buckets.test.ts`, `src/lib/discovery/discovery-read-pipeline.ratchet.test.ts` (with negative controls), `src/lib/events/event-list-conditions.test.ts` (SQL text of the default order, the visibility list, the field map). Loader limit: an event whose only displayed rows have ended is not a candidate (past events are out), so the "only an ended row" step of the three-step pick cannot be reached through the candidate set; the upcoming-over-ended-main and the month row cases are tested.
- **Verification Plan commands run:** `pnpm --filter @festgrid/database build` was done by the session start hook; backend suite through `run-check.ts --kind test` (full, unfiltered, the row-count ratchet included); `run-check.ts --kind lint` (0 errors, includes `lint:invariants`) and `--kind build` (backend `tsc`, `pnpm --filter web build`): all exit 0. `pnpm codegen` for backend and web regenerated both generated files.
- **E2E:** none; no user flow exists yet (the first is Story 15.3, the first Discovery screen Story 15.7).
- **Infrastructure diagram:** `architecture-diagram.md` and `high-level-overview.md` are NOT changed: no service, queue, Lambda, schedule, scraper, database or library is added. `docs/infrastructure/2-backend.md` has the new section "Discovery read path (Story 15.4)".
- **Nothing under `packages/domain/src/discovery` was added or imported.** No migration. The candidate loader is not called by any request.

### File List

- `apps/backend/src/lib/events/event-list-conditions.ts` (new)
- `apps/backend/src/lib/events/event-list-conditions.test.ts` (new)
- `apps/backend/src/lib/discovery/index.ts` (new)
- `apps/backend/src/lib/discovery/read-pipeline.ts` (new)
- `apps/backend/src/lib/discovery/bucket-types.ts` (new, review)
- `apps/backend/src/lib/discovery/read-own-bucket.ts` (new)
- `apps/backend/src/lib/discovery/read-anonymous-bucket.ts` (new)
- `apps/backend/src/lib/discovery/load-candidates.ts` (new)
- `apps/backend/src/lib/discovery/load-candidates.test.ts` (new)
- `apps/backend/src/lib/discovery/read-buckets.test.ts` (new)
- `apps/backend/src/lib/discovery/discovery-read-pipeline.ratchet.test.ts` (new)
- `apps/backend/src/schema/discovery.graphql` (new)
- `apps/backend/src/schema/discovery.test.ts` (new)
- `apps/backend/src/schema/events.graphql` (modified: `EventConnection.discovery`)
- `apps/backend/src/schema/user-settings.graphql` (modified: `personalizationAvailable`)
- `apps/backend/src/schema/resolvers.ts` (modified: `Query.events` uses the shared module; `Query.discovery`; `UserSettings.personalizationAvailable`)
- `apps/backend/src/schema/auth-surface.ratchet.test.ts` (modified: `Query.discovery` in `PUBLIC_ROOT_FIELDS`)
- `apps/backend/src/schema/schedule-display-columns-write-ratchet.test.ts` (modified: allowlist)
- `apps/backend/src/lib/graphql-mappers.ts` (modified: `UserSettingsParent`)
- `apps/backend/codegen.ts` (modified: the `UserSettings` mapper)
- `apps/backend/src/generated/resolvers-types.ts` (regenerated)
- `apps/web/src/generated/graphql.ts` (regenerated)
- `docs/infrastructure/2-backend.md` (modified: "Discovery read path (Story 15.4)")
- `_bmad-output/implementation-artifacts/15-4-read-discovery-through-the-discovery-query.md` (this file)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status moves)

## Change Log

- 2026-12-24: Story 15.4 created (ready-for-dev).
- 2026-12-24: Story 15.4 implemented: shared list-conditions module, `Query.discovery` with the one read pipeline, two bucket readers, candidate loader, `UserSettings.personalizationAvailable`, ratchet and tests, docs; status `review`.
- 2026-12-25: Code review: 7 patches applied (empty bucket falls back to DATE, uncorrelated Not interested set, tests, comment, notes, types file); status `done`.
