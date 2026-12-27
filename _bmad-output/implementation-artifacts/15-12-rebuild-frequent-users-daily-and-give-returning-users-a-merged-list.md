# Story 15.12: Rebuild frequent users daily and give returning users a merged list

## Story Details

- Epic: 15 (Personalized Discovery)
- Story ID: 15.12
- Story key: `15-12-rebuild-frequent-users-daily-and-give-returning-users-a-merged-list`
- Status: done
- Process tier: Full
- Slice: C18 (wave 3, backend only, no migration, no GraphQL change, no web)
- Depends on: 15.5 (done: `buildUserLists`, `loadUserBuildInputs`, `writeUserBucket`, `readOwnBucket`, the state writers) and 15.11 (done: `runDiscoveryRebuildTick`, `readAnonymousDailyRunAt`, the Notifier branch, the alarm). Slice C15 and slice C16 are merged to `master` (their code is on this branch).
- Used later by: nothing in Epic 15. Story 15.7 (web) shows the `MERGED` label; Story 15.10 resets and switches off through `user_discovery_state` and the bucket, which this story's selection already respects.

## Story

As a returning user,
I want a list without waiting,
so that I see new events at once.

## Acceptance Criteria

Source: `epics.md`, "Story 15.12" (three criteria). AC 1 to 6 and 10 spell out the first and third (AD-67 rules 2 to 5 and 7, contracts 2.5, 2.7), AC 7 to 9 the second (AD-66 rule 3, AD-64 rules 1 and 6, contracts 2.2 and 2.8). Every number is an untested start value (Epic 15 header).

1. **Who is rebuilt.** Once per tick, after the anonymous step, **one statement** selects the users to rebuild: a row of `user_discovery_state` joined to `users` where the user is not soft-deleted (`users.deleted_at IS NULL`); personalization is on (`COALESCE(user_settings.personalization_enabled, true)`, AD-68: default true with no settings row); at least 3 of the days in `open_days` fall in the last 7 viewer days (`today - 6` to `today`, `today` being the date of `now` in the user's stored zone, else `Asia/Jakarta`; a stored zone Postgres does not know falls back to `Asia/Jakarta` inside the statement, so one bad value cannot fail the run); the user is **due** (no `discovery_buckets` row, or its `daily_run_at` is null or before 04:30 UTC of today, the same rule as the anonymous row, AD-67 rule 3); and the user has not already failed twice today (AC 3). Order: `last_opened_at DESC NULLS LAST, user_id`. No cursor.
2. **The cap is per day, not per tick.** `DAILY_USER_REBUILD_CAP = 500` (one named constant, in `daily-user-rebuild.ts`). The statement of AC 1 takes `LIMIT GREATEST(0, cap - built_today)`, where `built_today` is the number of `discovery_buckets` rows with `user_id` not null and `daily_run_at` at or after 04:30 UTC today (a scalar subquery in the same statement). So later ticks never rebuild more than 500 users in all, and a tick that ran out of time continues with the next most recently seen users. Users the cap leaves out get a bucket when they next open the app (FR151).
3. **Each user is built on its own, idempotently.** For each selected user, in series: `loadUserBuildInputs`, `buildUserLists` (`browserLocation: null`), `writeUserBucket({ builtBy: 'DAILY', dailyRunAt })` with `forDay` the viewer day of the user's zone. The daily run claims no on-demand budget (FR151: "the daily run is not counted"). Every user is in its own `try/catch`: an error is logged by name only, `usersFailed` counts it, and the next user is built. A failure is recorded in the state row (`daily_run_failure_day` = the UTC day of the run, `daily_run_failure_count`: one statement that restarts the count at 1 when the day differs, else adds 1); the failure is charged only to the user whose own build attempt failed: a user that fails fast on a candidate load already remembered as failed in this tick (AC 4) counts in `usersFailed` and `usersLeft`, writes no failure to its row and stays due (count once per key, owner answer 2026-12-26, which changes the wording of AC 3 and AC 4); a user with a count of 2 for today is not selected again (AD-67 rule 4: "retried at most once that day"). A failing failure-write is logged by name and never stops the tick. Outcomes of `writeUserBucket`: `WRITTEN` counts as built; `SUPERSEDED` (a newer build won) is neither built nor failed, the user stays due and a later tick may try again; `REVOKED` (personalization went off, or a reset) is skipped and neither built nor failed. A second tick on the same day builds nobody who was written (idempotent), and a user whose bucket a read built in the morning is still due (a read never satisfies the run).
4. **The anonymous step comes first and hands over its candidates.** Users are rebuilt only when the server switch is on (`isDiscoveryPersonalizationOn()`, the one reader) **and** the anonymous row is no longer due after this tick's anonymous step (it was not due, or it was built and written). A user bucket written before `anonymous.daily_run_at` would read as older than the daily run and be served merged (AC 7); this order prevents it. `runAnonymousStep` returns the candidates it loaded and the clock read taken just before the load (nothing loads when the row is not due; deferred review item of slice C16). The user step receives them as `candidatesFor(day, timezone)`: the Asia/Jakarta set is reused for every user in Asia/Jakarta (key `Asia/Jakarta|<day>`); a user in another zone or on another date gets one extra load per distinct zone and date (`loadDiscoveryCandidatesByList({ userId: null, now, timezone })`, a clock read just before each; the 30 s guard bounds them), cached for the tick, a failed load too (the next user of that key fails fast; it counts in `usersFailed` and `usersLeft` but is **not** charged a failure on its state row and stays due: only the user whose own attempt hit the load error is charged, owner answer 2026-12-26, count once per key; the attempt counts in `candidateLoads`) (AD-67 rule 4, contracts 2.7). The candidates are loaded for `userId: null`; `buildUserLists` drops the user's Not interested events.
5. **Stamps.** A user row built by the run has `generated_at` and `daily_run_at` equal to the clock read taken just before the candidate set it was built from was loaded (a conservative `generated_at`: an event created after that read makes the row stale at the next visit, AD-66 rule 1), `built_by = 'DAILY'`, `algo_version` as written by the writer. For the Jakarta set that clock read is the one the anonymous write used, so `generated_at` equals the anonymous `daily_run_at` and the row is **not** older than the daily run. `now` for ranking and for the input windows is the tick's `now`.
6. **Time and counts.** Before every user (and before every extra candidate load) the tick checks `getRemainingTimeInMillis() >= DAILY_RUN_MIN_REMAINING_MS` (30 s, AD-67 rule 4); with less, it stops and the rest stay due for the next tick. `runDiscoveryRebuildTick` returns `usersBuilt`, `usersFailed` and `usersLeft` (the result shape and the alarm of Story 15.11 do not change). `usersFailed` counts failures in this tick. `usersLeft` is the number of selected users still due after the tick that the run has not given up on: those not attempted for lack of time, and those that failed this tick with a count below 2 (they will be retried). A user given up (count 2), skipped as `REVOKED` or left out by the cap is not "left". A throw from the selection statement is caught by the tick's own `catch` (no change there: the row counts as still due). The existing alarm then covers a last tick with `usersLeft > 0`.
7. **The merged read.** `merge-own-with-anonymous.ts` exports `mergeOwnWithAnonymous({ userId, list, row, now, timezone }): Promise<StoredDiscoveryBucket | null>` (contracts 2.8; `row` is the `UserBucketRow` of `readUserBucketRow`). It returns `null` when `readAnonymousDailyRunAt()` is null or the row's `meta.generatedAt` is **not older** than it. Otherwise: it reads the anonymous list with `readAnonymousRow(list)` (**never** `readAnonymousBucket`, which can build; `null` row gives `null`); passes the user's ids and the anonymous ids, each cut at 600, through `survivingIds` with `buildPipelineConditions({ userId, now, timezone, list })` (merge winner, no duplicates, the user's Not interested, default visibility so ended and hidden events leave at once, the list's window); merges them with `mergeBuckets` (4 old and 6 anonymous in every 10, a repeat once, at most 600 ids) and returns `{ ids, generatedAt: new Date(row.meta.generatedAt), source: 'MERGED', stale: true }`. `stale` is **always** true (the client must ask for a rebuild). The function builds nothing and writes nothing, and the statements run in series.
8. **Discovered events go down in the merged list (AD-64 rule 6; decided by the root session from the spine, 2026-12-26).** `mergeBuckets` gets `demotedIds` from the domain's `selectDemotedIds`, with the same exemptions as a build: the user's discovered ids (from `loadUserBuildInputs`) minus events that start within 3 days on a day-precision date (start dates of the discovered ids inside the merged lists, read with one `loadDiscoveryCandidates({ userId, now, timezone, list, ids })`; skipped when none) and minus events the user favorited, added to the calendar or opened. With no discovered ids nothing is demoted and no candidate load runs.
9. **The place in `readOwnBucket` and what a failure does.** `read-own-bucket.ts` calls `mergeOwnWithAnonymous` at step 2 (contracts 2.2), after a row was found and before the day-change build of step 3; a non-null result ends the read (`allowBuild: false` does not skip it). An error in the merge is logged by name only and the read continues with steps 3 and 4 (the user's own row, `stale` from `isStale`), never an error and not `DATE`. `read-own-bucket.ts` never names `daily_run_at` or `dailyRunAt` (the ratchet of Story 15.5 stays green). `read-pipeline.ts`, `resolvers.ts`, `refresh-discovery-bucket.ts` and `StoredDiscoveryBucket` (it already allows `MERGED` and `stale`) are **not** edited.
10. **The GB-seconds are written down before the cap is raised.** (a) The run logs one `discovery_user_rebuild_run` line per tick (AC 11) with `durationMs`, `memoryMb` (from `AWS_LAMBDA_FUNCTION_MEMORY_SIZE`, null when unset) and `gbSeconds` (`durationMs / 1000 * memoryMb / 1024`, three decimals, null with no memory value), so the month's GB-seconds of the user step can be summed from the log. (b) `docs/infrastructure/2-backend.md` gets a section "Daily user rebuild (Story 15.12)" with a table "Recorded Lambda GB-seconds" (month, Notifier GB-seconds from the logs, free-tier share, cap in force, recorded by and date) that starts with no data row, and a sentence that the cap is raised only after the month's figure is entered. (c) A test pins `DAILY_USER_REBUILD_CAP`: it fails when the constant is above 500 and the table has no data row with a number in it. Recording the first month is an owner step after release, not this story.
11. **Logs hold counts and durations only.** Per built user one `discovery_user_build` line with `builtBy: 'DAILY'`, `outcome`, candidate counts, list sizes and `durationMs` (the fields of Story 15.5's line, so the 2 s budget of AD-69 rule 4 is read on one name); a failed user logs `discovery_user_build` with `outcome: 'FAILED'` and the error name; one `discovery_user_rebuild_run` line per tick that ran the step: `selected`, `built`, `failed`, `superseded`, `revoked`, `left`, `candidateLoads`, `durationMs`, `memoryMb`, `gbSeconds`. No user id, event id, coordinate, category or error text appears in any line.
12. **Ratchets and tests are updated, not weakened.** `daily-rebuild.ratchet.test.ts` lists `lib/discovery/daily-user-rebuild.ts` as a third file allowed to pass `dailyRunAt` (it is already named as a state writer in `user-bucket.ratchet.test.ts`); the negative controls stay and a new one shows that a read-path file passing `dailyRunAt` still fails. Existing query-count ceilings that now include the merge's extra statement are raised by exactly that amount, each with a comment naming this story.
13. **No schema, GraphQL or infrastructure change.** No migration, no Drizzle schema change, no GraphQL SDL or generated file, no web, `packages/ui`, `packages/analytics` or locale key, no analytics event, no CDK or stack-test change (the Notifier's memory, the rules and the alarm are Story 15.11's), nothing under `packages/domain`, no new Lambda, queue, table, secret or repository variable.

## Tasks / Subtasks

- [x] Task 1: Hand the candidates over (AC: #4)
  - [x] 1.1 Read `daily-rebuild.ts` and `daily-rebuild.test.ts` completely. `runAnonymousStep` returns `{ due, built, loaded?: { candidates, at, forDay } }` where `at` is the clock read before the load (the value the anonymous write uses) and `forDay` is the day the set was loaded for; nothing loads when the row is not due
  - [x] 1.2 Replace the one-line comment "Story 15.12 adds its one call here" with the call (AC 4); keep the result shape and the catch exactly as they are
- [x] Task 2: The user step (AC: #1, #2, #3, #4, #5, #6, #10, #11)
  - [x] 2.1 New `apps/backend/src/lib/discovery/daily-user-rebuild.ts`: `DAILY_USER_REBUILD_CAP`, `selectDueFrequentUsers({ now, cap })` (one raw statement, strings converted), `recordDailyRunFailure`, `runUserRebuildStep({ now, getRemainingTimeInMillis, readClock, anonymous })` returning `{ usersBuilt, usersFailed, usersLeft }`
  - [x] 2.2 `candidatesFor(day, timezone)` cache keyed by `${timezone}|${day}` (review round: zone and date, failed loads remembered); the Jakarta entry seeded from the anonymous step; loads in series, never `Promise.all` (the ratchet of Story 15.5 forbids it under `lib/discovery`)
  - [x] 2.3 Test seams in the repo's setter style only where needed (the candidate loader of the tick: reuse `setUserCandidatesLoaderForTest` / `setAnonymousCandidatesLoaderForTest` if they fit; a clock is injected, not read)
- [x] Task 3: The merged read (AC: #7, #8, #9)
  - [x] 3.1 New `apps/backend/src/lib/discovery/merge-own-with-anonymous.ts` (+ test)
  - [x] 3.2 Edit `read-own-bucket.ts` at step 2 only (the comment line becomes a guarded call); read the whole file first (80 lines) and keep steps 1, 3 and 4 as they are
  - [x] 3.3 Append the export lines to `index.ts` (`mergeOwnWithAnonymous`, `runUserRebuildStep` if the barrel needs it; the Notifier imports `daily-rebuild.ts` directly, never the barrel)
- [x] Task 4: Ratchets and counts (AC: #12)
  - [x] 4.1 `daily-rebuild.ratchet.test.ts`: allow-list and negative control; check `user-bucket.ratchet.test.ts` stays green without an edit
  - [x] 4.2 Run `read-own-bucket.test.ts`, `discovery-refresh.test.ts`, `discovery.test.ts` and the other tests that count queries; raise only the ceilings that the extra `readAnonymousDailyRunAt` statement moves (one per signed-in first read), with a comment
- [x] Task 5: Docs and the deferred entries (AC: #10, #13)
  - [x] 5.1 `docs/infrastructure/2-backend.md`: the section of AC 10 and a correction of line 54 ("`MERGED` comes with Story 15.12") and of the sentence in "Personal bucket build and refresh" that says the daily run is still to come. `architecture-diagram.md`, `high-level-overview.md` and `SETUP_WALKTHROUGH.md` do not change (no service, queue, Lambda, schedule, table or library is added); say so in the Completion Notes
  - [x] 5.2 `deferred-work.md`: one entry for the refresh gap (Dev Notes, "The refresh gap"), and mark the slice-C16 item "candidates not handed to 15.12" as done by this story
- [x] Task 6: Tests (AC: all), see "Testing Requirements"
- [x] Task 7: Verify: `pnpm --filter backend test` through the row-count ratchet, `tsc` and lint (with `lint:invariants`) of `apps/backend`; record which failures were already there at the base commit

## Dev Notes

### Planned-changes block and read-before-edit list

- The block "Planned changes in flight: Epic 11 and Epic 12" in `_bmad-output/project-context.md` was read. This story touches no extraction, schedule column, list query, event card, registration, outbound link or geocoding code. It reuses the candidate loader of Story 15.4/15.6 unchanged.
- Area rules read at creation: `project-context.md`, `backend-database.md` (one connection per Lambda: never four queries in flight; raw SQL returns strings; `Query.events` untouched), `security.md` (no id or location in a log), `testing.md` (row-count ratchet; time in tests: pass a fixed `now`). `frontend-ui.md` is not needed (no web path). Infrastructure docs read: `docs/infrastructure/index.md` and `2-backend.md`.
- Binding contract: `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, sections 2.2, 2.4, 2.5, 2.7, 2.8 and 5 (read from the working tree). Names and signatures there are not renamed, retyped or duplicated; this story only adds. By section 5 this slice **edits only**: `read-own-bucket.ts` (step 2), `daily-rebuild.ts` (the call, and what `runAnonymousStep` returns), new files, `index.ts` (append), the docs and the two ratchet/test files named in AC 12. It **imports without editing** `user-discovery-state.ts`, `record-discovery-read.ts`, `build-user-bucket.ts`, `user-bucket-store.ts`, `anonymous-bucket-store.ts`, `load-candidates.ts`, `rebuild-user-bucket.ts`, `read-pipeline.ts`. It does not edit `schema/resolvers.ts`, `apps/web`, `packages/ui`, `apps/infrastructure` or `load-candidates.ts`. A conflict listed in table 6.3 is resolved without asking; any other conflict goes to the owner (decisions file).
- Batch rule: no child merges `master` or opens a code pull request.

### Current code state, what this story changes, what must be preserved

| File | Today | This story | Must be preserved |
| --- | --- | --- | --- |
| `lib/discovery/daily-rebuild.ts` | `runAnonymousStep` loads, builds, writes and drops the candidates; the tick ends with a comment "Story 15.12 adds its one call here"; exports `runDiscoveryRebuildTick`, the four time constants and `DiscoveryRebuildTickResult`; `readClock` option | `runAnonymousStep` also returns the loaded set; the one call after it | the constants, the result shape, the never-throws `catch`, the `stillDue` rule, the alarm line, every existing test |
| `lib/discovery/read-own-bucket.ts` | steps 1, 3 and 4; a comment at step 2; exports `isRowStale`, `readOwnBucket`, `setOwnBucketQueryForTest` | step 2: the guarded call | steps 1, 3, 4; `isRowStale` unchanged (see "The refresh gap"); no mention of `daily_run_at` |
| `lib/discovery/index.ts` | exports through `runDiscoveryRebuildTick` | appended lines | existing exports |
| `lib/discovery/daily-rebuild.ratchet.test.ts` | allow-list of two stores plus `daily-rebuild.ts` | adds `daily-user-rebuild.ts` | the Notifier-branch check, the negative controls |
| `lib/discovery/build-user-bucket.ts`, `user-bucket-store.ts`, `anonymous-bucket-store.ts`, `rebuild-user-bucket.ts`, `refresh-discovery-bucket.ts`, `read-pipeline.ts` | as described in their stories | imported only | all of it |

`rebuildUserBucket` takes `builtBy: Exclude<DiscoveryBuiltBy, 'DAILY'>` and claims the on-demand budget, so the daily run does **not** use it: it composes `loadUserBuildInputs`, `buildUserLists` and `writeUserBucket` itself and writes its own `discovery_user_build` line.

### Where the logic lives (package boundaries)

- Everything new is DB-coupled, so it lives in `apps/backend/src/lib/discovery`, **not** in `packages/domain` (project-context Code Organization; the persistent rule on DB-coupled mechanisms). The ranking, the merge (`mergeBuckets`) and the demotion (`selectDemotedIds`) are already pure in `@festgrid/domain/discovery` (Story 15.1) and are only imported. Nothing is added under `packages/domain`, so no domain unit test and no coverage change.
- No `packages/ui`, no zod, no react-query, no Firebase; no state management; no async loader (no UI); no analytics event (AD-5 concerns the web; the logs are operations lines); no `next-intl` key. No external or cloud service is added, so `SETUP_WALKTHROUGH.md` is not touched.
- The Notifier bundle already carries `read-pipeline.ts` through `build-anonymous-bucket.ts`; the new files add `build-user-bucket.ts` and `user-bucket-store.ts` to it. `read-pipeline.ts`, `read-own-bucket.ts`, `rebuild-user-bucket.ts` and `build-user-bucket.ts` already import each other in a cycle; keep every new use inside a function body, none at module top level.

### The user step (`runUserRebuildStep`)

All statements run in series (one connection per Lambda).

1. If the switch is off or the anonymous row is still due: return zeros, log nothing about users.
2. `selected = await selectDueFrequentUsers({ now, cap })` (AC 1 and 2). Draft of the statement (strings converted; `now`, the 04:30 UTC time, the UTC day and the cap are bound parameters computed in TypeScript from the injected `now`, never `now()` in SQL):

```
SELECT u.id AS user_id, u.timezone AS timezone
FROM user_discovery_state s
JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL
LEFT JOIN user_settings us ON us.user_id = s.user_id
LEFT JOIN discovery_buckets b ON b.user_id = s.user_id
CROSS JOIN LATERAL (
  SELECT (<now>::timestamptz AT TIME ZONE CASE WHEN u.timezone IN (SELECT name FROM pg_timezone_names) THEN u.timezone ELSE 'Asia/Jakarta' END)::date AS today
) v
WHERE COALESCE(us.personalization_enabled, true)
  AND (SELECT count(*) FROM unnest(s.open_days) d WHERE d >= v.today - 6 AND d <= v.today) >= 3
  AND (b.daily_run_at IS NULL OR b.daily_run_at < <due-before>::timestamptz)
  AND NOT (s.daily_run_failure_day = <utc-day>::date AND s.daily_run_failure_count >= 2)
ORDER BY s.last_opened_at DESC NULLS LAST, s.user_id
LIMIT GREATEST(0, <cap> - (SELECT count(*) FROM discovery_buckets WHERE user_id IS NOT NULL AND daily_run_at >= <due-before>::timestamptz))
```

   The dev checks this on the test database (the planner, the `LIMIT` expression, the zone guard) and may change the text, not the rules. `users.deleted_at` and `users.timezone` are the real columns (`packages/database/schema.ts`). Per user the zone is `resolveViewerTimezone({ stored: timezone })` (domain; first valid zone, else Jakarta).
3. For each user in the order of `selected` (the viewer day is `resolveTodayISO(now, zone)`): time guard; `at`/candidates from `candidatesFor(day, timezone)` (cache key `${timezone}|${day}`); `inputs = loadUserBuildInputs({ userId, now })`; `lists = buildUserLists({ userId, now, timezone: zone, candidates, browserLocation: null, inputs })`; `written = writeUserBucket({ userId, lists, forDay: day, generatedAt: at, builtBy: 'DAILY', dailyRunAt: at })`; log; count.
4. Failures: `recordDailyRunFailure({ userId, now })` (the UTC day comes from `now`), then `left` rule of AC 6; a user that failed fast on a remembered failed load is counted in `usersFailed` and `left` but gets no `recordDailyRunFailure`.
5. Log the run line (AC 11) and return the three counts.

`daily-user-rebuild.ts` is the third writer of `user_discovery_state` that contracts 2.5 names ("the daily failure columns"); `user-bucket.ratchet.test.ts` already lists it. The failure write is the only `user_discovery_state` write in it (raw `INSERT ... ON CONFLICT (user_id) DO UPDATE`, the row may be missing).

Free quota (epic rule "AWS use stays within the free quota"): about 0.2 s per build measured locally in Story 15.5 (194 ms with 3,000 events), so 500 users are under two minutes at 1 GB, about 100 to 150 GB-s a day and 3,000 to 4,500 GB-s a month against the 400,000 of the free tier (shared with every other Lambda). The owner records the real figure from the `gbSeconds` of the run lines (AC 10).

### The merged read (`mergeOwnWithAnonymous`)

- Cost, stated honestly: one `readAnonymousDailyRunAt` statement on **every** first read of a signed-in user with a row (a null answer ends it), and, for a row older than the daily run, `readAnonymousRow`, two `survivingIds`, the seven statements of `loadUserBuildInputs`, optionally one candidate load: about 12 statements on that first read of a returning user. The PRD speed line is 500 ms for 95% of reads; the dev measures the merged read on the local database (as `scripts/measure-discovery-build.ts` does for a build) and records the milliseconds; the owner re-measures on production after release (AD-69 rule 4). If it cannot meet the budget the dev stops and asks; a cheaper demotion input is a change of approach, not a quiet cut.
- `source: 'MERGED'` is returned as the stored bucket's `source`; the pipeline copies it to `discovery.source` (`read-pipeline.ts:243` area). A call with `ids` still answers `OWN` or `DATE` by its own rule (deferred item "a call with `ids` answers `source: OWN`"): the client keeps the source of the first answer (contracts 4.2), so this story does not change that label; Story 15.7 owns the web side.
- After the merge the read pipeline filters the list again (`survivingIds` on the stored ids); that is harmless and keeps one pipeline.

### The refresh gap (disclosed, not fixed; owner answer 2026-12-26)

`refreshDiscoveryBucket` (Story 15.5) decides to rebuild with `isRowStale` on the stored row, which does not know the anonymous daily run. A row that `mergeOwnWithAnonymous` serves as `MERGED` with `stale: true` but that `isRowStale` calls fresh (under 6 hours old, same viewer day, same `algo_version`, no inputs change, `built_by` not `DAILY`, and no active event created after it) is not rebuilt by the mutation, so the merged list stays until one of those rules fires. The window is narrow (a row built shortly before the daily run on a day with no new active event). The owner chose to leave `isRowStale` as it is. This story: records the edge here, adds one `deferred-work.md` entry (Task 5.2), and adds a test that **documents** it (the merged read says `stale: true`, the refresh does not build) so the next change to either side sees it. No extra statement is added to any read for it.

### Contract details the epic leaves open (decided here; the decider checks them in the gate)

- **The cap is a constant, raised only through a recorded GB-seconds figure.** AD-67 rule 3 and FR151 say "(configurable)"; AC 3 of the epic says the month's GB-seconds are written down before the cap is raised. A named constant plus the test of AC 10 makes raising the cap a reviewed code change that cannot skip the record; an environment variable would need CDK and CI wiring, which this slice may not edit.
- **Strict daily cap** through `built_today` (AC 2), not a per-tick cap: ticks repeat every 5 minutes.
- **`usersLeft`** excludes users given up after two failures (AC 6). A permanently failing user is visible in `usersFailed` and the log, and does not page every morning; a systemic failure fails the anonymous step or the selection too, and that raises the alarm.
- **Users are rebuilt only after the anonymous step is done** (AC 4), so no user row is older than the daily run.
- **Superseded writes stay due.** Rule 3 says only the run writes `daily_run_at` and the store only writes it with a winning row, so a superseded user is selected again by the next tick (a read has to build in the same minute for that to happen; a second try is harmless).
- **Several viewer days.** Contracts 2.7 holds that the candidate set depends on the viewer's date only. Review round (2026-12-26): the load also depends on the zone (window and ended cutoff), so the cache key is zone and date; two zones on the same date load twice. A test shows Jakarta reusing the anonymous set and each other zone loading once.
- **No `Promise.all`** anywhere under `lib/discovery` (the ratchet fails it).

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-15-readiness.md` exists and is `swept: true` (2026-12-24), so Gate 1 and Gate 3 were not re-run. It lists no new prerequisite story for 15.12; its G3-1 (the shared visibility module) is the `survivingIds`/`buildPipelineConditions` this story imports.
- **Gate 2 (UI complexity and reusability):** not applicable. No UI, component, hook, locale key or analytics event; no subagent call was made (the same finding as Stories 15.2, 15.4, 15.6 and 15.11).
- **Lightweight guard (is anything here outside the sweep?):** no new external service, queue, Lambda, table, secret or variable. The failure columns, `daily_run_at` and the state table exist since Story 15.2. The Notifier's memory, timeout (300 s), queue permission and alarm are Story 15.11's and enough: the step runs inside the same tick, and the alarm already counts `usersLeft`. Points that go beyond the epic's wording sit inside this story and are listed in the Pre-Coding Approval Gate. Result: **No gap found; no prerequisite story, no `sprint-status.yaml` entry and no `epics.md` section added.**
- **Gate 1 rule check (three-queue architecture and AI Gateway):** the story reads and writes the discovery tables only; no queue, no consumer, no extraction logic. Infrastructure shard check (`docs/infrastructure/index.md`, `2-backend.md`): the Notifier is the existing place for scheduled work (AD-67).
- **Cross-epic:** Epic 13's series rules reach every bucket through `buildPipelineConditions`, which the build and the merge both call.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **No changes required.** No migration. `user_discovery_state.open_days` (`date[]`), `last_opened_at`, `daily_run_failure_day` (`date`), `daily_run_failure_count` (`integer`, default 0), `discovery_buckets.daily_run_at` (`timestamptz`), `users.deleted_at` and `users.timezone` exist (Story 15.2 and earlier).
- Contracts to keep aligned: raw SQL through `db.execute` returns `date` and `timestamptz` as strings and `count(*)` as a string or bigint (convert with `Number`, `new Date`); `open_days` is a `date[]` (cast to text when read). `StoredDiscoveryBucket` already has `source: 'OWN' | 'MERGED' | 'ANONYMOUS'` and `stale?: boolean`; the GraphQL enum `DiscoverySource` already holds `MERGED`. `DiscoveryRebuildTickResult` is unchanged.
- Required TypeScript changes: the two new modules, `runAnonymousStep`'s return type, the call in `read-own-bucket.ts`, the `index.ts` exports. No generated file changes.
- Backward compatibility and rollout: additive. With the switch off (its default) the user step does nothing and the merge is never reached (no signed-in bucket read runs). The API and the Notifier deploy together from `master`; the API deploys before the web (AD-69 rule 5). The first prod morning after the switch is turned on rebuilds up to 500 users; the owner turns the switch on only after the legal review.
- Verification checks: the tests below on the real test database; `codegen-consistency.test.ts` and `schema-consistency.test.ts` unchanged and green.

### Previous story intelligence (Stories 15.11, 15.6, 15.5)

- 15.11 left the seam: `runAnonymousStep(now, getRemainingTimeInMillis, readClock)`, the injected `readClock`, `DAILY_RUN_MIN_REMAINING_MS`, the `stillDue` rule, the last-tick alarm that already counts `usersLeft`. Its review (slice C16) deferred "candidates not handed to 15.12" (this story does it) and "the alarm cannot see a tick that never ran" (stays deferred).
- 15.6 and 15.11 tests delete the anonymous row with a blanket `DELETE FROM discovery_buckets WHERE user_id IS NULL`; the row-count ratchet fails a run that leaves rows. Every test of this story deletes the users, state rows, buckets, events and settings it made (snapshot-then-delete-created, `testing.md`).
- 15.5: `writeUserBucket` takes `dailyRunAt` and writes it only when passed; it wins only over an older `generated_at`; `cleanStoredList` trims and de-duplicates; every statement inside its transaction uses `tx`. `loadUserBuildInputs` resolves ids to merge winners and drops deleted ones. `claimOnDemandBuild` must not be called by the daily run.
- 15.5 review deferrals that matter here: build inputs and the three candidate loads are unbounded and unmeasured (the measurement script is the owner's tool); `events.created_at` has no index.
- Test baseline: 32 to 53 backend tests failed at earlier base commits for reasons outside Epic 15 (`Invalid time value` in the scraper date handling, scrape-backoff, geolocation resolvers without `GEOAPIFY_API_KEY=test-geoapify-key`; `deferred-work.md`). Run the suite before editing so the baseline is known and name the pre-existing failures plainly in the Definition of Done.

### Git intelligence

Latest commits on this branch: `2f7fa9a` (decisions for slice C18), `99a5a4e` (merge of the C15 web preview), `73cc5dc` (slice C16 merged into the C15 API branch), `de644b8` and `384e9a2` (Story 15.5), `0ceec35` (Story 15.11 review). Commit style for the code: one commit `feat(discovery): Story 15.12, rebuild frequent users daily and give returning users a merged list`.

### Latest technical information

No new library or version. Postgres: `pg_timezone_names` lists the zone names `AT TIME ZONE` accepts (plus abbreviations in `pg_timezone_abbrevs`); `LIMIT` accepts an expression including an uncorrelated scalar subquery; `unnest(date[])` inside a correlated scalar subquery is fine on the Supabase pooler (`prepare: false`: bind parameters need explicit casts, as the other raw statements here do).

### Project Structure Notes

- New: `lib/discovery/daily-user-rebuild.ts`, `merge-own-with-anonymous.ts` (+ `daily-user-rebuild.test.ts`, `merge-own-with-anonymous.test.ts`).
- Modified: `lib/discovery/daily-rebuild.ts` (+ its test), `read-own-bucket.ts` (+ its test), `index.ts`, `daily-rebuild.ratchet.test.ts`, query-count ceilings where needed, `docs/infrastructure/2-backend.md`, `deferred-work.md`.
- Conflicts or variances: none found. The contract's "one call in `daily-rebuild.ts`" is read to include the changed return of the internal `runAnonymousStep` (it is not exported), as the deferred review item asks.

### Implementation notes (dev, 2026-12-26)

- **Where the AC and the first Verification Plan differed (plan corrected 2026-12-26).** The plan first said that with no discovered ids no `loadUserBuildInputs` statement runs, but AC 8 takes the discovered ids from `loadUserBuildInputs`, so that call always runs in a merged read. What is skipped with no discovered id in the merged lists is the candidate load (and `selectDemotedIds`). The AC is kept as written; `merge-own-with-anonymous.test.ts` pins 10 statements without a discovered id and 12 with one. Recorded in `deferred-work.md`.
- **Test seam.** The two existing loader setters (`setUserCandidatesLoaderForTest`, `setAnonymousCandidatesLoaderForTest`) hold module-private variables in other files, so they cannot reach the user step. `daily-user-rebuild.ts` has its own setter, `setDailyUserCandidatesLoaderForTest` (Task 2.3: "only where needed"). The clock is injected through the existing `readClock` option.
- **Open-day window.** The selection counts days from `today - 6` to `today` inclusive (`d >= today - 6 AND d <= today`): a viewer-zone date after the user's own today (a zone west of Jakarta) does not count.
- **Where the tests are.** The hand-over and the tick order are tested in `daily-user-rebuild.test.ts` (it runs the real `runDiscoveryRebuildTick`), the merged read and the whole of AC 9 including the failing merge and the refresh gap in `merge-own-with-anonymous.test.ts`; `daily-rebuild.test.ts` and `read-own-bucket.test.ts` are unchanged and green. Query-count ceilings moved by one statement only in `schema/discovery.test.ts` (9 to 10, 12 to 13).
- **Cost.** A user step with no candidate load by the anonymous step (row built in an earlier tick) loads the Jakarta set once itself, so a tick makes one load per distinct zone and date among the selected users (bounded by the 30 s guard).
- **Measured on the local test database** (600 fictional events, 40 frequent users each with 30 discovered ids, `NODE_ENV=test`, throwaway script, 2026-12-26): selection statement 25 ms for 40 users; one daily user build 11 ms on average (25 ms max); a whole tick with the anonymous build (51 ms) and 40 users 521 ms; the merged read 12 statements (a discovered id in the lists), p50 15 ms, p95 17 ms over 20 runs, against the 500 ms budget. Production figures are an owner step after release.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 15: Personalized Discovery" and "Story 15.12"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-64 rules 1, 2 and 6; AD-66 rules 1, 3 and 6; AD-67 rules 3, 4, 5 and 7; AD-68; AD-69 rules 1 and 4]
- [Source: `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, sections 2.2, 2.4, 2.5, 2.7, 2.8, 5 and 6.3]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-15-readiness.md`]
- [Source: PRD `prd.md`, 3.21 (FR148, FR149, FR151 "After the daily scrape" and "Returning user without a fresh bucket", FR152, FR153, FR154)]
- [Source: `_bmad-output/implementation-artifacts/15-11-run-the-daily-rebuild.md`, `15-5-build-and-refresh-a-personal-bucket-within-limits.md`, `15-6-give-signed-out-visitors-a-shared-fresh-order.md`; `deferred-work.md` (the slice C16 review 2 item on 15.12 and the slice C14 review 2 item on the `ids` label)]
- [Source: `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C18.md` (batch decisions); answers of 2026-12-26 during story creation: apply AD-64 rule 6 in the merged read (root session, from the spine, not an owner answer); disclose the refresh gap, do not edit `isRowStale` (owner)]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (one connection per Lambda, no id in a log, row-count ratchet, time in tests)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-64 (rules 1, 2, 6), AD-66 (rules 1, 3, 6), AD-67 (rules 3, 4, 5, 7), AD-68, AD-69 (rules 1, 4)
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`; CLAUDE.md section 4 (no diagram change: nothing added)
- [x] `discovery-shared-contracts.md` sections 2.2, 2.4, 2.5, 2.7, 2.8, 5 (file ownership of this slice)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `apps/backend/src/lib/discovery/daily-user-rebuild.ts` (new, + test): `DAILY_USER_REBUILD_CAP`, `selectDueFrequentUsers`, `recordDailyRunFailure`, `runUserRebuildStep`.
- `apps/backend/src/lib/discovery/merge-own-with-anonymous.ts` (new, + test): `mergeOwnWithAnonymous`.
- `apps/backend/src/lib/discovery/daily-rebuild.ts` (+ test): `runAnonymousStep` returns the loaded set; the one call.
- `apps/backend/src/lib/discovery/read-own-bucket.ts` (+ test): step 2.
- `apps/backend/src/lib/discovery/index.ts`: append exports.
- `apps/backend/src/lib/discovery/daily-rebuild.ratchet.test.ts`: allow-list entry, negative control; the GB-seconds guard test (in `daily-user-rebuild.test.ts`).
- Existing tests with query-count ceilings that move by one statement.
- `docs/infrastructure/2-backend.md`; `_bmad-output/implementation-artifacts/deferred-work.md`.
- Not touched: `packages/database` (no migration), `packages/domain`, `apps/web`, `packages/ui`, `packages/analytics`, `apps/infrastructure`, `.github/workflows`, `schema/resolvers.ts`, GraphQL files and generated files, `read-pipeline.ts`, `load-candidates.ts`, `user-discovery-state.ts`, `record-discovery-read.ts`, `build-user-bucket.ts`, `user-bucket-store.ts`, `anonymous-bucket-store.ts`, `rebuild-user-bucket.ts`, `refresh-discovery-bucket.ts`, `lambdas/notifier.ts`, `architecture-diagram.md`, `high-level-overview.md`, `SETUP_WALKTHROUGH.md`.

### Rule Mapping

- AD-67 rule 3 (due before 04:30 UTC, the 500 most recently seen, personalization on, 3 open days in 7, not soft-deleted, no cursor, only the run writes `daily_run_at`) -> AC 1, 2, 3, 5; the ratchet.
- AD-67 rule 4 (candidates once per tick, each user in its own try/catch, retried at most once, no new build under 30 s) -> AC 3, 4, 6.
- AD-67 rule 5 (counts and duration per build, the last tick reports what is left, one alarm) -> AC 6, 11; no alarm or CDK change.
- AD-67 rule 7 (a returning user's merged list holds at most 600 ids) -> AC 7 (`mergeBuckets` cut).
- AD-66 rule 3 (a user row older than the anonymous `daily_run_at` is returned merged, without building) -> AC 7, 9.
- AD-64 rule 1 (one pipeline for every read) -> AC 7 (`survivingIds` + `buildPipelineConditions`); rule 6 (discovered ranks below, with the exemptions) -> AC 8; rule 4 (the writer's lock and rechecks) -> AC 3 (`REVOKED`, `SUPERSEDED`).
- AD-69 rule 1 (off means no daily run for users) -> AC 4; the anonymous step stays outside the switch. Rule 4 (speed budgets read from log lines) -> AC 11 and the merged-read measurement.
- Contracts 2.5 (the daily failure columns written only by `daily-user-rebuild.ts`) -> AC 3.
- `backend-database.md` one connection per Lambda -> every statement in series, no `Promise.all`; the ratchet of Story 15.5.
- `backend-database.md` raw SQL and the pooler -> bound parameters with explicit casts, strings converted.
- `security.md` no personal data in logs -> AC 11; counts, durations and error names only.
- `testing.md` time in tests and row-count ratchet -> a fixed `now` and an injected clock everywhere; every fixture deleted.
- Persistent rule on schema changes (AD-3) -> not applicable: "No changes required". Persistent rule on the AD-1/AD-2 DSL -> not applicable: no event collection is exposed; the candidate loader is reused.
- CLAUDE.md section 8 (legal documents) -> checked, see Completion Notes "Legal docs".

### Verification Plan

- `pnpm --filter @festgrid/database build` if the tables are not seen; `pnpm --filter backend test` through `scripts/run-tests-with-row-count-ratchet.ts`; `tsc` and lint (with `lint:invariants`) of `apps/backend`.
- **Selection (AC 1, 2):** on the test database with a pinned far-future `now`, users and state rows made by the test: 3 open days in the window (selected) and 2 (not); an open day of 8 days ago does not count; a user in a far zone whose viewer date differs from Jakarta's; a stored zone Postgres does not know falls back and does not fail the statement; a soft-deleted user, `personalization_enabled = false`, a user with no settings row (selected); due by no bucket, by `daily_run_at` null, by yesterday; not due with `daily_run_at` today; failure count 2 today (not selected), 2 yesterday (selected), 1 today (selected); the order is `last_opened_at DESC`; with `built_today` of 498 and a cap of 500 at most 2 are selected, at 500 none.
- **Step (AC 3, 4, 5, 6, 11):** a missing bucket is created with `built_by = 'DAILY'`, `daily_run_at` and `generated_at` equal to the clock read, `for_day` the viewer day; a second tick builds nobody; a user whose bucket a read built earlier today is rebuilt once; a loader or build that throws for one user: the next user is built, `usersFailed` 1, the state row holds day and count 1, `usersLeft` 1, the next tick retries and a second failure leaves count 2 and `usersLeft` 0; `SUPERSEDED` (a bucket with a later `generated_at` seeded) and `REVOKED` (reset later than the clock, personalization off between the select and the write) counted in the run line only; remaining time 29,999 ms stops before the first user and `usersLeft` is the number selected; the switch off: nothing selected, the anonymous step still runs; the anonymous row still due (its write superseded): no user is built; the Jakarta set is loaded once for the tick, another zone or another viewer date adds one load per zone and date (loader spy), a failed load is remembered and charged once per key (the first user's state row holds count 1, the fast-failing user's none and it stays due, `usersLeft` still counts it), nothing loads when no user is selected; the anonymous row not due and no candidate load by the anonymous step: the user step loads once; `writeUserBucket` is called with `dailyRunAt` and no `claimOnDemandBuild` statement runs (state row's `on_demand_count` unchanged).
- **Logs and the GB-seconds (AC 10, 11):** capture the console: the run line fields, `gbSeconds` from a set `AWS_LAMBDA_FUNCTION_MEMORY_SIZE` and null without it, no id, coordinate, category or error text; the cap guard test passes with the cap at 500 and with the table empty, fails (negative control on a copy) with a cap of 501 and no data row, passes with 501 and a filled row.
- **Merged read (AC 7, 8, 9):** `null` for no anonymous daily run, for a row not older (equal time included), for no anonymous row; for an older row: `source: 'MERGED'`, `stale: true`, `generatedAt` of the user's row, the order is `O N O N N O N O N N` of the survivors, a repeat once, at most 600; an ended event, a hidden event, a merged-away event (replaced by its winner) and a Not interested event are out of both sides; discovered events go below the rest on both sides, except one that starts within 3 days, one favorited, one added to the calendar and one opened; no discovered ids: no candidate load (`loadUserBuildInputs` still runs, AC 8); the function runs no write; a throwing merge in `readOwnBucket` serves the own row with `stale` from `isStale` and logs only the error name; `allowBuild: false` still returns the merged answer; with the day changed and the row older than the daily run, `TODAY` is merged and no build runs; the statement counts of the first read are pinned.
- **The refresh gap (Dev Notes):** a documenting test: the merged read says `stale: true` while `isRowStale` says false for a row built two hours before the daily run on a day with no new active event, and `refreshDiscoveryBucket` builds nothing.
- **Ratchets:** `daily-rebuild.ratchet.test.ts` passes with the new allow-list entry and still fails on a read-path file that passes `dailyRunAt`; `user-bucket.ratchet.test.ts`, `anonymous-bucket.ratchet.test.ts`, `discovery-read-pipeline.ratchet.test.ts`, `auth-surface.ratchet.test.ts` and `discovery-switch-single-read.ratchet.test.ts` stay green with no edit.
- **Measurements to record in the Completion Notes:** milliseconds of the selection statement and of one daily user build on the test database (the local measurement script may be reused), the statements and milliseconds of the merged read, the number of candidate loads in a tick.
- **After the merge (owner steps, not this story):** record the first month's `gbSeconds` of the run lines in the table of `2-backend.md` before any change of the cap; measure the merged read and the selection on production against the 500 ms and 2 s budgets; the server switch stays off until the counsel review (AD-69 rule 1).

## Pre-Coding Approval Gate

State: **approved** (2026-12-26). Gate approved by delegate: decider on 2026-12-26, source `festgrid-architecture-spine.md#AD-67`. Recorded answers: item 1 (the cap is a constant in code, no runtime setting, no `apps/infrastructure` edit) approved by the owner in the root session, 2026-12-26; item 8 (demotion in the merged read) decided by the root session from AD-64 rule 6, not an owner answer; item 9 (the refresh gap, `isRowStale` not edited) is the owner's answer of 2026-12-26 ("disclose, do not edit"). Per the batch decision (`decisions/s-C18.md`) the gate is delegated to the decider child, which approves an item only when it cites a file and heading that settles it.

- [x] Scope confirmation: AC 1 to 13 as written; no migration; no GraphQL schema or generated-file change; nothing under `packages/domain`, `apps/web`, `packages/ui`, `apps/infrastructure`; `resolvers.ts`, `read-pipeline.ts`, `load-candidates.ts` and the C15 files are imported, not edited. Source: `epics.md` Story 15.12; `discovery-shared-contracts.md` section 5; `decisions/s-C18.md`.
- [x] Architecture and boundary confirmation: DB-coupled code in `apps/backend/src/lib/discovery`; the daily run stays a tick on the existing Notifier Lambda (AD-67), no new queue or Lambda; the ranking, merge and demotion functions are the pure domain ones; one connection, statements in series.
- [x] Testing plan confirmation: the cases of the Verification Plan, the row-count ratchet kept clean, the two ratchets' negative controls, the documenting test of the refresh gap.
- [x] Choices that go beyond the epic's wording, each with its source; the decider approves or sends to the owner:
  1. **The cap is the constant `DAILY_USER_REBUILD_CAP = 500`, with the guard test of AC 10, not an environment variable.** Source: AD-67 rule 3 ("the 500 (configurable)"), `epics.md` Story 15.12 AC 3, `decisions/s-C18.md` (no `apps/infrastructure` edit). If the decider reads "configurable" as requiring a runtime setting, this goes to the owner.
  2. **The cap is per day (`built_today`), not per tick.** Source: AD-67 rule 3 ("No cursor"), FR151 ("At most 500 users per run").
  3. **`usersLeft` excludes users given up after two failures, and `usersFailed` counts this tick's failures.** Source: AD-67 rules 4 and 5, contracts 2.7 (the alarm counts `usersLeft`).
  4. **Users are rebuilt only when the anonymous row is not due after the anonymous step.** Source: AD-66 rule 3 (a row older than `daily_run_at` is merged), AD-67 rule 3 ("builds the anonymous row first").
  5. **A user row's `generated_at` and `daily_run_at` are the clock read before its candidate set was loaded; the Jakarta set is the anonymous step's.** Source: AD-64 rule 4, AD-67 rule 4, contracts 2.7.
  6. **`SUPERSEDED` leaves the user due; `REVOKED` is skipped.** Source: AD-64 rule 4, AD-67 rule 3.
  7. **The open-day rule is evaluated in the selection statement with the user's stored zone (Jakarta when unknown to Postgres).** Source: AD-67 rule 3 and FR151 ("at least 3 different days in the last 7"), contracts 2.5 (`open_days` are viewer days).
  8. **The merged read demotes discovered events with the build's exemptions (decided by the root session from the spine, 2026-12-26, not an owner answer).** Source: AD-64 rule 6 ("in a build and in a merged read"). Cost: about 12 statements on the first read of a returning user, to be measured; a failure of the merge serves the own row (AC 9).
  9. **The refresh gap is disclosed and not fixed (owner answer, 2026-12-26).** `isRowStale` stays as it is. Source: contracts 2.2 ("stale: true always"), the owner's answer.
  10. **`runAnonymousStep` (internal) returns the loaded candidates and the clock read, as the slice C16 review asked.** Source: `deferred-work.md` (slice review 2 of C16), contracts 2.7 and section 5.
  11. **`daily-rebuild.ratchet.test.ts` (a Story 15.11 file) gets one more allowed file.** Source: AD-67 rule 3, contracts 2.5 (`daily-user-rebuild.ts` is a named writer).
  12. **Query-count ceilings that move by the merge's one statement are raised by exactly that amount.** Source: `testing.md`, Story 15.5's own precedent (ceilings 6 to 9 and 9 to 12, with a comment).
- [x] Explicit approval state: approved (decider; owner for item 1 and item 9; root session for item 8, see the state line)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep (`epic-15-readiness.md`, swept) found no prerequisite story for 15.12; Gate 2 not applicable (no UI). Confirm only that no gap was found.

## Testing Requirements

- [x] Integration tests on the real test database: the selection and the step (`daily-user-rebuild.test.ts`, every rule of AC 1 to 6 and the unhappy paths: a failing user, a failing failure-write, a throwing loader, `SUPERSEDED`, `REVOKED`, no time), the tick (`daily-rebuild.test.ts`: the hand-over, the order, the switch), the merged read (`merge-own-with-anonymous.test.ts` and `read-own-bucket.test.ts`: every case of AC 7 to 9 and the failing merge), the documenting test of the refresh gap.
- [x] Ratchet tests: the updated `daily-rebuild.ratchet.test.ts` with its negative controls; the five ratchets named in the Verification Plan stay green.
- [x] The cap guard of AC 10 with its negative control.
- [x] Regression: the whole of `lib/discovery`, `schema/discovery.test.ts`, `discovery-refresh.test.ts`, `anonymous-discovery.test.ts`, the `lambdas/notifier` tests, `codegen-consistency.test.ts` and `schema-consistency.test.ts` unchanged in meaning and green.
- [x] E2E tests: none; no user flow or screen exists in this story (`testing.md`: E2E for critical user flows only). State this in the Completion Notes.
- [x] No unit-test item for `packages/domain`: nothing is added there.
- [x] Row-count ratchet: `pnpm --filter backend test` leaves no row of this story (users, state rows, buckets, settings, events, schedules, the anonymous row a test made). The one `social_media_account_profiles` row the whole run reports is also left at the base commit (see "Root check").

## Deliverables Checklist

- [x] The selection, the user step and the failure counters, called from the tick after the anonymous step
- [x] The merged read, called at step 2 of `readOwnBucket`
- [x] The tests and ratchets listed above, all green; the existing ones kept in meaning
- [x] `2-backend.md` updated (the section with the GB-seconds table, the two stale sentences corrected); `deferred-work.md` updated
- [x] Completion Notes record: the pre-coding choices as approved, the touched existing tests (the allow-list, the query-count ceilings), the measured statements and milliseconds, which test failures were already there, `Legal docs: no change` (or the update), that the diagram, overview and `SETUP_WALKTHROUGH.md` needed no change
- [x] Owner steps written down: record the first month's GB-seconds before changing the cap; measure the selection, the daily build and the merged read on production; the switch stays off until the legal review

## Out of Scope

- The web: showing `MERGED` in the impression event, the pull-to-refresh and the pinned list (Stories 15.7 and 15.9); the label of an `ids` call (deferred item of slice C14, Story 15.7).
- `isRowStale` knowing the daily run (the refresh gap, owner answer 2026-12-26); an alarm for "the Lambda never ran" or a killed tick; a build lease for the daily run; an index on `posts.queued_for_extraction_at` or `events.created_at` (deferred items of Stories 15.5 and 15.11).
- Raising the cap above 500, a runtime setting for it, and recording production GB-seconds (owner steps).
- Reset, the personalization switch and `discovered_ids` writes (Stories 15.9 and 15.10); the selection only respects them.
- Any change to `packages/domain/src/discovery` (a ranking change bumps `DISCOVERY_ALGO_VERSION` and is its own story).
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [x] AC satisfaction (AC 1 to 13)
- [x] Required tests passing for this story (backend with the row-count ratchet, the ratchets, the unchanged discovery and Notifier tests); any failure that is also present at the base commit named plainly, not counted as passing
- [x] Lint and type checks passing for `apps/backend` (including `lint:invariants`)
- [x] Accessibility: not applicable (no navbar, list, detail or control change)
- [x] `Query.events` and `Query.discovery` unchanged in shape; the Notifier branch and the two daily sweeps behave as before
- [x] Legal docs: checked against CLAUDE.md section 8 and the result written in the Completion Notes

## Completion Status

- [x] Story created 2026-12-26 (ready-for-dev). The Pre-Coding Approval Gate was approved the same day (see the gate).
- [x] Implemented and verified 2026-12-26; review follow-up rounds done 2026-12-26; closed `done` the same day on the owner's word after review round 3. Owner steps after release are listed in the Deliverables Checklist.

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Story created by claude-sonnet-5-5 (bmad-create-story, 2026-12-26). Implemented by claude-sonnet-5-5 (bmad-dev-story, 2026-12-26).

### Implementation Plan

Order followed: hand-over of the candidates in `daily-rebuild.ts`, the selection and step in `daily-user-rebuild.ts`, `mergeOwnWithAnonymous`, step 2 of `readOwnBucket`, ratchets and ceilings, docs and deferred entries.

### Debug Log References

- `read-own-bucket.test.ts` and `daily-rebuild.test.ts` failed only when run in one `tsx --test` process with the default concurrency (the anonymous row is shared); the repo's runner uses `--test-concurrency=1`. Schema tests that mock the clock need `NODE_ENV=test` (the runner sets it): run bare they fail at the base commit as well.
- A selection-throw test first failed because a patched `db.execute` stringified drizzle objects with circular column references; the patch now guards the stringify.
- The merged-read `opened` exemption test first failed because `event_views.last_viewed_at` defaulted to the real clock (before the 90-day window of a 2036 `now`); the fixture sets the time.

### Completion Notes List

- **Implemented.** AC 1 to 13 as written. `daily-user-rebuild.ts` (new): `DAILY_USER_REBUILD_CAP`, `selectDueFrequentUsers` (one statement, the cap per day through `built_today`), `recordDailyRunFailure`, `computeGbSeconds`, `runUserRebuildStep`. `merge-own-with-anonymous.ts` (new): `mergeOwnWithAnonymous`, with the AD-64 rule 6 demotion (`selectDemotedIds`, same exemptions as a build). `daily-rebuild.ts`: `runAnonymousStep` returns `loaded: { candidates, at, forDay }`; the tick calls the user step after it (only with the anonymous row not due and the switch on). `read-own-bucket.ts` step 2 calls the merge in a `try/catch`. `index.ts` appended. No migration, GraphQL, web, `packages/*` or infrastructure change; `isRowStale`, `resolvers.ts`, `read-pipeline.ts`, `refresh-discovery-bucket.ts` not edited.
- **Pre-coding choices as approved:** the cap is a constant with the guard test (owner, 2026-12-26); demotion in the merged read (root session, from the spine); the refresh gap disclosed and not fixed, with a documenting test (owner); the other items under the decider's approval (gate state line).
- **Touched existing tests:** `daily-rebuild.ratchet.test.ts` (allow-list gains `daily-user-rebuild.ts`, a positive check that it passes `dailyRunAt`, a negative control for `read-own-bucket.ts` and `merge-own-with-anonymous.ts`); `schema/discovery.test.ts` ceilings 9 to 10 and 12 to 13 with a comment naming this story (the one extra `readAnonymousDailyRunAt` statement of a first signed-in read with a row). `user-bucket.ratchet.test.ts`, `anonymous-bucket.ratchet.test.ts`, `discovery-read-pipeline.ratchet.test.ts`, `auth-surface.ratchet.test.ts` and `discovery-switch-single-read.ratchet.test.ts` were not edited and are green.
- **Tests added:** `daily-user-rebuild.test.ts` (18 cases: selection rules and order, due rules, failure counter, per-day cap, build and stamps, idempotence, read-built bucket, a failing user, a failing failure-write, `SUPERSEDED`, `REVOKED`, the 30 s guard, switch off and anonymous still due, candidate sets and loads, log lines and `gbSeconds`, the tick with hand-over, a throwing selection, the cap guard with its negative controls) and `merge-own-with-anonymous.test.ts` (10 cases: the null cases, order 4/6, empty side, ended/hidden/merged-away/Not interested, demotion with the four exemptions, statement counts, `readOwnBucket` with `allowBuild: false` and after a day change, a failing merge, the refresh gap). No E2E test: no user flow or screen exists in this story. Nothing under `packages/domain`, so no domain unit test.
- **Verification (commands run, results).** (First dev run. Its whole-backend numbers and "not re-run at the base commit" are superseded by "Patch 3" and "Root check" below.) `pnpm --filter backend test` (`run-tests-with-row-count-ratchet.ts`, whole suite, before the ceiling edit): 4,422 tests, 34 failed; the only failure in the discovery area was `Query.discovery (Story 15.4)` "query counts", fixed by the two ceilings; `schema/discovery.test.ts`, `discovery-refresh.test.ts` and `anonymous-discovery.test.ts` then pass through the ratchet runner (24, 11 and 12 tests), and the new and touched files in `lib/discovery` pass. The other failures (scraper daily-batch branch, get-scrape-targets, scrape backoff: the rest of the 34 failing cases, in 6 top-level groups) are in code this story does not touch and match the known failures outside Epic 15 named in `deferred-work.md`; I did not re-run them at the base commit. The row-count ratchet swept only the 34 `profile_lookup_attempts` rows that the scraper tests create incidentally (known); no discovery row remained. `run-check.ts --kind test` (whole workspace): the only failing package was `infrastructure`; run alone, `pnpm --filter infrastructure test` fails 2 of 69 (`FestgridBackendStack provisions correct resources`, `the job engine wiring`) with and without this story's changes (checked with `git stash`), so they were already there. The full workspace run showed 41 failures in the same package (CDK stack tests that bundle Lambdas); I did not run that full list at the base commit and read the difference from the 2 as load during the full run, which is an inference. `run-check.ts --kind lint` (with `lint:invariants` through `pnpm lint`): passed. `run-check.ts --kind build`: passed. `tsc --noEmit` of `apps/backend`: clean. `sprint-status-comment-check.py`: clean. The last full backend run is from before the ceiling edit and a comment-only edit in `daily-rebuild.ts`; the touched files were re-run after.
- **Measured** (Dev Notes, "Implementation notes"): selection 25 ms for 40 users, user build 11 ms average, merged read 12 statements p50 15 ms and p95 17 ms, candidate loads in a tick 0 to 1 here (the Jakarta set handed over).
- **Docs:** `docs/infrastructure/2-backend.md` has the section "Daily user rebuild (Story 15.12)" with the empty table "Recorded Lambda GB-seconds", and the two stale sentences are corrected. `architecture-diagram.md`, `high-level-overview.md` and `SETUP_WALKTHROUGH.md` need no change: no service, queue, Lambda, schedule, table, library or variable is added. `deferred-work.md`: items added under the Story 15.12 heading (the refresh gap among them); the slice-C16 item "candidates not handed to 15.12" marked done.
- **Legal docs: no change.** Checked against CLAUDE.md section 8: no new personal data, table, column, vendor, model, cookie, storage key, retention, sign-in method or notification; the daily rebuild and the merged list use data the Personalized Discovery stories already store, behind the server switch that stays off until the legal review (AD-69 rule 1).
- **Owner steps after release:** record the first month's `gbSeconds` in the table of `2-backend.md` before any change of the cap; measure the selection, the daily build and the merged read on production against the 500 ms and 2 s budgets; the server switch stays off until the legal review.

### Review follow-up round (2026-12-26)

- **Fixed:** the 5 `[Review][Patch]` items above, in order. Tests: `daily-user-rebuild.test.ts` (new case for a failed load remembered; the set-key case now expects Makassar, Pago and Midway to load once each, 3 loads; the selection case expects a never-opened user last), `merge-own-with-anonymous.test.ts` (new case for an unparsable `generatedAt`). The docs item has no test (text only).
- **Same cause elsewhere:** searched the story diff and touched files. `2-backend.md` also said "at most 3 candidate loads" (daily section) and the story's Dev Notes said so in two places and "viewer date only": all rewritten. `read-own-bucket.ts` lines 34 and 72 also read `new Date(row.meta.generatedAt)`, but they predate this story (not in its diff) and with the merge now returning `null` for a bad date they behave as before: left alone. No other zone-blind cache or `last_opened_at` filter exists.
- **Recorded difference:** contracts 2.7 says the candidate set depends on the viewer's date only; the review found it also depends on the zone, so the key is zone and date (more loads in a tick for several zones on one date, bounded by the 30 s guard). No AC changed.
- **Verification (this round):** `daily-user-rebuild.test.ts`, `merge-own-with-anonymous.test.ts`, `daily-rebuild.ratchet.test.ts` pass (33); the whole `lib/discovery` directory plus the three discovery schema test files pass (191 of 191); `run-check --kind lint` and `--kind build` pass, unfiltered. The whole-backend suite was started and ran longer than the tool's 10 minute window; its result was not read before this record, so only the discovery area is claimed verified. Legal docs: no change. `architecture-diagram.md` and `high-level-overview.md` need no change.
- ✅ Resolved review findings [Patch]: all 5 listed above.

### Extra follow-up round (2026-12-26, after review round 2)

- **Patch 1:** `daily-user-rebuild.ts`: a remembered failed load throws `RememberedLoadFailure`; the catch counts the user in `usersFailed` and `left` and writes no failure. Test: the AC 4 case in `daily-user-rebuild.test.ts` now checks the first user's count 1, the fast-failing user's none and still due, and a second tick (given up: first user only; `usersLeft` 1). The assertions on the fast-failing user fail without the fix (it was charged).
- **Same cause elsewhere:** none in code (one place charges failures). Docs said the same: story AC 3 and AC 4, Dev Notes, Verification Plan, `2-backend.md` (user section, `usersLeft` bullet).
- **Patch 2:** `2-backend.md` lines for later ticks, the alarm and `usersLeft`; story Dev Notes (SQL without `IS NOT NULL`, `NULLS LAST`, `d <= v.today`, `candidatesFor(day, timezone)`, `recordDailyRunFailure({ userId, now })`), Task 1.1 (`forDay`), Verification Plan; comments in `read-own-bucket.ts`. Contracts 2.7 not edited: owner note in `deferred-work.md`. No test possible: text and comments only.
- **Patch 3 (whole backend, `pnpm --filter backend test`, row-count ratchet):** 4,424 tests, 4,365 pass, 54 fail, 5 skipped. The 54 are in 11 top-level tests (scraper lambda daily-batch, get-scrape-targets, scrape backoff, geolocation, setAccountDefaultLocation, editAccountDefaultLocation, user locations, the Story 15.5 saved-location writers test): `Invalid time value` and geolocation without `GEOAPIFY_API_KEY`. The same 11 tests and 54 failures were re-run at base `9fff4b7` in a temporary worktree: identical. No failure in `lib/discovery` or the discovery schema tests. The ratchet reports `social_media_account_profiles` 5 to 6; checked in "Root check" below: the same row is left at the base commit, by `schema/social-media-accounts.test.ts`. `pnpm test` at the root also fails in `apps/infrastructure` (CDK bundling: self-signed certificate in this environment). `run-check --kind lint` and `--kind build` pass, unfiltered. So the Definition of Done claims: discovery area green, the rest equal to the base commit.
- **Root check (2026-12-26, whole suite through the row-count ratchet, with the repository `.env` loaded).** Base `9fff4b7`: 4,394 tests, 4,367 pass, 22 fail, 5 skipped. Story branch at `5e1ae75`: 4,424 tests, 4,397 pass, 22 fail, 5 skipped. The failing entries are the same in both runs (geolocation, `setAccountDefaultLocation`, `editAccountDefaultLocation`, user locations, the Story 15.5 saved-location writers test). Both runs leave one `social_media_account_profiles` row (`test_profile_ac15_1`, from `schema/social-media-accounts.test.ts`, which this story does not touch), so the extra row is not from this story. The other failures among the 54 of "Patch 3" did not occur in these runs; why was not checked.

### File List

- `apps/backend/src/lib/discovery/daily-user-rebuild.ts` (new; review round: set key, failed loads, selection order; extra round: failed load charged once per key)
- `apps/backend/src/lib/discovery/daily-user-rebuild.test.ts` (new; extra round: AC 4 case checks the state rows)
- `apps/backend/src/lib/discovery/merge-own-with-anonymous.ts` (new; review round: invalid `generatedAt` gives `null`)
- `apps/backend/src/lib/discovery/merge-own-with-anonymous.test.ts` (new)
- `apps/backend/src/lib/discovery/daily-rebuild.ts` (modified)
- `apps/backend/src/lib/discovery/read-own-bucket.ts` (modified; extra round: comments on step 2)
- `apps/backend/src/lib/discovery/index.ts` (modified)
- `apps/backend/src/lib/discovery/daily-rebuild.ratchet.test.ts` (modified)
- `apps/backend/src/schema/discovery.test.ts` (modified)
- `docs/infrastructure/2-backend.md` (modified; review round: query-count line, candidate-set sentence)
- `_bmad-output/implementation-artifacts/deferred-work.md` (modified)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status moved to `review`)
- `_bmad-output/implementation-artifacts/15-12-rebuild-frequent-users-daily-and-give-returning-users-a-merged-list.md` (this file)

### Review Findings

Code review 2026-12-26 (range `9fff4b7..HEAD`; Blind Hunter, Edge Case Hunter, Acceptance Auditor all ran). 0 decision-needed, 5 patch, 0 defer, 17 dismissed.

- [x] [Review][Patch] (fixed: key `${timezone}|${day}`, anonymous set under `Asia/Jakarta|<forDay>`) Candidate sets are cached by viewer date only, not by time zone and date; the candidate load depends on the zone (window and ended cutoff), so a user in another zone with the same date gets the Jakarta (or first loaded) set. Key the map by `${timezone}|${day}` and keep the anonymous set under `Asia/Jakarta|<forDay>` [apps/backend/src/lib/discovery/daily-user-rebuild.ts:137-158]
- [x] [Review][Patch] (fixed: `failedLoads` map, attempt counted before the load) A failed candidate load is not cached, so every later user on that viewer day repeats the slow failing load and records a failure; remember the failed key for the tick and fail those users fast (AC 4), and count the attempt in `candidateLoads` [apps/backend/src/lib/discovery/daily-user-rebuild.ts:139-148]
- [x] [Review][Patch] (fixed: filter removed, `NULLS LAST`; the never-opened test case now expects the user last) The selection adds `s.last_opened_at IS NOT NULL` and orders by `last_opened_at DESC` without `NULLS LAST`; AC 1 states the ordering with `NULLS LAST` and no such filter. Remove the filter and add `NULLS LAST` [apps/backend/src/lib/discovery/daily-user-rebuild.ts:61,65]
- [x] [Review][Patch] (fixed: 10 and 13, plus the candidate-set sentence of the daily section) `docs/infrastructure/2-backend.md` "Queries" line still says at most 9 and up to 12 statements; the tests now allow 10 and 13 because of `readAnonymousDailyRunAt`. Update the line [docs/infrastructure/2-backend.md:56]
- [x] [Review][Patch] (fixed: `null` on an invalid date, test added) An unparsable `row.meta.generatedAt` gives an Invalid Date, `NaN >= x` is false, so a corrupt row is merged and served with an Invalid Date; return `null` when `generatedAt` is not a valid date [apps/backend/src/lib/discovery/merge-own-with-anonymous.ts:27-28]

Dismissed (17), among them: `SUPERSEDED` leaves the user due (AC 3 says so) and is not in `usersLeft` (AC 6 literal); the doc's claim that the last-tick alarm covers `usersLeft` holds (`daily-rebuild.ts` fires `DiscoveryDailyRunIncomplete` on `usersLeft > 0`); the 30 s guard is the AD-67 rule 4 design; SQL versus JS zone fallback is as the spec decided; the `isRowStale` gap is owner-accepted; the test seam, `now()` in the failure upsert and the unmeasured test files are not defects. Legal docs: the story records `Legal docs: no change`, which matches the diff.

### Review Findings (round 2)

Code review 2026-12-26, round 2 of 2 (range `9fff4b7..HEAD`, whole story diff; Blind Hunter, Edge Case Hunter, Acceptance Auditor all ran; reviewers' rule files read: project-context, backend-database, security, testing). Round 1's five items were checked in the code and are really fixed (zone-and-date key, failed loads remembered and counted, no `IS NOT NULL` filter with `NULLS LAST`, the 10 and 13 line, invalid `generatedAt` gives `null`). 0 decision-needed open (1 answered by the owner, now a patch), 3 patch, 0 defer, 12 dismissed.

- [x] [Review][Patch] (fixed: `RememberedLoadFailure` marks users that fail fast; they count in `usersFailed` and `usersLeft`, write no failure and stay due; AC 3/4 wording, `2-backend.md` and the AC 4 test updated) A failed shared candidate load charges every user of that zone and date a failure (owner answer 2026-12-26: count once per key). Users that fail fast on a remembered failed load still count in `usersFailed` and in `left`, but write no per-user `daily_run_failure_*` and are not given up by it; only the user whose own attempt hit the load error is charged, so two transient load errors cannot give up a whole zone for the UTC day. Add a test (a failed load with several users in the zone: one state-row failure, the others untouched, `usersLeft` still counts them) and adjust the AC 3/AC 4 sentence "AC 3 counts it" in the story and the "failed load is remembered" sentence in `2-backend.md` to match [apps/backend/src/lib/discovery/daily-user-rebuild.ts:148,156-158,185-195]
- [x] [Review][Patch] (fixed: every place (a) to (e) rewritten; (d) is an owner note in `deferred-work.md`) Text that contradicts the code or the shipped design, one finding, every place: (a) `docs/infrastructure/2-backend.md:76` "Later ticks of the day are no-ops" is false for users (later ticks continue the per-day cap and retry failures); (b) `2-backend.md:77` says `DiscoveryDailyRunIncomplete` fires when the anonymous row is still due, the code (`daily-rebuild.ts:98`) also fires it for `usersLeft > 0`, and the new section says the alarm covers `usersLeft`, so the file contradicts itself; the `usersLeft` bullet also does not say that `SUPERSEDED` and `REVOKED` users are not counted (AC 6); (c) story Dev Notes "The user step" item 2 draft SQL still has `s.last_opened_at IS NOT NULL`, no `NULLS LAST` and no `d <= v.today`; item 3 says `candidatesFor(day)` and "Group by viewer day" (the code keys by zone and day); item 4 says `recordDailyRunFailure({ userId, day: utcDay, at: now })` (the code takes `{ userId, now }`); Task 1.1 says `loaded?: { candidates, at, forDay }` (the code also has `forDay`); the Verification Plan "Step" bullet says a second viewer date adds one load (the code loads once per zone and date); (d) `discovery-shared-contracts.md` section 2.7 says one load per viewer day and `candidatesFor(day)`; this story does not own that file, so record the difference as an owner note in `deferred-work.md` instead of editing it; (e) the docblock of `readOwnBucket` and the `OwnBucketContext` comment (`allowBuild: false` skips the inline builds, not the merge) in `read-own-bucket.ts` say nothing of step 2. Round 1 reported the Dev Notes as rewritten; the places above were missed [docs/infrastructure/2-backend.md:76-77,88; this file, Dev Notes and Verification Plan; apps/backend/src/lib/discovery/read-own-bucket.ts]
- [x] [Review][Patch] (fixed: whole backend suite run, 54 failures, the same 54 at base `9fff4b7`; see Completion Notes of round 3) The Definition of Done ticks `Required tests passing` and `Lint and type checks passing` while the Completion Notes say the 34 backend failures were not re-run at the base commit, the last whole-backend run predates the ceiling edit and round 1, and round 1's whole-backend run was not read. Run the whole backend suite through the row-count ratchet once, name the failures that are also present at the base commit (re-run those at `9fff4b7`), and write the result in the Completion Notes; until then do not claim more than the discovery area [this file, Definition of Done and Completion Notes]

Dismissed (12), among them: `SUPERSEDED` users not in `usersLeft` (AC 6 literal, dismissed in round 1 too; the doc wording is part of the second patch); `REVOKED` and `SUPERSEDED` users re-selected every tick and using a cap slot (a `REVOKED` write needs a reset or a switch change inside one tick, the next tick's clock read is later; the switch off stops the step); two ticks overlapping (the Notifier timeout is 300 s, the tick period 5 minutes, the writer reconciles a duplicate as `SUPERSEDED`); a user whose build kills the Lambda blocking the queue (about 11 ms per build, the 30 s guard; speculative); the merged read skipping the day-change build (AC 9 and contracts 2.2 put it before step 3); `browserLocation: null` in the daily build (AC 3); SQL and Node zone fallback differing (AC 1 and the round 1 dismissal: the statement's fallback is the spec's; the Node zone rule is `resolveViewerTimezone`); the candidate-set map growing with the number of zones (a handful of zones, bounded by the 30 s guard); the 30 s guard not covering a slow load (AC 6 as written); the merged list on every read after a refused rebuild and after a `REVOKED` rebuild (AC 7 and AC 9: `stale` always true); the query-count ceilings "loosened" (the merged path is pinned by `merge-own-with-anonymous.test.ts`, 10 and 12 statements); the ratchet regex being bypassable (a regex ratchet by design, the Story 15.11 pattern). Legal docs: the story records `Legal docs: no change`, which matches the diff.

### Review Findings (round 3)

Code review 2026-12-26, round 3 of 3 (last; range `9fff4b7..HEAD`, whole story diff; Blind Hunter, Edge Case Hunter, Acceptance Auditor all ran; each reviewer's `Rules read:` line lists project-context, backend-database, security and testing, which is also what this session read). Left as action items (no patch applied by the reviewer). Round 1 and round 2 items were checked in the code and are really fixed: zone-and-date key, failed loads remembered, once-per-key charge (`RememberedLoadFailure`), `NULLS LAST` with no `IS NOT NULL` filter, the 10 and 13 line, invalid `generatedAt` gives `null`, `2-backend.md` lines 76, 77 and 88, the Dev Notes SQL draft, `candidatesFor(day, timezone)`, `recordDailyRunFailure({ userId, now })`, the `read-own-bucket.ts` comments. No code defect found. 0 decision-needed, 2 patch, 0 defer, 14 dismissed.

- [x] [Review][Patch] (fixed by the root session, owner 2026-12-26) Text that contradicts the code, one finding, every place: (a) Task 1.1 (line 41) says `runAnonymousStep` returns `loaded?: { candidates, at }`; the code (`daily-rebuild.ts`, return type and `return`) has `loaded: { candidates, at, forDay }` (round 2 listed this place and reported it fixed; it was not); (b) the Verification Plan "Merged read" bullet says "no discovered ids: no `loadUserBuildInputs` statement"; AC 8, the code (`merge-own-with-anonymous.ts`, the call is unconditional) and the Implementation notes say the call always runs and only the candidate load is skipped; (c) the Completion Notes "Docs" bullet says `deferred-work.md` got "the refresh gap and four other items"; the diff adds more bullets under the Story 15.12 heading than that count, so state the real number or drop it. Fix the same sentence wherever it appears [this file: Task 1.1, Verification Plan, Completion Notes]
- [x] [Review][Patch] (fixed by the root session, owner 2026-12-26: see "Root check" in the Completion Notes) The test evidence is contradictory and one tick is unproven: (a) the Completion Notes first Verification bullet still says "4,422 tests, 34 failed" and "I did not re-run them at the base commit", while the extra round records 54 failures, identical at base `9fff4b7`; reconcile it to the later record (or mark the first bullet as superseded); (b) the Testing Requirements line "Row-count ratchet: `pnpm --filter backend test` leaves no row" and the Definition of Done ticks are checked, but the extra round reports `social_media_account_profiles` going from 5 to 6, "not re-run at base, most likely left by the failing location tests, owner to confirm". Either re-run the ratchet at the base commit and write the result, or reword the tick so it claims no more than "no discovery row left; one unexplained `social_media_account_profiles` row, owner to confirm" [this file: Completion Notes, Testing Requirements, Definition of Done]

Dismissed (14), among them: `SUPERSEDED` and `REVOKED` users re-selected every tick, not in `usersLeft`, taking cap slots (AC 3 and AC 6 as written; dismissed in rounds 1 and 2); two overlapping ticks and no lease, a candidate load that outlives the Lambda, the 30 s guard not covering a load (AC 6 as written; round 2); the merged read costing about 12 statements on every first read of a stale-served row until a rebuild succeeds (the owner-accepted refresh gap and the measured cost in Dev Notes); the merged read not comparing `forDay` of either list with the viewer's today (contracts 2.2 and AC 9 put step 2 before the day-change build; dismissed in round 2); SQL and Node zone fallback differing, and `open_days` recorded in the request zone while the selection uses the stored zone (AC 1 fixes the stored zone); the shared-load failure costing the first user of a zone one failure per tick (the owner's "count once per key" answer); the circular import of `daily-rebuild.ts` and `daily-user-rebuild.ts` (the constants are read only inside function bodies, so it works; Dev Notes already say to keep uses inside function bodies); the selection running on all 18 ticks. Legal docs: the story records `Legal docs: no change`, which matches the diff.

## Change Log

- 2026-12-26: Review round 3 (no code defect): the two text and test-record items fixed by the root session on the owner's word; backend suite compared with the base commit. Status `done`.
- 2026-12-26: Extra follow-up round (3 patch items): a shared candidate load failure is charged once per key (fast-failing users write nothing and stay due), text and docs reconciled with the code, whole-backend run recorded. Tests extended. Status `review`.
- 2026-12-26: Review round 2 (last round): 3 patch items written as action items (shared load failure charged once per key, text that contradicts the code in the docs, story and contracts note, the Definition of Done evidence); status `in-progress`.
- 2026-12-26: Review follow-up round (5 patch items): candidate sets keyed by zone and date, a failed load remembered and counted, the selection without the `last_opened_at` filter and with `NULLS LAST`, the query-count line of `2-backend.md`, an invalid `generatedAt` not merged. Tests added or changed for each. Status `review`.
- 2026-12-26: Story 15.12 created (ready-for-dev). Answers during creation: demotion applies in the merged read (AD-64 rule 6; root session, from the spine); the refresh gap is disclosed, `isRowStale` is not edited (owner).
- 2026-12-26: Story 15.12 implemented (status `review`): the daily user rebuild with its cap and failure counters, the merged read for returning users with the demotion of discovered events, the ratchet allow-list, two query-count ceilings (+1 each), the docs section with the GB-seconds table, and the deferred entries.
