# Story 16.6: Save Scout filters for the account

## Story Details

- Epic: 16 (Scout)
- Story ID: 16.6
- Story key: `16-6-save-scout-filters-for-the-account`
- Status: done
- Process tier: Full (database write, GraphQL schema, personal data)
- Slice: C22, pull request 1 of 2 (batch `s-C22-api`, backend API only). Story 16.8 (web) is a second batch and pull request, started only after this one is merged and its `deploy-infrastructure` job is green. (Source: `decisions/s-C22-api.md`, "For every story in this batch".)
- Depends on: 16.1 (done: table `scout_filters`, shared types), 16.4 (done: `@festgrid/domain/scout`: `validateScoutFilterParts`, `normalizeScoutFilterParts`, `evaluateScoutFilterCap`, `ScoutFilterCapReachedError`, `SCOUT_DELETED_FILTER_RETENTION_DAYS`), 16.5 API (done: enum `FeatureInterestChange` in the schema), Story 15.3 (done: the daily sweep step this one follows).
- Used by: 16.8 (the editor calls `myScoutFilters`, `createScoutFilter`, `updateScoutFilter`, `deleteScoutFilter`), 16.10 (the page reads `myScoutFilters`), 16.11 (adds `setScoutFilterNotification` and the bell sync to the same files).

## Story

As a signed-in user,
I want my filters stored on the server,
so that they are the same on every device.

## Acceptance Criteria

Source: `epics.md`, "Story 16.6" (AC 1 to 6, kept in meaning); `scout-shared-contracts.md` 3.1, 4.1, 5, 7 (7.1, 7.2), 11, 12.1 and 13; AD-73 rules 6 to 8 and 10, AD-74 rule 5, AD-8. Where this file and the contracts differ, the contracts win; a change to a shape is made in the contracts first, in the same pull request. This batch builds **the API only** (owner/root, 2026-12-29): no `.graphql` document and no client call in `apps/web`, only the regenerated committed types file.

1. **Schema.** A new file `apps/backend/src/schema/scout.graphql` holds the block of contracts 7.1 **except** `setScoutFilterNotification` (Story 16.11): `enum ScoutTimeWindow`, `enum ScoutLocationKind`, `type ScoutFilterLocation`, `type ScoutFilter`, `type ScoutFilterList`, `type ScoutFilterChange`, `input ScoutFilterLocationInput`, `input ScoutFilterInput`, `extend type Query { myScoutFilters: ScoutFilterList! }` and `extend type Mutation { createScoutFilter(input: ScoutFilterInput!): ScoutFilter!  updateScoutFilter(id: ID!, input: ScoutFilterInput!): ScoutFilter!  deleteScoutFilter(id: ID!, action: SoftDeleteAction!): ScoutFilterChange! }`, with the names, nullability and field order of the contracts. `ScoutFilterChange.interestChange` uses the existing enum `FeatureInterestChange` (16.5). `SoftDeleteAction`, `Coordinates`, `CoordinatesInput`, `EventType` and `EventCategory` already exist: reuse them. No field takes a user id.
2. **Own filters only, `requireAuth` first.** The user lists, creates, updates, deletes and restores only their own filters. Every one of the four fields starts with `requireAuth(context)` as its first statement (the auth-surface ratchet passes with **no change** to its lists, nothing is added to `PUBLIC_ROOT_FIELDS` or `OPTIONAL_AUTH_ROOT_FIELDS`). The user id comes only from the session. A filter of another user, a deleted filter (for update) and an unknown id all give the same `NOT_FOUND`; a test with two users proves neither can read, change, delete or restore the other's filter.
3. **`myScoutFilters`.** Returns `{ items, limit }`: `items` are the **active** filters ordered by `position` (then `id`), read in **one `SELECT`**; `limit` is `loadBackendEnv().maxScoutFiltersFreeUser` for a user and `null` for a moderator (role from the session, no extra statement). The list is `[]` (not an error) for a user with none.
4. **Create.** `createScoutFilter(input)` normalizes the parts (`normalizeScoutFilterParts`), validates them (`validateScoutFilterParts`; a `null` list in the input is `[]`, a `null` part is "not filled") and refuses with `BAD_USER_INPUT` and `extensions.issues: ScoutFilterIssue[]` when the list is not empty, **before** any database statement. Then, in **one transaction that starts with `lockUserRow`**: the cap (below), the saved-location check (AC 6), `position` = the user's highest `position` + 1 with **deleted rows counted** (0 rows: 1), and the insert. It returns the new `ScoutFilter` with `notificationRequested: false`. `createdAt`/`updatedAt` come from the row.
5. **Update replaces all five parts.** `updateScoutFilter(id, input)` validates as AC 4, checks the saved location as AC 6, and replaces **all five parts**: a part left out of the input becomes empty (`[]` or `null`, and every column of a location part not used by the kind becomes `NULL`, so the `scout_filters_location_check` CHECK holds). It never touches `position`, `notificationRequested`, `deletedAt` or `createdAt`, and sets `updatedAt` itself. A filter that is not the caller's, is deleted or does not exist gives `NOT_FOUND` and writes nothing. It does not take the user lock and is not counted against the cap (a user over a lowered cap may still edit).
6. **Saved location.** For `kind: SAVED_LOCATION` the input's `locationPreferenceId` must be a **non-empty id of the caller's own, active (not soft-deleted) `user_locations` row**; otherwise `NOT_FOUND` with `extensions.issues: ['LOCATION_NOT_FOUND']` and nothing written. A `SAVED_LOCATION` input with a `null` or empty id is refused as `LOCATION_SHAPE_INVALID` by the shared validator (the deferred finding "the create path must refuse a null id"). When the location row is deleted **later** (hard delete: `ON DELETE SET NULL`) or **soft-deleted**, the filter is **still returned**, with its kind and radius and `location.locationPreferenceId: null` (the contract: "null when that location's row is gone"). The column keeps the id of a soft-deleted location, so restoring the location restores the filter's place; the mapping to `null` happens when reading, in one place (see Dev Notes).
7. **The cap holds under concurrency.** A user who is not a moderator never has more active filters than `MAX_SCOUT_FILTERS_FREE_USER`: create **and restore** run inside the transaction of AC 4 (`lockUserRow` first), count active filters, and call `evaluateScoutFilterCap({ isModerator, activeCount, cap })`; when it refuses, the resolver throws `GraphQLError` with `extensions.code: 'SCOUT_FILTER_CAP_REACHED'`, `activeCount` and `cap` (numbers only). A moderator is never refused. With a lowered cap existing filters stay and only create and restore are refused. A **concurrency test on a real database** proves: two simultaneous creates at "cap minus one" give exactly one success and one `SCOUT_FILTER_CAP_REACHED`; a create and a restore at the same moment likewise; moderators are exempt. (Two connections are needed in the test: `db` is `max: 1`; see Testing Requirements.)
8. **Delete and restore.** `deleteScoutFilter(id, action: DELETE | RESTORE)` returns `ScoutFilterChange { filter, interestChange }`. It runs in one transaction that starts with `lockUserRow`. `DELETE` on an active filter sets `deleted_at = now` and `updated_at`; `DELETE` of a deleted filter and `RESTORE` of an active filter give `INVALID_STATE_TRANSITION`; an unknown or foreign id gives `NOT_FOUND`. `RESTORE` runs the cap of AC 7 first, then clears `deleted_at`: the filter returns **to its place** (same `position`, the highest + 1 rule never re-numbers) **with its bell value** (`notification_requested` is not touched). The returned `filter.deletedAt` is the ISO time for `DELETE` and `null` for `RESTORE`. **`interestChange` is `UNCHANGED` in this story** (no bell can be on until Story 16.11 adds it); the code has one obvious place where 16.11 calls `syncScoutNotificationInterest`, and a comment names it, but no `feature_interests` write is made here.
9. **Errors are those of the table of contracts 7.1, and none holds a part of a filter.** `UNAUTHENTICATED` (signed out), `BAD_USER_INPUT` + `issues`, `SCOUT_FILTER_CAP_REACHED` + `activeCount`, `cap`, `NOT_FOUND` (+ `issues: ['LOCATION_NOT_FOUND']` for the location), `INVALID_STATE_TRANSITION`. Every message is a **fixed sentence** (no keyword, label, coordinate, id or client string). No log line holds a part of a filter, a place, a coordinate or a filter id together with a user id. A test searches the messages of every refusal for the sent keyword, label and coordinates.
10. **The closed lists are guarded at the boundary.** `types`, `categories`, `time` and `location.kind` are GraphQL enums, so an unknown value never reaches the validator (answering the deferred finding "validate them at the GraphQL boundary"); a test sends an unknown enum value and sees the GraphQL validation error and no row. A filter whose only content is an empty array `types: []`, a whitespace keyword (`'   '`) or `'#'` is `EMPTY_FILTER` / `KEYWORD_INVALID`, never stored (the CHECK `scout_filters_not_empty_check` is **not** relied on: it accepts a whitespace-only keyword).
11. **The daily sweep removes old deleted filters, last.** `deleteExpiredScoutFilters({ now })` (`apps/backend/src/lib/scout/`) hard-deletes rows with `deleted_at` older than `SCOUT_DELETED_FILTER_RETENTION_DAYS` (30) before `now`, in bounded batches in series (the pattern of `deleteExpiredEventViews`; it finds rows through `idx_scout_filters_deleted`), repeating the cutoff in the outer `DELETE`, and returns the number deleted. In `notifier.ts` it is the **last key of `defaultDeps`** and the **last `try` block**, after `deleteExpiredEventViews`, so a failure of any earlier step does not stop it and a failure of it does not stop the others (`hadFailure`, thrown after every step ran). It runs whatever `DISCOVERY_PERSONALIZATION_ENABLED` says. It logs the count and duration only, never an id or a part of a filter. Active filters and filters deleted less than 30 days ago are never touched.
12. **The cap variable.** `MAX_SCOUT_FILTERS_FREE_USER` is read in `apps/backend/src/env.ts` as `loadBackendEnv().maxScoutFiltersFreeUser` (`parsePositiveInt`, default **3**); it is added to the **API Lambda only** in `apps/infrastructure/lib/festgrid-backend-stack.ts` with default `'3'`; and the prod deploy step of `.github/workflows/ci.yml` passes `MAX_SCOUT_FILTERS_FREE_USER: ${{ vars.MAX_SCOUT_FILTERS_FREE_USER }}` in the env of the step that runs `cdk deploy` (as `DISCOVERY_PERSONALIZATION_ENABLED` is), so the owner can change the cap with a repository variable and a redeploy, without a code change. Tests: `env.test.ts` (default and override), the stack test (present on the API Lambda with `'3'`, **absent** from every other Lambda), `ci-wiring.test.ts` (the variable is in the env of the deploy step, before `cdk deploy`). `SETUP_WALKTHROUGH.md` gets one row for the variable (owner-controlled, default 3, API Lambda only). A new backlog or sprint entry for the **web never holding the number** is not needed: the web reads `limit`.
13. **Legal documents: no change in this pull request (owner, 2026-12-29).** The documents change with Story 16.8's web pull request (the first screen that can create a filter), because they never describe a control the app does not offer. `CURRENT_LEGAL_VERSION` is **not** raised (owner, 2026-12-29): `lastUpdated` only. The Completion Notes of this story say `Legal docs: no change in the API pull request (owner, 2026-12-29: they change with Story 16.8)`, and the story file for 16.8 carries this as a task when it is created (see Dev Notes, "Legal documents").
14. **Nothing else changes.** No migration (a story that thinks it must stops and asks; contracts 3), no change to `packages/database`, `packages/domain`, `packages/shared-types`, `packages/ui`, `apps/web/src` (apart from the regenerated `apps/web/src/generated/graphql.ts`), locale files, `apps/web/content/legal/`, the contracts or `epics.md`. `git diff --stat origin/master` lists only the files of the File List.

## Tasks / Subtasks

- [x] **Task 1: Start from a current master** (AC 14)
  - [x] `git fetch origin master` and merge `origin/master` into the working branch (merge, never rebase). Read `apps/backend/src/schema/resolvers.ts` around `Mutation:` (line ~529) and `Query:` (line ~3250), `apps/backend/src/lib/auth/context.ts` and `apps/backend/src/lambdas/notifier.ts` before editing. `resolvers.ts` is shared with 16.3, 16.5, 16.11 and Epic 15: add only your own lines (contracts 11).
  - [x] Note the baseline of `pnpm --filter backend test` for the files you touch (the full backend suite has known unrelated failures: record which ones, do not fix them).
- [x] **Task 2: The cap setting** (AC 12)
  - [x] `apps/backend/src/env.ts`: `maxScoutFiltersFreeUser` (`parsePositiveInt(process.env.MAX_SCOUT_FILTERS_FREE_USER, 'MAX_SCOUT_FILTERS_FREE_USER', 3)`, with the `eslint-disable-next-line turbo/no-undeclared-env-vars` line the neighbours carry) in the interface and in `loadBackendEnv()`; a row in `env.test.ts` next to `MAX_SUBSCRIBED_ACCOUNTS_FREE_USER`.
  - [x] `apps/infrastructure/lib/festgrid-backend-stack.ts`: `apiLambda.addEnvironment('MAX_SCOUT_FILTERS_FREE_USER', process.env.MAX_SCOUT_FILTERS_FREE_USER || '3')`, API only, with a comment naming Story 16.6, AD-73 rule 7 and contracts 7.2. Stack test: `'3'` on the API Lambda in both stages, absent from every other Lambda (the pattern of the `DISCOVERY_PERSONALIZATION_ENABLED` test).
  - [x] `.github/workflows/ci.yml` (step "Deploy CDK Stack (Prod)"): add the variable with a one-line comment; `apps/infrastructure/lib/ci-wiring.test.ts`: a test like the Story 15.2 one. Add a row to `SETUP_WALKTHROUGH.md` (the table that holds `DISCOVERY_PERSONALIZATION_ENABLED`).
- [x] **Task 3: The schema** (AC 1, 10)
  - [x] Create `apps/backend/src/schema/scout.graphql` (header comment naming Story 16.6, AD-73, AD-74 rule 5, and that `setScoutFilterNotification` is Story 16.11's). Run `pnpm --filter backend codegen` and `pnpm --filter web codegen`; commit `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` as generated (never edited by hand; on a merge conflict take either side and run codegen again). **No `.graphql` document and no client call in `apps/web`.** Add a `ScoutFilter` mapper in the codegen config only if a resolver returns rows (this one returns mapped objects, so none is expected).
  - [x] `schema-consistency` and `codegen-consistency` tests pass.
- [x] **Task 4: The mapping file** (AC 3, 6, 9)
  - [x] `apps/backend/src/lib/scout/map-scout-filter.ts`, **the only** place that maps row <-> `ScoutFilterParts` <-> GraphQL (contracts 7.2): GraphQL input to `ScoutFilterParts` (`null` list to `[]`, `CoordinatesInput { lat, lng }` to `Coordinates { latitude, longitude }`), `ScoutFilterParts` to the insert/update column set (every column of a part not used by the kind written as `NULL`), row to the GraphQL `ScoutFilter` (`Coordinates { lat, lng }`, ISO strings, `locationPreferenceId: null` when the location is gone, `deletedAt` ISO or `null`). Pure, unit-tested.
- [x] **Task 5: The store** (AC 3 to 8)
  - [x] `apps/backend/src/lib/scout/scout-filter-store.ts` with the functions of contracts 7.2: `listScoutFilters(userId)` (one `SELECT` with a `LEFT JOIN` on the user's **active** `user_locations` row, so "the location is gone" is known without a second statement), `createScoutFilter({ userId, parts })`, `updateScoutFilter({ userId, id, parts })`, `changeScoutFilterDeletion({ userId, id, action }): Promise<{ row; interestChange: FeatureInterestChange }>`. Create and `changeScoutFilterDeletion` own their transaction (`db.transaction`, first statement `lockUserRow(tx, userId)` imported from `../subscriptions/subscription-cap.js`, do not move it; a `null` result is a deleted user: refuse as `subscribeToAccount` does). Statements inside a transaction run **one after another, never `Promise.all`** (one connection).
  - [x] Cap errors: throw `ScoutFilterCapReachedError` from `@festgrid/domain/scout`; a small function in the resolver file (like `toSubscriptionCapGraphQLError`) turns it into the GraphQL error of AC 7. Counting active filters uses `activeOnly(scoutFilters)` (a hand-written `isNull(deletedAt)` fails `lint:invariants`).
  - [x] `apps/backend/src/lib/scout/delete-expired-scout-filters.ts` (AC 11).
- [x] **Task 6: The resolvers** (AC 2 to 10)
  - [x] In `resolvers.ts` add `Query.myScoutFilters` and `Mutation.createScoutFilter`, `updateScoutFilter`, `deleteScoutFilter`, each a few lines: `requireAuth(context)` first, then the call into the store, then the mapper. Add the error mapping function (one for the cap, one for the validation issues) beside `toSubscriptionCapGraphQLError`. `limit` is `null` when `authUser.role === 'moderator'`.
- [x] **Task 7: The daily sweep step** (AC 11)
  - [x] `notifier.ts`: `deleteExpiredScoutFilters` as the last key of `defaultDeps` and the last `try`; extend `notifier.test.ts` (it is called once, last, a throw of an earlier step does not skip it, a throw of it fails the run after every step ran, the `discovery-rebuild` branch does not call it).
- [x] **Task 8: Tests** (AC 2 to 11; see "Testing Requirements")
  - [x] `lib/scout/*.test.ts` and `schema/scout.test.ts` on the real database, written so the backend row-count ratchet stays green (they delete the users they create; `scout_filters` rows go with them by `ON DELETE CASCADE`).
- [x] **Task 9: Documentation** (AC 13, 14)
  - [x] `docs/infrastructure/2-backend.md`: one own section "Scout filters API (Story 16.6)" (the four fields, the lock and cap, position rule, the location rule, the sweep step, the setting). `docs/infrastructure/3-database.md`: in "Scout tables" replace "a daily sweep that Story 16.6 owns" with the shipped fact and add "Written by Story 16.6 through `lib/scout/scout-filter-store.ts`". `docs/infrastructure/architecture-diagram.md`: the Notifier node text (line ~28) gains "and the 30-day delete of Scout filters" (contracts 11: the diagram changes only where a sweep step is listed). `high-level-overview.md`: no change (no service, queue, Lambda, scraper, database, host or library is added). State both in the Completion Notes.
  - [x] `Legal docs: no change in the API pull request (owner, 2026-12-29: they change with Story 16.8)` in the Completion Notes; leave `apps/web/content/legal/` alone.
- [x] **Task 10: Verify** (AC 1 to 14)
  - [x] From the repository root: `pnpm --filter backend codegen` and `pnpm --filter web codegen` leave no diff on a second run; `pnpm --filter backend test` for the new files, then as a whole (record failures that are not yours); the row-count ratchet for the new test files (`npx tsx scripts/run-tests-with-row-count-ratchet.ts <file>` from `apps/backend`, seeded database, `GEOAPIFY_API_KEY=test-geoapify-key`); `pnpm --filter backend lint` (includes `lint:invariants`) and `build`; `pnpm --filter web build` (the generated file is type-checked there); `pnpm --filter infrastructure test`. `git diff --stat origin/master` lists only this story's files.

## Dev Notes

### Planned-changes block and read-before-edit list

- Read before editing: `_bmad-output/project-context.md`, `_bmad-output/project-rules/backend-database.md`, `security.md` and `testing.md` (`apps/backend`, `apps/infrastructure`, `packages/database`). `apps/backend/CLAUDE.md` and `apps/infrastructure/CLAUDE.md` say the same.
- The Epic 11 and 12 block is **not** in play: the story touches none of extraction, schedules, `Query.events`, the event card, registration, outbound links or geocoding. `resolvers.ts` is shared: add only the four resolvers.
- PRD: Section 3.23 (FR158 to FR160, FR164: filters, cap, privacy), 4.25 (`ScoutFilter`). Spine: AD-73 rules 6 to 8 and 10, AD-74 rule 5, AD-8, AD-7 (auth surface). Contracts: 3.1, 4.1, 5, 7, 11, 12.1, 13.
- Decisions (owner, root, `decisions/s-C22-api.md`): scope is this API story only; every shape and name comes from `scout-shared-contracts.md`; the defaults of contracts 13 are accepted; only a place the user picks by hand is stored, never the current position; an account is not a part of a Scout filter; the repository is public (no real post URLs, names, keys or database URLs in a committed file or pull request text; fixtures are fictional); a child never merges (the script runs without `--merge`); a code review that asks how to handle its `patch` findings is answered "Leave as action items". **Owner answers of 2026-12-29 (this create-story run):** legal documents change with Story 16.8, not here; `CURRENT_LEGAL_VERSION` is not raised.

### Current code state, what this story changes, what must be preserved

- `packages/database/schema.ts`, `scoutFilters` (READ ONLY, Story 16.1, migration `0115_good_masked_marvel`): columns, CHECKs (`scout_filters_position_check`, `_keyword_check`, `_time_window_check`, `_radius_check`, `_place_check`, `_location_check` (a `CASE`), `_not_empty_check`), the partial indexes `idx_scout_filters_active (user_id, position) WHERE deleted_at IS NULL` and `idx_scout_filters_deleted (deleted_at) WHERE deleted_at IS NOT NULL`, row level security on with no policy. `timestamps` gives `createdAt`/`updatedAt` with `defaultNow()` and **no** `$onUpdate`: the writer sets `updatedAt = new Date()` itself. `savedLocationId` is `ON DELETE SET NULL`. **No migration in this story.**
- `packages/shared-types/src/scout.ts` (READ ONLY): `ScoutFilterParts`, `ScoutFilterLocation` (union by `kind`), `SCOUT_TIME_WINDOWS`, `SCOUT_LOCATION_KINDS`. In `apps/backend` the generated GraphQL enums are string unions equal to these (contracts 7.1, "Codegen").
- `@festgrid/domain/scout` (READ ONLY, 16.4): `normalizeScoutFilterParts`, `validateScoutFilterParts` (returns `ScoutFilterIssue[]` in the order of the type; **it does not check `time`, `types`, `categories` against their lists and never returns `LOCATION_NOT_FOUND`**: the GraphQL enums guard the lists, the resolver adds the location code), `evaluateScoutFilterCap` (a `NaN` cap refuses; a negative or fractional count is not rejected: the count comes from `count(*)`, so it is a non-negative integer), `ScoutFilterCapReachedError`, `SCOUT_DELETED_FILTER_RETENTION_DAYS`. The validator accepts a `SAVED_LOCATION` with `locationPreferenceId: null` only through `LOCATION_SHAPE_INVALID` (a write needs an id).
- `apps/backend/src/lib/subscriptions/subscription-cap.ts` (READ ONLY): exports `DbTransaction`, `lockUserRow(tx, userId): Promise<{ role } | null>` (`SELECT ... FOR NO KEY UPDATE`; two of these conflict, the key-share a foreign-key insert takes does not). Import it; do not move it.
- `apps/backend/src/schema/resolvers.ts` (UPDATE, shared): `requireAuth(context)` returns `{ userId, role }`; `toSubscriptionCapGraphQLError` (line ~248) is the model for the cap error; `deleteUserLocation` (line ~1406) is the model for a `SoftDeleteAction` resolver (`NOT_FOUND`, `INVALID_STATE_TRANSITION`). **Changes:** four resolvers and two small error mappers. **Preserve:** every other resolver and the ratchet's lists.
- `apps/backend/src/lambdas/notifier.ts` (UPDATE): `defaultDeps` has `runDiscoveryRebuildTick`, `sendQuotaWarningEmails`, `sendScraperProviderDownAlerts`, `deleteExpiredEventViews` (last key, Story 15.3), and the handler runs each sweep in its own `try`, sets `hadFailure` and throws once at the end. The `discovery-rebuild` event returns before the sweeps. **Changes:** one key and one `try` at the end. **Preserve:** the order, the early return and the final throw. Contracts 12.1: "16.6 after 15.3; its step goes last. Both sides are kept."
- `apps/backend/src/lib/discovery/delete-expired-event-views.ts` (READ ONLY, the pattern): batched `DELETE ... WHERE id IN (SELECT ... ORDER BY ... LIMIT n) RETURNING id`, batches in series, a batch size clamped to at least 1, logs `{ event, deleted, durationMs }` only.
- `apps/backend/src/env.ts`, `apps/infrastructure/lib/festgrid-backend-stack.ts` (line ~960 neighbours), `.github/workflows/ci.yml` (step "Deploy CDK Stack (Prod)"), `apps/infrastructure/lib/ci-wiring.test.ts`, `festgrid-backend-stack.test.ts`, `SETUP_WALKTHROUGH.md` (UPDATE, one setting each).
- `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts` (UPDATE by codegen only).
- `docs/infrastructure/2-backend.md`, `3-database.md`, `architecture-diagram.md` (UPDATE).

### The cap, the lock and the position, step by step

1. Create: validate (no DB) -> `db.transaction`: `lockUserRow` -> `SELECT count(*)` of active filters of the user (`activeOnly`) -> `evaluateScoutFilterCap({ isModerator: user.role === 'moderator', activeCount, cap })` -> if saved location: `SELECT id FROM user_locations WHERE id = ? AND user_id = ? AND deleted_at IS NULL` -> `SELECT max(position)` of **all** rows of the user (deleted counted; the partial indexes do not serve it, harmless while a user holds a handful of rows, see "Deferred findings") -> `INSERT ... RETURNING`.
2. Cap before location: a user at the cap sees the cap error (the page turns it into the coming-soon popup) even when the location in the same request is also wrong.
3. Restore: `lockUserRow` -> load the row (`id`, `user_id`, `deleted_at`; `NOT_FOUND` when none) -> state check (`INVALID_STATE_TRANSITION` when already active) -> count and cap -> `UPDATE deleted_at = NULL, updated_at = now`. A restore of a filter whose saved location is soft-deleted still works; the filter is returned with `locationPreferenceId: null`.
4. Delete: `lockUserRow` -> load -> state check -> `UPDATE deleted_at = now, updated_at = now`. No cap.
5. The role comes from `lockUserRow` for the write paths (the lock result), and from `requireAuth`'s `role` for `limit`. Both read the same `users.role`.
6. Two simultaneous requests of one user queue on the lock; a request for a **deleted** user (null lock result) throws and writes nothing.

### Deferred findings this story answers (grep of `deferred-work.md`, entries that name 16.6 or `scout_filters`)

| Finding | Answer here |
|---|---|
| 16.1: a `SAVED_LOCATION` filter can point at a **soft-deleted** location; 16.6 must treat it as gone and test it | AC 6: the read maps it to `locationPreferenceId: null` (one `LEFT JOIN` on active locations, one place: `map-scout-filter.ts`); the column keeps the id so a restored location restores the filter. Test: soft-delete the location, `myScoutFilters` still returns the filter with `null`; restore the location, the id is back. Backlog row `FIND-261225-q7v` is **not promoted** (it names an item of several stories; this story answers its 16.6 part, say so in the Completion Notes). |
| 16.1: no index serves the "highest position + 1, deleted rows counted" read | No migration (contracts 3). The read is per user and a user holds few rows (cap 3 active, deleted rows kept 30 days). Record an `EXPLAIN` or the row-count reasoning in the Completion Notes; if a table grows, the fix is a new migration in its own story. |
| 16.1: `cardinality(types) > 0` counts an array of only NULL; whitespace keyword passes the CHECK | AC 10: GraphQL `[EventType!]` cannot hold a null element; `normalizeScoutFilterParts` trims the keyword and turns `''` into `null`; `validateScoutFilterParts` gives `EMPTY_FILTER`. Pin with tests (`'   '`, `'#'`, `types: []`). |
| 16.1: a `SAVED_LOCATION` with a null id is valid on INSERT; the create path must refuse it | AC 6: refused by the shared validator (`LOCATION_SHAPE_INVALID`) and by the resolver's location lookup. |
| 16.4 review: the validator does not check `time`, `types`, `categories`, and the timezone is not validated | AC 10: the enums guard them at the GraphQL boundary. The timezone belongs to the **list builder** (16.9/16.10), not the API: nothing here takes a timezone. |
| 16.4 review: `evaluateScoutFilterCap` accepts negative or fractional counts and caps | The count is `count(*)` and the cap is `parsePositiveInt` (>= 1): neither can be negative or fractional here. No domain change (this batch changes no `packages/domain` file). |
| 16.5 review: re-check the privacy text when 16.6 stores picked places; name Scout filters in the privacy text | Owner, 2026-12-29: the documents change with Story 16.8 (see "Legal documents"). |
| 16.4 review: nothing feeds `buildScoutCondition` output through the backend's real reader | Not this story (it builds no condition); belongs to 16.3's column test or to 16.9. Not added here. |

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-16-readiness.md` exists and is `swept: true` (2026-12-25), so Gate 1 and Gate 3 were not re-run. This story answers **G1-1** (the cap must be configurable, and the deploy job passes variables by hand: AC 12) and **G1-3** (`deleteScoutFilter` returns `ScoutFilterChange`, a departure from AD-8 rule 4; contracts 7.1, AD-74 rule 5). Nothing in the sweep lists a prerequisite story for 16.6; its two hard waits (Story 15.3's API pull request and the API of 16.5) are done.
- **Gate 2 (UI complexity and reusability): not applicable.** This batch is the API half; it adds no component, hook, page, translation or analytics event, so there is nothing for Freya's lens to review. The web half (Story 16.8, editor and mapping) runs Gate 2 when it is created.
- **Lightweight guard (anything outside the sweep?):** the story adds no external service, queue, Lambda, schedule, library, table or column. Its one new infrastructure item is an environment variable on the existing API Lambda plus the repository variable that feeds it (the sweep's G1-1). It uses the existing Notifier Lambda's daily run. It touches no queue of the three-queue pipeline and no AI Gateway adapter. **No gap found; no new prerequisite story, no `sprint-status.yaml` entry and no `epics.md` section was added.**
- **Infrastructure shard check** (`docs/infrastructure/index.md`): `2-backend.md` and `3-database.md` get their lines (Task 9); `architecture-diagram.md` gets the Notifier node's one phrase; `high-level-overview.md` is unchanged. **Cloud or external service setup:** none (a repository variable only); `SETUP_WALKTHROUGH.md` gets the row of AC 12.
- **Merge order:** this pull request before Story 16.8's (the web waits for this API's `deploy-infrastructure` job to be green: a push to `master` deploys the web minutes before the API, G1-2).

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch, no migration.** Alignment points the code must keep:

| Thing | Database | TypeScript (`packages/shared-types`, `@festgrid/domain/scout`) | GraphQL |
|---|---|---|---|
| `types`, `categories` | `text[]`, default `'{}'`, no CHECK | `EventType[]`, `EventCategory[]` (`[]` = not filled) | `[EventType!]!`, `[EventCategory!]!` on output; `[EventType!]`, `[EventCategory!]` on input (`null` = `[]`) |
| `keyword` | `text` NULL, CHECK 1 to 100 chars | `string \| null` | `String` |
| `time_window` | `text` NULL, CHECK list | `ScoutTimeWindow \| null` | enum `ScoutTimeWindow` (`time`) |
| location | `location_kind`, `saved_location_id`, `place_label`, `latitude`, `longitude`, `radius_meters`; CASE CHECK | `ScoutFilterLocation \| null` (union by `kind`) | `ScoutFilterLocation { kind, radiusMeters, locationPreferenceId, label, coordinates { lat, lng } }`; input `coordinates: CoordinatesInput { lat, lng }` |
| coordinates | `latitude`, `longitude` `double precision` | `{ latitude, longitude }` | `{ lat, lng }` (mapped in `map-scout-filter.ts` only) |
| distance | `radius_meters` `integer` (metres) | `radiusMeters` | `radiusMeters: Int!` |
| `position` | `integer`, CHECK >= 1 | `number` | `Int!` |
| `notification_requested` | `boolean` not null default false | `notificationRequested` | `Boolean!` (read only in this story; never written here) |
| `deleted_at`, `created_at`, `updated_at` | `timestamptz` | ISO 8601 UTC string | `String` (`deletedAt` nullable) |
| enums | UPPER_SNAKE strings | string unions (backend codegen), TypeScript enums in web codegen (not assignable to the unions; Story 16.8 maps them in one file) | enums with the same strings |

- **Required DB migration changes:** none. **Required TypeScript changes:** new store, mapper, resolvers, error mappers, the regenerated types, env setting. **Backward compatibility and rollout:** purely additive; no existing field changes; the new fields exist before any client calls them, which is why the API merges first. The new sweep step and the setting have defaults (3), so a deploy without the repository variable behaves as the epic says.
- **Verification checks:** the real-database tests of Task 8; `codegen-consistency` and `schema-consistency`; the unchanged `row-level-security.test.ts` (it already holds a `scout_filters` row); a test that writes a filter of **each** location kind and reads it back through the mapper (round trip), so the `scout_filters_location_check` CASE is exercised by real writes, not only by the migration test.

### State management and async loaders

Not applicable: this batch has no web code. (For the record, the contracts put the filters' server state in React Query in Story 16.8/16.10; the analytics rule AD-73 rule 10 forbids filter contents, places, positions and ids in analytics, logs and URLs. This API sends none.)

### Analytics (AD-5), translations (AD-6)

None in this story: it adds no analytics event, no locale key and no UI string. Error messages are fixed English sentences read by developers, never shown to users; the web maps `extensions.code` (Story 16.8).

### Legal documents (`CLAUDE.md` section 8)

- **Triggers that apply:** a new table that holds data about users, including a place the user picked by hand (label, coordinates, radius), and a new kind of data stored. They become real when a screen can create a filter, i.e. in Story 16.8.
- **Owner's answers, 2026-12-29 (this run):** (1) the four files change **with Story 16.8's pull request**, not in this one, because the documents never describe a control the app does not offer (the same rule the owner applied to Story 16.5 on 2026-12-26); (2) **`CURRENT_LEGAL_VERSION` stays 1**: `lastUpdated` only.
- **What this story does:** changes no legal file and writes `Legal docs: no change in the API pull request (owner, 2026-12-29: they change with Story 16.8)` in the Completion Notes. The Story 16.8 file, when it is created, must hold a task "update `apps/web/content/legal/{terms,privacy}.{en,id}.md`": name Scout filters (privacy section 1 "Your choices and activity": the filters' parts and a place picked by hand, never the device position; section 4: to show the user events that match; section 7: kept until the user deletes the filter plus 30 days, then removed; deleting the account removes them), same sections in both languages, `lastUpdated` in all four files. That is recorded here so the deferred reminder ("re-check the privacy text when 16.6 stores picked places") is not lost.
- **Residual window:** between this API's deploy and 16.8's, the table can be written only by a client that calls the API directly (no screen does). The owner accepted it; mention it in the Completion Notes.

### Package boundaries

- **Reusable function or mechanism:** the rules (validation, cap) already live in `packages/domain/src/scout` (16.4). The store, the mapper and the sweep are database-coupled (Drizzle), so they live in **`apps/backend/src/lib/scout/`**, not in `packages/domain` (DB/ORM code does not belong there; project-context "Code Organization"). No `packages/domain` change in this story, so no 100% coverage task; the pure mapper is tested in `apps/backend` with `node:test`.
- **Reusable UI component:** none.
- **Dependency rules:** react-query, nuqs, zustand, zod, Playwright, Firebase JS are not touched; `ajv` is not needed (GraphQL enums and the shared validator are the boundary). No new package.
- **Schema changes:** none (so the "Drizzle-kit generated migration" rule does not apply; if a migration seems needed, stop and ask).
- **Query DSL rule (AD-1, AD-2):** this story retrieves no event collection, so no condition is built and no endpoint is added; `myScoutFilters` returns a user's own saved filters, not events. The list reads go through `Query.events` in Stories 16.9/16.10.

### Previous story intelligence

- **Story 16.5 part A (done, same pattern)**: `feature-interest-store.ts` (executor type, one-statement writes), `assert-settable-feature-id.ts`, `feature-interests.test.ts` (yoga plus real database, two users with the same id, query counting with `enableQueryDebug`/`getExecutedQueryCount`, simultaneous calls). Copy its test harness and cleanup. `FeatureInterestChange` is in the schema already; use it.
- **Story 16.4 (done)** built the validator and the cap rule; its reviews show where tests checked one side of a comparison: here assert both directions (a refused call writes nothing **and** a row count proves it; an unknown id and another user's id give the same answer).
- **Story 16.1 (done)**: the CHECK `scout_filters_location_check` rejects a part left over from another kind. The most likely bug in `updateScoutFilter` is changing the kind and leaving the old kind's columns set: write all location columns every time (Task 4).
- **Story 15.3 (done)**: `deleteExpiredEventViews` and the notifier sweep; copy its batch loop and its test.
- **Review habit of the epic (slices C19, C20):** findings were mostly missing negative tests and one-sided comparisons. Cover the refusal paths in AC 2, 6, 7, 9 and 10 explicitly.

### Git intelligence

`origin/master` is at `120233c` (merge of PR 547) when this story was created; the branch `claude/s-C22-api` head is `8102b55` (the decisions file). Recent commits concern extraction requeue and Epic 13 POC, not `resolvers.ts` or the notifier; the last changes to `resolvers.ts` and `notifier.ts` came with Stories 16.3, 16.5 and 15.3. Merge `origin/master` first (Task 1).

### Latest technical information

No new library or version. Drizzle: `db.transaction(async (tx) => ...)`, `.for('no key update')` is already wrapped by `lockUserRow`; `max(position)` via `sql<number>\`coalesce(max(${scoutFilters.position}), 0)\``; `RETURNING` on insert/update returns the full row; `count()` from `drizzle-orm`. A single `LEFT JOIN user_locations ON user_locations.id = scout_filters.saved_location_id AND user_locations.deleted_at IS NULL` (the join condition keeps the filter when the location is gone). `lockUserRow` takes `FOR NO KEY UPDATE`: two creates of one user serialize; creates of different users do not. A concurrency test needs **two database connections** (the app's `db` has `max: 1`): open a second `postgres()` client in the test, or run both calls through two separate yoga requests against two `drizzle` clients, as `subscription-cap` tests do (read how `subscribe-to-account` or `admit-job` tests simulate a race before writing it). `postgres.js` returns `double precision` as numbers and `timestamptz` as `Date`.

### Project Structure Notes

- New: `apps/backend/src/schema/scout.graphql`; `apps/backend/src/lib/scout/{scout-filter-store,map-scout-filter,delete-expired-scout-filters}.ts` with `*.test.ts`; `apps/backend/src/schema/scout.test.ts`. Names are kebab-case (contracts 1).
- Updated: `apps/backend/src/schema/resolvers.ts` (four resolvers, error mappers), `apps/backend/src/lambdas/notifier.ts` and its test, `apps/backend/src/env.ts` and `env.test.ts`, `apps/infrastructure/lib/festgrid-backend-stack.ts` and its test, `ci-wiring.test.ts`, `.github/workflows/ci.yml`, `SETUP_WALKTHROUGH.md`, the two generated files, `docs/infrastructure/{2-backend,3-database,architecture-diagram}.md`.
- Conflicts or variances: none. Contract 7.2 names functions, not files; the file names above are this story's choice and 16.11 adds `sync-notification-interest.ts` and `setScoutFilterNotification` beside them.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 16 (Scout)" and "Story 16.6", "16.8", "16.10", "16.11" (callers)]
- [Source: `_bmad-output/planning-artifacts/scout-shared-contracts.md`, sections 1, 2, 3, 3.1, 4.1, 5, 7.1, 7.2, 11, 12, 12.1, 13]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-73 (rules 6 to 8, 10), AD-74 (rule 5), AD-8, AD-7]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`, G1-1, G1-2, G1-3]
- [Source: PRD `prd.md`, 3.23 (FR158 to FR160, FR164), 4.25]
- [Source: `_bmad-output/project-context.md`; `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`]
- [Source: `apps/backend/src/lib/subscriptions/subscription-cap.ts`; `apps/backend/src/lib/feature-interests/`; `apps/backend/src/lib/discovery/delete-expired-event-views.ts`; `apps/backend/src/lambdas/notifier.ts`; `apps/backend/src/schema/auth-surface.ratchet.test.ts`]
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md` (entries naming Story 16.6 or `scout_filters`)]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C22-api.md`; owner answers of 2026-12-29 (legal documents with 16.8; legal version not raised)]
- [Source: `_bmad-output/implementation-artifacts/16-1-fix-the-scout-data-structure-tables-and-shared-types.md`, `16-4-turn-saved-filters-into-one-safe-condition.md`, `16-5-show-one-coming-soon-popup-and-record-interest.md`]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `project-rules/backend-database.md`, `security.md`, `testing.md`
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-73, AD-74 rule 5, AD-8, AD-7; AD-3 (no schema change)
- [x] `_bmad-output/planning-artifacts/scout-shared-contracts.md` sections 1, 2, 3.1, 4.1, 5, 7, 11, 12, 12.1, 13
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `3-database.md`, `architecture-diagram.md`

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `apps/backend/src/schema/scout.graphql` (new)
- `apps/backend/src/lib/scout/scout-filter-store.ts`, `map-scout-filter.ts`, `delete-expired-scout-filters.ts` and their tests (new)
- `apps/backend/src/schema/scout.test.ts` (new)
- `apps/backend/src/schema/resolvers.ts` (four resolvers, two error mappers)
- `apps/backend/src/lambdas/notifier.ts`, `notifier.test.ts` (last sweep step)
- `apps/backend/src/env.ts`, `env.test.ts` (`maxScoutFiltersFreeUser`)
- `apps/infrastructure/lib/festgrid-backend-stack.ts`, `festgrid-backend-stack.test.ts`, `ci-wiring.test.ts`; `.github/workflows/ci.yml`; `SETUP_WALKTHROUGH.md`
- `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts` (codegen)
- `docs/infrastructure/2-backend.md`, `3-database.md`, `architecture-diagram.md`
- Not touched: `packages/database` (no migration), `packages/domain`, `packages/shared-types`, `packages/ui`, `apps/web/src` apart from the generated file, `apps/web/locales`, `apps/web/content/legal`, the contracts, `epics.md`.

### Rule Mapping

- AD-73 rule 6 (columns, soft delete, 30-day hard delete by the daily sweep, filter keeps its kind when its location is gone) -> AC 6, 8, 11.
- AD-73 rule 7 (create and restore under `lockUserRow`, count against `MAX_SCOUT_FILTERS_FREE_USER`, moderators exempt, typed error) -> AC 7, 12.
- AD-73 rule 8 (`requireAuth` first, only the context user id, a saved location must belong to the caller) -> AC 2, 6.
- AD-73 rule 10 (no filter content, place, position or id list in logs) -> AC 9.
- AD-74 rule 5 and AD-8 rule 4 departure (`ScoutFilterChange`, `interestChange` `UNCHANGED` until 16.11) -> AC 8.
- AD-7 (auth surface: guard first, no user argument) -> AC 1, 2.
- Contracts 7.2 (file and function names, one transaction, statements in series, cap setting, sweep position) -> Tasks 4 to 7.
- Backend rule "one connection, never four queries in flight" -> every read here is one statement; the transaction runs statements one after another.
- Soft-delete convention (`activeOnly`, `action: SoftDeleteAction!`, partial indexes) -> Tasks 5, 6.
- Persistent rules: no UI, so no `packages/ui` item; reusable rules are already in `packages/domain`; setting added to `SETUP_WALKTHROUGH.md`; no analytics or locale keys; state and loader categories not applicable; no schema change; docs updated.

### Verification Plan

- From the repository root: codegen twice (no diff the second time); `pnpm --filter backend test` for the new and changed files, then as a whole (record failures that are not yours); the row-count ratchet on the new test files; `pnpm --filter backend lint` (with `lint:invariants`) and `build`; `pnpm --filter web build`; `pnpm --filter infrastructure test`.
- Runtime proof: the concurrency tests of AC 7 on a real Postgres (two connections), the sweep test with rows at 29 and 31 days.
- Boundary proof: `git diff --stat origin/master` lists only the files of the File List.

## Pre-Coding Approval Gate

State: **approved** (owner, 2026-12-29, question of the root session: "Pre-Coding Approval Gate of Story 16.6: approved as written", recorded in the batch decisions context for Story 16.6). Choices 8 and 9 are the owner's answers of 2026-12-29 (legal documents with Story 16.8; legal version not raised).

- [x] Scope confirmation: AC 1 to 14 only (schema, store, mapper, four resolvers, sweep step, cap setting with its CDK/CI/docs wiring, tests, infrastructure docs, regenerated types). No migration, no `packages/domain` change, no web code, no legal change.
- [x] Architecture and boundary confirmation: names and shapes exactly as contracts 7.1 and 7.2; store, mapper and sweep in `apps/backend/src/lib/scout/`; create, restore and delete under `lockUserRow`; cap setting on the API Lambda only.
- [x] Testing plan confirmation: the real-database tests, the two-connection concurrency tests, the sweep and notifier tests, the env, stack and CI-wiring tests, the unchanged auth-surface and row-level-security tests.
- [x] Choices that go beyond the epic's wording, each with its source (for the human to approve):
  1. **A soft-deleted saved location reads as gone** (`locationPreferenceId: null`) while the column keeps the id; one `LEFT JOIN` in the single `SELECT`, mapped in one file. Source: deferred finding of 16.1; contracts 7.1 ("null when that location's row is gone"). Alternative (return the stored id): rejected, because the web's list of active locations would not contain it and the editor would show a place that is not selectable.
  2. **Cap check before the saved-location check** on create. Source: UX (the cap refusal opens the coming-soon popup whatever else is wrong).
  3. **`updateScoutFilter` takes no lock and is not counted against the cap.** Source: contracts 7.2 ("Create, restore, delete and the bell run in one transaction that starts with `lockUserRow`").
  4. **Position = highest of all rows (deleted counted) + 1, no new index.** Source: contracts 3.1; the deferred index finding is answered by "no migration here" (contracts 3).
  5. **The sweep deletes in batches in series, repeating the cutoff in the outer `DELETE`** (the pattern of `deleteExpiredEventViews`). Source: AD-73 rule 6; Story 15.3.
  6. **Error messages are fixed sentences**; `issues` and numbers go in `extensions` only. Source: contracts 7.1 ("An error message or log line never holds a part of a filter").
  7. **`interestChange` is `UNCHANGED` and no `feature_interests` write is made here.** Source: contracts 7.1; AD-74 rule 5 (the sync is Story 16.11).
  8. **Legal documents change with Story 16.8's pull request, not this one.** Source: owner, 2026-12-29 (answer in this run).
  9. **`CURRENT_LEGAL_VERSION` is not raised; `lastUpdated` only.** Source: owner, 2026-12-29 (answer in this run).
  10. **The regenerated `apps/web/src/generated/graphql.ts` is committed** (types only, no document). Source: the batch decisions file.
- [x] Explicit approval state: **approved as written** (owner, 2026-12-29)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep (`epic-16-readiness.md`, swept) lists no prerequisite for 16.6 beyond Story 15.3's API and 16.5's API, both done; Gate 2 is not applicable (no UI). Confirm only that no gap was found.

## Testing Requirements

- [x] Backend tests, real database (the project's testing trophy; the 100% rule is for `packages/domain` only, and this story changes none):
  - **Mapper** (pure): every location kind round-trips input -> columns -> GraphQL; a part not used by the kind is `NULL` in the columns; `null` lists become `[]`; coordinates `{ lat, lng }` <-> `{ latitude, longitude }`; a missing location row gives `locationPreferenceId: null`.
  - **Store / resolvers** (yoga with a mocked `context.user`, the pattern of `account-votes.test.ts` and `feature-interests.test.ts`): signed out gives `UNAUTHENTICATED` for all four fields and writes nothing; create with each of the three kinds and with none; update that **changes the kind** (e.g. `PICKED_PLACE` to `CURRENT_POSITION`) leaves no old column set (the CHECK would refuse it); update that omits a part empties it; update never changes `position`, `notificationRequested`, `deletedAt`; list is ordered by `position`, active only, `limit` is the cap for a user and `null` for a moderator; two users cannot read, update, delete or restore each other's filters (`NOT_FOUND`, row unchanged); an unknown id and a foreign id are indistinguishable; update of a deleted filter is `NOT_FOUND`.
  - **Validation**: `EMPTY_FILTER`, `KEYWORD_INVALID` (`'#'`, `'%'`, `'   '`), `KEYWORD_TOO_LONG` (101 code points), `RADIUS_OUT_OF_RANGE` (999, 50001, a non-integer cannot be sent as `Int`), `PLACE_INVALID` (empty label, label over 200, latitude 91), `LOCATION_SHAPE_INVALID` (a saved location with no id, a picked place with an id) each give `BAD_USER_INPUT` with `extensions.issues` and write nothing (row count unchanged); an unknown enum value is rejected by GraphQL and writes nothing.
  - **Saved location**: another user's location id, a deleted one and an unknown one give `NOT_FOUND` + `['LOCATION_NOT_FOUND']`; after the location is hard-deleted the filter is still returned with `locationPreferenceId: null` (kind and radius kept); after it is soft-deleted the same, and after it is restored the id is back.
  - **Cap**: create up to the cap, the next is `SCOUT_FILTER_CAP_REACHED` with `activeCount` and `cap` as numbers; a deleted filter frees a slot; restore at the cap is refused; a moderator exceeds the cap; a lowered cap (set the setting in the test the way other tests override `loadBackendEnv`) leaves existing filters and refuses create and restore; the `cap` field of the refusal equals the setting. **Concurrency** on a real database with two connections: two simultaneous creates at cap-1 give one success and one refusal; a create and a restore at cap-1 likewise; ten simultaneous creates never leave more than the cap active; the positions of concurrent successful creates are distinct and increasing.
  - **Delete and restore**: `DELETE` sets `deletedAt`, `RESTORE` clears it and returns the filter at the same `position` with the same `notificationRequested` (seed the column to `true` directly and check it survives both); `DELETE` twice and `RESTORE` of an active filter give `INVALID_STATE_TRANSITION`; the result is `ScoutFilterChange` with `interestChange: 'UNCHANGED'`; **no row** is written to `feature_interests` (count before and after); a new filter after a delete gets the next position, deleted counted.
  - **No leakage**: every refusal message and the captured console output of a failing request contain neither the sent keyword, label nor coordinates; the schema holds no argument that names a user (introspect the four fields' arguments).
  - **Query counts** (`enableQueryDebug`, `getExecutedQueryCount`): `myScoutFilters` runs one statement; the write paths run no `Promise.all` (assert the statement sequence is stable, not parallel).
  - **Sweep**: rows deleted 31 days ago are removed; rows deleted 29 days ago, active rows, and rows of another user's active filters stay; batches (a batch size of 2 with 5 expired rows) delete all; the count returned equals the rows removed; a failure of an earlier sweep step does not prevent it and its own failure fails the run last (`notifier.test.ts`); the `discovery-rebuild` branch does not call it; the log line holds a count and a duration only.
  - **Settings and infrastructure**: `env.test.ts` (default 3, override, invalid values refused like the neighbours); the stack test (API Lambda only, `'3'`, both stages); `ci-wiring.test.ts` (the variable is in the env of the step that runs `cdk deploy`).
  - Unchanged and green: `auth-surface.ratchet.test.ts` (no allowlist edit), `row-level-security.test.ts`, `schema-consistency`, `codegen-consistency`, `migrations-journal-order.ratchet.test.ts`, `lint:invariants` (no hand-written `isNull(deletedAt)`), the row-count ratchet (tests delete the users they create; the filters go with them by `ON DELETE CASCADE`).
- [x] E2E (Playwright): none (no screen; the first end-to-end path is Story 16.10).
- [x] Time in tests: pass a fixed `now` to `deleteExpiredScoutFilters`; never assert `created_at`/`updated_at` to a value (assert order or "changed").

## Deliverables Checklist

- [x] `scout.graphql`, store, mapper, sweep function, four resolvers, notifier step, setting with its CDK/CI/SETUP wiring, tests, regenerated types, infrastructure docs
- [x] `pnpm --filter backend lint`, `build` and the named tests pass; the row-count ratchet is green for the new files; codegen leaves no diff; `pnpm --filter infrastructure test` passes
- [x] Completion Notes record: the pre-coding choices as approved, the commands run with results (failures that are not this story's named), `Legal docs: no change in the API pull request (owner, 2026-12-29: they change with Story 16.8)`, that `CURRENT_LEGAL_VERSION` was not raised (owner, 2026-12-29), the architecture-diagram change (one phrase) and that `high-level-overview.md` needed none, that no E2E applies yet, and which deferred findings were answered (table above) and which backlog row was not promoted

## Out of Scope

- `setScoutFilterNotification`, the bell, `syncScoutNotificationInterest`, any `feature_interests` write and any `interestChange` other than `UNCHANGED`: Story 16.11.
- Everything in `apps/web` except the regenerated types file: the editor, mapper, documents, page, translations, analytics and the coming-soon popup wiring (Stories 16.8, 16.10, 16.11). The legal documents (Story 16.8, owner 2026-12-29).
- Reordering filters (the contracts have none), a migration, a new index, a change to `packages/domain` or `packages/shared-types`, and the Scout list/ID search (Stories 16.9, 16.10).
- A cap on **update**, or a cap for moderators.
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [x] AC satisfaction (AC 1 to 14)
- [x] Required tests passing (store, mapper, resolvers, concurrency, sweep, notifier, env, stack, CI wiring)
- [x] Lint and type checks passing for the touched packages (`backend`, `infrastructure`, and the type-check of `web` through its build)
- [x] Accessibility: not applicable (no UI)
- [x] Legal docs: checked against `CLAUDE.md` section 8; the triggers apply but the owner moved the change to Story 16.8 and kept `CURRENT_LEGAL_VERSION` at 1 (2026-12-29); recorded in the Completion Notes
- [x] Architecture diagram: the Notifier node names the Scout sweep step; `high-level-overview.md` unchanged (no service, queue, Lambda, scraper, database, host or major library added)

## Completion Status

- [x] Implementation complete. Status `review`. The Pre-Coding Approval Gate was approved as written (owner, 2026-12-29).

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`bmad-dev-story`, batch `s-C22-api`)

### Implementation Plan

- Env setting, then the schema and codegen, then the mapper (the only row <-> parts <-> GraphQL place), the store (the only writer of `scout_filters`), the sweep function, the four resolvers with two error mappers, the Notifier step, tests, then docs.
- Create, restore and delete run in one transaction that starts with `lockUserRow`; create checks the cap, then the saved location (owner 2026-12-29), then takes `max(position) + 1` over all rows (deleted counted), then inserts. Update takes no lock and writes all ten columns, so the CHECK holds when the kind changes.
- "The location is gone" is decided by one `LEFT JOIN` on the user's active `user_locations` row (list, delete, restore); create and update know the location is active because they just checked it.
- The store functions take an optional `database` argument (default the app's `db`): the only way a test can make a real race, because `db` is `max: 1`. The resolvers never pass it.

### Debug Log References

- `pnpm --filter backend codegen` and `pnpm --filter web codegen`: no diff on a second run.
- Type check found the generated GraphQL enums (string unions) and the shared-types enums (TypeScript enums) not assignable to each other for `types` and `categories`: cast in `map-scout-filter.ts` only (contracts 7.1, "Codegen").
- Two existing `BackendEnv` mocks (`rehost-post-image.test.ts`, `upload-face-blur-thumbnail.test.ts`) needed the new required field.
- My first notifier edit left the Story 15.3 tests calling the real Scout sweep; every notifier test now injects `deleteExpiredScoutFilters`.
- The stack test could not synthesize a prod stack here (it needs deploy variables), so the new stack test uses the dev stack; the `addEnvironment` line is not conditional on the stage.

### Completion Notes List

- **Implemented:** `scout.graphql` (AC 1; no `setScoutFilterNotification`); `map-scout-filter.ts`, `scout-filter-store.ts`, `delete-expired-scout-filters.ts`; `Query.myScoutFilters`, `Mutation.createScoutFilter`, `updateScoutFilter`, `deleteScoutFilter` (each `requireAuth` first; the auth-surface ratchet passes with no list change); the cap setting `MAX_SCOUT_FILTERS_FREE_USER` (env, API Lambda only, `ci.yml` deploy step, `SETUP_WALKTHROUGH.md`); the sweep as the last key and last `try` of `notifier.ts`; the docs (`2-backend.md`, `3-database.md`, `architecture-diagram.md`).
- **Pre-coding choices:** all ten approved as written (owner, 2026-12-29).
- **Commands run, all from the repository root:** `run-check --kind lint` pass (0 errors; the backend's `any` warnings in test files rose by about 36, same style as neighbours); `run-check --kind build` pass (backend, web with the generated file, infrastructure); backend: every file of the full suite passes, the row-count ratchet is green on the new files (`scripts/run-tests-with-row-count-ratchet.ts`, `GEOAPIFY_API_KEY=test-geoapify-key`, exit 0); new tests: `scout.test.ts` (21 after review round 1), `scout-filter-store.test.ts` (7, two-connection races), `delete-expired-scout-filters.test.ts`, `map-scout-filter.test.ts`, `notifier.test.ts`, `env.test.ts`, `ci-wiring.test.ts` and the stack test pass; codegen twice leaves no diff.
- **Failures that are not this story's:** in `apps/infrastructure`, `FestgridBackendStack provisions correct resources` and `the job engine wiring (Story 10.1a)` fail the same way on a clean `origin/master` (they synthesize a prod stack and need `SUPABASE_URL`, `FIREBASE_*`, `SES_FROM_EMAIL_ADDRESS`, which CI sets). In the one unfiltered `run-check --kind test` run on this machine 45 `FestgridBackendStack` / invariant-sweep tests failed together (bundling steps running in parallel); run alone, the same invariant-sweep test and the stack and CI-wiring files pass except those two, so that run is not a clean full pass for `apps/infrastructure` and the owner's CI is the final check.
- **AC variance, recorded (AC meaning unchanged):** AC 12 says the stack test checks "both stages"; the new test synthesizes the dev stack only (a prod synth needs deploy variables here), and the line it covers does not depend on the stage. The store functions take an optional `database` test seam (not named in the AC) so AC 7's concurrency test can use a second connection.
- **Legal docs: no change in the API pull request (owner, 2026-12-29: they change with Story 16.8).** `CURRENT_LEGAL_VERSION` was not raised (owner, 2026-12-29). Residual window: between this API's deploy and 16.8's, only a client that calls the API directly can write the table (no screen does); the owner accepted it. Story 16.8's file must carry the task named in "Legal documents" (Dev Notes).
- **Docs:** `architecture-diagram.md` changed in three places (the Notifier node text, its explanatory bullet, which both list the sweep steps, and the Notifier edge label to the database); `high-level-overview.md` needed no change (no service, queue, Lambda, scraper, database, host or library added).
- **E2E:** none applies yet (no screen; the first end-to-end path is Story 16.10).
- **Deferred findings answered:** every row of the table "Deferred findings this story answers" as planned: soft-deleted saved location reads as `null` (tested: soft-delete, restore, hard delete), null id refused by the shared validator, `'   '` / `'#'` / `types: []` pinned, enums guard the lists. Backlog row `FIND-261225-q7v` was **not promoted**; this story answers its 16.6 part. The "highest position + 1" read has no index (no migration): reasoned in `2-backend.md` (a user holds a handful of rows); no `EXPLAIN` was run.
- **Not done on purpose:** no `setScoutFilterNotification`, no `feature_interests` write (a test counts the rows), no web code except the regenerated types file.

- **Review round 1 (follow-up, 2026-12-29):** all four `[Review][Patch]` items fixed; `[Defer]` and dismissed items untouched. ✅ Resolved review finding [Patch]: non-UUID id and location id. ✅ [Patch]: `ScoutFilterUserGoneError` mapped to `UNAUTHENTICATED`. ✅ [Patch]: statement counts for create, update, delete, restore. ✅ [Patch]: exact-count sweep test.
  - **Same cause, other places:** (1) three sites took a client id into SQL, all fixed in `scout-filter-store.ts` (`assertOwnActiveLocation`, which serves create and update; `updateScoutFilter`; `changeScoutFilterDeletion`); nothing else in the diff takes a client id (`myScoutFilters` has no argument, the sweep takes a `Date`). (2) One mapper covers create, delete and restore. (4) The other sweep subtests had the same `>=` checks and the same reach into other tests' rows; all now use the 2020 `now` and exact counts.
  - **Order kept:** create still checks the cap before the saved location (owner, 2026-12-29), so an over-cap user with a non-UUID location id gets the cap error.
  - **Tests that fail without the fix:** the two new `scout.test.ts` subtests (non-UUID ids on all three arguments, with zero statements for the update, delete and restore ids; the gone user) fail with the fix reverted (checked). Patches 3 and 4 are test-only: the new exact counts are the change.
  - **Commands run (round 1):** `run-check --kind lint` and `--kind build` pass; `run-check --kind test` unfiltered: every backend and package test passes, and the only failures are the same 45 `apps/infrastructure` `FestgridBackendStack` / invariant-sweep tests already recorded above as environmental (no failure outside `[infrastructure]`); `scout.test.ts` (21) and `delete-expired-scout-filters.test.ts` (6) pass alone.
  - **Docs:** `docs/infrastructure/2-backend.md` names the shape check and the gone-user code. Legal docs: no change in the API pull request (owner, 2026-12-29: they change with Story 16.8).

### File List

- `.github/workflows/ci.yml`
- `SETUP_WALKTHROUGH.md`
- `apps/backend/src/env.ts`
- `apps/backend/src/env.test.ts`
- `apps/backend/src/generated/resolvers-types.ts` (codegen)
- `apps/backend/src/lambdas/notifier.ts`
- `apps/backend/src/lambdas/notifier.test.ts`
- `apps/backend/src/lib/ai-processor/rehost-post-image.test.ts` (new required `BackendEnv` field in a mock)
- `apps/backend/src/lib/ai-processor/upload-face-blur-thumbnail.test.ts` (same)
- `apps/backend/src/lib/scout/map-scout-filter.ts` (new)
- `apps/backend/src/lib/scout/map-scout-filter.test.ts` (new)
- `apps/backend/src/lib/scout/scout-filter-store.ts` (new)
- `apps/backend/src/lib/scout/scout-filter-store.test.ts` (new)
- `apps/backend/src/lib/scout/delete-expired-scout-filters.ts` (new)
- `apps/backend/src/lib/scout/delete-expired-scout-filters.test.ts` (new)
- `apps/backend/src/schema/scout.graphql` (new)
- `apps/backend/src/schema/scout.test.ts` (new)
- `apps/backend/src/schema/resolvers.ts`
- `apps/infrastructure/lib/festgrid-backend-stack.ts`
- `apps/infrastructure/lib/festgrid-backend-stack.test.ts`
- `apps/infrastructure/lib/ci-wiring.test.ts`
- `apps/web/src/generated/graphql.ts` (codegen)
- `docs/infrastructure/2-backend.md`
- `docs/infrastructure/3-database.md`
- `docs/infrastructure/architecture-diagram.md`
- `_bmad-output/implementation-artifacts/16-6-save-scout-filters-for-the-account.md` (this file)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status)

### Review Findings

Code review 2026-12-29 (`bmad-code-review`, commit 14a1857 against 37d3f02; Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three read the three backend rule files). No `decision-needed`.

- [x] [Review][Patch] A non-UUID `id` (`updateScoutFilter`, `deleteScoutFilter`) or `locationPreferenceId` reaches Postgres and fails with 22P02 `invalid input syntax for type uuid`; `toScoutFilterGraphQLError` returns it unmapped, so the caller gets an internal error that carries the client string instead of `NOT_FOUND` (an unknown id) or `NOT_FOUND` + `LOCATION_NOT_FOUND` (a location id). On create it also aborts the transaction. AC 2 and AC 6 say an unknown id gives `NOT_FOUND`, and AC 9 says no message holds a client string. Check the shape (the resolver or the store) and add tests with `'abc'` for all three arguments. [apps/backend/src/lib/scout/scout-filter-store.ts:80-84,128,157; apps/backend/src/schema/resolvers.ts:581,590] — fixed round 1: `UUID_PATTERN` in the store; `assertOwnActiveLocation` (create and update) throws `ScoutFilterLocationNotFoundError`, and `updateScoutFilter` / `changeScoutFilterDeletion` throw `ScoutFilterNotFoundError`. Update, delete and restore run that check before any statement; the create's location id is checked inside its transaction after `BEGIN`, the user lock and the cap count (cap first, owner decision).
- [x] [Review][Patch] `ScoutFilterUserGoneError` (user row gone, thrown by create and delete/restore) has no branch in `toScoutFilterGraphQLError`, so it surfaces as a masked generic error with no `extensions.code`. Map it to a fixed-sentence `GraphQLError` (for example `UNAUTHENTICATED` or `NOT_FOUND`; pick the one `subscribeToAccount` uses for the same case) and test it. [apps/backend/src/schema/resolvers.ts:280-294] — fixed round 1: `UNAUTHENTICATED` with the store's fixed sentence (`subscribeToAccount` has no mapping: its user-gone error is a plain `Error`, so there was no code to copy).
- [x] [Review][Patch] The test "a create runs the same statements every time (no Promise.all fan-out)" only counts the one-statement list query. Testing Requirements ask for the statement sequence of create, update, delete and restore (`enableQueryDebug`, `getExecutedQueryCount`); add those counts or rename the test. [apps/backend/src/schema/scout.test.ts:~1432-1442] — fixed round 1: the test now counts list (1), create (6, 7 with a saved location), update (1, 2), delete (5) and restore (6); the counter includes BEGIN and COMMIT.
- [x] [Review][Patch] The sweep test calls `deleteExpiredScoutFilters({ now })` with a fixed future `now` (2027-03-01) against the shared database: it hard-deletes every other soft-deleted filter older than the cutoff, and its assertions are `deleted >= 2` and `deleted >= 5`, which would pass on an over-count (AC 11: the count returned equals the rows removed). Scope the assertion to the test's own rows (rows before and after for the test users) and assert the exact number; the last subtest only re-checks rows already removed. [apps/backend/src/lib/scout/delete-expired-scout-filters.test.ts:~19-56,293,312] — fixed round 1: fixed `now` in 2020, so no other test's rows are eligible; exact counts (2, 1, 5, 1) checked against the test users' rows before and after; the last subtest now checks a row newer than the cutoff is kept.
- [x] [Review][Defer] `MAX_SCOUT_FILTERS_FREE_USER` set to `0` or a non-number in the repository variable deploys fine and then `parsePositiveInt` throws at runtime on list, create and restore; no deploy-time check (the same pattern as every other numeric setting) [apps/infrastructure/lib/festgrid-backend-stack.ts, apps/backend/src/env.ts] — deferred, pre-existing pattern.

Dismissed as noise or by design (17): the update's location check outside a transaction (AC 5 says no lock; the read maps a gone location to `null`); a restored filter whose saved location was deleted comes back with `locationPreferenceId: null` (AC 6, the contract); `limit` from the session role against the locked row role (AC 3: role from the session, no extra statement); legal documents (owner, 2026-12-29: with Story 16.8; the Completion Notes say so); `interestChange` always `UNCHANGED` (AC 8, until Story 16.11); non-idempotent delete and restore (AC 8 names the state error); position reuse after the sweep (contracts 7.2 silent, no unique key); `batchSize` NaN and the loop with no deadline (internal call, the daily pattern of `deleteExpiredEventViews`); the stack test covers `dev` only (recorded AC variance in the Completion Notes); the two test files outside the File List's scope (they are listed); app clock in `updatedAt`; unbounded `types` / `categories` arrays (enum members, depth and complexity limits apply); and the rest of the reviewers' observations that restate the above.

### Review Findings (round 2)

Code review 2026-12-29, round 2, the last one (`bmad-code-review`, whole story diff `2391c822..HEAD`; Blind Hunter, Edge Case Hunter, Acceptance Auditor). Rules read: this session read `project-context.md`, `backend-database.md`, `security.md`, `testing.md`; all three reviewers report reading those three area files. Round 1's four patches were checked in code and tests and are really fixed (`UUID_PATTERN` before any statement for the update, delete and restore ids; `ScoutFilterUserGoneError` mapped; statement counts; exact-count sweep tests). Owner decisions applied, not asked: legal documents with 16.8 and `CURRENT_LEGAL_VERSION` not raised; cap check before the saved-location check. No `decision-needed`. Patches are left as action items (owner rule, `root-consultant-spec.md` 11.1).

- [x] [Review][Patch] **A database error that is not one of the five typed ones is rethrown as it is, and an input the validator lets through can raise one.** `toScoutFilterGraphQLError` ends with `return err`. The shared validator does not refuse a NUL character (U+0000) in the keyword or the place label (JSON `\u0000` is a valid GraphQL `String`); Postgres refuses it (22021), and a CHECK or FK failure (23514, 23503) carries a "Failing row contains (...)" detail with the keyword, label and coordinates. The error is unmapped (an internal error, and the detail can reach the logs), against AC 9 ("no message or log line holds a part of a filter"). Map any other database error of the three mutations to a fixed-sentence error without the driver's text (and log only the SQLSTATE code), refuse a NUL in the keyword and label as `KEYWORD_INVALID` / `PLACE_INVALID` before any statement without a `packages/domain` change (a check in `prepareScoutFilterParts`), and add tests with `\u0000` in both fields that assert the refusal and that no row is written. [apps/backend/src/schema/resolvers.ts:281-299,301-309]
- [x] [Review][Patch] **Restore (and delete) can hit a row the sweep removed, and the update has no state guard.** In `changeScoutFilterDeletion` the daily sweep takes no user lock: a filter deleted more than 30 days ago that is still present is selected, the sweep deletes it, and the `UPDATE ... RETURNING` then returns no row, so `row` is `undefined` and `scoutFilterRowToGraphQL` throws a `TypeError` (an unmasked internal error). Also the `UPDATE` has no `deleted_at IS [NOT] NULL` predicate, so it relies on the lock alone. Add the state predicate to the `UPDATE` and throw `ScoutFilterNotFoundError` when no row comes back, with a test that deletes the row between the select and the update (the `database` seam allows it). [apps/backend/src/lib/scout/scout-filter-store.ts:171-175]
- [x] [Review][Patch] **Text contradicts the code and the diagram (one finding, every place).** (1) "The id or `locationPreferenceId` is checked before any statement" is false for the location id on **create**: it is checked after `BEGIN`, `lockUserRow` and the cap count (the cap-first order is the owner's decision; only update, delete and restore run it before any statement). Places: `docs/infrastructure/2-backend.md` bullet "Validation before any statement"; the first round-1 entry of "Review Findings" above (it lists the location id with the other two); the Dev Agent Record "Review round 1", "Same cause, other places"; the test title at `apps/backend/src/schema/scout.test.ts:~384` ("no statement past the shape check ... on all three arguments", which asserts zero statements only for the update, delete and restore ids). (2) `docs/infrastructure/3-database.md`, "Scout tables (Story 16.1)": the sentence "no GraphQL field, resolver or seed ships with them" is still there beside the added "written by Stories 16.5 and 16.6". (3) `docs/infrastructure/architecture-diagram.md:108` still labels the Notifier edge `L_Notify -- 90-day view-history delete --> DB`, while the node text (line 28) and the bullet (line ~178) already name the 30-day Scout delete; the Completion Notes say "two places" and the diagram has a third. Reword all of them in one change (CLAUDE.md section 4).

Deferred (none new): the earlier `[Defer]` of round 1 (a `0` or non-numeric `MAX_SCOUT_FILTERS_FREE_USER` fails only at runtime) stays as it is.

Dismissed as noise or by design (16): the update's saved-location check outside a transaction, its stale `activeSavedLocationId` and its `LOCATION_NOT_FOUND` before `NOT_FOUND` order (AC 5: no lock; the list read maps a gone location to `null`; the location is the caller's own, nothing leaks); a hard-deleted location between the check and the update (FK 23503; covered by the first patch's generic mapping); restore of a filter older than 30 days that the sweep has not yet removed (contracts 7.2 and AD-73 rule 6 give no rule for it; harmless, the sweep repeats its cutoff); `limit` from the session role against the locked role (AC 3); an unbounded moderator list and position scan (AC 3, 4; no index, no migration, contracts 3); the sweep's `NaN` batch size and a loop with no deadline (an internal call, the pattern of `deleteExpiredEventViews`; the same Notifier role runs that sweep); no check that the Notifier role can delete under row level security (same connection and role as the Story 15.3 sweep); legal documents not changed (owner, 2026-12-29: with Story 16.8; the Completion Notes say so); retried `DELETE` answers `INVALID_STATE_TRANSITION` (AC 8); the cap read in two places (AC 3 and AC 7 name both); the prod-only CI variable and the exact-indent regex of the new CI-wiring test (the neighbours do the same); `UNAUTHENTICATED` for a gone user (decided in round 1); a stored row with a kind and no radius dropped to "everywhere" (the CHECK makes it impossible); the stack test covers `dev` only (recorded AC variance).

- **Review round 2 (fix session, 2026-12-29, no further review):** all three `[Review][Patch]` items fixed; deferred and dismissed items untouched. No acceptance criterion, scope or architecture change, no migration, no `packages/domain` change.
  - ✅ [Patch] database errors and NUL: `prepareScoutFilterParts` (resolvers.ts) refuses U+0000 in the keyword (`KEYWORD_INVALID`) and in a picked place's label (`PLACE_INVALID`) before any statement; `toScoutFilterGraphQLError` passes a `GraphQLError` through and answers any other error with the fixed sentence `Scout filter could not be saved` (`INTERNAL_SERVER_ERROR`), logging only the SQLSTATE code (`scoutFilterSqlState`; never the driver message, detail or cause).
  - ✅ [Patch] sweep race and state guard: the `UPDATE` of `changeScoutFilterDeletion` carries `activeOnly`, i.e. `deleted_at IS NULL` (delete) or `IS NOT NULL` (restore) and throws `ScoutFilterNotFoundError` when no row comes back.
  - ✅ [Patch] text: `2-backend.md` (validation bullet, now also the NUL refusal, the generic error and the state predicate), `3-database.md` ("no GraphQL field, resolver or seed" removed), `architecture-diagram.md` edge label (90-day view history and 30-day Scout delete), the round 1 entry and "Same cause" note above, and the test title in `scout.test.ts`.
  - **Same cause, other places:** NUL can only enter through the two text parts (keyword, label); no other text reaches the store. The generic mapping covers all three mutations through the one mapper. The update's `UPDATE` already has the `activeOnly` predicate.
  - **Tests that fail without the fix (checked by reverting each fix):** `scout.test.ts` "a NUL (U+0000) ... refused before any statement ... writes nothing" (create and update, both fields, zero statements, no row written, no echo of the value); `scout-filter-store.test.ts` "a row the sweep removes between the read and the UPDATE is NOT_FOUND ..." (a second client deletes or restores the row between the read and the UPDATE through a `database` seam). No test for the generic fixed-sentence mapping itself: after the NUL refusal no input the validator accepts raises a database error, and a driver error cannot be provoked from the API without a mock of the store (the mapper is private to `resolvers.ts`); recorded here instead.
  - **Commands run (round 2):** `run-check --kind lint` and `--kind build` pass; `--kind test` unfiltered: no failure outside `[infrastructure]` (the same 45 environmental `apps/infrastructure` failures as before); `src/lib/scout/*.test.ts` and `src/schema/scout.test.ts` pass (42).
  - **Legal docs:** no change (owner, 2026-12-29: with Story 16.8).

## Change Log

- 2026-12-29: Story created (`bmad-create-story`, Claude Sonnet 5.5), batch `s-C22-api`. Owner answers recorded: legal documents with Story 16.8; `CURRENT_LEGAL_VERSION` not raised.
- 2026-12-29: Implemented (`bmad-dev-story`, Claude Sonnet 5.5): Scout filters API (schema, store, mapper, four resolvers), the 30-day sweep as the Notifier's last step, the cap setting with its CDK, CI and setup wiring, tests, regenerated types and infrastructure docs. Status `review`.
- 2026-12-29: Review round 1 (`bmad-dev-story`, Claude Sonnet 5.5): 4 patch findings resolved (non-UUID ids, user-gone error, statement-count test, exact-count sweep test). Status `review`.
- 2026-12-29: Review round 2 fix session (`bmad-dev-story`, Claude Sonnet 5.5): 3 patch findings resolved (NUL refusal and generic database error mapping, state predicate and not-found on the delete/restore UPDATE, text and diagram reconciled). Status `done` (owner decision 2026-12-29).
