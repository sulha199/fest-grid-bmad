# Story 15.5: Build and refresh a personal bucket within limits

## Story Details

- Epic: 15 (Personalized Discovery)
- Story ID: 15.5
- Story key: `15-5-build-and-refresh-a-personal-bucket-within-limits`
- Status: done
- Process tier: Full
- Slice: C15 (wave 2, lane A), API pull request of batch `s-C15-api` (Story 15.5 whole; the API part of Story 15.3 is built in the same batch). No web change except the regenerated, committed GraphQL types file; no new `.graphql` document in `apps/web`. The web part of Story 15.3 is batch `s-C15-web`, started only after this pull request is merged and its `deploy-infrastructure` job is green (AD-69 rule 5).
- Depends on: 15.1 (done: `buildBucket`, `accumulateBucket`, `isStale`, `selectDemotedIds`, `DEFAULT_DISCOVERY_CONFIG`, `DISCOVERY_ALGO_VERSION` in `@festgrid/domain/discovery`), 15.3 (API part built on this branch: `event_views` writers, `markDiscoveryInputsChanged` in `user-discovery-state.ts`), 15.4 (done: the read pipeline, the two reader files, the candidate loader). The page that shows the list is Story 15.7; a rebuild of an own bucket by the daily run is Story 15.12.
- Decisions file: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C15-api.md`, section "Story 15.5" (tracked source; the batch's disposable extract is not cited)
- Shared contracts: `_bmad-output/planning-artifacts/discovery-shared-contracts.md` (pull request 468, 2026-12-25), sections 2, 3, 5 and 6.2. This story may add to a shape there; it may not rename, retype or duplicate one. When that file and the spine disagree, the spine wins.

## Story

As a signed-in user,
I want the server to keep my order current,
so that it reflects what I do.

## Acceptance Criteria

Source: `epics.md`, "Story 15.5" (its three criteria and the trailing accumulation criterion are AC 1 to 7), AD-64 rules 2, 4, 5 and 8, AD-65 rule 6, AD-66 rules 1 to 6, AD-67 rule 7, AD-69 rule 4, PRD 3.21 (FR148, FR149, FR151, FR152). AC 8 to 18 spell out what those rules and `discovery-shared-contracts.md` already require of the same story, so that the contract is complete and testable.

1. **Inline build when there is no row (AD-66 rule 2).** A signed-in first call of `Query.discovery` (no `ids`, `offset` 0, no `excludeIds`, `personalized` not false), with the server switch on and personalization on, and **no `discovery_buckets` row** for the user, builds the bucket before answering: it claims one on-demand slot (AC 5), loads candidates, loads the user's inputs, builds all three lists, writes the row (`built_by: 'INLINE'`) and serves the list asked for **from the build in memory** as `source: OWN`, `stale: false`, `generatedAt` = the time the inputs were read. A call with `ids` or a continuation never builds.
2. **A stale row is served and flagged (AD-66 rule 1).** With a row, `readOwnBucket` serves it as `OWN` with `stale` from `isStale` (older than 6 hours; `for_day` differs from the viewer's day; an active event created after `generated_at`; `user_discovery_state.inputs_changed_at` after `generated_at`; `algo_version` differs; or `built_by` is `DAILY`). A stale row is **not rebuilt by the read** (except AC 3): the client asks for the rebuild (AC 4). `Query.discovery` returns `discovery.stale: true` for it, also when none of the stored ids survives the pipeline and the page falls back to `DATE` (so the client still asks for a rebuild).
3. **A day change builds Today and Next 7 days before they are shown (AD-66 rule 2, PRD FR151).** With a row whose `for_day` differs from the viewer's day and the list `TODAY` or `NEXT_7_DAYS`, the read builds inline (all three lists, `built_by: 'INLINE'`) and serves the fresh list. For `ANYTIME` a day change only makes the row stale (AC 2). The day change skips the 30 minutes of AC 5, never the daily cap.
4. **`Mutation.refreshDiscoveryBucket(timezone, latitude, longitude): DiscoveryRefresh!` (AD-66 rule 5; contracts section 3).** It uses `requireAuth` as a top-level statement of the resolver in `resolvers.ts` (the auth ratchet reads it there), takes the user id from the context only, validates the timezone and the coordinate pair with the shared helper of AC 15 before any database read, and hands over to one function in `lib/discovery`. It **rechecks staleness** of the stored row and, only when the row is stale or missing, claims a slot and builds once (`built_by: 'ON_DEMAND'`, the request's coordinates as `browserLocation`); a row that is not stale is not rebuilt. `DiscoveryRefresh.bucket(list: DiscoveryList!): DiscoveryInfo!` answers like a first read with `allowBuild: false`: the survivors of the pipeline (`ids`, at most 600), `generatedAt`, `stale`, `source`. After a refused or failed build it returns the old row, still `stale: true`; with the switch or personalization off, `source: DATE`, `ids: []`, `stale: false` and **no build**; with no row and a refused build, `source: DATE`. The client calls it at most once per visit on `stale`, so a `stale: true` answer is not a loop (contracts section 3).
5. **One on-demand budget (AD-66 rule 6, PRD FR151).** `claimOnDemandBuild({ userId, now, exemption, dayChanged? })` is **one atomic statement** on `user_discovery_state` (inserting the row when missing). It allows a build when: the count of the Asia/Jakarta day `on_demand_day` is below 6 (a new day restarts the count at 1 **in the same statement**, never the request timezone), and the last claim (`last_on_demand_build_at`) is at least 30 minutes ago, **unless** `exemption: 'ALLOWED'` and either `dayChanged` is true or `inputs_changed_at` is later than the last claim. The exemption never skips the daily cap. It covers the inline build, the mutation and (Story 15.9, `exemption: 'NONE'`) the next batches; the daily run does not use it. A refused claim serves the old row (`stale` as computed) or, with no row, `DATE`. A claim **spends its slot even when the build then fails** (a failing build cannot be retried in a loop). Two simultaneous claims allow one.
6. **One writer of the user bucket (AD-64 rule 4).** `writeUserBucket({ userId, lists, forDay, generatedAt, builtBy, dailyRunAt? })` runs in **one transaction that locks the user's `user_discovery_state` row** (`lockUserDiscoveryState`: insert if missing, then `FOR UPDATE`) and rechecks, in that order: personalization on (server switch **and** the user setting, read through the same transaction) else `'REVOKED'`; `reset_at` later than `generatedAt` else `'REVOKED'`; an existing row with `generated_at` not older than `generatedAt` else `'SUPERSEDED'`; then upserts on `user_id` (`ON CONFLICT (user_id)` is valid here, the column is not null). `'REVOKED'` means the caller **must not serve** the lists it built (it answers `DATE`); `'SUPERSEDED'` serves the lists it built, or reads the newer row. The writer hands over lists with no duplicate, no NULL, at most 600 (it de-duplicates and trims; the CHECKs would reject, not trim), an empty list as `'{}'`; `for_day` is the viewer's day, `algo_version` is `DISCOVERY_ALGO_VERSION`; `daily_run_at` is written **only when passed**, and nothing in this story passes it.
7. **Every rebuild accumulates (epic AC, AD-64 rule 2).** The inline build, the mutation and (Story 15.12) the daily run all go through `buildUserLists`, which per list: drops candidates in `notInterested`; runs `buildBucket` (mode `USER`); reads the previous lists itself; filters each through `survivingIds` with the user's pipeline conditions (merge winner, duplicates, Not interested, visibility with past events out at once, the list's window in the viewer's zone); computes `demotedIds` with `selectDemotedIds` (`discoveredIds`, the list's candidates, `signalEventIds` = favorites, calendar additions **and every opened event**, the viewer's day); then `accumulateBucket({ mode: 'USER', previous, today, demotedIds })`. A test runs **two builds** with a discovered and a Not interested event and checks: today's ids and the previous ones interleave in the slot order `N N O N N O N N O N`, discovered events sit at the bottom in the same order, the Not interested, ended, soft-deleted and merged-away events are gone, no repeat, at most 600. Only a reset (Story 15.10) starts a list over.
8. **The inputs of a build (AD-64 rules 5 and 8, PRD FR149).** `loadUserBuildInputs({ userId, now })` returns `{ signals, notInterested, discoveredIds, openedIds, areas }`: `signals` from active favorites (`FAVORITE`, `at` = favorite time), active calendar additions (`CALENDAR`) and `event_views` rows of level 1 (`READ_5S`) and 2 (`READ_10S`) within the last 90 days (`at` = `last_viewed_at`), each with the categories and types of the event; `notInterested` from `event_not_interested` (`eventId`, categories, `markedAt` = `created_at`); `discoveredIds` from `user_discovery_state.discovered_ids` (only read here, Story 15.9 writes); `openedIds` from **every** `event_views` row of the last 90 days (any level, FR156: any open exempts from demotion, owner 2026-12-24, Story 15.1 review); `areas` from the user's active `user_locations` (`radius` meters / 1000 = `radiusKm`). Every event id (including the `discovered_ids`) is **resolved to its merge winner** (chain depth `MERGE_CHAIN_DEPTH_CAP`; a longer chain is dropped) before its categories are read, so a merged pair counts once; an ended event still counts as a signal, a soft-deleted one does not. Subscriptions are not read. Nothing in the inputs is logged.
9. **Saved-location writers set `inputs_changed_at` (AD-66 rule 1, contracts section 2.5).** `createUserLocation`, `updateUserLocation` and `deleteUserLocation` (both `DELETE` and `RESTORE`) call `markDiscoveryInputsChanged(tx, userId, now)` **in the same transaction** as the location write, so the mark and the change are atomic. Only these writers; the keep switch, a favorite, a calendar addition, a read or Not interested do not set it. The returned values and error codes of the three mutations do not change.
10. **`open_days` once a day (AD-67 rule 7, epic AC 2).** `recordDiscoveryRead({ userId, now, timezone, callKind, returnedIds })` (`record-discovery-read.ts`) is called once in `Query.discovery`, after `readDiscoveryPage`, **awaited**, for a signed-in caller. It does nothing unless `callKind` is `first` and `isPersonalizationOnFor(userId)` (switch, then the user setting). Then **one statement** upserts `user_discovery_state`: adds the viewer's day (request timezone) to `open_days` when it is not there (distinct, ascending, only the days after the newest held day minus 7 kept, never more than 7) and sets `last_opened_at = now`, so it writes **at most once per viewer day**; a repeat call the same day writes nothing. A `personalized: false` call is recorded too. An error is logged (`error.name` only) and never fails the list. `returnedIds` is accepted for Story 15.9 (which adds `discovered_ids` inside this function) and is **not used** here.
11. **The read path takes the build in (AD-66 rule 2).** `read-pipeline.ts` changes only: the `readOwnBucket` call (passes `{ now, timezone, location, allowBuild: true }`; the `location` argument and `export` of `survivingIds` are the two shared lines of contracts 2.3, character for character), and `stale: bucket.stale ?? false` in the returned `discovery`, kept when the stored survivors are empty. A failed build, a refused claim and a `REVOKED` write never fail the list: the old row (read before) or `DATE`. The error log line carries the error name only. `StoredDiscoveryBucket` gets `stale?: boolean` and `source: 'OWN' | 'MERGED' | 'ANONYMOUS'` (`MERGED` is first returned by Story 15.12; step 2 of contracts 2.2 is a one-line comment).
12. **Logs and durations (AD-69 rule 4).** Every build logs one line `discovery_user_build` with `builtBy`, `outcome` (`WRITTEN`, `SUPERSEDED`, `REVOKED`, `FAILED`), candidate counts per list, list sizes, and `durationMs` of the whole build and of its parts (candidates, inputs, ranking, write); a refused claim logs `discovery_user_build_refused` with `builtBy` only. No user id, event id, coordinate or category appears in any line. The existing `discovery_read` line keeps its `durationMs` (the read budget).
13. **The budgets are measured on a local database (decisions file; AD-69 rule 4, PRD "Speed").** A local-only script `apps/backend/scripts/measure-discovery-build.ts` seeds a fictional catalogue of about 3,000 events (uniquely prefixed, far-future dates) and a user with signals, runs the inline build and the read repeatedly, prints the build time (candidates, inputs, ranking, write) and the 50th and 95th percentile of the read, then deletes everything it made. The figures (catalogue size, build ms, read p50 and p95) go into the Completion Notes and `docs/infrastructure/2-backend.md`. **If the build is not under 2 s or the read p95 not under 500 ms locally, the dev stops and reports it; it does not add an index, a migration or an edit of `load-candidates.ts` to get under** (contracts 1 and 2.1: no wave 2 migration, no other edit of the loader; the owner decides). The production figures are an owner step after release (`epic-11-12-execution-slices.md`, "Owner steps outside the slices").
14. **What C16 provides is used, not rewritten (contracts 2.1, 2.3 and 6.2).** Before backend work `git fetch origin claude/s-C16` (and `origin master`). If C16 is merged, nothing to take. Else, if its branch holds the code, take `load-candidates.ts` and `load-candidates.test.ts` **unchanged** (`git show origin/claude/s-C16:<path>`) and copy the two lines of 2.3 character for character; if it does not hold them yet, write the signatures of 2.1 (`list`, `ids`, `loadDiscoveryCandidatesByList`) and 2.3. This story makes **no other edit** to `load-candidates.ts`; `DISCOVERY_CANDIDATE_WINDOW_DAYS` stays there, and the assignability check of `DiscoveryCandidateRow` against `DiscoveryCandidate` (`@festgrid/domain/discovery`) goes into this story's own test, as a compile-time and a runtime check.
15. **One helper for the viewer checks (contracts section 3).** The timezone and the coordinate-pair checks (both or neither, latitude within ±90, longitude within ±180, `isValidIanaTimezone`) and the stored-timezone lookup move out of `Query.discovery` into one helper in `lib/discovery` that the mutation, `Query.discovery` and Story 15.9 call. Order of checks, error codes (`BAD_USER_INPUT`) and **messages stay byte for byte as they are**; `discovery.test.ts` keeps its meaning.
16. **Ratchets (AD-69 rule 5, contracts 2.5 and 5).** A new source-scan test (with a negative control for each rule) pins: only `user-discovery-state.ts`, `record-discovery-read.ts` and (later, named) `daily-user-rebuild.ts` write `user_discovery_state`; `discovery_buckets` rows are written only by `user-bucket-store.ts` and `anonymous-bucket-store.ts`; the build and read-path files (`build-user-bucket.ts`, `rebuild-user-bucket.ts`, `read-own-bucket.ts`) never reference `daily_run_at` or `dailyRunAt`; no new file under `lib/discovery` uses `Promise.all` or `Promise.allSettled` (one connection per Lambda). `discovery-read-pipeline.ratchet.test.ts`, `auth-surface.ratchet.test.ts` and `discovery-switch-single-read.ratchet.test.ts` stay green; the new mutation is checked by the auth ratchet (no `PUBLIC_ROOT_FIELDS` entry).
17. **Contract details tested (deferred work of 15.2 and the C14 slice reviews).** A test ties the cap 600 together (`DEFAULT_DISCOVERY_CONFIG.maxListSize`, `DISCOVERY_STORED_LIST_MAX`, the migration CHECK: an insert of 601 ids is rejected with `23514`, a write of 601 ids through the writer stores 600); a writer never stores a NULL or duplicate id; `open_days` never holds a duplicate day or more than 7; a counter is restarted by a new day in the claim statement (no yesterday's count carried forward).
18. **No migration; GraphQL additions only.** No change in `packages/database` (migration 0114 holds every column; contracts 1: "A story that thinks it does stops and asks"), nothing under `packages/domain/src/discovery` (contracts 1), no change to `Query.events`. `discovery.graphql` gets `DiscoveryRefresh` and the mutation exactly as in contracts section 3; `pnpm --filter backend codegen` and `pnpm --filter web codegen` are run and their outputs (`apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts`) committed, never merged by hand; `codegen-consistency.test.ts` and `schema-consistency.test.ts` are green.

## Tasks / Subtasks

- [x] Task 1: Start state and C16 code (AC: #14)
  - [x] 1.1 `git fetch origin master claude/s-C16`; merge `origin/master` (merge, never rebase); read each UPDATE file again (`read-pipeline.ts`, `read-own-bucket.ts`, `bucket-types.ts`, `index.ts`, `user-discovery-state.ts`, `read-discovery-settings.ts`, `resolvers.ts` at `discovery`, the three location mutations, `discovery.graphql`, `discovery.test.ts`)
  - [x] 1.2 Apply section 6.2 of the contracts: take `load-candidates.ts` and its test unchanged from `origin/claude/s-C16` when C16 is not merged and holds them; copy the `export` on `survivingIds` and the `location` lines (args, resolver call) character for character from the same branch, or write the signatures of 2.1 and 2.3
  - [x] 1.3 Read the entries of `deferred-work.md` that name Story 15.5 (listed under "Previous story intelligence") and handle them as stated there
- [x] Task 2: The state file: claim, lock, open days (AC: #5, #6, #10, #17)
  - [x] 2.1 `user-discovery-state.ts`: add `lockUserDiscoveryState(tx, userId)` and `claimOnDemandBuild(...)` as in "The claim"; `markDiscoveryInputsChanged` is Story 15.3's and stays as it is
  - [x] 2.2 `personalization-access.ts`: `isPersonalizationOnFor(userId)`; `read-discovery-settings.ts` gets an optional executor argument (default `db`) so the writer can read the flag inside its transaction (see "The write")
  - [x] 2.3 `record-discovery-read.ts`: `recordDiscoveryRead` as in "Open days"
- [x] Task 3: The store (AC: #6, #17)
  - [x] 3.1 `user-bucket-store.ts`: `readUserBucketRow(userId, list)` (one statement joining the state row for `inputsChangedAt`), `readUserBucketLists(userId)` (the three lists, one statement) and `writeUserBucket(...)`; raw SQL returns strings for `timestamptz` and `date` (convert), arrays go as one text parameter cast to `uuid[]`
- [x] Task 4: Inputs and ranking (AC: #7, #8)
  - [x] 4.1 `build-user-bucket.ts`: `loadUserBuildInputs` (statements in series; one merge-winner resolution helper in this file for all signal ids) and `buildUserLists`
  - [x] 4.2 Replace nothing in `packages/domain`; the assignability test of AC 14
- [x] Task 5: The rebuild flow and the reader (AC: #1 to #6, #11, #12)
  - [x] 5.1 `rebuild-user-bucket.ts`: `rebuildUserBucket(...)` = claim, candidates (`loadDiscoveryCandidatesByList` with `userId`), inputs, `buildUserLists`, `writeUserBucket`, log; returns a typed outcome, never throws
  - [x] 5.2 `read-own-bucket.ts`: `readOwnBucket(userId, list, context)` with steps 1, 3 and 4 of contracts 2.2 and the one-line comment at step 2; keep `setOwnBucketQueryForTest` (name unchanged)
  - [x] 5.3 `bucket-types.ts` (the two optional additions) and `read-pipeline.ts` (the three lines of AC 11 only)
- [x] Task 6: The mutation, the helper, the writers, the read record (AC: #4, #9, #10, #15, #18)
  - [x] 6.1 `discovery-request.ts` (the viewer helper of AC 15) and `refresh-discovery-bucket.ts` (the function the mutation hands over to, plus `readDiscoveryInfo` for `DiscoveryRefresh.bucket`)
  - [x] 6.2 `discovery.graphql`, `resolvers.ts` (`Mutation.refreshDiscoveryBucket`, `DiscoveryRefresh.bucket` through an in-request serial queue, the helper in `Query.discovery`, the `recordDiscoveryRead` line, the three location mutations in transactions), `index.ts` (export lines appended at the end)
  - [x] 6.3 Run both codegens; commit the two generated files
- [x] Task 7: Tests (AC: all), see "Testing Requirements"
- [x] Task 8: Measurement and docs (AC: #13)
  - [x] 8.1 `apps/backend/scripts/measure-discovery-build.ts`; run it on the local database; record the figures
  - [x] 8.2 `docs/infrastructure/2-backend.md`: section "Personal bucket build and refresh (Story 15.5)"; `architecture-diagram.md` and `high-level-overview.md` are **not** changed (no service, queue, Lambda, schedule, database or library is added): say so in the Completion Notes
- [x] Task 9: Verify: `pnpm --filter backend test` (through the row-count ratchet), `tsc` and lint with `lint:invariants` of `apps/backend`, both codegens clean, `pnpm --filter web build` not needed (no web source change; the generated file compiles in `pnpm --filter web exec tsc --noEmit`)

### Review Findings

Code review of 2026-12-25 (range `261b1da..HEAD`; Blind Hunter, Edge Case Hunter, Acceptance Auditor). No decision-needed finding.

- [x] [Review][Patch] The mutation never passes `dayChanged` to the claim: a row stale only because `for_day` differs is refused within 30 minutes of the last claim, while the read path is exempt (AC 3, AC 5 "covers the mutation") [apps/backend/src/lib/discovery/refresh-discovery-bucket.ts:36] — fixed: `refreshDiscoveryBucket` computes `dayChanged` from the stored `for_day` and passes it to `rebuildUserBucket`; test in `discovery-refresh.test.ts`
- [x] [Review][Patch] `discoveredIds` is not resolved to merge winners, unlike signals, `notInterested` and `openedIds` (AC 8) [apps/backend/src/lib/discovery/build-user-bucket.ts] — fixed: `loadUserBuildInputs` resolves them through `resolveWinners` (deduplicated; a deleted or unknown id is dropped); test in `build-user-bucket.test.ts`
- [x] [Review][Patch] `open_days` can exceed 7 when the viewer's zone moves backwards (older day added while later days are kept): the table CHECK rejects the statement and the read is logged as failed every time; keep the newest 7 and add a test for a day older than the held span [apps/backend/src/lib/discovery/record-discovery-read.ts:30] — fixed: the array keeps the days within 7 calendar days of its newest day; test in `record-discovery-read.test.ts`
- [x] [Review][Patch] No "Legal docs" line in the Completion Notes: record the check against CLAUDE.md section 8 (switch off until the web batch; if a trigger applies, update the four files) [story file, Completion Notes List] — fixed: line added to the Completion Notes
- [x] [Review][Patch] Stale line in `docs/infrastructure/2-backend.md` still says no request calls the loader yet (Story 15.5) [docs/infrastructure/2-backend.md] — fixed: three stale statements in the Discovery read section of `2-backend.md` (loader caller, `stale`, statement ceilings)
- [x] [Review][Patch] Test gap: no continuation case (offset > 0 or `excludeIds`) proving it never builds and never records [apps/backend/src/schema/discovery-refresh.test.ts] — fixed: `discovery-refresh.test.ts` (offset and `excludeIds`); a test-only gap, passes without a code change
- [x] [Review][Patch] Test title names a SUPERSEDED case that does not exist: add it (the response must equal the lists built) or rename [apps/backend/src/lib/discovery/read-own-bucket.test.ts] — fixed: the case is added in `read-own-bucket.test.ts` (test-only gap)
- [x] [Review][Defer] `events.created_at` has no index, so the staleness check scans on every fresh first read and in the mutation; already recorded in deferred-work.md, measure on prod after release [apps/backend/src/lib/discovery/read-own-bucket.ts] — deferred, owner step after release
- [x] [Review][Defer] Build inputs (favorites, calendar, 90 days of views) and the three candidate loads are unbounded; local measurement only [apps/backend/src/lib/discovery/build-user-bucket.ts] — deferred, to be measured on prod
- [x] [Review][Defer] `recordDiscoveryRead` repeats the settings read, and the query-count ceilings were raised (6 to 9, 9 to 12) [apps/backend/src/lib/discovery/record-discovery-read.ts] — deferred, fold into the settings read in Story 15.9
- [x] [Review][Defer] The measurement script measures the build once and by parts, and does not validate `--events` and `--reads` [apps/backend/scripts/measure-discovery-build.ts] — deferred, the figures that count are the owner's from production
- [x] [Review][Defer] `resolvers.test.ts` loosens the `durableImageUrl` assertion, unrelated to this story [apps/backend/src/schema/resolvers.test.ts] — deferred, split or revert in a test cleanup

### Review Findings (round 2)

Code review of 2026-12-25, whole story diff (`fb01d0c..HEAD`; the story's own code is `261b1da..HEAD`, the rest is master merged in). Blind Hunter, Edge Case Hunter, Acceptance Auditor. No decision-needed finding. The 7 patches of round 1 were checked in code and tests, not by their ticks: patches 1 to 4, 6 and 7 are really fixed (a test that fails without the fix exists for 1, 2, 3); patch 5 is only partly fixed (first finding below). Last round: the patches are left as action items.

- [x] [Review][Patch] Text that contradicts the code after the follow-up: `docs/infrastructure/2-backend.md` line 55 still says "No row ... all give `DATE`" (with switch and setting on, no row builds inline and serves `OWN`; `DATE` only when the build is refused, revoked or failed), and line 58 says the loader returns events "in the next 60 days" only (TODAY and NEXT_7_DAYS use the list's own window); AC 10 and the Dev Notes line of AC 10 say "days after `day - 7`" while the code keeps days after the newest held day minus 7 (the Completion Notes say the AC is not edited: update the AC wording once, here or in the notes, so the story does not contradict its code). [docs/infrastructure/2-backend.md:55,58; story file AC 10] — round 1 patch 5 named only three lines; this is the remainder — fixed: `2-backend.md` lines 55 and 58 and the wording of AC 10 corrected
- [x] [Review][Patch] A merged pair counts twice as a signal, against AC 8 ("so a merged pair counts once"): a user who favorited both the loser and its winner gets two `FAVORITE` signals for the winner (same for calendar additions and reads), which doubles the ranking weight; the test pins it (`[fav, winner, winner, ended]`). Deduplicate signals by (winner, kind) keeping the latest `at`, and change the test to expect `[fav, winner, ended]`. [apps/backend/src/lib/discovery/build-user-bucket.ts:87-90, build-user-bucket.test.ts:65] — fixed: signals deduplicated by (winner, kind), latest `at` kept; test expects `[fav, winner, ended]`
- [x] [Review][Patch] Test gap on AC 7: no test fails if `signalEventIds` drops favorites, calendar additions or `openedIds`; add a case where a discovered event is also a favorite, a calendar addition or opened and is not demoted. [apps/backend/src/lib/discovery/build-user-bucket.ts:153-156, build-user-bucket.test.ts] — test-only gap — fixed: new case in `build-user-bucket.test.ts`
- [x] [Review][Patch] Test isolation: the AC 2 case of `read-own-bucket.test.ts` inserts an active event with `created_at` in 2036; while it exists, any row of another test file built at the real clock is stale (`created_at > generated_at`), so a parallel `discovery.test.ts` or `discovery-refresh.test.ts` case that expects `stale: false` can flake. Make the check not depend on a future-dated event (or an event created in the past of a row generated later). [apps/backend/src/lib/discovery/read-own-bucket.test.ts:62] — plausible, not reproduced — fixed: the future-dated event is soft-deleted right after its own check (try/finally)
- [x] [Review][Defer] `dayChanged` comes from the client's `timezone` and exempts a build from the 30 minutes: a client alternating two zones a day apart can spend its own six slots on demand (the cap holds, only its own budget). [apps/backend/src/lib/discovery/refresh-discovery-bucket.ts:36, read-own-bucket.ts] — deferred, deferred-work.md
- [x] [Review][Defer] `inputs_changed_at` is the request-start time of the location mutation, `generated_at` the request-start time of the build: a build that reads its inputs before the location commit but started after the location request is served fresh without the new location. Narrow window. [apps/backend/src/schema/resolvers.ts (three location writers), rebuild-user-bucket.ts] — deferred
- [x] [Review][Defer] Test and script hygiene (uncleared 15 s timer, fixed trigger name, the concurrency test runs on one connection, the AC 14 runtime key check compares a literal, the measurement script imports `db` before its local-only check, ratchet regexes miss quoted identifiers) and stale comments in `load-candidates.ts` that belong to C16's version taken unchanged (AC 14). — deferred
- [x] [Review][Defer] The unindexed `events.created_at` staleness scan and its effect (every new event makes all rows stale, so a refresh per visit up to the cap): already deferred in round 1, to be measured on production after release; not raised again.
- Dismissed as noise or as the specified behaviour (8): a `SUPERSEDED` write reported as `BUILT` and serving the lists it built (AC 6 says exactly this); a refused or failed build with no row answering `DATE` with `stale: false` (AC 4); `open_days` and a viewer day more than 7 days behind the newest held day (a zone offset is at most one day, only a skewed clock could do it); the budget-day reset in either direction (a clock skew case, the count is bounded by the 30 minutes); the `ids` filter without parentheses in `load-candidates.ts` (C16's file, unchanged by AC 14, and `and()` parenthesises); unbounded build inputs (round 1 defer); `recordDiscoveryRead` repeating the settings read (round 1 defer); a failed build spending its slot (AC 5).
- Rules read: this session: `project-context.md`, `backend-database.md` (whole file), `security.md`, `testing.md`. Blind Hunter, Edge Case Hunter and Acceptance Auditor: the same four files (`backend-database.md` first 20 lines and its "One connection per Lambda" bullet only, as I briefed). Deferrals registered: `deferred-work.md` section "Deferred from: code review round 2 of story-15.5 (2026-12-25)" and board row `FIND-261225-tk5`.

## Dev Notes

### Planned-changes block and read-before-edit list

- Read the block "Planned changes in flight: Epic 11 and Epic 12" in `_bmad-output/project-context.md`. This story reads the list's date condition and the schedule pick through the loader of Story 15.4 (and C16's per-list wrapper) and changes none of them: no extraction, schedule column, list query, event card, registration, outbound link or geocoding change. It does not touch `Query.events`.
- Area rules read at creation: `project-context.md`, `project-rules/backend-database.md` (one connection per Lambda, the pooler, raw SQL results, `Query.events` is the highest-traffic endpoint but is not touched), `security.md` (the auth ratchet, no id in a log), `testing.md` (row-count ratchet, time in tests). `frontend-ui.md` is not needed: no web path. Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`.
- **Before editing, merge `origin/master` and read each UPDATE file again.** C16 (Stories 15.6 and 15.11) edits `read-pipeline.ts`, `load-candidates.ts`, `index.ts`, `resolvers.ts` and the Notifier beside this story; whichever slice is ready first merges first (owner, 2026-12-25), and conflicts in table 6.3 of the contracts are resolved without asking (`index.ts`, `read-pipeline.ts` lines by owner, `load-candidates.ts` the C16 version, generated files by codegen).

### Current code state, what this story changes, what must be preserved

| File | Today | This story | Must be preserved |
| --- | --- | --- | --- |
| `lib/discovery/read-own-bucket.ts` | `readOwnBucket(userId, list)`: one `SELECT` of the list and `generated_at`, `null` for no row; `setOwnBucketQueryForTest` | `readOwnBucket(userId, list, { now, timezone, location, allowBuild })` with steps 1, 3 and 4 of contracts 2.2; the build flow | the seam name and meaning (a failing reader serves `DATE`), the export names, read-only behaviour except the build |
| `lib/discovery/bucket-types.ts` | `StoredDiscoveryBucket { ids, generatedAt, source: 'OWN' \| 'ANONYMOUS' }` | `stale?: boolean`, `source` also `'MERGED'` | `DiscoveryListName` and the other fields; C16's reader compiles unchanged |
| `lib/discovery/read-pipeline.ts` | `resolveStoredBucket` calls `readOwnBucket(args.userId, args.input.list)`; `stale: false` in the result; `survivingIds` private; no `location` | `readOwnBucket` call with the context, `stale: bucket.stale ?? false` (kept on the `DATE` fallback), `export` on `survivingIds`, `location` in `DiscoveryReadArgs` (the last two copied from C16) | the order of the stages and their markers (`discovery-read-pipeline.ratchet.test.ts`), the empty-survivors fallback to `DATE` (owner 2026-12-25), one connection, statements in series, **no other edit** (contracts 2.3: "anything else: nobody") |
| `lib/discovery/user-discovery-state.ts` | `markDiscoveryInputsChanged` (Story 15.3), `Db` and `Tx` types | adds `lockUserDiscoveryState`, `claimOnDemandBuild` | `markDiscoveryInputsChanged` and its `GREATEST` rule |
| `lib/user-settings/read-discovery-settings.ts` | `readDiscoverySettings(userId)` with `db` | optional second argument, the executor | the defaults, never creating a row, the single reader of the two flags |
| `lib/discovery/load-candidates.ts` | 60-day window, `userId` optional (Story 15.4) | **nothing** here; C16's version is taken unchanged when needed (AC 14) | everything |
| `lib/discovery/index.ts` | exports of 15.3 and 15.4 | own export lines appended at the end | existing exports |
| `schema/resolvers.ts` | `Query.discovery` with inline checks (about l. 4403); the three location mutations (about l. 1288 to 1410) | helper call, `recordDiscoveryRead` line, `Mutation.refreshDiscoveryBucket`, `DiscoveryRefresh.bucket`, transactions with the mark | validation order and messages, the silent auth probe, `resolveRequestNow`, returned shapes and error codes of the location mutations |
| `schema/discovery.graphql` | enums, `DiscoveryInput`, `DiscoveryInfo`, `Query.discovery` | `DiscoveryRefresh`, the mutation (contracts section 3) | the existing types |
| `schema/discovery.test.ts`, `read-buckets.test.ts` | tests of 15.4 | updated seams only (see below) | the meaning of every assertion; no assertion is deleted |
| `packages/domain/src/discovery`, `packages/database` | done in 15.1 and 15.2 | **not touched** | all of it |

`discovery.test.ts` and `read-buckets.test.ts` today assume "no row means `DATE`" for a signed-in caller with the switch on; with this story a first call builds. Those tests set `setOwnBucketQueryForTest` to a stub that returns `null` (as the signed-out tests of C16 do for the anonymous reader), or clean up the built row; the statement-count bounds (`discovery.test.ts` l. 442 to 464, "at most 6") are re-measured and pinned again with the reason in the Completion Notes.

### Where the logic lives (package boundaries)

- The ranking, the accumulation, the staleness rule and the demotion are pure and already in `packages/domain/src/discovery` (Story 15.1). **Nothing is added to `packages/domain`** (contracts 1). Everything new reads or writes the database (Drizzle, raw SQL, the one `db`) and lives in `apps/backend/src/lib/discovery` (or `lib/user-settings`), not in `packages/domain` (project-context Code Organization; the persistent rule on DB-coupled mechanisms).
- No `packages/ui`, no zod, no react-query, no zustand, no Firebase; no state management on the web (no web code); no loader (no UI): the wait of an inline build is the "loading during a build" of Story 15.7's UX; no analytics event (AD-5; impressions are Story 15.7); no `next-intl` key; no external or cloud service, so `SETUP_WALKTHROUGH.md` is not touched.

### The claim (`claimOnDemandBuild`, one statement)

The state table already holds `last_on_demand_build_at`, `on_demand_day` (`date`) and `on_demand_count`. One statement, no migration:

```
INSERT INTO user_discovery_state (user_id, last_on_demand_build_at, on_demand_day, on_demand_count, created_at, updated_at)
VALUES (<user>, <now>, <jakarta day of now>, 1, <now>, <now>)
ON CONFLICT (user_id) DO UPDATE SET
  last_on_demand_build_at = <now>,
  on_demand_count = CASE WHEN user_discovery_state.on_demand_day IS DISTINCT FROM <jakarta day> THEN 1 ELSE user_discovery_state.on_demand_count + 1 END,
  on_demand_day = <jakarta day>, updated_at = <now>
WHERE (user_discovery_state.on_demand_day IS DISTINCT FROM <jakarta day> OR user_discovery_state.on_demand_count < 6)
  AND ( <exempt> OR user_discovery_state.last_on_demand_build_at IS NULL OR user_discovery_state.last_on_demand_build_at <= <now> - interval '30 minutes' )
RETURNING 1
```

`<exempt>` is `exemption = 'ALLOWED' AND (dayChanged OR inputs_changed_at > last_on_demand_build_at)`, written in SQL against the stored columns (`inputs_changed_at` is the stored value, so the time of the location change is the one that counts). A returned row means claimed. The day is `resolveTodayISO(now, 'Asia/Jakarta')` (`DEFAULT_VIEWER_TIMEZONE`), never the request's zone. The limits are named constants (`ON_DEMAND_MIN_INTERVAL_MINUTES = 30`, `ON_DEMAND_DAILY_CAP = 6`, untested start values from the PRD). The function returns a boolean and the refusal log line (AC 12) carries no reason: telling the 30 minutes from the daily cap would need a second statement on every refusal. `now` is a parameter, never `new Date()` in the function (testing rule "Time in Tests").

### The write (`writeUserBucket`)

`db.transaction(async (tx) => ...)`. **Every statement inside uses `tx`**: the API's `db` is one connection (`max: 1`), so a call that uses `db` (for example `readDiscoverySettings(userId)` with its default executor, or `markDiscoveryInputsChanged(db, ...)`) while the transaction is open waits for the connection the transaction holds and hangs until the Lambda times out. Hence the optional executor of `readDiscoverySettings` (Task 2.2). Steps: `lockUserDiscoveryState(tx, userId)` (insert if missing, `SELECT ... FOR UPDATE`, returns `reset_at` and the other columns) -> `isDiscoveryPersonalizationOn()` and `readDiscoverySettings(userId, tx)` -> `reset_at` against `generatedAt` -> read the existing row's `generated_at` (`SELECT ... FOR UPDATE` is not needed: the state lock serializes writers of one user) -> upsert (`INSERT ... ON CONFLICT (user_id) DO UPDATE SET anytime_ids, today_ids, next7_ids, for_day, generated_at, built_by, algo_version, updated_at [, daily_run_at only when passed] WHERE discovery_buckets.generated_at < EXCLUDED.generated_at`). The lists go as one `string_to_array(csv, ',')::uuid[]` text parameter each (the pooler runs `prepare: false`; the same trick as `winnersOfIdsSql`), after a de-duplicating, NULL-dropping, `slice(0, 600)` pass; an empty list is `'{}'`.

### The rebuild flow and the reader

`rebuildUserBucket({ userId, now, timezone, location, builtBy, dayChanged? })` returns `{ status: 'BUILT', lists, generatedAt } | { status: 'REFUSED' } | { status: 'REVOKED' } | { status: 'FAILED' }` and never throws (a catch logs the error name). Order: `claimOnDemandBuild` (refused: return) -> `loadDiscoveryCandidatesByList({ userId, now, timezone })` with the **user id** so reported and Not interested events are already out (the daily run loads once with `userId: null` and `buildUserLists` drops Not interested itself, contracts 2.4) -> `loadUserBuildInputs` -> `buildUserLists` -> `writeUserBucket`. `generatedAt` is `now` as passed in (the time the inputs were read; the caller captures it before the claim). On `'SUPERSEDED'` the build's lists are still served. All statements run one after another.

`readOwnBucket(userId, list, { now, timezone, location, allowBuild })`:

1. `readUserBucketRow(userId, list)` (one statement: the list column, the row meta, `daily_run_at`, `inputs_changed_at` of the state row).
2. **No row:** with `allowBuild`, `rebuildUserBucket({ builtBy: 'INLINE' })`; `BUILT` -> serve the list from the build, `stale: false`; `REFUSED`, `REVOKED`, `FAILED` -> `null` (`DATE`). Without `allowBuild` -> `null`.
3. *(Comment only: step 2 of contracts 2.2 is Story 15.12's `mergeOwnWithAnonymous`.)*
4. **Day changed** (`for_day` differs from `resolveTodayISO(now, timezone)`) and the list is `TODAY` or `NEXT_7_DAYS`, with `allowBuild`: `rebuildUserBucket({ builtBy: 'INLINE', dayChanged: true })`; `BUILT` -> serve it; any other outcome -> serve the old row (stale, because the day differs).
5. **Serve the row** with `stale` from `isStale`: first with `latestActiveEventCreatedAt: null`; only if that says fresh, one more statement for the newest active event created after `generated_at` (`SELECT created_at FROM events WHERE created_at > <generated_at> AND <buildActiveEventCondition(nowIso, events)> ORDER BY created_at DESC LIMIT 1`) and `isStale` again. There is no index on `events.created_at` and this story adds none (measured in AC 13).

`isStale` takes `row: DiscoveryRowMeta` with `generatedAt` and `forDay` as strings and `builtBy`, `algoVersion` as stored; `inputsChangedAt` as an ISO string or null.

### Open days

`recordDiscoveryRead` (AC 10), one statement:

```
INSERT INTO user_discovery_state (user_id, open_days, last_opened_at, created_at, updated_at)
VALUES (<user>, ARRAY[<day>]::date[], <now>, <now>, <now>)
ON CONFLICT (user_id) DO UPDATE SET
  open_days = ARRAY(SELECT d FROM (SELECT DISTINCT x AS d FROM unnest(user_discovery_state.open_days || <day>::date) AS x) AS days
                    WHERE d > (SELECT max(m) FROM unnest(user_discovery_state.open_days || <day>::date) AS m) - 7 ORDER BY d),
  last_opened_at = <now>, updated_at = <now>
WHERE NOT (<day>::date = ANY(user_discovery_state.open_days))
```

`<day>` is `resolveTodayISO(now, timezone)`. A day already present updates nothing, so "once a day" holds without a read first.

### The mutation and `DiscoveryRefresh.bucket`

- The mutation resolver: `requireAuth(context)` first line; the helper of AC 15; the viewer's timezone (`resolveViewerTimezone` with the stored one); `isPersonalizationOnFor`; the stored row's staleness (`readUserBucketRow` then `isStale`, as step 5 above); when stale or missing and personalization is on, `rebuildUserBucket({ builtBy: 'ON_DEMAND', exemption allowed, location })`. It returns an object carrying `{ userId, now, timezone, available }`; the field resolver `bucket(list)` calls `readDiscoveryInfo` (new, `refresh-discovery-bucket.ts`): `readOwnBucket(..., allowBuild: false)` then `survivingIds` with `buildPipelineConditions({ userId, now, timezone, list })`, at most `DISCOVERY_STORED_LIST_MAX` ids.
- **Sibling fields run concurrently in GraphQL.** A client may select `bucket(list: ...)` three times with aliases; each resolves statements, so up to three chains would run at once on the one connection (the rule: four or more is unsafe, three is the edge). The mutation's result object therefore carries one in-request promise chain and each `bucket` call waits for the previous one (a small serial queue inside `refresh-discovery-bucket.ts`, tested with three aliases and a statement counter that never sees two in flight).
- With the switch or personalization off, `bucket` answers `{ ids: [], generatedAt: null, stale: false, source: 'DATE' }` without a statement.

### Contract details the epic leaves open (decided here from AD-64, AD-65, AD-66; the decider checks them in the gate)

- **What a refresh does with a fresh row:** nothing (AD-66 rule 5 "rechecks staleness"; PRD FR151 "pull-to-refresh rebuilds the bucket when it is stale"). The web (Story 15.7) applies the returned ids from the top either way.
- **Which `built_by`:** `INLINE` for the read, `ON_DEMAND` for the mutation (and Story 15.9's next batch does not store), `DAILY` for Story 15.12 only.
- **The location of a build:** the browser location of the request that builds (inline: the `Query.discovery` call's `latitude` and `longitude`; mutation: its arguments). It is used for that build only, never stored, never logged (AD-65 rule 6, PRD "Location Data Reuse Boundary").
- **Day and zone:** the row is built for the viewer's day in the request timezone (`for_day`); the budget day is Asia/Jakarta (contracts 2.5).
- **A failed build still spends its slot** (AC 5): otherwise a failing build repeats on every read.
- **Staleness from the daily run:** `built_by: 'DAILY'` is always stale (its location was absent); Story 15.12 uses it.
- **Reads not recorded:** `recordDiscoveryRead` writes nothing for `ids` and continuation calls.
- **Signals of a deleted event:** none. Ended events still count (a favorite of a past event shows interest).

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-15-readiness.md` exists and is `swept: true` (2026-12-24), so Gate 1 and Gate 3 were not re-run for this story; its parallel-slice rows for wave 2 (15.4 gave each of 15.5 and 15.6 its own reader file; `resolvers.ts`, generated files and the Notifier collide; merge order) are followed, and `discovery-shared-contracts.md` (2026-12-25) fixes the file owners. The readiness report lists **no prerequisite story for 15.5**.
- **Gate 2 (UI complexity and reusability):** not applicable. The story has no UI, no component, no hook and no locale key; no subagent call was made (the same finding as Stories 15.2, 15.4 and 15.6).
- **Lightweight guard (is anything here outside the sweep?):** no external service, queue, Lambda, schedule, library, table, column or infrastructure is added. Points that go beyond the epic's wording sit inside this story and are listed in the Pre-Coding Approval Gate for the decider: the claim as one statement on `user_discovery_state`, the staleness query on an unindexed `events.created_at`, the optional executor of `readDiscoverySettings`, the serial queue of `DiscoveryRefresh.bucket`, a failed build spending its slot, the signal inputs (merge winners, ended events count), and the local-only measurement script. Result: **No gap found; no prerequisite story, no `sprint-status.yaml` entry and no `epics.md` section added.**
- Infrastructure shard check (`docs/infrastructure/2-backend.md`): no queue or Lambda change; the three-queue and AI Gateway rule is not touched (no extraction or subscription logic); the build runs in the API Lambda on the one `db` connection, statements in series, inside the 28 s Lambda limit and the 2 s budget of AD-69 rule 4 (measured, AC 13). The Notifier's 1024 MB and the daily tick are Story 15.11.
- Cross-epic (readiness): Epic 13's Story 13.4 (series collapse) goes into the pipeline function that the previous-list filter already uses, so a personal bucket gets it with no change here.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: no mismatch, **no migration**. `discovery_buckets` (migration 0114) has `user_id` (unique, FK cascade), three `uuid[]` lists with `CHECK (cardinality <= 600)`, `for_day date`, `generated_at timestamptz`, `daily_run_at`, `built_by` (`'INLINE'`, `'ON_DEMAND'`, `'DAILY'`), `algo_version integer`. `user_discovery_state` has `open_days date[]` (CHECK <= 7), `last_opened_at`, `reset_at`, `inputs_changed_at`, `discovered_ids uuid[]`, `last_on_demand_build_at`, `on_demand_day date`, `on_demand_count integer` (CHECK >= 0). `user_settings.personalization_enabled` exists.
- Impacted contracts and the alignment to keep:
  - `uuid[]` read as `string[]`, written as one text parameter cast to `uuid[]`; an empty list is `'{}'`, never NULL; no duplicate, no NULL element, at most 600 (the writer trims, the CHECKs only reject: deferred from 15.2 and the C14 reviews).
  - Raw SQL (`db.execute`) returns strings for `timestamptz` and `date` through the postgres.js driver: convert `generated_at` with `new Date(...)`, keep `for_day` as the `yyyy-mm-dd` string; drizzle's typed select returns `Date` for timestamps and string for `date` (as `read-own-bucket.ts` does today).
  - `DiscoveryRowMeta` (domain): `generatedAt` ISO string, `forDay` string, `builtBy` `'DAILY' | 'ON_DEMAND' | 'INLINE'` (`DiscoveryBuiltBy`, equal to `DiscoveryBucketBuiltBy` of `@festgrid/shared-types`; no third twin is added), `algoVersion` number.
  - `DiscoveryCandidateRow` (loader) equals `DiscoveryCandidate` field for field (AC 14 test).
  - `radius` is meters in `user_locations`, `radiusKm` in `DiscoveryArea`: divide by 1000.
  - `StoredDiscoveryBucket` gains `stale?` and the `'MERGED'` source (additive; C16's reader compiles unchanged).
  - GraphQL: `DiscoveryRefresh` and `refreshDiscoveryBucket` are new; `DiscoveryInfo` and the enums are reused (no second shape).
- Required TypeScript changes: the new modules and types above; the two optional additions to `StoredDiscoveryBucket`; `DiscoveryReadArgs.location`; the optional executor argument; both generated files.
- Backward compatibility and rollout: additive. The API is deployed before the web (AD-69 rule 5): no web code calls the mutation yet (Story 15.7). With the server switch off (the default) nothing is built, nothing is read from the user bucket and `open_days` is not written; the location writers set `inputs_changed_at` whatever the switch says (cheap, one upsert, and Story 15.10 needs the mark).
- Verification checks: the tests below on the real test database; both codegens run clean; `codegen-consistency.test.ts` and `schema-consistency.test.ts` green.

### State management and async loaders

- State management: none in this story (no web code). Server state is the stored bucket row and `user_discovery_state`; the client's Server State / URL State / Client Global State split for the list is Story 15.7's (contracts section 4.2: a zustand store for the pinned order, React Query for card data).
- Async process: the inline build runs inside the read request and is the one the user waits for. Its loader category is **Blocking for the first Discovery load only** (the list shows after it), decided in Story 15.7's UX ("loading during a build"); this story only bounds the time (AC 13) and returns `stale` so the client builds in the background (**Non-Blocking** refresh) thereafter.

### Package boundaries

`apps/backend` only (and the generated types file of `apps/web`). zod only in `apps/web`, AJV only in `apps/backend`: no schema library is added; inputs are checked by the helper of AC 15. `firebase-admin` is not touched. `packages/domain` and `packages/database` are not edited.

### Previous story intelligence

- **Story 15.4 (done):** the pipeline is one function; `survivingIds` is one statement; the stored-ids readers are separate files so this story edits `read-own-bucket.ts` and C16 edits `read-anonymous-bucket.ts`. A stored row whose ids all drop out serves `DATE` (owner 2026-12-25). One connection per Lambda: never four statements in flight. A seeded-user test cleans up `user_settings` through `lib/test-support/user-settings-cleanup.ts` (row-count ratchet).
- **Story 15.3 (API part built on this branch):** `markDiscoveryInputsChanged` upserts with `GREATEST`; `event_views` rows exist at levels 0 to 2 with `last_viewed_at`; `clearViewHistory` marks inputs changed. The history reader has its own merge-chain statement (`read-view-history.ts`), because `read-pipeline.ts` is not edited by 15.3; **this story writes a third, in `build-user-bucket.ts`, with the same `MERGE_CHAIN_DEPTH_CAP`**, and adds a cleanup line to `deferred-work.md` (one shared helper is a refactor of three files owned by three stories).
- **Story 15.1 (done):** `accumulateBucket` for `USER` expects `previous` already filtered and `demotedIds` from `selectDemotedIds`; `buildBucket` takes `openedIds`, `userSeed` and `timeZone` (the viewer's zone, already resolved); with no counting signal it falls back to area and date.
- **Deferred items that name this story, and what is done with each** (`deferred-work.md`, "Deferred from: code review of story-15.2" and "slice review of C14"):
  - writers de-duplicate and trim (the CHECKs reject): done in `writeUserBucket` and the `open_days` statement (AC 6, 10, 17);
  - a counter is restarted by a new day in the same statement: done in the claim (AC 5, 17);
  - `resolveStoredBucket` returning `null` for a missing row can no longer mean `DATE` only: done (AC 1, 11);
  - `StoredDiscoveryBucket.source` cannot say `MERGED`: the type gets it, no value is returned before Story 15.12 (AC 11);
  - `ids.join(',')` fails on a NULL element and the cap 600 lives in four places with no test tying them: done (AC 17);
  - **not done here, on purpose:** the loader's missing row cap, un-deduplicated `venues`, month-precision rows as candidates of a bounded window, `start_date` of a month row, the lateral pick's `s.id` tie-break and the default-order pick written twice. They are edits of `load-candidates.ts`, which this story must not make (contracts 2.1). AC 13 measures the build on a realistic catalogue; if the measurement fails, the dev stops and reports it, and the owner decides who edits the loader. They stay in `deferred-work.md` with the measured figures added.
  - cleanups that are not this story's: the duplicated `UUID_PATTERN`, the two (now three) merge-chain statements.

### Git intelligence

Latest commits on this branch: `2b32cff` (pipeline ledger, Story 15.3), `6939532` and `e21a55c` (15.3 round 3 review patches), `ec741e7`, `14841e0` (15.3 API batch), `f204a69`, `c79a338`, `d3a80ef` (Story 15.4). The discovery folder was created by Stories 15.3 and 15.4 on 2026-12-24 and 2026-12-25 and reviewed three times. Commit style: `feat(discovery): Story 15.5, <short description>`; fixes `fix(15.5): ...`. `origin/claude/s-C16` (head `b2de188` when this story was written) holds `load-candidates.ts` with `loadDiscoveryCandidatesByList`, the exported `survivingIds` and `DiscoveryReadArgs.location`; fetch again before use.

### Latest technical information

No new library or version. Drizzle ORM and the `postgres` client are pinned; the transaction pooler runs `prepare: false`, so arrays go as one text parameter with an explicit `::uuid[]` cast, a `date` array is built with `ARRAY(SELECT DISTINCT ... ORDER BY d)`, and `ON CONFLICT (user_id) DO UPDATE ... WHERE` returns no row when the `WHERE` is false (used as the "claimed" signal). A bare `SAVEPOINT` does not protect a postgres.js transaction (see the core-name rule in `backend-database.md`): do not rely on one for a failed statement inside `writeUserBucket`; let the transaction roll back and catch outside it.

### Project Structure Notes

- New in `apps/backend/src/lib/discovery/`: `user-bucket-store.ts`, `build-user-bucket.ts`, `rebuild-user-bucket.ts`, `record-discovery-read.ts`, `personalization-access.ts`, `discovery-request.ts`, `refresh-discovery-bucket.ts` (+ a test each), `user-bucket.ratchet.test.ts`; `apps/backend/scripts/measure-discovery-build.ts`.
- Modified: `read-own-bucket.ts`, `bucket-types.ts`, `read-pipeline.ts` (three lines), `user-discovery-state.ts`, `index.ts` (append), `lib/user-settings/read-discovery-settings.ts`, `schema/resolvers.ts`, `schema/discovery.graphql`, `discovery.test.ts`, `read-buckets.test.ts`, `load-candidates.ts` and its test (only when taken unchanged from C16), `docs/infrastructure/2-backend.md`, `deferred-work.md` (cleanup line and the loader figures), the two generated files.
- Conflicts or variances: none found. The persistent rule that an event collection goes through the AD-1 DSL is not touched: the loader's conditions are still `QueryCondition`s through `buildDrizzleWhere` (Story 15.4), and `Query.discovery` is the documented exception of AD-65 rule 1.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 15: Personalized Discovery" and "Story 15.5"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-64 rules 1 to 6 and 8; AD-65 rules 3 and 6; AD-66 rules 1 to 7; AD-67 rule 7; AD-68 rule 3; AD-69 rules 1, 4 and 5]
- [Source: `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, sections 1, 2.1 to 2.6, 3, 5, 6.1 to 6.3]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-15-readiness.md`, "Parallel slices"]
- [Source: `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md`, slice C15 and "Owner steps outside the slices"]
- [Source: `_bmad-output/planning-artifacts/discovery-ranking-examples-2026-12-24.md` (the tests of Story 15.1 reproduce it; this story's two-build test follows examples 11 and the user accumulation of AD-64 rule 2)]
- [Source: PRD `prd.md`, 3.21 (FR148, FR149, FR150, FR151, FR152, FR153), 3.22 (FR156), Section 5 "Location Data Reuse Boundary" and "Personalization Data"]
- [Source: `_bmad-output/implementation-artifacts/15-4-read-discovery-through-the-discovery-query.md`, `15-3-record-viewed-events-and-show-them-on-a-history-page.md`, `15-1-rank-and-merge-discovery-buckets-in-one-pure-module.md`, `15-6-give-signed-out-visitors-a-shared-fresh-order.md` (the sibling in lane B)]
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md`, "Deferred from: code review of story-15.2", "slice review of C14", "slice review 2 of C14"]
- [Source: `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C15-api.md`, sections "For every story in this batch", "Shared contracts and owner decisions of 2026-12-25", "Story 15.5"]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (one connection per Lambda, no four statements in flight, the pooler and raw SQL results, the auth ratchet, no id or coordinate in a log, the row-count ratchet, time in tests)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-64 to AD-69 (AD-1/AD-2: `Query.discovery` is the one documented exception and this story adds no event collection query; AD-3: no schema change; AD-7: the user id from the context only, `requireAuth` on the mutation; AD-5: no analytics event here)
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`
- [x] `_bmad-output/planning-artifacts/discovery-shared-contracts.md` (file owners, signatures, merge notes)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `apps/backend/src/lib/discovery/user-discovery-state.ts`: `lockUserDiscoveryState`, `claimOnDemandBuild`, the two constants.
- `apps/backend/src/lib/discovery/user-bucket-store.ts` (+ test): `readUserBucketRow`, `readUserBucketLists`, `writeUserBucket`.
- `apps/backend/src/lib/discovery/build-user-bucket.ts` (+ test): `loadUserBuildInputs`, `buildUserLists`, the type `UserBuildInputs`.
- `apps/backend/src/lib/discovery/rebuild-user-bucket.ts` (+ test): the claim-build-write flow and its outcomes and log line.
- `apps/backend/src/lib/discovery/read-own-bucket.ts` (+ `read-buckets.test.ts`): the reader.
- `apps/backend/src/lib/discovery/bucket-types.ts`, `read-pipeline.ts` (three lines), `index.ts` (appended exports).
- `apps/backend/src/lib/discovery/record-discovery-read.ts`, `personalization-access.ts` (+ tests).
- `apps/backend/src/lib/discovery/discovery-request.ts`, `refresh-discovery-bucket.ts` (+ tests).
- `apps/backend/src/lib/discovery/user-bucket.ratchet.test.ts`.
- `apps/backend/src/lib/user-settings/read-discovery-settings.ts` (optional executor) and its test.
- `apps/backend/src/lib/discovery/load-candidates.ts` and `load-candidates.test.ts`: only the unchanged copy from C16 when needed.
- `apps/backend/src/schema/discovery.graphql`, `resolvers.ts`, `discovery.test.ts`, `user-locations.test.ts` (the mark), a new `discovery-refresh.test.ts`.
- `apps/backend/scripts/measure-discovery-build.ts`.
- `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` (codegen output).
- `docs/infrastructure/2-backend.md`; `_bmad-output/implementation-artifacts/deferred-work.md`.
- Not touched: `packages/database` (no migration), `packages/domain`, `apps/web` source and documents, `packages/ui`, `packages/analytics`, `apps/infrastructure`, `.github/workflows`, `apps/backend/src/lambdas/notifier.ts`, `SETUP_WALKTHROUGH.md`, `architecture-diagram.md`, `high-level-overview.md`, the locales.

### Rule Mapping

- AD-64 rule 2 (a user's rebuild accumulates) -> AC 7, `buildUserLists`, `accumulateBucket`.
- AD-64 rule 1 (one pipeline, also for the previous list) and AD-69 rule 5 (ratchet) -> AC 7, AC 16, `survivingIds`.
- AD-64 rule 4 (a write wins only over an older `generated_at`, inside the lock, personalization and `reset_at` rechecked) -> AC 6.
- AD-64 rule 5 (signals use categories and types only; the neutral categories add nothing; subscriptions are not an input) -> AC 8; the neutral rule itself lives in `buildBucket`.
- AD-64 rule 6 and PRD FR152 (discovered below undiscovered; the exceptions) -> AC 7 (`selectDemotedIds` with the opened events).
- AD-65 rule 6 (a signed-in bucket takes a browser location only when built; not stored) -> AC 4, "Contract details".
- AD-66 rule 1 (`isStale`) -> AC 2; rule 2 (inline build only with no row, or after a day change for Today and Next 7 days; a failed build serves the old row, else date order) -> AC 1, 3, 11; rule 5 (the mutation requires auth, rechecks staleness, returns the new ids) -> AC 4; rule 6 (30 minutes, 6 per day, atomic claim, exemptions) -> AC 5.
- AD-67 rule 7 (`open_days` and `last_opened_at` at most once per user per day, first calls only, a failure never fails the list) -> AC 10.
- AD-69 rule 1 (the switch) -> AC 1, 4, 10 (`isPersonalizationOnFor`); rule 4 (speed budgets are server durations) -> AC 12, 13; rule 5 (API before web; ratchets) -> AC 16.
- `backend-database.md` "one connection per Lambda" -> every group of statements runs in series; `DiscoveryRefresh.bucket` is serialized; every statement in `writeUserBucket` uses `tx`; the tests count statements.
- `backend-database.md` raw SQL and the pooler (`prepare: false`) -> arrays as one text parameter, explicit casts, string results converted.
- `security.md` auth ratchet (`requireAuth` first, no `userId` argument) -> the mutation; no id, coordinate or category in a log.
- `testing.md` row-count ratchet and time in tests -> each test deletes the bucket and state rows it made (and the seeded user's `user_settings` through the cleanup helper); `now` is passed in, the day boundary is pinned, leases and counters are set by SQL, not by sleeping.
- AD-3 / persistent rule on schema changes -> not applicable: "No changes required" (see Data Type Compatibility).
- Persistent rule on reusable mechanisms -> the reusable mechanisms are all DB-coupled and live in `apps/backend`, none in `packages/domain`; nothing is added to `packages/ui`.

### Verification Plan

- `pnpm --filter @festgrid/database build` if the tables are not seen, then `pnpm --filter backend test` through `scripts/run-tests-with-row-count-ratchet.ts` (on a seeded database with `GEOAPIFY_API_KEY=test-geoapify-key`, as CI), `tsc` and lint (with `lint:invariants`) of `apps/backend`; `pnpm --filter backend codegen` and `pnpm --filter web codegen` leave no diff after the commit.
- **Claim (AC 5):** the first claim inserts the row (count 1); a second within 30 minutes is refused; with `inputs_changed_at` later than the last claim and `exemption: 'ALLOWED'` it is claimed; with `exemption: 'NONE'` it is not; the sixth claim of one Jakarta day passes, the seventh is refused even with the exemption and a day change flag; a new Jakarta day restarts the count at 1 in the same statement (two requests with different zones on the same Jakarta day share one budget); two claims started together allow exactly one.
- **Write (AC 6, 17):** `'WRITTEN'` then `'SUPERSEDED'` for an older `generatedAt`; `'REVOKED'` with personalization off (setting and server switch, each) and with `reset_at` later than `generatedAt`; a write of 601 ids stores 600, a NULL and a duplicate are dropped, an empty list is `'{}'`; `daily_run_at` unchanged when not passed and written when passed; the transaction never uses `db` (a test with the pool at one connection finishes); the strings and dates round trip.
- **Inputs (AC 8):** fixtures with fictional categories on far-future dates: a favorite, a calendar addition, reads of level 0, 1 and 2, a Not interested event, a merged pair (loser favorited, winner's categories used once), an ended and a soft-deleted favorite, two saved locations (one deleted), a discovered id: each lands in the right field; `areas` radius in km; event views older than 90 days ignored.
- **Build and accumulation (AC 7):** two builds as described in AC 7 with a discovered and a Not interested event; the slot order; an ended, a soft-deleted and a merged-away event drop out; at most 600; `buildBucket` is called with the user's seed and zone; a user with no signal gets area-and-date order.
- **Reader (AC 1 to 3, 11):** no row: built inline and served as `OWN`, `stale: false`; a second read serves the row with no claim; a stale row (each of the six reasons, one case each, the new-event reason through a fixture created after `generated_at`) is served with `stale: true` and not rebuilt; a day change builds `TODAY` and `NEXT_7_DAYS` and only flags `ANYTIME`; refused claim: old row or `DATE`; failed build (a seam makes the candidate loader throw): old row or `DATE`, a log line with the error name only; `REVOKED`: `DATE`; the stale flag survives the `DATE` fallback.
- **Mutation (AC 4, 15):** through Yoga with a signed-in context: signed out is `UNAUTHENTICATED`; invalid timezone and a lone latitude are `BAD_USER_INPUT` before any statement; a fresh row is not rebuilt; a stale row is rebuilt once and `bucket` returns the new ids; two quick refreshes build once (the second is refused and answers the new row); switch off and personalization off answer `DATE` with no build and no statement on `discovery_buckets`; three aliased `bucket` fields never run two statements at once.
- **Open days and location writers (AC 9, 10):** the first call of a viewer day writes the day and `last_opened_at`, a repeat writes nothing (`updated_at` unchanged), `ids` and continuation calls write nothing, a signed-out call writes nothing, switch or personalization off writes nothing, a failing writer does not fail the list; the three location mutations set `inputs_changed_at` in the same transaction (a forced failure of the mark rolls the location back) and their results are unchanged; the keep switch, a favorite and a calendar addition do not set it.
- **Contract with C16 (AC 14):** the assignability test compiles and checks one loaded row has exactly the keys of `DiscoveryCandidate`.
- **Ratchets (AC 16):** `user-bucket.ratchet.test.ts` passes on the real files and fails on copies that break each rule (negative controls); the three existing ratchets stay green.
- **Query counts:** a signed-in first call with a fresh row, id-only selection and `totalCount`: measured and pinned as upper bounds in `discovery.test.ts` (settings, row with state, newest-event check, survivors, items, count, open-days write, stored timezone) with the reason in the Completion Notes; the inline build adds about the candidates (3), previous lists (1), inputs (about 6), write (about 5 in the transaction) once.
- **Measurement (AC 13):** the script's figures, recorded; both budgets met locally, or the dev stops and reports.
- After the merge (owner steps, not this story): the API deploys with the switch off; nothing to turn on; the production build time and read figures are recorded after release.

## Pre-Coding Approval Gate

State: **approved by delegate: decider on 2026-12-25** (source: `festgrid-architecture-spine.md#AD-66: Rebuild Is Asked for by the Client; a Read Never Leaves Work Running`, recorded in the batch decisions file, section "Story 15.5", "Gate approval 2026-12-25"). Written first as "pending approval" by the story's creator. Per the batch decision (`decisions/s-C15-api.md`, "For every story in this batch") the decider approves this gate when a file and heading settle an item; an item without such a source, and any change to an acceptance criterion, scope or architecture, goes from the root to the owner.

- [x] Scope confirmation: AC 1 to 18 as written; Story 15.5 whole; the API part only (the web part of 15.3 and the whole of 15.7 to 15.10 are other batches); no migration; nothing under `packages/domain` or `packages/database`; no web source, UI, analytics event or locale key; the Notifier, the cron rules, the daily user rebuild and the merged read stay with Stories 15.11 and 15.12. Source: `epics.md` Story 15.5; decisions file "For every story in this batch" and "Story 15.5"; contracts section 1.
- [x] Architecture and boundary confirmation: one write path for the user bucket with the user lock; one pipeline for the stored read and for the previous-list filter; DB-coupled code in `apps/backend/src/lib/discovery`, none in `packages/domain`; the mutation uses `requireAuth` and the context user id; `Query.events` untouched. Source: AD-64 rules 1 and 4, AD-66, AD-7, contracts 2.2 to 2.5.
- [x] Testing plan confirmation: the cases of the Verification Plan, with the row-count ratchet kept clean and the statement counts pinned.
- [x] Choices that go beyond the epic's wording, each with the source that supports it; the decider approves or sends to the owner:
  1. **The claim is one `INSERT ... ON CONFLICT (user_id) DO UPDATE ... WHERE` on `user_discovery_state`** with the Jakarta day and the count restart in the same statement. Source: AD-66 rule 6 ("claimed atomically"), contracts 2.5 (columns and `claimOnDemandBuild` signature), deferred work of 15.2 ("a writer that does not reset the count when the day changes carries yesterday's count forward").
  2. **A failed build spends its slot.** Source: AD-66 rule 6 ("it also stops two builds at once", "unbounded rebuilds" in "Prevents"); the alternative would let a failing build run on every read.
  3. **`isStale` gets the newest active event created after `generated_at` from one extra statement on `events.created_at`, which has no index, and only when every other reason says fresh.** No index is added (contracts 1: no wave 2 migration); the cost is measured (AC 13) and if it breaks the budget the dev stops. Source: AD-66 rule 1 ("an active event was created after `generated_at`"), contracts 1.
  4. **`readDiscoverySettings` gets an optional executor argument** so `writeUserBucket` can read the flag inside its transaction on the one connection. Source: AD-64 rule 4 ("inside a transaction that ... rechecks that personalization is on"), `backend-database.md` (one connection), contracts 1 ("the only reader of the two user flags" stays true).
  5. **The refresh mutation rebuilds only a stale or missing row, and `DiscoveryRefresh.bucket` runs through an in-request serial queue.** Source: AD-66 rule 5 ("rechecks staleness"), PRD FR151 ("rebuilds the bucket when it is stale"), contracts section 3 (`bucket` answers as a first read with `allowBuild: false`), `backend-database.md` (four concurrent statements are unsafe).
  6. **On-demand builds load candidates with the user id; the daily run (Story 15.12) loads once with `null`.** Source: contracts 2.4 ("works with candidates loaded for `userId: null`"; "An event the user reported may take a slot in a daily list").
  7. **Signal events are resolved to merge winners; ended events count, soft-deleted ones do not; every open of any level feeds `openedIds` and the demotion exemption.** Source: AD-68 rule 5 ("reads resolve `merged_into_event_id`"), PRD FR152 (opened, favorited or added to the calendar do not move down), Story 15.1 review decision 2 (owner 2026-12-24), contracts 2.4 ("event ids resolved to merge winners").
  8. **`readUserBucketRow` also returns `inputsChangedAt`, and `readUserBucketLists` is added.** These add to a shape of contracts 2.4; no name is changed. Source: contracts introduction ("a story may add fields or parameters to a shape here").
  9. **The local-only measurement script and the rule that a missed budget stops the dev instead of adding an index or editing the loader.** Source: decisions file "Story 15.5" (measured on a local database; production figures are the owner's), contracts 1 and 2.1.
  10. **The location writers run in a transaction with the mark, also for `RESTORE` and `DELETE`, whatever the server switch says.** Source: AD-66 rule 1 ("the location ... writers"), PRD FR151 ("a change of locations ... skips the 30 minutes only"), contracts 2.5.
- [x] Explicit approval state: **approved by delegate: decider, 2026-12-25** (see the state line above)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep (`epic-15-readiness.md`, swept) found no prerequisite story for 15.5; Gate 2 not applicable (no UI). Confirm only that no gap was found.

## Testing Requirements

- [x] Integration tests on the real test database: the claim (both branches, the cap, the day restart, concurrency), the store and the writer (all three outcomes, trim and de-duplication, the cap tie), the inputs, the two-build accumulation, the rebuild flow (each outcome), the reader (no row, fresh, each stale reason, day change, refused, failed, revoked), the mutation and its three aliased `bucket` fields, `recordDiscoveryRead`, the three location writers, and `Query.discovery` for a signed-in caller (the build, the stale flag on the `DATE` fallback, the switch off, statement counts, logs). Unhappy paths: a failing loader, a refused claim, a `REVOKED` write, a failing open-days write, an invalid timezone or coordinate, a signed-out caller.
- [x] Ratchet tests: `user-bucket.ratchet.test.ts` with a negative control for each rule; `discovery-read-pipeline.ratchet.test.ts`, `auth-surface.ratchet.test.ts` and `discovery-switch-single-read.ratchet.test.ts` stay green.
- [x] Regression: the whole 15.3 and 15.4 tests (`discovery.test.ts`, `read-buckets.test.ts`, `load-candidates.test.ts`, the view-history tests), the `events-*.test.ts` family, `user-locations.test.ts`, `codegen-consistency.test.ts` and `schema-consistency.test.ts` unchanged in meaning and green.
- [x] E2E tests: none; no user flow exists yet (the Discovery screens are Story 15.7). State this in the Completion Notes (`testing.md`: "E2E for critical user flows only").
- [x] No unit-test item for `packages/domain`: nothing is added there.
- [x] Row-count ratchet: `pnpm --filter backend test` leaves no row: the bucket and state rows, the seeded users' `user_settings`, every fixture event, schedule, post, account and location are deleted by the test that made them.

## Deliverables Checklist

- [x] The claim, the store and the writer, the inputs and the ranking, the rebuild flow, the reader
- [x] `refreshDiscoveryBucket` and `DiscoveryRefresh`, with both generated files regenerated and committed
- [x] The location writers' mark, `recordDiscoveryRead`, the viewer helper
- [x] The ratchet and the tests listed above, all green
- [x] The measurement script, its figures, and `docs/infrastructure/2-backend.md` updated
- [x] `deferred-work.md`: the cleanup line (third merge-chain statement) and the loader figures
- [x] Completion Notes record: the pre-coding choices as approved, the touched existing tests (the seams and the statement bounds), the measured figures (catalogue size, build ms by part, read p50 and p95), what was taken from C16, and that the infrastructure diagram needed no change

## Out of Scope

- The anonymous bucket, its claim and its build: Story 15.6 (C16). The daily run, the cron rules, the Notifier memory and alarm, `daily_run_at`: Story 15.11. The rebuild of frequent users and the merged list of returning users (`MERGED`, step 2 of the reader): Story 15.12.
- Writing `discovered_ids` and the next batch (`nextDiscoveryBatch`): Story 15.9. `setNotInterested`: Story 15.8. The personalization switch and reset (`resetPersonalization`, `personalizationEnabled`): Story 15.10.
- The Discovery page, the pinned client store, pull-to-refresh, the flag and impressions: Story 15.7. The History page and its web parts: batch `s-C15-web`.
- A row cap, venue de-duplication, month-row handling and the tie-break fix in `load-candidates.ts`: not edited here (contracts 2.1); the figures of AC 13 go to the owner if they matter.
- An index on `events.created_at` or any other migration; throttling beyond the budget; changing the ranking or `DISCOVERY_ALGO_VERSION` (a ranking change is its own change).
- Any change to the order, filters or results of `Query.events`.
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [x] AC satisfaction (AC 1 to 18)
- [x] Required tests passing (backend with the row-count ratchet, the ratchets, the unchanged 15.3, 15.4 and list tests)
- [x] Lint and type checks passing for `apps/backend` (including `lint:invariants`); both codegens clean and committed
- [x] The budgets measured and recorded, or the stop reported
- [x] Accessibility: not applicable (no navbar, list, detail or control change)
- [x] `Query.events` untouched; `Query.discovery` results for signed-out callers and for `DATE` unchanged

## Completion Status

- [x] Story created 2026-12-25 (`ready-for-dev`); gate approved 2026-12-25; implemented 2026-12-25; status `review`. All tasks are checked and every Verification Plan command was run (see Completion Notes).

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Story created by claude-sonnet-5-5 (bmad-create-story, 2026-12-25).

### Implementation Plan

Followed the task order. Pre-coding choices 1 to 10 of the gate were built as written. How each AC was built:

- **Claim (AC 5)**: `claimOnDemandBuild` is the one `INSERT ... ON CONFLICT (user_id) DO UPDATE ... WHERE ... RETURNING` of "The claim"; the exemption is evaluated in SQL against the stored `inputs_changed_at`. `lockUserDiscoveryState` inserts then `SELECT ... FOR UPDATE`.
- **Writer (AC 6)**: `writeUserBucket` in one `db.transaction`, every statement on `tx`; the "existing row not older" check is the `WHERE discovery_buckets.generated_at < excluded.generated_at` of the upsert (one statement instead of a read and an upsert; same result: no returned row means `SUPERSEDED`). `readDiscoverySettings(userId, executor = db)` reads the flag on the transaction.
- **Inputs and ranking (AC 7, 8)**: `loadUserBuildInputs` runs seven statements in series (favorites, calendar additions, views, marks, state, locations, one merge-winner statement over every signal id); `buildUserLists` reads the previous lists itself, filters them with `survivingIds` (the one pipeline), picks the demoted ids with `selectDemotedIds` and accumulates.
- **Flow and reader (AC 1 to 3, 11, 12)**: `rebuildUserBucket` never throws; `readOwnBucket` has steps 1, 3 and 4 and a comment at step 2; `isRowStale` runs `isStale` first without the new-event input and adds the one `events.created_at` statement only when everything else says fresh.
- **Mutation (AC 4, 15)**: `lib/discovery/discovery-request.ts` holds `assertViewerInputs`, `viewerLocation`, `lookupViewerTimezone`; `refresh-discovery-bucket.ts` holds `refreshDiscoveryBucket` and `readDiscoveryInfo` with the in-request serial queue (`tail` on the handle).
- **Open days (AC 10)**, **location writers (AC 9)**, **ratchets (AC 16)**, **measurement (AC 13)**, **docs** as in the tasks.

Deviations and additions (none changes the meaning of an AC):

- `apps/backend/codegen.ts` gets one mapper line, `DiscoveryRefresh` to `DiscoveryRefreshHandle`, so the generated resolver types accept the handle the mutation returns (the repo's mapper convention). Not in the story's file plan.
- `buildUserLists` takes an optional `inputs` argument and `rebuildUserBucket` an optional `exemption` (default `ALLOWED`); both are additions to the shapes of contracts 2.4, no rename. `isRowStale` and `OwnBucketContext` are exported from `read-own-bucket.ts`; `USER_BUCKET_LIST_MAX` and `cleanStoredList` from the store.
- `lib/test-support/discovery-fixtures.ts` is a new shared test fixture (users, events, cleanup); not in the file plan.
- `isRowStale` for `readUserBucketRow` uses `inputsChangedAt` as the ISO string `to_char` gives (millisecond precision, the same as the JavaScript dates the writers pass).
- The signal time of a favorite and a calendar addition is the row's `created_at` ("favorite time").
- The `index.ts` export lines were appended at the end; C16's branch has its own appended lines (table 6.3: both sides).
- Merge: `origin/master` was merged into the branch before coding (commit `261b1da`). Conflicts only under `_bmad-output`: `deferred-work.md` and `backlog.yaml` kept both sides; `sprint-status.yaml` took the later `last_updated`; the 15.3 story file was taken from this branch, because master held an older ancestor of the same file (blob identical to commit `c97282b` of this branch).
- C16 (`origin/claude/s-C16`, head `94254e1`, not merged): `load-candidates.ts` and `load-candidates.test.ts` were taken unchanged (`git checkout origin/claude/s-C16 -- <path>`); `export` on `survivingIds` and the `location` argument (`DiscoveryReadArgs.location`, the resolver's `location:` line) were copied character for character. Nothing else of C16 was taken. The assignability check of AC 14 is in `build-user-bucket.test.ts`.

### Debug Log References

- A first draft of the resolver edit matched the same text in `Query.events` and deleted a block; caught by the diff stat, the file was restored from git and edited again with anchors inside the `discovery` resolver only.
- `interval` built with `sql.raw('30 minutes')` followed by `::interval` is a syntax error; the claim now uses `interval '30 minutes'`.
- `lint` reported `isNull(table.deletedAt)` (AD-8 rule 2); replaced by `activeOnly(table)`.
- `pnpm build` failed first in `web` on a missing `react-markdown` (a dependency declared by master's legal pages, not installed in this sandbox); `pnpm install --frozen-lockfile` fixed the environment, no file changed.
- `pnpm --filter web exec tsc --noEmit` reports 46 errors in e2e and test files that exist without this change too (checked on a stash of it); none is in `src/generated/graphql.ts`.

### Completion Notes List

- All 9 tasks and the 18 ACs are done. **No new dependency, no migration, nothing under `packages/domain` or `packages/database`, no web source** (only the regenerated `apps/web/src/generated/graphql.ts`).
- **Pre-coding choices** 1 to 10 were applied as approved by the delegate (2026-12-25).
- **Verification Plan commands run, all exit clean** (through `mailbox-runner/src/run-check.ts`, unfiltered): `--kind test` (the whole workspace, `apps/backend` through the row-count ratchet), `--kind lint` (includes `lint:invariants`), `--kind build`; `pnpm --filter backend codegen` and `pnpm --filter web codegen` leave no diff after the commit; `codegen-consistency.test.ts` and `schema-consistency.test.ts` green. Single-file runs of the new tests passed on the way (state, store, build, reader, record, refresh, ratchet, location writers).
- **New tests (about 50 cases)**: `user-discovery-state.test.ts` (claim: both branches, cap, day restart, Jakarta day, concurrency; lock), `user-bucket-store.test.ts` (three outcomes, trim to 600, the migration CHECK 23514, NULL and duplicate, `daily_run_at`, REVOKED three ways, one-connection transaction), `build-user-bucket.test.ts` (inputs, two-build accumulation `N N O N N O N N O N`, discovered at the bottom, assignability of AC 14), `read-own-bucket.test.ts` (no row, six stale reasons, day change, refused, failed, revoked, log lines), `record-discovery-read.test.ts`, `discovery-refresh.test.ts` (mutation, switch off, personalization off, three aliases never in flight together, `Query.discovery` build, record and stale flag on the `DATE` fallback), `user-locations.test.ts` (the three writers mark; a forced failure of the mark rolls the location back; a favorite does not mark), `user-bucket.ratchet.test.ts` (four rules with negative controls).
- **Existing tests touched** (meaning kept, no assertion deleted): `read-buckets.test.ts` (`readOwnBucket` takes the context; the assertions now also expect `stale: false`), `discovery.test.ts` (statement bounds re-measured: a signed-in first call with a stored row is **9** statements, was 6: settings, row with its state, the newest-event check, id filter, items, count, stored timezone, the record's personalization check and its one upsert; the card selection bound goes from 9 to **12**; one comment in the "no writes" case says that the open-days upsert adds no row), `load-candidates.test.ts` (C16's version, unchanged by this story).
- **Measured on a local database** (`apps/backend/scripts/measure-discovery-build.ts`, 3,000 fictional events, about 2,000 candidates in the Anytime window, a user with 40 favorites, 300 views and one location): candidates 104 ms, inputs 16 ms, ranking 65 ms, write 10 ms, **build 194 ms (budget 2 s)**; the read of the first page **p50 27 ms, p95 33 ms (budget 500 ms)**. Both budgets met, so no stop, no index and no loader edit. Production figures are the owner's step after release.
- **Docs**: `docs/infrastructure/2-backend.md` has the new section; `architecture-diagram.md` and `high-level-overview.md` are **not** changed (no service, queue, Lambda, schedule, database, hosting or library is added). `deferred-work.md` has the cleanup line (third merge-chain statement) and the figures.
- **Full-suite findings, fixed**: two existing ratchets failed in the first full run and are fixed (`derived-fields-writers` by dropping `isMainSchedule: true` from the fixtures, which is the column default; `schedule-write-paths-refresh` by two allowlist entries with a reason). Four cases of `discovery.test.ts` that passed alone failed on the shared seeded database, because a signed-in first call now builds and takes in other events of the window; they read through a stored-row-only seam (`storedRowOnly`, built on `readUserBucketRow` and `isRowStale`), and only the statement-count case uses the real reader. Nothing in them was deleted or changed in meaning.
- **Environment, not this story** (reported, not fixed): in this sandbox the shell variable `SCRAPE_SKIP_RECENT_HOURS` holds the text `"12  # Safety margin ..."` (a `.env` comment inside the value), which makes the scraper and `get-scrape-targets` tests fail with `Invalid time value`; the backend suite was run with `SCRAPE_SKIP_RECENT_HOURS=12`. `scrape-backoff.test.ts` fails (5 cases, also alone) on dates, and `apps/infrastructure` tests need `SUPABASE_URL`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` and `SES_FROM_EMAIL_ADDRESS` (two cases fail without them; the whole workspace run also reported 37 infrastructure failures when its Lambda bundling ran beside the backend suite). None of these files imports anything this story added or changed.
- **E2E**: none; no user flow exists before Story 15.7 (`testing.md`: E2E for critical user flows only).
- **Legal docs: no change** (CLAUDE.md section 8, checked against the diff of this story and of the follow-up round). The tables and columns (`discovery_buckets`, `user_discovery_state`) came with Story 15.2, and this story only fills them for a signed-in user while the server switch `DISCOVERY_PERSONALIZATION_ENABLED` is off by default and no web code reaches the mutation until the web batch (Stories 15.3 web part and 15.7). No vendor or model, cookie or browser key, retention or deletion rule, sign-in method or notification type is added. When the switch goes live (the web batch, with the personalization setting and the history page), the triggers "feature going live that the documents do not mention" and "view history and personalization" apply and the four legal files are updated there.
- Not done on purpose (stays with other stories): `discovered_ids` writes (15.9), the merged read (15.12), the daily run (15.11, 15.12), the web part of Story 15.3.

#### Follow-up round after the code review (2026-12-25): 7 patches fixed

- ✅ Resolved review findings [Patch]: (1) `refreshDiscoveryBucket` passes `dayChanged` to the claim (a row stale only by its day is exempt from the 30 minutes, the cap still holds); (2) `discoveredIds` resolved to merge winners (deduplicated; a deleted or unknown id is dropped); (3) `open_days` keeps the days within 7 calendar days of its newest day, so it never exceeds 7 and never trips the CHECK; (4) the "Legal docs" line above; (5) `2-backend.md` corrected (three stale statements: the loader's caller, `stale`, the statement ceilings 9 and 12); (6) continuation case (offset, `excludeIds`) in `discovery-refresh.test.ts`; (7) the SUPERSEDED case added in `read-own-bucket.test.ts`.
- Tests that fail without the fix (checked by reverting the source files): `loadUserBuildInputs` (2), the backwards-day case in `record-discovery-read.test.ts` (3), the day-change refresh in `discovery-refresh.test.ts` (1). Patches 6 and 7 close test-only gaps (the code was already right), so no test of theirs can fail without a code fix. Patch 4 and 5 are text.
- Same cause elsewhere (searched in the story diff and its files): every other event-id input of a build already goes through `resolveWinners`; the read path already passes `dayChanged`; the other trimmed arrays (`discovery_buckets` lists, 600) already trim in `writeUserBucket`. Fixed in the same pass: the stale statement-count and `stale` lines of `2-backend.md`, and the Dev Notes SQL of AC 10.
- AC 10 said "only days after `day - 7` kept": the code keeps the days after the newest held day minus 7 (never more than 7). The AC wording is now corrected (round 2 patch 1).
- The unfiltered `test`, `lint` and `build` runs of the round are in the Debug Log.

#### Follow-up round 2 (2026-12-25): 4 patches fixed, no third review (owner)

- Fixed the four open items of "Review Findings (round 2)": stale text in `2-backend.md` and AC 10 wording; signals deduplicated by (winner, kind); AC 7 exemption test (favorite, calendar addition, opened); the 2036 event of the AC 2 case soft-deleted after its check. Backend tests of the two touched test files pass (12), `tsc` and eslint clean.
- **Legal docs: no change** (CLAUDE.md section 8): the round only changes ranking dedup, tests and text; no data, vendor, cookie, retention or user-facing feature.
- Status set to `done` as the owner decided after the second review (`decisions/s-C15-api.md`).

### File List

New:
- `apps/backend/scripts/measure-discovery-build.ts`
- `apps/backend/src/lib/discovery/build-user-bucket.ts`, `build-user-bucket.test.ts`
- `apps/backend/src/lib/discovery/discovery-request.ts`
- `apps/backend/src/lib/discovery/personalization-access.ts`
- `apps/backend/src/lib/discovery/read-own-bucket.test.ts`
- `apps/backend/src/lib/discovery/rebuild-user-bucket.ts`
- `apps/backend/src/lib/discovery/record-discovery-read.ts`, `record-discovery-read.test.ts`
- `apps/backend/src/lib/discovery/refresh-discovery-bucket.ts`
- `apps/backend/src/lib/discovery/user-bucket-store.ts`, `user-bucket-store.test.ts`
- `apps/backend/src/lib/discovery/user-bucket.ratchet.test.ts`
- `apps/backend/src/lib/discovery/user-discovery-state.test.ts`
- `apps/backend/src/lib/test-support/discovery-fixtures.ts`
- `apps/backend/src/schema/discovery-refresh.test.ts`

Modified:
- `apps/backend/codegen.ts` (one mapper line)
- `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts` (codegen output)
- `apps/backend/src/lib/discovery/bucket-types.ts`, `index.ts` (appended lines), `read-own-bucket.ts`, `read-pipeline.ts`, `user-discovery-state.ts`, `read-buckets.test.ts`
- `apps/backend/src/lib/discovery/load-candidates.ts`, `load-candidates.test.ts` (C16's version, unchanged, taken from `origin/claude/s-C16`)
- `apps/backend/src/lib/user-settings/read-discovery-settings.ts`
- `apps/backend/src/schema/discovery.graphql`, `resolvers.ts`, `discovery.test.ts`, `user-locations.test.ts`, `schedule-write-paths-refresh.ratchet.test.ts` (two allowlist entries: the new fixture file and the measurement script write schedules with column defaults)
- `docs/infrastructure/2-backend.md` (also in the follow-up round: three stale lines, the open-days window)
- Follow-up round: `apps/backend/src/lib/discovery/refresh-discovery-bucket.ts`, `build-user-bucket.ts`, `record-discovery-read.ts` and the tests `build-user-bucket.test.ts`, `read-own-bucket.test.ts`, `record-discovery-read.test.ts`, `schema/discovery-refresh.test.ts` (all already listed under New)
- `_bmad-output/implementation-artifacts/deferred-work.md`, `15-5-build-and-refresh-a-personal-bucket-within-limits.md`, `sprint-status.yaml` (this story's row)
- `_bmad-output/implementation-artifacts/15-3-record-viewed-events-and-show-them-on-a-history-page.md`, `backlog.yaml` (merge of `origin/master` only, no edit of mine)
- Follow-up round: single-file runs need `NODE_ENV=test` (without it two refresh cases failed on the config, not on code). Unfiltered `run-check` `lint` and `build`: exit 0. `test`: every non-infrastructure task passes (backend with the new cases); the only failures are the 37 `apps/infrastructure` cases already recorded above (missing `SUPABASE_URL`, `FIREBASE_*`, `SES_FROM_EMAIL_ADDRESS` in this sandbox, none imports anything this story touched).

## Change Log

- 2026-12-25: Story 15.5 created (ready-for-dev).
- 2026-12-25: Pre-Coding Approval Gate approved by delegate; `origin/master` merged; `load-candidates.ts` and its test taken from `origin/claude/s-C16`; Story 15.5 implemented (claim, store and writer, inputs and ranking, rebuild flow, reader, `refreshDiscoveryBucket`, location-writer marks, `recordDiscoveryRead`, ratchet, measurement script, docs). Status `review`.
- 2026-12-25: Addressed code review findings - 7 items resolved (follow-up round): refresh passes `dayChanged`, `discoveredIds` resolved to winners, `open_days` capped at 7 by the newest day, Legal docs line, `2-backend.md` corrected, continuation and SUPERSEDED tests added.
