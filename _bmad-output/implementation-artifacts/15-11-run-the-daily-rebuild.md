# Story 15.11: Run the daily rebuild

## Story Details

- Epic: 15 (Personalized Discovery)
- Story ID: 15.11
- Story key: `15-11-run-the-daily-rebuild`
- Status: done
- Process tier: Full
- Slice: C16 (wave 2, lane B, second story; Story 15.6 came first in the same slice); backend and infrastructure only, no migration, no GraphQL change
- Depends on: 15.6 (done: `buildAnonymousLists`, `writeAnonymousBucket`, `readAnonymousRow`, `loadDiscoveryCandidatesByList`, the anonymous row and its `daily_run_at` column). Slice C15 (Stories 15.3, 15.5) may merge to `master` before or after this slice (owner 2026-12-25: whichever is ready first); this branch then merges `origin/master` at the root's safe points (decisions file, "For every story in this batch")
- Used later by: 15.12 (adds one call after the anonymous step of the tick; changes neither the alarm nor CDK)

## Story

As a user,
I want new events in my list each morning,
so that it is current without waiting.

## Acceptance Criteria

Source: `epics.md`, "Story 15.11" (two criteria; AC 1 to 3 and 5 to 9 spell out what AD-67 rules 1 to 5 and `discovery-shared-contracts.md` sections 2.4 and 2.7 require of the first, AC 10 to 12 the second). Every number is an untested start value (Epic 15 header).

1. **The scraper moves to a fixed cron.** `ScraperScheduleRule-<stage>` in `apps/infrastructure/lib/festgrid-backend-stack.ts` changes from `rate(1 day)` to `cron(15 3 * * ? *)` (03:15 UTC) in **every** stage (AD-67 rule 1). Target, payload (the stock scheduled-event envelope) and everything the Scraper handler does with it stay as they are; `getScheduledCycleTime` still reads the fire time. The Notifier's own `rate(1 day)` rule (`NotifierScheduleRule-<stage>`, the two daily sweeps) is **not** changed. The comment of `scheduled-cycle-time.ts` that names `rate(1 day)` is updated.
2. **Two prod-only rules tick the Notifier from 04:30 to 05:55 UTC.** In `stageName === 'prod'` only, two `events.Rule`s with `cron(30/5 4 * * ? *)` (04:30, 04:35 ... 04:55) and `cron(0/5 5 * * ? *)` (05:00, 05:05 ... 05:55) target the Notifier Lambda with the input `{ "jobType": "discovery-rebuild" }` and nothing else, with **no automatic retry** (`retryAttempts: 0` on the target; see AC 6 for the Lambda side). Dev and staging have neither rule (a prod rule count of 9, dev and staging unchanged at 4).
3. **The Notifier branch returns before the sweeps.** In `apps/backend/src/lambdas/notifier.ts`, an event whose `jobType` is `discovery-rebuild` runs `runDiscoveryRebuildTick` and returns: `sendQuotaWarningEmails` and `sendScraperProviderDownAlerts` are **not** called (AD-67 rule 5). An event with no `jobType` (the daily rule, a manual invoke) keeps today's behaviour exactly, including its error handling. The branch is **before** the sweeps in source order and its entry is the **first** key of `deps` (shared contracts 2.7: Story 15.3 adds its own entry last).
4. **The tick waits for the day's scrape until 05:30 UTC (AD-67 rule 2).** Before 05:30 UTC a tick does nothing, returns `state: 'WAITING'`, and logs which condition held it, while **any** of these is true: (a) no `scraper_batch_runs` row has started since 00:00 UTC today, or the **latest** such row has `completed_at` null; (b) a `scraper_actor_runs` row with status `PENDING` started at or after that latest batch row's `started_at`; (c) a post with `queued_for_extraction_at` in the last 24 hours has `is_extracted = false`; (d) the `DataIngestionQueue` holds any message (`getQueueDepth` of `lib/aws/poll-and-drain-queue.ts`: visible, delayed and in flight; a failed or unreadable depth counts as "not empty", the gate fails closed here). From 05:30 UTC on the tick does not wait: it goes to AC 5 whatever the four conditions say.
5. **The anonymous row is built first, when due (AD-67 rule 3).** "Due" means the anonymous row's `daily_run_at` is null, the row is missing, or `daily_run_at` is before 04:30 UTC of today. Only the tick writes `daily_run_at`: a build by a read never satisfies it (the ratchet of Story 15.6 stays green). A due tick loads candidates **once** (`loadDiscoveryCandidatesByList({ userId: null, now, timezone: 'Asia/Jakarta' })`, three statements in series), calls `buildAnonymousLists({ now, candidates })` and `writeAnonymousBucket({ lists, forDay, generatedAt, builtBy: 'DAILY', dailyRunAt })` with `forDay` the Jakarta day of `now` and `generatedAt` and `dailyRunAt` the clock read just before the candidates were loaded. A missing row is inserted by that write. **This runs with the server switch off** (`DISCOVERY_PERSONALIZATION_ENABLED` is not read for the anonymous step: AD-69 rule 1, FR154). When the row is not due the tick builds nothing, returns `RAN` with `anonymousBuilt: false`, and the day's later ticks are no-ops (idempotent).
6. **A bad tick is harmless and retried by the next one.** (a) The tick starts the anonymous build only with at least 30 seconds of `getRemainingTimeInMillis()` left; otherwise it builds nothing and the next tick tries again. (b) The whole branch is wrapped: an error (loader, build, write, queue depth, gate query) is logged by **name only** as `discovery_rebuild_tick_failed`, never rethrown, so no Lambda-level retry can run the tick twice; the row stays due and the next 5-minute tick retries (AD-67 rule 4 spirit, "never a silent failure": AC 8 raises the alarm). (c) When the write reports that a newer row won (`false`), the row is **not** counted as built, `daily_run_at` is not set, and the next tick builds again.
7. **Logs hold counts and durations only.** One `discovery_rebuild_tick` JSON line per tick: `state`, `waitingFor` (the names of the held conditions: `batch`, `actorRuns`, `extraction`, `ingestionQueue`, empty when not waiting), `anonymousBuilt`, `usersBuilt`, `usersFailed`, `usersLeft`, `durationMs`, `lastTick`. A build also logs `discovery_anonymous_build` with `builtBy: 'DAILY'`, candidate counts per list, list sizes, `written` and `durationMs` (the same fields as the read build of Story 15.6, so the 2 s budget of AD-69 rule 4 is compared on one line name). No event id, user id, coordinate or error text appears in any line.
8. **One alarm (AD-67 rule 5).** The **last tick** is the tick whose clock is at or after 05:55 UTC (`lastTick`). When it ends with the anonymous row still due (it was not built, or the write was superseded) or `usersLeft` above 0, it emits the metric `DiscoveryDailyRunIncomplete` (`emitOpsMetric`, new member of `OpsMetric`, one count). In prod, one `cloudwatch.Alarm` `festgrid-prod-discovery-daily-run-incomplete` watches that metric (sum over 1 hour, threshold 1, `NOT_BREACHING` for missing data) and publishes to the existing ops SNS topic. In this story `usersLeft` is always 0 (Story 15.12 fills it); the alarm and the stack need no change then (shared contracts 2.7).
9. **The Notifier Lambda is resized and wired to the queue.** In `festgrid-backend-stack.ts` the Notifier gets `memorySize: 1024` (its 300 s timeout stays), the environment variable `DATA_INGESTION_QUEUE_URL`, and **only** `sqs:GetQueueAttributes` on `DataIngestionQueue` (no receive, delete or send). The generic queue-grant walker of the stack test passes for it. `DISCOVERY_PERSONALIZATION_ENABLED` is already on the Notifier (Story 15.2) and stays as it is.
10. **Stack tests are updated, not weakened.** `festgrid-backend-stack.test.ts`: the dev count stays 4 rules, the prod count of the poll-and-drain test goes from 7 to 9 (comment lists both new rules); the daily-rule assertions keep their meaning (one `rate(1 day)` rule targets the Notifier; one `cron(15 3 * * ? *)` rule targets the Scraper); the two cron strings, the exact payload and `retryAttempts: 0` are pinned for prod; their absence is pinned for dev and staging; the Notifier's memory, environment variable and grant are pinned; the regression guard "no other Lambda has a `MemorySize` override" gets the Notifier as a named, deliberate exception; the alarm's name, metric name and threshold are pinned; `invariant-sweep.test.ts` stays green for dev and prod.
11. **Docs match the code.** `docs/infrastructure/architecture-diagram.md` (the Notifier node, its edge from EventBridge, its new read of `DataIngestionQueue`, the cron of the Scraper, the new alarm, the tech-stack table row for EventBridge) and `docs/infrastructure/high-level-overview.md` are updated in the same change (CLAUDE.md section 4; the epic's "for every story"); `docs/infrastructure/2-backend.md` gets one own section, "Daily rebuild (Story 15.11)" (shared contracts section 5), and every line the change makes stale is corrected.
12. **The tick module is reusable by Story 15.12 and stays inside its boundary.** `daily-rebuild.ts` exports `runDiscoveryRebuildTick(args: { now: Date; getRemainingTimeInMillis: () => number })` with exactly the result shape of shared contracts 2.7 (`state: 'WAITING' | 'RAN'; anonymousBuilt; usersBuilt; usersFailed; usersLeft`; the three user counts are 0 here). `readAnonymousDailyRunAt(): Promise<Date | null>` is added to `anonymous-bucket-store.ts` (null: no row, or never built by the daily run) and exported from `index.ts`. Nothing in this story builds, reads or writes a user bucket, `user_discovery_state` or any per-user table, and nothing is added under `packages/domain`.
13. **No schema change.** No migration, no GraphQL schema or generated-file change, no web code, no locale key, no analytics event, no new Lambda, queue, table, secret or repository variable.

## Tasks / Subtasks

- [x] Task 1: The store gets the daily-run read (AC: #5, #12)
  - [x] 1.1 Read `anonymous-bucket-store.ts` completely, then add `readAnonymousDailyRunAt()` (one `SELECT` of `daily_run_at` of the row with `user_id IS NULL`, read through the same `to_char` ISO pattern as `GENERATED_AT_SQL`, converted with `new Date()`; `null` when there is no row or the column is null)
  - [x] 1.2 Export it from `index.ts` (append at the end; shared contracts section 5)
- [x] Task 2: The wait rule (AC: #4)
  - [x] 2.1 New `apps/backend/src/lib/discovery/daily-rebuild-gate.ts`: `readDailyScrapeState({ now })` runs the three database conditions (a), (b), (c) as **one** statement with scalar subqueries (never three parallel queries: `backend-database.md`, one connection per Lambda) and `getQueueDepth` for (d), in series after it; returns which conditions hold
  - [x] 2.2 `DATA_INGESTION_QUEUE_URL` read from the environment at call time; missing, a thrown depth call or `NaN` all count as "ingestion queue not empty" and are logged by name
  - [x] 2.3 Seam `setDailyScrapeGateForTest` for the tick tests; the SQL itself is tested directly on the test database with a pinned far-future `now`
- [x] Task 3: The tick (AC: #5, #6, #7, #8, #12)
  - [x] 3.1 New `apps/backend/src/lib/discovery/daily-rebuild.ts`: named constants for the due time (04:30), the wait limit (05:30), the last tick (05:55), the 30 s guard; `runDiscoveryRebuildTick` with the flow of "The tick" below
  - [x] 3.2 Add `DiscoveryDailyRunIncomplete` to `OpsMetric` in `lib/metrics/emit-metric.ts` (its header says the infra stack test pins these names)
  - [x] 3.3 Test seams for the candidate loader and the clock-free parts (reuse `setAnonymousCandidatesLoaderForTest` where it fits; add one for the tick only if needed)
- [x] Task 4: The Notifier branch (AC: #3, #6)
  - [x] 4.1 Read `notifier.ts` and `notifier.test.ts` completely (40 and about 100 lines). Add the branch **before** the sweeps and the entry as the **first** key of `deps`; import `./../lib/discovery/daily-rebuild.js` **directly**, never the barrel `index.js` (the barrel drags the whole read path into the Notifier bundle)
  - [x] 4.2 Keep the existing tests type-correct: they pass a two-key `deps` object, so the parameter must accept it (for example type it as a partial of the default object and merge). Do not edit an existing assertion
  - [x] 4.3 The branch catches every error and never throws (AC 6b); `getRemainingTimeInMillis` comes from the Lambda `context`
- [x] Task 5: Infrastructure (AC: #1, #2, #8, #9)
  - [x] 5.1 `festgrid-backend-stack.ts`: the scraper cron; the Notifier's `memorySize`, environment variable and `dataIngestionQueue.grant(notifierLambda, 'sqs:GetQueueAttributes')`; the two prod rules; the prod alarm inside the existing `if (stageName === 'prod')` block; comments naming the story and AD-67
  - [x] 5.2 Update the `rate(1 day)` comment in `apps/backend/src/lib/scraper/scheduled-cycle-time.ts`
- [x] Task 6: Tests (AC: all), see "Testing Requirements"
- [x] Task 7: Docs (AC: #11): `architecture-diagram.md`, `high-level-overview.md`, `2-backend.md`; `SETUP_WALKTHROUGH.md` is **not** touched (no new service, secret or variable)
- [x] Task 8: Verify: `pnpm --filter backend test` (through the row-count ratchet), `tsc` and lint (with `lint:invariants`) of `apps/backend`, `pnpm --filter infrastructure test` (or the package's test script), `tsc` of `apps/infrastructure`, `cdk synth` for `dev` and `prod` if the repository's scripts allow it without credentials

## Dev Notes

### Planned-changes block and read-before-edit list

- Read the block "Planned changes in flight: Epic 11 and Epic 12" in `_bmad-output/project-context.md`. This story touches no extraction, schedule column, list query, event card, registration, outbound link or geocoding code. It reads the scrape pipeline's state (three tables) and runs the anonymous build of Story 15.6, nothing more.
- Area rules read at creation: `project-context.md`, `project-rules/backend-database.md` (one connection per Lambda: never four queries in flight; raw SQL returns strings; `Query.events` is untouched), `security.md` (infra-wide checks live in `invariant-sweep.test.ts`; no id or location in a log), `testing.md` (row-count ratchet; time in tests: pass a fixed `now`). `frontend-ui.md` is not needed: no web or UI path. Infrastructure docs read: `docs/infrastructure/index.md`, `2-backend.md`, `architecture-diagram.md`, `high-level-overview.md`.
- Binding contract: `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, sections 2.4, 2.7 and 5 (read at creation, from the working tree; the same file is on `origin/master`). Names and signatures there are not renamed, retyped or duplicated; this story only adds. File ownership (section 5): this story owns `daily-rebuild.ts`, the anonymous files, `apps/infrastructure` and its tests; `lambdas/notifier.ts` is **first** for C16; `architecture-diagram.md` and `high-level-overview.md` are C16's (schedule, memory, rules).
- **Before editing, merge nothing yourself** (batch decision: the root merges `master` at safe points). If `notifier.ts` already holds a branch or a key from Story 15.3 when you start, keep this branch **first** and the other key **last** (table 6.3: "the branch first, then all sweeps"). The Story 15.11 job stays in its own branch and does not touch the daily sweep that Story 15.3 edits (decisions file).

### Current code state, what this story changes, what must be preserved

| File | Today | This story | Must be preserved |
| --- | --- | --- | --- |
| `apps/backend/src/lambdas/notifier.ts` | 40 lines; `handler(event, context, deps)` runs `sendQuotaWarningEmails` then `sendScraperProviderDownAlerts`, each in its own `try`, throws once at the end if either failed | a `discovery-rebuild` branch first; `deps` gets one more key first | the two sweeps, their separate `try` blocks, the final throw, the `console.log` lines, every existing test |
| `apps/backend/src/lambdas/notifier.test.ts` | five cases, each passing a two-key `deps` | new cases for the branch | the five existing cases unchanged |
| `apps/backend/src/lib/discovery/anonymous-bucket-store.ts` | `readAnonymousRow`, `readAnonymousLists`, `claimAnonymousBuild`, `writeAnonymousBucket` (writes `daily_run_at` only when `dailyRunAt` is passed; wins over an older `generated_at`, an earlier `for_day` or another `algo_version`) | adds `readAnonymousDailyRunAt` | the four functions and their tests |
| `apps/backend/src/lib/discovery/index.ts` | exports the 15.4 and 15.6 surface | appends the new export lines | existing exports |
| `apps/backend/src/lib/metrics/emit-metric.ts` | `OpsMetric` with `PostsSaved` ... `PollDrain*` | one member added | the existing names (the infra test pins four of them) |
| `apps/infrastructure/lib/festgrid-backend-stack.ts` | `ScraperScheduleRule` `rate(1 day)` (l. 763); `NotifierScheduleRule` `rate(1 day)` (l. 769); the Notifier (l. 714) has the 300 s timeout, the switch, SES and secret grants, no memory setting, no queue URL; the prod block (l. 1153) holds three alarms | the changes of AC 1, 2, 8, 9 | every other rule, grant, environment variable and alarm |
| `apps/infrastructure/lib/festgrid-backend-stack.test.ts` | asserts 4 rules and `rate(1 day)` (l. 48 to 63), 7 prod rules (l. 649), "no other Lambda has a MemorySize" (l. 784 to 803), the queue-grant walker (l. 291 to 392), the switch test (l. 1129) | AC 10 | the meaning of every assertion |
| `apps/backend/src/lib/scraper/scheduled-cycle-time.ts` | comment names `rate(1 day)` | comment only | the function |
| `apps/backend/src/lib/aws/poll-and-drain-queue.ts` | `getQueueDepth(queueUrl)` (visible + delayed + in flight, `NaN` when unreadable), with a setter seam | **not edited**; imported | all of it |

### Where the logic lives (package boundaries)

- Everything new is DB-, SQS- or Lambda-coupled, so it lives in `apps/backend/src/lib/discovery` and `apps/backend/src/lambdas`, **not** in `packages/domain` (project-context Code Organization; the persistent rule on DB-coupled mechanisms). The ranking, accumulation and merge logic are already pure in `@festgrid/domain/discovery` (Story 15.1) and are not touched. The tick's time rules are small constants and comparisons inside `daily-rebuild.ts`; the CDK package cannot import them, so the stack test pins the same cron strings and `daily-rebuild.test.ts` pins the constants, each comment naming the other.
- No `packages/ui`, no zod, no react-query, no Firebase; no state management; no async loader (no UI); no analytics event (AD-5 concerns the web; the metric here is an operations metric, `emitOpsMetric`); no `next-intl` key. No external or cloud service is **added** (EventBridge, SQS and CloudWatch exist), so `SETUP_WALKTHROUGH.md` is not touched.

### The tick (`runDiscoveryRebuildTick`)

All statements run in series; one connection per Lambda.

1. `startedAt = Date.now()`; `lastTick = minutes of now (UTC) >= 05:55`.
2. If `minutes of now (UTC) < 05:30`: `gate = await readDailyScrapeState({ now })`. If any condition holds: log `discovery_rebuild_tick` with `state: 'WAITING'` and `waitingFor`, run the alarm check of step 6 (a tick before 05:30 is never the last), return `{ state: 'WAITING', anonymousBuilt: false, usersBuilt: 0, usersFailed: 0, usersLeft: 0 }`.
3. `dailyRunAt = await readAnonymousDailyRunAt()`; `due = dailyRunAt === null || dailyRunAt < today 04:30 UTC`. Not due: no build.
4. Due and `getRemainingTimeInMillis() >= 30_000`: `buildStart = new Date()`; candidates (once); `buildAnonymousLists`; `writeAnonymousBucket({ ..., builtBy: 'DAILY', dailyRunAt: buildStart })`; log `discovery_anonymous_build`; `anonymousBuilt = written`. Due with less time: skip. A throw anywhere is caught: log the name, `anonymousBuilt = false`.
5. Story 15.12 adds one call here (after the anonymous step). Leave a one-line comment, as shared contracts 2.2 does for `readOwnBucket`.
6. Log `discovery_rebuild_tick` with the result and `durationMs`. If `lastTick` and (the row is still due after this tick, i.e. `due && !anonymousBuilt`, or `usersLeft > 0`): `emitOpsMetric(OpsMetric.DiscoveryDailyRunIncomplete)`.

The wait rule's three database conditions in **one** statement (raw SQL, strings converted):

```
SELECT
  (SELECT started_at FROM scraper_batch_runs WHERE started_at >= <utc day start> ORDER BY started_at DESC LIMIT 1)            AS batch_started_at,
  (SELECT completed_at FROM scraper_batch_runs WHERE started_at >= <utc day start> ORDER BY started_at DESC LIMIT 1)          AS batch_completed_at,
  (SELECT count(*) FROM scraper_actor_runs WHERE status = 'PENDING' AND started_at >= <that batch's started_at>)              AS pending_runs,
  (SELECT count(*) FROM posts WHERE queued_for_extraction_at >= <now> - interval '24 hours' AND is_extracted = false)         AS unextracted_posts
```

(a) holds when `batch_started_at` is null or `batch_completed_at` is null; (b) when `pending_runs > 0` (only meaningful when a batch row exists); (c) when `unextracted_posts > 0`. `now` and the day start are bound parameters computed in TypeScript from the injected `now`, never `now()` in SQL, so a test pins them. `posts.queued_for_extraction_at` has no index (schema comment): one scan of `posts` once per waiting tick, at most 12 times before 05:30; measure it on the test database and note the number. A released claim (`queued_for_extraction_at = null`, a given-up post) is not counted.

### Contract details the epic leaves open (decided here from AD-67 and the shared contracts; the decider checks them in the gate)

- **Rule shapes.** AD-67 rule 1 says "every 5 minutes from 04:30 to 05:55 UTC" with "two rules"; one cron expression cannot span two hours with an offset start, so the two are `30/5` in hour 4 and `0/5` in hour 5. That is 6 + 12 = 18 ticks a day (04:30 ... 05:55).
- **Last tick** is the invocation at or after 05:55 UTC by the handler's own clock (`new Date()` at the start of the branch), not by the EventBridge `time` field: the alarm is about whether the work ended, and a late delivery still counts as the last.
- **Waiting versus due.** Before 05:30 a tick waits for the scrape; a settled scrape lets the first tick after it build, and later ticks of the day find the row not due. At 05:30 the waiting stops: building on yesterday's scrape is better than no daily run (AD-67 rule 2).
- **`daily_run_at` and the read path.** Only `daily-rebuild.ts` passes `dailyRunAt`. A new ratchet pins that (below). Story 15.12 compares a user row with this value (`readAnonymousDailyRunAt`).
- **Lambda retry.** AD-67 rule 1 says "without automatic retry". Two layers can retry: EventBridge delivery (the target's `retryAttempts: 0` removes it) and the Lambda's own asynchronous-invoke retry after a function error (default 2). Setting `configureAsyncInvoke({ retryAttempts: 0 })` on the Notifier would also remove the retry of the two existing daily sweeps, which this story must not change. So the branch **never throws** (AC 6b); the tick is idempotent anyway and a duplicate run only repeats a no-op.
- **Notifier environment.** The Notifier carries few variables. The branch imports `daily-rebuild.ts` directly (not the barrel) and the dev checks that the module graph loads with only the Notifier's variables (`db/client.ts` calls `loadBackendEnv()` at import; the Notifier already has `BACKEND_PORT` and `DATABASE_URL`). A test imports the tick module with an environment reduced to the Notifier's keys.
- **Free quota (epic rule "AWS use stays within the free quota").** 18 ticks a day, 12 of which may wait: each waiting tick is one database statement and one `GetQueueAttributes` call, about a second at 1024 MB; the one build is a few seconds on measured data (Story 15.6 measured 23 ms on three events; prod data is for the owner to record). Order of magnitude: under 100 GB-seconds a month against the 400,000 of the free tier, and about 540 SQS requests a month. The owner records the real Max Memory Used and duration after the first prod days (owner step, below); 1024 MB is "to be tuned from measurements" (AD-67 rule 5).
- **Dev and staging.** The scraper cron applies to every stage (AD-67 rule 1 names the scraper, and only the discovery rules "prod-only"); dev and staging have no discovery rules, so the anonymous row there is built by the first signed-out read (Story 15.6) as today.
- **Transition.** The live rule fires at about 03:13 UTC (incident `2026-10-24-daily-scrape-starved-by-recovery-rerun.md`), so moving to 03:15 shifts the daily fire time by about two minutes once. `resolveScrapeDueCutoff` judges a cycle against its own fire time; the shift needs no handling. State this in the Completion Notes after reading the function.

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-15-readiness.md` exists and is `swept: true` (2026-12-24), so Gate 1 and Gate 3 were not re-run for this story. Its notes "For Story 15.11 at creation" are all applied here: the `discovery-rebuild` branch returns before the sweeps (AC 3); the queue depth needs the queue URL in the Notifier environment as well as the permission (AC 9); `festgrid-backend-stack.test.ts` asserts the `rate(1 day)` expression and the comment in `scheduled-cycle-time.ts` names it (AC 1, AC 10). It lists no new prerequisite story for 15.11.
- **Gate 2 (UI complexity and reusability):** not applicable. The story has no UI, no component, no hook, no locale key and no analytics event; no subagent call was made (the same finding as Stories 15.2, 15.4 and 15.6).
- **Lightweight guard (is anything here outside the sweep?):** no new external service, queue, Lambda, table, secret or repository variable is added: EventBridge rules, an SQS read permission and a CloudWatch alarm on the existing ops topic are changes to existing services, all named in the epic's AC. Points that go beyond the epic's wording and sit inside this story are listed in the Pre-Coding Approval Gate for the decider: the two cron shapes, the definition of "last tick", the wait-rule definitions, the no-throw plus `retryAttempts: 0` retry design, the fail-closed queue depth, and the metric name. Result: **No gap found; no prerequisite story, no `sprint-status.yaml` entry and no `epics.md` section added.**
- **Gate 1 rule check (three-queue architecture and AI Gateway):** the story reads `DataIngestionQueue` depth only and adds no queue, no consumer and no extraction logic; the three-queue rule is not touched. Infrastructure shard check (`docs/infrastructure/2-backend.md`, `index.md`): the Notifier already exists as the place for scheduled sweeps; the poll-and-drain rules of the three consumers are unchanged.
- **Cross-epic (readiness):** Epic 13's series rules reach the anonymous bucket through the shared pipeline that `buildAnonymousLists` already calls, so the daily run needs no change for them.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **No changes required.** No migration. `discovery_buckets.daily_run_at` (`timestamptz`, nullable) was added by Story 15.2 and already has a writer path (`writeAnonymousBucket` with `dailyRunAt`, Story 15.6). The tick reads `scraper_batch_runs.started_at` and `completed_at`, `scraper_actor_runs.status` and `started_at`, and `posts.queued_for_extraction_at` and `is_extracted`, all existing.
- Contracts to keep aligned: raw SQL through `db.execute` returns `timestamptz` as strings and `count(*)` as a string or bigint: convert with `new Date(...)` and `Number(...)`, test the round trip. `DiscoveryBucketBuiltBy` (`@festgrid/shared-types`) already holds `DAILY`. `OpsMetricName` is derived from `OpsMetric`, so adding the member updates the type.
- Required TypeScript changes: the two new modules, the `OpsMetric` member, the `readAnonymousDailyRunAt` export, the Notifier `deps` typing. No generated file changes.
- Backward compatibility and rollout: additive. The API and Notifier deploy together from `master`. With the switch off (its default) the tick builds only the anonymous bucket (AD-67 rule 3; users are Story 15.12). The first prod tick after deploy (04:30 UTC next morning) builds the anonymous row if the day's scrape is settled; a visitor's read may have built it earlier (Story 15.6), in which case `daily_run_at` is still null and the tick rebuilds it once (an accumulation, so nothing is lost).
- Verification checks: the tests below on the real test database; `codegen-consistency.test.ts` and `schema-consistency.test.ts` unchanged and green.

### Previous story intelligence (Story 15.6, done)

- The anonymous row is global state: every test that builds it **deletes it afterwards** (`DELETE FROM discovery_buckets WHERE user_id IS NULL`) and the row-count ratchet fails a run that leaves it. The build and write functions were made reusable for this story on purpose (`buildAnonymousLists({ now, candidates })` reads the previous row itself; `writeAnonymousBucket` takes `dailyRunAt` only for the daily run). The read build logs `discovery_anonymous_build` inside the reader, so this story logs its own line with `builtBy: 'DAILY'`.
- Review of 15.6 left two items for this story: the inline build has no time budget and no alert (this story gives the daily build the 30 s guard and the alarm; the read build is **not** changed); and the `algo_version` flip-flop during a rolling deploy (owner's call, not here).
- `writeAnonymousBucket` returns `false` when a newer row won; since the 15.6 review it also wins over a row of an earlier day or another `algo_version`. A `false` here means a same-day, same-version row with a not-older `generated_at` exists (a read built it a moment ago, or clock skew): AC 6c retries on the next tick.
- 32 backend tests fail with `Invalid time value` in the scraper date handling at the base commit (`lambdas/scraper.test.ts`, `get-scrape-targets.test.ts`, `scrape-backoff.test.ts`; `deferred-work.md`). They are outside this story; run the suite before editing so the baseline is known, and say plainly in the Definition of Done which failures were already there.

### Git intelligence

Latest commits on this branch: `3ca253d` and `544972f` (pipeline records of Story 15.6), `61e6f52` (`feat(discovery): Story 15.6, give signed-out visitors a shared fresh order`), `f768e4e` (decisions file), `fc910e6` (master merge). Commit style for the code: one commit `feat(discovery): Story 15.11, run the daily rebuild`. `notifier.ts` was last edited long before this epic; `festgrid-backend-stack.ts` last gained the switch in Story 15.2.

### Latest technical information

No new library or version. EventBridge cron expressions have six fields (`minutes hours day-of-month month day-of-week year`) with `?` in one of the two day fields, in UTC; `30/5` means from minute 30 every 5, `0/5` from minute 0 every 5. In CDK (`aws-cdk-lib/aws-events`) the rules are `events.Schedule.expression('cron(30/5 4 * * ? *)')` (or `Schedule.cron({ minute: '30/5', hour: '4' })`, which synthesizes the same string; pin the string in the test whichever form is used). The target's retry policy is `new targets.LambdaFunction(fn, { event, retryAttempts: 0 })`. `@aws-sdk/client-sqs` is already a dependency of `apps/backend`; the Lambda Node runtime bundles through `NodejsFunction` as for the other consumers. Alarm over an EMF metric: same `opsMetric(name, period)` helper the stack already uses.

### Project Structure Notes

- New: `apps/backend/src/lib/discovery/daily-rebuild.ts`, `daily-rebuild-gate.ts` (+ tests), `daily-rebuild.ratchet.test.ts`.
- Modified: `apps/backend/src/lambdas/notifier.ts` (+ test), `anonymous-bucket-store.ts` (+ test), `index.ts`, `lib/metrics/emit-metric.ts`, `lib/scraper/scheduled-cycle-time.ts` (comment), `apps/infrastructure/lib/festgrid-backend-stack.ts` (+ test), `docs/infrastructure/2-backend.md`, `architecture-diagram.md`, `high-level-overview.md`.
- Conflicts or variances: none found. `packages/domain/src/discovery`, the read path (`read-pipeline.ts`, `read-anonymous-bucket.ts`) and `resolvers.ts` are not touched.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 15: Personalized Discovery" and "Story 15.11"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-67 rules 1 to 5 and 7 (the table `user_discovery_state` is Story 15.12's), AD-64 rule 2 (the anonymous row accumulates), AD-66 rule 4 (a read never sets `daily_run_at`), AD-69 rules 1 and 4]
- [Source: `_bmad-output/planning-artifacts/discovery-shared-contracts.md`, sections 2.4, 2.7, 5 and 6.3]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-15-readiness.md`, Gate 1 "For Story 15.11 at creation"]
- [Source: `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md`, "Epic 15 (Personalized Discovery): two parallel lanes" (C16 and the wave 2 overlaps)]
- [Source: PRD `prd.md`, 3.21 (FR151 "After the daily scrape", FR154 "Signed-Out Visitors", the speed line), Section 5 "Personalization Data"]
- [Source: `_bmad-output/implementation-artifacts/15-6-give-signed-out-visitors-a-shared-fresh-order.md` (the build, the write, the claim, the review findings) and `deferred-work.md` (the 15.6 items that name this story)]
- [Source: `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md`; `docs/infrastructure/incidents/2026-10-24-daily-scrape-starved-by-recovery-rerun.md`]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C16.md` (slice decisions)]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (one connection per Lambda, infra-wide invariants, no id in a log, row-count ratchet, time in tests)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-64 (rule 2), AD-66 (rule 4), AD-67 (rules 1 to 5), AD-69 (rules 1 and 4)
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `architecture-diagram.md`, `high-level-overview.md`; CLAUDE.md section 4 (diagram upkeep)

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `apps/backend/src/lib/discovery/daily-rebuild.ts` (new, + `daily-rebuild.test.ts`): `runDiscoveryRebuildTick`, the time constants.
- `apps/backend/src/lib/discovery/daily-rebuild-gate.ts` (new, + test): `readDailyScrapeState`, `setDailyScrapeGateForTest`.
- `apps/backend/src/lib/discovery/daily-rebuild.ratchet.test.ts` (new): only the tick passes `dailyRunAt`; the Notifier branch is before the sweeps; negative controls.
- `apps/backend/src/lib/discovery/anonymous-bucket-store.ts` (+ test): `readAnonymousDailyRunAt`.
- `apps/backend/src/lib/discovery/index.ts`: append the exports.
- `apps/backend/src/lib/metrics/emit-metric.ts`: `DiscoveryDailyRunIncomplete`.
- `apps/backend/src/lambdas/notifier.ts` and `notifier.test.ts`: the branch and its cases.
- `apps/backend/src/lib/scraper/scheduled-cycle-time.ts`: comment only.
- `apps/infrastructure/lib/festgrid-backend-stack.ts` and `festgrid-backend-stack.test.ts`: scraper cron, Notifier memory, queue URL and grant, two prod rules, the alarm; tests of AC 10.
- `docs/infrastructure/2-backend.md`, `architecture-diagram.md`, `high-level-overview.md`.
- Not touched: `packages/database` (no migration), `packages/domain`, `apps/web`, `packages/ui`, `packages/analytics`, `.github/workflows`, `resolvers.ts`, the GraphQL files and generated files, `read-pipeline.ts`, `read-anonymous-bucket.ts`, `load-candidates.ts`, `SETUP_WALKTHROUGH.md`, the daily notifier sweeps and everything Story 15.3 adds to the Notifier.

### Rule Mapping

- AD-67 rule 1 (scraper cron 03:15, rules every 5 minutes 04:30 to 05:55, no automatic retry) -> AC 1, 2, 6b; target `retryAttempts: 0`, no-throw branch.
- AD-67 rule 2 (wait until 05:30 for the batch, pending runs, extraction, the ingestion queue) -> AC 4; one SQL statement plus `getQueueDepth`.
- AD-67 rule 3 ("due" means before 04:30 UTC; only the run writes `daily_run_at`; the anonymous row first, also with the switch off) -> AC 5, AC 12; the ratchet.
- AD-67 rule 4 (candidates once per tick; a bad build never blocks; no new build under 30 s left) -> AC 5, 6; users are Story 15.12.
- AD-67 rule 5 (1024 MB; the branch returns before the sweeps; logs counts and duration; the last tick reports what is left; one alarm) -> AC 3, 7, 8, 9.
- AD-64 rule 2 (the anonymous row accumulates through the shared build) -> reuse of `buildAnonymousLists`; no second build.
- AD-66 rule 4 (a read never sets `daily_run_at`) -> the 15.6 ratchet stays green; the new ratchet pins the other side.
- AD-69 rule 1 (the anonymous bucket is not under the switch) -> AC 5; a test with the switch off.
- AD-69 rule 4 (2 s build budget checked from the logs) -> AC 7 uses the same line name as the read build.
- `backend-database.md` one connection per Lambda -> the three database conditions are one statement; everything else in series.
- `backend-database.md` raw SQL and the pooler -> bound parameters, explicit casts, string results converted.
- `security.md` infra-wide checks -> `invariant-sweep.test.ts` (every Lambda declares a timeout) and the queue-grant walker stay green; the grant is `sqs:GetQueueAttributes` only.
- `testing.md` time in tests -> every tick test passes a fixed `now`; row-count ratchet -> tests delete the anonymous row and every fixture they create.
- AD-3 / persistent rule on schema changes -> not applicable: "No changes required" (see Data Type Compatibility).
- Persistent rule on the AD-1/AD-2 DSL -> not applicable: no event collection is exposed; the candidate loader of Story 15.4 is reused.
- CLAUDE.md section 4 and the epic's "for every story" (diagram upkeep) -> AC 11.

### Verification Plan

- `pnpm --filter @festgrid/database build` if the tables are not seen; `pnpm --filter backend test` through `scripts/run-tests-with-row-count-ratchet.ts`; `tsc` and lint (with `lint:invariants`) of `apps/backend`; the infrastructure package's tests and `tsc`; `cdk synth` for `dev` and `prod` if available offline.
- **Wait rule (AC 4):** on the test database with `now` pinned in a far-future year, one test per condition: no batch row today; a batch row with `completed_at` null; a `PENDING` actor run started after the batch started (and a `SUCCEEDED` one, and a `PENDING` one older than the batch, which do not hold); a post claimed 23 h ago with `is_extracted = false` (holds), the same post extracted (does not), claimed 25 h ago (does not), claim released (does not); queue depth 3 (holds), 0 (does not), a throwing call and `NaN` (hold, logged by name), URL missing (holds). All four clear: not waiting. At 05:30:00 UTC with all four holding: not waiting. At 05:29:59: waiting.
- **Tick (AC 5, 6, 7):** a row missing: the tick inserts it with `built_by = 'DAILY'` and `daily_run_at` set; a second tick the same day builds nothing (statement count shows no candidate load); a row built by a read earlier today (`daily_run_at` null): rebuilt once; a row whose `daily_run_at` is yesterday: rebuilt; with `DISCOVERY_PERSONALIZATION_ENABLED` unset and set to `true`: the same anonymous result; remaining time 29,999 ms: nothing built; the loader throws: no throw out of the tick, the row still due, the next tick (loader restored) builds it; a newer row wins the write (a read-built row with a later `generated_at`): `daily_run_at` unset, `anonymousBuilt` false, next tick builds; the earlier list is accumulated, not replaced (two ticks on two days, as in the 15.6 build test); the result object has exactly the contract shape with the three user counts 0.
- **Logs and alarm (AC 7, 8):** capture `console.log` and `console.error`: `discovery_rebuild_tick` fields as listed, `discovery_anonymous_build` with `builtBy: 'DAILY'`, no id, no coordinate, no error text. The metric line (`emitOpsMetric` with `AWS_LAMBDA_FUNCTION_NAME` set in the test) appears on a last tick that left the row due, not on an earlier tick, not on a last tick that built it.
- **Notifier branch (AC 3, 6b):** `jobType: 'discovery-rebuild'` calls the injected tick once and neither sweep; the tick throwing does not make the handler throw; an event without `jobType` behaves as the five existing cases say; the module graph of the Notifier loads with only the Notifier's environment variables.
- **Store (AC 12):** `readAnonymousDailyRunAt` returns null with no row, null with a row never built by the daily run, and the time after a write with `dailyRunAt` (millisecond round trip).
- **Ratchets:** `daily-rebuild.ratchet.test.ts` passes on the real files and fails on a copy where a read-path file passes `dailyRunAt` (negative control) and on a copy where `notifier.ts` has the branch after the sweeps (negative control); `anonymous-bucket.ratchet.test.ts`, `discovery-read-pipeline.ratchet.test.ts`, `auth-surface.ratchet.test.ts` and `discovery-switch-single-read.ratchet.test.ts` stay green (the tick does not read the switch).
- **Stack (AC 1, 2, 8, 9, 10):** as AC 10 lists, for `dev` and `prod`; the walker finds `DATA_INGESTION_QUEUE_URL` on the Notifier with an `sqs:GetQueueAttributes` grant on that queue and no other `sqs:` action for it.
- **Measurements to record in the Completion Notes:** the statements and milliseconds of a waiting tick and of the tick that builds, on the test database; the scan of `posts` for condition (c).
- **After the merge (owner steps, not this story):** the API and Notifier deploy together; nothing to switch on for the anonymous run. The owner records, from production, the first days' tick durations, Max Memory Used of the Notifier and the anonymous build time against the 2 s budget (AD-69 rule 4), and tunes the 1024 MB. The server switch stays off until the legal review (AD-69 rule 1).

## Pre-Coding Approval Gate

State: **approved by delegate: decider on 2026-12-25** (source: `festgrid-architecture-spine.md#AD-67`, recorded in `mailbox/context/15.11_bmad-dev-story.md`, "Gate approval 2026-12-25"). Original state: pending approval. Per the batch decision (`decisions/s-C16.md`, "For every story in this batch") the gate is delegated to the decider child, which approves an item only when a cited file and heading (an acceptance criterion or a spine AD) settles it; a change of an acceptance criterion, scope or architecture, or an item without a citable source, goes to the owner.

- [x] Scope confirmation: AC 1 to 13 as written; no migration; no GraphQL schema or generated-file change; nothing under `packages/domain`; no web, UI, analytics or locale work; no user bucket, no `user_discovery_state` write, no 90-day history delete (Story 15.3), no change to the two existing daily sweeps. Source: `epics.md` Story 15.11; `decisions/s-C16.md` ("The Story 15.11 job stays in its own branch of the Notifier").
- [x] Architecture and boundary confirmation: DB-, SQS- and Lambda-coupled code in `apps/backend`; the anonymous build and write are the ones of Story 15.6, called not copied; the daily run is a cron tick on the existing Notifier Lambda, no new queue or Lambda (AD-67 "Prevents"); the three-queue rule untouched.
- [x] Testing plan confirmation: the cases of the Verification Plan, the row-count ratchet kept clean, the stack assertions kept in meaning, the two negative controls.
- [x] Choices that go beyond the epic's wording, each with its source; the decider approves or sends to the owner:
  1. **The two prod rules are `cron(30/5 4 * * ? *)` and `cron(0/5 5 * * ? *)`, 18 ticks a day.** Source: AD-67 rule 1 ("every 5 minutes from 04:30 to 05:55 UTC"), `epics.md` Story 15.11 ("two prod rules tick 04:30 to 05:55").
  2. **The scraper rule becomes `cron(15 3 * * ? *)` in every stage; the discovery rules are prod only.** Source: AD-67 rule 1 and "Binds" ("two prod-only EventBridge cron rules"; "the scraper's schedule"), `epics.md` Story 15.11.
  3. **"Last tick" is a tick at or after 05:55 UTC by the handler's clock, and the alarm metric `DiscoveryDailyRunIncomplete` is emitted by it when the anonymous row is still due or `usersLeft > 0`; one prod alarm, sum over 1 hour, `NOT_BREACHING`.** Source: AD-67 rule 5 ("the last tick reports how many are left, with one alarm"), shared contracts 2.7 ("its alarm counts lines with `lastTick` true and ..."), the stack's existing `opsMetric` alarm pattern.
  4. **The retry design: `retryAttempts: 0` on both rule targets, and a branch that never throws, instead of `configureAsyncInvoke({ retryAttempts: 0 })` on the Notifier.** Source: AD-67 rule 1 ("without automatic retry"); the function-level setting would also change the retry of the two existing daily sweeps, which no AC allows. If the decider finds the wording requires the function-level setting, this goes to the owner.
  5. **The wait rule's definitions: the latest `scraper_batch_runs` row started since 00:00 UTC (none or incomplete holds); `PENDING` `scraper_actor_runs` started at or after that row; `posts` with `queued_for_extraction_at` in the last 24 hours and `is_extracted = false`; `getQueueDepth` of `DataIngestionQueue`, an unreadable depth counting as not empty.** Source: AD-67 rule 2 (the four conditions as written), `packages/database/schema.ts` (the columns), `lib/aws/poll-and-drain-queue.ts` (the depth function and its fail-open meaning for the poll gate, here fail-closed because the 05:30 limit bounds the wait).
  6. **The three database conditions are one statement; the gate lives in its own file `daily-rebuild-gate.ts`.** Source: `backend-database.md` "one connection per Lambda: never four or more queries in flight"; shared contracts section 5 (`daily-rebuild.ts` is extended by 15.12, so the gate stays out of its way).
  7. **`readAnonymousDailyRunAt` is added to `anonymous-bucket-store.ts` and exported from `index.ts`.** Source: shared contracts 2.4 ("added by 15.11; also used by 15.12").
  8. **A write that reports a newer row won leaves the row due; the next tick builds again.** Source: AD-67 rule 3 ("only the run writes" `daily_run_at`), the contract of `writeAnonymousBucket` (Story 15.6, AC 11).
  9. **The Notifier's permission is `sqs:GetQueueAttributes` on `DataIngestionQueue` only, with `DATA_INGESTION_QUEUE_URL` in its environment.** Source: `epics.md` Story 15.11 ("permission to read the queue depth"), `epic-15-readiness.md` Gate 1 note, `security.md` (infra-wide checks), the stack test's queue-grant walker.
  10. **The branch imports `daily-rebuild.ts` directly, not the barrel, and the Notifier `deps` type is relaxed so the five existing tests keep passing unchanged.** Source: shared contracts 2.7 (the entry is the first key of `deps`), `testing.md` (existing tests keep their meaning).
- [x] Explicit approval state: approved by delegate: decider, 2026-12-25 (AD-67)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep (`epic-15-readiness.md`, swept) found no prerequisite story for 15.11; Gate 2 not applicable (no UI). Confirm only that no gap was found.

## Testing Requirements

- [x] Integration tests on the real test database: the wait rule (`daily-rebuild-gate.test.ts`, every condition and the 05:30 boundary), the tick (`daily-rebuild.test.ts`: missing row, idempotence, read-built row, yesterday's row, switch off and on, time guard, failing loader, superseded write, two-day accumulation, result shape, logs, the metric on the last tick), the store (`anonymous-bucket-store.test.ts`: `readAnonymousDailyRunAt`), the Notifier (`notifier.test.ts`: branch, no sweeps, no throw, existing cases unchanged, environment-reduced import). Unhappy paths: each failure of the gate, the loader, the build, the write and the depth call.
- [x] Ratchet tests: `daily-rebuild.ratchet.test.ts` with two negative controls; the four ratchets named in the Verification Plan stay green.
- [x] Infrastructure tests (`festgrid-backend-stack.test.ts`, `invariant-sweep.test.ts`, `ci-wiring.test.ts`): the assertions of AC 10 for dev, staging and prod.
- [x] Regression: the whole of `lib/discovery`, `schema/discovery.test.ts`, `anonymous-discovery.test.ts`, the `lambdas/notifier` tests, `codegen-consistency.test.ts` and `schema-consistency.test.ts` unchanged in meaning and green.
- [x] E2E tests: none; no user flow exists (the daily run has no screen). State this in the Completion Notes (`testing.md`: "E2E for critical user flows only").
- [x] No unit-test item for `packages/domain`: nothing is added there.
- [x] Row-count ratchet: `pnpm --filter backend test` leaves no row: the anonymous row, every batch run, actor run, post, event, schedule and account a test made is deleted by that test.

## Deliverables Checklist

- [x] The scraper cron, the two prod rules, the Notifier memory, queue URL and grant, and the alarm
- [x] The tick, the gate and `readAnonymousDailyRunAt`, called from the Notifier branch
- [x] The tests and ratchet listed above, all green; the existing stack and Notifier tests kept in meaning
- [x] `architecture-diagram.md`, `high-level-overview.md` and `2-backend.md` updated
- [x] Completion Notes record: the pre-coding choices as approved, the touched existing tests (the stack counts, the memory guard, the Notifier `deps` type), the measured statements and durations, the reading of `resolveScrapeDueCutoff` for the cron shift, which test failures were already there, and that `SETUP_WALKTHROUGH.md` needed no change
- [x] Owner steps written down in the Completion Notes: record the prod Notifier duration and memory and the anonymous build time after the first days; tune the 1024 MB; set the repository variable only after the legal review

## Out of Scope

- Rebuilding frequent users, the 500 cap, the failure counters, the merged list of returning users, `usersBuilt`, `usersFailed`, `usersLeft` above 0, the stored-timezone and `open_days` selection: Story 15.12 (it adds one call after the anonymous step and changes neither the alarm nor CDK).
- The signed-in bucket, its inline build, `refreshDiscoveryBucket`, `isStale` wiring, `open_days` writes: Story 15.5. The 90-day history delete in the daily notifier sweep: Story 15.3.
- Any change to the read build of Story 15.6 (its lease, its missing time budget, the `algo_version` comparison): deferred items of that story's review, not this one.
- A moderator or owner screen for the daily run, a manual trigger, a catch-up for a missed day beyond the next morning's run, an alarm for "the Lambda never ran" (the existing `no-new-posts-saved-24h` alarm covers a dead scrape).
- Recording production GB-seconds and the build time: owner steps after release (`epic-11-12-execution-slices.md`, "Owner steps outside the slices").
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [x] AC satisfaction (AC 1 to 13)
- [x] Required tests passing for this story (backend with the row-count ratchet, the ratchets, the infrastructure tests, the unchanged discovery and Notifier tests); any failure that is also present at the base commit (see Previous story intelligence) named plainly, not counted as passing
- [x] Lint and type checks passing for `apps/backend` (including `lint:invariants`) and `apps/infrastructure`
- [x] Accessibility: not applicable (no navbar, list, detail or control change)
- [x] `Query.events` and `Query.discovery` untouched; the two existing daily sweeps behave as before

## Completion Status

- [x] Story created 2026-12-25. Implemented 2026-12-25; Status `review`; the Pre-Coding Approval Gate was approved by the delegate (decider).

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Story created by claude-sonnet-5-5 (bmad-create-story, 2026-12-25).

### Implementation Plan

Order followed: store read, gate, tick, Notifier branch, stack, tests, docs. The gate runs the three database conditions as one statement and `getQueueDepth` after it, in series. The tick never throws; the Notifier branch wraps it a second time. Notifier `deps` is `Partial<typeof defaultDeps>` merged over the defaults, so the five old two-key calls compile and behave as before. `dailyRunAt` and `generatedAt` are the injected `now` (the handler's clock, read moments before the load) rather than a second `new Date()`: the tick stays testable with a pinned clock, and in production the difference is under a second.

### Debug Log References

### Completion Notes List

- Pre-coding choices 1 to 10 implemented as written and approved by the delegate (decider, AD-67). Cron strings, retry design (target `retryAttempts: 0` plus a branch that never throws) and the fail-closed queue depth are as listed.
- Existing tests touched: stack test counts (prod rules 7 to 9, prod alarms 3 to 4 in two assertions, the "no other Lambda has a MemorySize" guard names the Notifier as a deliberate exception); the daily-rule assertion keeps its meaning and adds the Scraper cron; `notifier.test.ts` five existing cases unchanged, four new ones added. No existing assertion was edited otherwise.
- `resolveScrapeDueCutoff` judges a cycle against its own fire time (`getScheduledCycleTime`), so the shift from about 03:13 to 03:15 UTC needs no handling.
- Full backend suite (`pnpm test`, row-count ratchet): 4228 pass, 53 fail. All 53 are outside this story and were already failing: 22 `Invalid time value` in the scraper date handling (known, `deferred-work.md`), scrape-backoff (5 fail at the base commit with this change stashed), and geolocation resolvers that pass with `GEOAPIFY_API_KEY=test-geoapify-key` (what CI sets). The ratchet reported `social_media_account_profiles` +1, from those failing scraper tests; this story's five test files run alone through the ratchet leave no row (40 pass). `run-check` lint and build (all packages): pass. The turbo `run-check --kind test` run failed 41 infrastructure tests under contention with the other packages' tasks; the same package alone passes 67 and fails the 2 base failures.
- Not measured: the statements and milliseconds of a waiting tick and a building tick, and the `posts` scan time of condition (c), were not recorded (the test database has no production-sized data); the owner records them from production (owner steps below).
- Verification run: `anonymous-bucket-store`, `daily-rebuild-gate` (6 cases), `daily-rebuild` (12 cases), `daily-rebuild.ratchet` (3, two negative controls) and `notifier` (8, including the environment-reduced module import) pass; `tsc` of `apps/backend` clean; eslint of the touched files 0 errors; `lint:invariants` clean; infrastructure package: 67 pass, 2 fail, both failures (`provisions correct resources`, `the job engine wiring`) fail the same way at the base commit (environment variables missing for the prod synth), not caused by this story. `apps/infrastructure` `tsc` shows 18 errors both with and without this change (existing test typing).
- E2E: none; the daily run has no screen (`testing.md`).
- `SETUP_WALKTHROUGH.md` needed no change (no new service, secret or variable).
- Owner steps after release: record the prod Notifier duration and Max Memory Used and the anonymous build time (AD-69 rule 4, 2 s) after the first days; tune the 1024 MB; set the repository variable for personalization only after the legal review.
- Legal docs: no change (checked 2026-12-25 against CLAUDE.md section 8). The daily run builds only the anonymous list, with no personal data; the two existing Notifier emails are no new type, and the policy already names the API key quota email.

### File List

- apps/backend/src/lambdas/notifier.ts
- apps/backend/src/lambdas/notifier.test.ts
- apps/backend/src/lib/discovery/anonymous-bucket-store.ts
- apps/backend/src/lib/discovery/anonymous-bucket-store.test.ts
- apps/backend/src/lib/discovery/index.ts
- apps/backend/src/lib/discovery/daily-rebuild.ts (new)
- apps/backend/src/lib/discovery/daily-rebuild.test.ts (new)
- apps/backend/src/lib/discovery/daily-rebuild-gate.ts (new)
- apps/backend/src/lib/discovery/daily-rebuild-gate.test.ts (new)
- apps/backend/src/lib/discovery/daily-rebuild.ratchet.test.ts (new)
- apps/backend/src/lib/metrics/emit-metric.ts
- apps/backend/src/lib/scraper/scheduled-cycle-time.ts
- apps/infrastructure/lib/festgrid-backend-stack.ts
- apps/infrastructure/lib/festgrid-backend-stack.test.ts
- docs/infrastructure/2-backend.md
- docs/infrastructure/architecture-diagram.md
- docs/infrastructure/high-level-overview.md
- _bmad-output/implementation-artifacts/15-11-run-the-daily-rebuild.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

### Review Findings

Code review 2026-12-25 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; diff `42dc39c..6cfa350`). Rules read: this session and all three reviewers read `backend-database.md`, `security.md` and `testing.md`.

- [x] [Review][Decision] (owner: add a clock read; fixed with an injectable `readClock`, default `new Date()`) `generatedAt` and `dailyRunAt` are the tick's `now`, not a clock read just before the candidates load — AC 5 and Dev Notes "The tick" step 4 say `buildStart = new Date()`; the code uses the injected `now` (a documented choice for testability, not in the approved gate list). Effect: a read-built row written between the handler's start and the write can win and the daily write returns false; the next tick retries. Options: (a) keep and amend AC 5 to say "the tick's `now`"; (b) add an injectable clock read before the load. [apps/backend/src/lib/discovery/daily-rebuild.ts:50]
- [x] [Review][Patch] A missing `context.getRemainingTimeInMillis` yields 0 and silently disables the build with no log naming the cause [apps/backend/src/lambdas/notifier.ts:23]
- [x] [Review][Patch] The module-graph test spawns `tsx` with no `timeout`, so a hung import hangs the suite [apps/backend/src/lambdas/notifier.test.ts:54]
- [x] [Review][Defer] The alarm cannot see a tick that never ran, timed out mid-build or ran out of memory (the metric is emitted only from inside the last tick, `NOT_BREACHING`); the build has no deadline after the 30 s start guard — deferred, an alarm for "the Lambda never ran" is Out of Scope of this story [apps/backend/src/lib/discovery/daily-rebuild.ts:112]
- [x] [Review][Defer] "Last tick" is any invocation at or after 05:55 UTC with no upper bound, and a manual invoke before 04:30 can build early; a manual invoke later in the day raises a false alarm on failure — deferred, manual invokes are outside the contract [apps/backend/src/lib/discovery/daily-rebuild.ts:82]
- [x] [Review][Defer] The wait gate can be held until 05:30 by rows that are not the daily scrape (a stuck or failed-extraction post, an on-demand `PENDING` run, a manual batch row, a batch row never written) — deferred, the four conditions are as AD-67 rule 2 words them and the wait is bounded; measure on prod [apps/backend/src/lib/discovery/daily-rebuild-gate.ts:29]
- [x] [Review][Defer] Condition (c) scans `posts` with no index on `queued_for_extraction_at`, up to 12 times a day — deferred, the story names it and asks for a measurement; add a partial index if the scan is slow [apps/backend/src/lib/discovery/daily-rebuild-gate.ts:31]
- [x] [Review][Defer] The daily build takes no lease (`claimAnonymousBuild`), so a slow build can overlap the next tick or a read's inline build; harmless through the `generated_at` guard, wasteful — deferred [apps/backend/src/lib/discovery/daily-rebuild.ts:41]

## Change Log

- 2026-12-25: Story 15.11 created (ready-for-dev).
- 2026-12-25: Story 15.11 implemented: Notifier discovery-rebuild branch, wait gate, anonymous daily tick, scraper cron, two prod rules, 1024 MB Notifier with queue-depth grant, alarm, docs (status review).
