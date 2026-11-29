---
baseline_commit: d167c93d71652a65bdf5e31180732d4283664e2b
---
# Story 0.55: Add one active-event selector and one data-script harness for backfills and sweeps

## Story Details

- Epic: 0
- Story ID: 0.55
- Status: done

<!-- Backlog row: none was edited (the invocation forbade editing backlog.yaml); this story is the new prerequisite named by finding G3-1 of epic-readiness/epic-11-readiness.md. Slice C1 (cloud), branch `claude/slice-c1`, slice PR #275 (do not open another). Stories 11.9 and 11.19 are done on this branch and are not touched. Never commit on master. Pre-Coding Approval Gate: APPROVED 2026-11-29 by the supervising local session under the owner's delegation (see the gate below); the story is implemented and in review. -->

## Story

As a developer,
I want one tested definition of an "active" event and schedule, and one harness for data-writing scripts,
so that every Epic 11 backfill, re-geocode and recompute touches the same set of events and carries the same `--dry-run`, `--apply` and rollback safety, as the owner's backfill rule (2026-11-26) requires.

## Acceptance Criteria

1. **One "active" rule, built on the BUG-096 cutoff.** The owner's backfill rule is: a schedule is active when its end date, else its start date, is not past in its own time zone; an event is active when one of its schedules is. A new module in `packages/graphql-select` (`active-sql.ts`, exported from `index.ts`; placement and split are Design Decision 1) builds that condition from the existing `buildPastCutoffDateSql` (`packages/graphql-select/past-cutoff-sql.ts`) with `hidePastEventsAfterDays = 0`:
   - `buildActiveScheduleCondition(...)`: `COALESCE(end_date, start_date) >= <cutoff date>`, where the cutoff date is the SQL `buildPastCutoffDateSql` already emits (`schedule_past_cutoff_date(...)`, migration 0090). It is the exact complement of the list's "past" test at zero grace days.
   - `buildActiveEventCondition(...)`: an `EXISTS` over the event's schedules using the schedule condition, combined with `activeOnly(events)` (Design Decision 3).
   - It never re-implements the cutoff: no `AT TIME ZONE`, no date arithmetic and no `timezone_status` branch is written anywhere in this story. A test fails if the new SQL does not contain the `schedule_past_cutoff_date(` call that `buildPastCutoffDateSql` emits.
   - The time zone comes from the schedule's own `timezone` and `timezone_status` columns, so a schedule with `timezone_status` other than `RESOLVED` (or a null or invalid zone) uses UTC, exactly as the list does.

2. **Id-returning selectors.** In `apps/backend/src/lib/data-scripts/active-selector.ts` (Design Decision 1):
   - `selectActiveScheduleIds(executor, { now })` returns the ids of the active schedules (of non-deleted events) and `selectActiveEventIds(executor, { now })` returns the ids of the active events, both as sorted `string[]` (stable order so a dry run and an apply see the same list).
   - `now` is an injected `Date` (default: the current instant) so every fixture test is deterministic (Design Decision 3). The executor is the existing `DbExecutor` shape (`Pick<typeof db, 'select' | 'insert' | 'update' | 'delete' | 'execute'>`, `lib/events/set-event-primary-post.ts`), so a script can pass a transaction or the module `db`.
   - The functions read; they never write.

3. **Fixture tests of the rule.** Tests against the local test database, with made-up fixtures in a far-future year (the pattern in `events-past-cutoff-timezone.test.ts`), one fixed `now`, and cleanup of every row they create. Each of these is its own test:
   - An event whose last schedule ended yesterday in its own time zone is **not** active.
   - A schedule ending today (in its own time zone) is active.
   - A multi-day schedule that started before today and ends after today is active.
   - A schedule with no end date uses its start date: a start date of today is active, a start date of yesterday is not.
   - A schedule in another time zone uses its own day: with one fixed `now`, a schedule whose end date is "today" in a zone ahead of UTC and "yesterday" in UTC (and the mirror case behind UTC) gives the answer of its own zone, not the server's.
   - A schedule with `timezone_status = 'NEEDS_CLARIFICATION'`, and one with a null zone, use UTC (the 0090 behaviour), shown with a `now` at which UTC and the schedule's named zone disagree.
   - **A null time (PR #268)** behaves like today's cutoff: a schedule with a null `event_start_time` and a null `event_end_time` is classified by its dates alone, with the same result as the same schedule with times set (the selector reads no time column).
   - An event with several schedules is active when **one** of them is; the active-schedule list holds only the schedules that are themselves active (an ended sibling is not listed); an event with no schedule is not active.
   - A soft-deleted event (`events.deleted_at` set) and its schedules are not returned (Design Decision 3).
   - The weekday rule of Design Decision 2 (a schedule whose `applicable_days_of_week` excludes today is still active under the recommended option).
   - Consistency with the list: for the same fixtures and the same `now`, every schedule the selector calls active is **not** matched by `buildPastCutoffDateSql`-based "past" condition at `hidePastEventsAfterDays = 0`, and every other schedule is (the two are exact complements).
   - Pure SQL-shape tests in `packages/graphql-select` (`tsx --test`, no database) for the two builders: the cutoff call is present, the parameters are bound (never string-interpolated), the days argument is the literal-zero parameter, and the output works with the table aliases a caller passes.

4. **One script harness (`--dry-run` default, `--apply`, rollback copy, restore).** A harness in `apps/backend/src/lib/data-scripts/` with a thin runner in `apps/backend/scripts/` (shape: Design Decision 7). Every data-writing script defines a plan step and gets the same behaviour:
   - **Dry run is the default.** With no flag, or with `--dry-run`, the harness opens the database in a read-only transaction (`SET TRANSACTION READ ONLY`, so the database itself refuses a write), computes the plan, prints counts by outcome (and the ids, per Design Decision 10), and writes nothing: no database write, no rollback file, no other file.
   - **`--apply` is refused without the writer credential.** The credential is the one named in Design Decision 4. When it is absent or blank, `--apply` exits with a non-zero code and a message that names the variable but never prints any environment value, **before** any database connection is opened and before any file is written. `--apply` together with `--dry-run` is a usage error.
   - **The dry run never needs the writer credential**, and `--apply` never falls back to the normal connection string: the writer credential is the only way a write is made.
   - **Rollback copy before the change.** On `--apply` the harness writes a rollback copy of every row it will change, with the values of the changed columns before and after, to a file (Design Decision 6) **before** the first update, and prints the file's path. A failed write of that file stops the run with no data change.
   - **One transaction, per-row guard.** All updates run in one transaction. Each update re-checks the values it planned from (like `applyOvernightEndDateFixes`), so a row edited since the plan is skipped and counted, never overwritten. The run prints counts by outcome (planned, applied, skipped-changed-since-plan) and exits non-zero if the transaction fails.
   - **A restore command.** `--restore <rollback-file>` puts the "before" values back, row by row, under the same rules: dry run by default (prints what would be restored), `--apply` refused without the writer credential, a per-row guard (a row whose current values no longer equal the file's "after" values is skipped and counted, never overwritten), and one transaction. A restore never writes a new rollback file over the old one (it writes its own, with the same format, so a restore can itself be undone).
   - Rollback file contents are ids and column values of the changed rows only. They are never printed to the terminal (Design Decision 10).

5. **Harness tests, on the local database only.** Unit and integration tests cover, each as its own test: (a) `--apply` without the credential is refused, with the refusal happening before any connection (an injected connection factory that throws if called is never called); (b) a blank credential is refused like a missing one; (c) the dry run writes nothing (a before/after snapshot of the fixture rows is equal, no rollback file exists, and a write attempted inside the dry-run transaction fails at the database); (d) the rollback round trip: apply changes the fixture rows, the rollback file holds every changed row's before and after values, restore (dry run first, then apply) puts every row back to its original values; (e) the per-row guard on apply (a row edited between plan and apply is skipped and counted) and on restore (a row edited after the apply is skipped and counted); (f) a failed rollback-file write aborts with no data change; (g) a failure inside the transaction rolls every update back; (h) output contains counts and ids and never a column value of a fixture row (a fixture caption-like value is searched for in the captured output and must be absent).

6. **Nothing here touches production, a writer credential, AWS or a production database.** This story changes no data and runs nothing against production.
   - Every test connects only to the local database: a guard in the test support code refuses to run a test unless the database host is a loopback address or a local socket (Design Decision 5), and never prints the connection string.
   - Tests that exercise `--apply` use an injected, synthetic environment (a made-up variable value pointing at the local test database through an injected connection factory). No test, script run or doc step of this story reads a real writer credential, a `.env` file or an AWS credential, or opens a connection to a non-local host.
   - No script is added that applies anything: the harness is a library plus a runner, and the only definitions in this story are test fixtures. No consumer script (11.7, 11.11, 11.12, 11.15, 11.16, 11.21) is written here.
   - No migration, no GraphQL change, no IaC change, no new npm dependency.

7. **Made for its consumers.** The selector and harness are the ones Stories 11.7 (recompute step), 11.11, 11.12, 11.15, 11.16 and 11.21 use (Dev Notes, "Hand-off to the consumers", holds the contract each must follow, and says which of the six use the selector only: Design Decision 8). Stories 11.16 and 11.21 are early in the Epic 11 order, so this story lands before them. Epic 12's retention sweep (12.9) can reuse both (owner answer Q3). The `Depends` lines of the six consumer stories in `epics.md` already name Story 0.55 (readiness report, "Applied to epics.md now"); the dev agent verifies that and records it, it does not edit `epics.md` for it.

8. **No leaked data, no real data.** All fixtures are made up (placeholder names, no real captions, no real account names); no test, log line, rollback file in the repository or doc contains real event, account or caption text; rollback files written by tests go to a temporary directory and are removed in the test's cleanup; the default rollback directory is git-ignored (Design Decision 6).

## Tasks / Subtasks

- [x] **Task 1: The "active" SQL builders in `packages/graphql-select`** (AC: 1, 3)
  - [x] 1.1 Read `past-cutoff-sql.ts`, its test, `active-only.ts` and migration 0090 again; confirm the builder's current signature before writing the new module.
  - [x] 1.2 Add `active-sql.ts` with `buildActiveScheduleCondition` and `buildActiveEventCondition` (per Design Decisions 1 to 3), built only from `buildPastCutoffDateSql` and `activeOnly(events)`; export from `index.ts`.
  - [x] 1.3 Add `active-sql.test.ts` (SQL-shape tests, no database) per AC 3's last bullet.
  - [x] 1.4 Run `pnpm --filter @festgrid/graphql-select test`, lint and `tsc`.
- [x] **Task 2: The id-returning selectors in `apps/backend`** (AC: 2, 3, 6)
  - [x] 2.1 Add `src/lib/data-scripts/active-selector.ts` (`selectActiveScheduleIds`, `selectActiveEventIds`, injected `executor` and `now`).
  - [x] 2.2 Add the local-only test guard helper (Design Decision 5) in `src/lib/test-support/` and use it in every new DB test.
  - [x] 2.3 Add `active-selector.test.ts` with the fixture matrix of AC 3 (far-future year, one fixed `now`, made-up fixtures, cleanup in `after`, nothing left behind for the row-count ratchet).
  - [x] 2.4 Add the list-complement consistency test (AC 3).
- [x] **Task 3: The harness core** (AC: 4, 5, 6, 8)
  - [x] 3.1 Define the types (`DataScriptDefinition`, `PlannedChange`, outcome counts) and the rollback-file format with a version number (Design Decision 7).
  - [x] 3.2 Implement the writer-credential check and the argument parser (`--dry-run`, `--apply`, `--restore <file>`, `--rollback-dir <dir>`; `--apply` with `--dry-run` is an error; unknown flags are an error), with the environment and the connection factory injected (Design Decision 4).
  - [x] 3.3 Implement the dry run in a read-only transaction and the counts-by-outcome output (Design Decision 10).
  - [x] 3.4 Implement apply: rollback file written first (create, write, `fsync`, mode `0600`), one transaction, per-row guarded updates, outcome counts.
  - [x] 3.5 Implement restore with the same guard rules and its own rollback file.
  - [x] 3.6 Add the thin runner `apps/backend/scripts/run-data-script.ts` (or the shape the gate approves) that reads `process.env` and `process.argv`, opens connections, calls the harness, and sets the exit code. It contains no business logic.
  - [x] 3.7 Add the git-ignored default rollback directory entry to `.gitignore` (Design Decision 6).
- [x] **Task 4: Harness tests (local database only)** (AC: 5, 6, 8)
  - [x] 4.1 Refusal tests (a, b) with an injected connection factory that fails the test if called.
  - [x] 4.2 Dry-run-writes-nothing tests (c), including the database-level read-only failure.
  - [x] 4.3 Rollback round-trip, guard, failed-file-write and failed-transaction tests (d to g) on fixture `schedules` rows with a made-up test definition.
  - [x] 4.4 Output-hygiene test (h).
  - [x] 4.5 Run each touched backend test file through `apps/backend/scripts/run-tests-with-row-count-ratchet.ts` (the ratchet must pass: no table holds more rows afterwards); the whole-repo suite is not run in this environment (it exceeds the session limit) and runs on CI. Note any unrelated failure by name in the Dev Agent Record.
- [x] **Task 5: Docs and hand-off** (AC: 6, 7)
  - [x] 5.1 Document the harness contract and the writer variable in the file-level JSDoc of the harness and, short, in `docs/infrastructure/3-database.md` (write-role section) and the Epic 11 block of `_bmad-output/project-context.md` (one line: Epic 11 data scripts use the harness and the selector). No architecture-diagram change.
  - [x] 5.2 Verify the six consumer stories' `Depends` lines in `epics.md` name Story 0.55 (read only) and record the result.
  - [x] 5.3 Final checks: `tsc --noEmit` for `graphql-select` and `backend`, and eslint on the touched backend folders (`src/lib/data-scripts`, `src/lib/test-support`; the whole-repo lint was not re-run in the review follow-up); `git status` shows only the files in the File Change Plan; no `.env` read, no environment value printed anywhere in the run.

### Review Findings

Code review 2026-11-29 of commit a30d093 against baseline d167c93 (`bmad-code-review`, single reviewer pass; the three subagent layers were not launched, the reviewer read the whole diff and the story). Result: **0 blocking findings.** 1 decision-needed, 5 patch, 0 defer, 0 dismissed. Nothing was deferred, so `deferred-work.md` and `backlog.yaml` were not touched.

**Verified and clean (the safety points asked for):**
- Dry run is the default and writes nothing: no flag or `--dry-run` runs the plan in `REPEATABLE READ, READ ONLY`; the rollback directory is created only on the apply path, after the `changes.length === 0` return; test (c) shows rows unchanged, no directory, and SQLSTATE 25006 on a write attempt.
- `--apply` is refused without `DATA_SCRIPT_WRITER_DATABASE_URL` (missing or blank) before the read of any file and before `io.connect`; `--apply` reads only that variable and never `DATABASE_URL` (`readWriterCredential` has no fallback; test asserts `connectCalls` is `['writer']`). `--apply` with `--dry-run`, unknown flags and stray arguments exit 2 without a connection.
- No value reaches output or errors: arguments echo only the flag name (not an inline value), database errors print class and SQLSTATE only (drizzle 0.30 does not wrap them), rollback-file errors name columns, never values, connection strings are never logged. Test (h) searches the output for captions, dates and both markers plus the real local URL.
- Rollback file is written (`wx`, 0600, fsync, partial file removed on failure) before the first update; a failed write returns exit 1 with no data change (test f); the file is kept when the transaction then fails (test g, by design).
- Restore works and is guarded per row: guard on the file's "after" values, one transaction, own rollback file, never overwrites the old one, can itself be undone (round-trip test d, guard test e).
- Every new DB test file (`active-selector.test.ts`, `data-script-harness.test.ts`) calls `assertLocalDatabase()` before the first query; `rollback-file.test.ts` and `assert-local-database.test.ts` touch no database.
- Merged events are excluded and it is stated in the test name and in comments (`merge-events.ts` writes `deleted_at`); the 11.11 race-pack hand-off note is in Dev Notes.
- Scope: files match the File Change Plan (plus the story file and `sprint-status.yaml`); no migration, GraphQL, IaC, dependency, `env.ts` or `backlog.yaml` change; the six consumer stories' `Depends` lines name 0.55 (6 hits in `epics.md`).
- Numbers: I re-ran the four backend files through the row-count ratchet: 47 tests pass (15 + 20 + 9 + 3, subtests counted), 0 fail, ratchet clean; `tsc --noEmit` for backend is clean; working tree clean. The graphql-select 68 was re-run by the orchestrator and not repeated here. Lint was not re-run by me.

**Decision needed**

- [x] [Review][Decision] Which column types does the per-row guard support in v1? — The guard is `column = <before value>`. A `timestamp` column read through postgres.js is a JS `Date` with millisecond precision, while Postgres stores microseconds (`now()` defaults), so a guard on such a column can fail for every row and report them all as `skipped-changed-since-plan` (fail-safe, nothing is overwritten, but the run does nothing and the message is misleading). The restore dry run has the same blind spot (it compares in JS, so it can say "would restore" where the SQL guard then skips). `json` (not `jsonb`) has no `=` operator, and array and `jsonb` guards are untested. The tests cover only `text` and `date`. No current consumer changes a timestamp column, so this is not urgent. Options: (A, recommended) document the verified types (text, date, numbers, booleans, and a tested `jsonb` and array case) in the harness JSDoc and add them to the 11.11 hand-off note, with a test for `jsonb` and an array column; consumers needing a timestamp raise it then. (B) Make the guard compare timestamps with `date_trunc('milliseconds', col)` now. (C) Reject `timestamp` columns at plan time with a clear error. [`apps/backend/src/lib/data-scripts/data-script-harness.ts:238`]
  - **Decided 2026-11-29 by the local session under the owner's delegation** (a technical point, not asked to the owner): A and C together, with one extra test requirement.
    1. Reject at plan time, with a clear error naming the column, any planned change on a `timestamp` / `timestamptz` column or a `json` (not `jsonb`) column; test both refusals.
    2. Document the verified types in the harness JSDoc and the 11.11 hand-off note (text, date, number, boolean, jsonb, text array), each of them covered by a test.
    3. **Required test:** `schedules.location_details`, the column Stories 11.16 and 11.21 change. Production read-only 2026-11-29: all 6,201 non-null values are stored as a jsonb **string** (double encoded), none as an object. Write the fixture value through the application's own drizzle write path, assert `jsonb_typeof` is `string`, then test: apply to a new value and to NULL, the guard skipping a changed row, and restore returning the same stored form. Add the same round trip for a value stored as a real jsonb object. If the guard does not match either form, fix the guard (do not only document it) and say so in the DONE report.
    4. The five patch findings below are approved as written.

**Patch**

- [x] [Review][Patch] Dev Agent Record contains statements that are no longer true — "Debug Log References" says "Story creation only: nothing was run against any database, no code was written", which contradicts the implementation and the test runs recorded under Completion Notes; the HTML comment under Story Details still says the gate is PENDING and "do not implement", while the gate is APPROVED. Update both. [story file, "Story Details" comment and "Debug Log References"]
- [x] [Review][Patch] Task 4.5 is ticked although it was not done as written — it says to run `pnpm --filter backend test` (the whole suite through the ratchet); the record says the whole suite was not run (per-file only). Reword the checkbox to "per-file through the ratchet; whole suite on CI" or untick it until the suite has run. The same applies to the "lint passing" claims in 5.3 and Definition of Done: they could not be re-verified in this review. [story file, Task 4.5, Definition of Done]
- [x] [Review][Patch] The output-hygiene test misses the database-error path — test (g) provokes a unique violation whose raw message quotes the slug value, and its output lands in `output`, but test (h)'s forbidden list has no slug values. Add the slug values of the fixture rows to the list, so a future change that echoes `error.message` fails. [`apps/backend/src/lib/data-scripts/data-script-harness.test.ts:432`]
- [x] [Review][Patch] `assertLocalDatabase` treats an empty host (`postgres:///db`) as local, but postgres.js falls back to the `PGHOST` environment variable when the URL has no host, so a remote `PGHOST` would pass the guard. Treat an empty host as local only when `PGHOST` is unset or itself local, and add a test. Also state in the helper's comment that a tunnel to a remote database on `localhost` passes by design (host check only). [`apps/backend/src/lib/test-support/assert-local-database.ts:29`]
- [x] [Review][Patch] Add three lines to the harness contract in Dev Notes (and the JSDoc): a definition must write only through the executor the harness gives it, never through the module `db` of `src/db/client.ts` (that writes through `DATABASE_URL` and bypasses the credential and rollback copy; the runner imports the definition module before any refusal check, so import-time side effects also run before it); `--rollback-dir` outside `apps/backend/.data-script-rollback/` is not git-ignored; the runner `scripts/run-data-script.ts` has no test (thin, accepted). [story Dev Notes, `apps/backend/scripts/run-data-script.ts:20`]

### Review Findings (layered review, 2026-11-29)

Blind Hunter, Edge Case Hunter and Acceptance Auditor (claude-sonnet-5-5 subagents) on `d167c93d..48c4885f`, code only; triaged by the local session. "Proven" means reproduced on 2026-11-29 on Windows against a temporary local database. All 29 harness tests pass on Windows once the file-mode assertion is skipped.

- [x] [Review][Decision] **Decided by the owner 2026-11-29: apply must match the reviewed dry run** (`--expect-plan`). Apply computes a new plan, so the rows written are not necessarily the rows the owner reviewed in the dry run (new `now`, new data, new geocoder answers); the "dry-run list and apply list agree" comment only holds inside one process. Options: (a) apply must match the dry run (expected count or plan hash); (b) accept it and correct the comment.
- [x] [Review][Patch] HIGH, proven: a write role that is not the owner and has no BYPASSRLS sees 0 rows (migration 0084), the dry run prints `planned: 0` and exits 0; the new doc recommends such a role. Set `row_security = off` in both transactions and state the role requirement. [data-script-harness.ts:255-273, docs/infrastructure/3-database.md]
- [x] [Review][Patch] HIGH, proven: the runner does not start on Windows (`import()` of a `c:` path; the message is only "Data script runner failed"). Use `pathToFileURL`, print the import error, smoke-test the runner. [scripts/run-data-script.ts:26,44]
- [x] [Review][Patch] HIGH, proven: restore reverts a change the script never made: the rollback file lists every planned row, so a row the apply skipped because someone else had already written the planned value gets the old value back. Record the applied rows after commit and restore only those. [data-script-harness.ts:449-475, 244-253]
- [x] [Review][Patch] HIGH: the guard checks only the written columns, so a value computed from another column (a geocode from the location text) is still written after that column changed. Add guard-only columns to `PlannedChange`. [data-script-harness.ts:86-94, 285-295]
- [x] [Review][Patch] MEDIUM: `PlannedChange` has no outcome label, which Design Decision 7 included and Story 11.21 needs (counts of replaced, cleared, unchanged, inherited). [data-script-harness.ts:86-94]
- [x] [Review][Patch] MEDIUM: neither dry run evaluates the real SQL guard; the restore dry run compares in JavaScript and can disagree with the apply. Select with the same guard condition. [data-script-harness.ts:314-322, 425-440]
- [x] [Review][Patch] MEDIUM, proven: `assertLocalDatabase` accepts `postgres://…@db.example.com/db?host=localhost` while the driver connects to `db.example.com`. Do not trust `?host=`. [assert-local-database.ts:23-25]
- [x] [Review][Patch] MEDIUM, proven: the rollback file's mode 0600 is not enforced on Windows; two assertions fail there and the harness test file then hangs. Skip the assertion on win32 and document the limit. [data-script-harness.test.ts:257, rollback-file.test.ts]
- [x] [Review][Patch] MEDIUM: a jsonb value passed as an already stringified string is encoded again and passes validation. Refuse jsonb values that are not null, an object or an array. [data-script-harness.ts:194-228, 302-312]
- [x] [Review][Patch] MEDIUM: nothing shows which database a run targets, so a dry run on a local database and an apply on production look alike. Print a non-secret fingerprint, store it in the rollback file, check it on restore. [data-script-harness.ts:386-398]
- [x] [Review][Patch] MEDIUM: a lost COMMIT reply is reported as "nothing was changed" although the server may have committed. Say the outcome is unknown. [data-script-harness.ts:467-483]
- [x] [Review][Patch] LOW: restore should replay changes in reverse order (unique rules such as one main schedule). [data-script-harness.ts:243-253]
- [x] [Review][Patch] LOW: an update that matches more than one row is counted as skipped and committed; throw instead. [data-script-harness.ts:340-345]
- [x] [Review][Patch] LOW: unsupported column types are a deny list; allow only the tested types. [data-script-harness.ts:178-183]
- [x] [Review][Patch] LOW: test gaps: `integer` is claimed but untested; the boolean guard test cannot see an overwrite; plain `timestamp`, the 50-id cap and the original end dates in the output-hygiene list are not covered. [data-script-harness.test.ts]

Dismissed (7): SQLSTATE never printed (drizzle 0.30.10 does not wrap errors); a NUL or lone surrogate aborting a batch; a real jsonb scalar changing form (no such column); `updatedAt` bumped on restore; the `.env` loading claim (older than this story); exit 0 when every row is skipped (Design Decision 10 defines the codes; covered by recording skipped ids); one long transaction (fine at the current volumes).

**Applied 2026-11-29** (separate pull request, by the local session, on Windows against a temporary local database): all 15 patches and the decision. 74 tests pass through the row-count ratchet (harness 45, rollback file 10, local-database guard 4, active selector 15); `tsc` and lint clean. Removing the row-security setting and the applied-rows filter makes the matching tests fail. These fixes have not had their own independent review.

**For the consumer stories (11.11, 11.15, 11.16, 11.21):** put in `guard` every column the new value was computed from; give each change an `outcome` label; planned values must be identical on a second run over unchanged data (no clock or random value); review the dry run, then pass its fingerprint with `--expect-plan`; the writer and reader roles need `BYPASSRLS`.

### Review Findings (independent re-review of PR #277, 2026-11-29, branch `claude/0-55-rereview`)

Blind Hunter, Edge Case Hunter and Acceptance Auditor ran as three separate `claude-sonnet-5-5` subagents (launched by the reviewing session itself, not by a child session) on `git diff 7cef20cf..2d08113f -- apps docs`; the reviewer read `data-script-harness.ts`, `rollback-file.ts`, `assert-local-database.ts` and `run-data-script.ts` as a whole and triaged against this story. "Reproduced" means a new test failed on the unfixed code (local database only), or the SQL was run on the local database. 15 distinct findings kept, 11 dismissed, 2 open for the owner.

- [x] [Review][Patch] MEDIUM, reproduced: the target hash used `inet_server_addr()` and `inet_server_port()`, so one database gives different hashes over a unix socket (`local|0`) and TCP (`127.0.0.1|5432`) (run by hand), and over a pooler, replica or after a failover. The dry run (`DATABASE_URL`) and the apply (writer URL) may use different endpoints, so a correct `--apply --expect-plan` and a restore could be refused for good. Now: hash of `current_database()` and the oid in `pg_database`. [data-script-harness.ts `readTarget`] Test: "the target hash names the database, not the network path".
- [x] [Review][Patch] MEDIUM, reproduced: the fingerprint sorted the rows, but apply and restore run in plan order, so the same rows in another order (order-dependent changes such as moving the main flag) had the same fingerprint as the reviewed plan. Now hashed in plan order. Test: "the fingerprint covers the order of the changes".
- [x] [Review][Patch] MEDIUM, reproduced: the dry-run counts (`planned` / `would-skip`) came from a second read-only transaction, a different snapshot than the plan and the fingerprint. Now one transaction. Test: "the dry run counts come from the snapshot of the plan".
- [x] [Review][Patch] LOW, reproduced: the dry run read a non-unique id as `would-skip` while the apply aborts. The dry run now fails the same way. The old apply-abort test now adds the duplicate after the review. Test: same as above.
- [x] [Review][Patch] MEDIUM, reproduced: `.applied.json` carried no link to its rollback file, so a renamed or copied one silently restricted a restore to the wrong rows; a read error other than "missing" (EACCES, a directory) was reported as missing and pointed at `--all-planned`. Now the applied file stores script, database hash and the rollback file's `createdAt`, a restore refuses a mismatch, and only ENOENT means missing. Test: "the applied-rows file is tied to its rollback file".
- [x] [Review][Patch] LOW, reproduced: `varchar(n)[]` passed `isSupportedType` although only `text[]` is verified. Refused now. Test: "a varchar array column is refused".
- [x] [Review][Patch] LOW, reproduced: a flag given twice (`--restore a --restore b`) let the last win silently, and `--expect-plan` in a dry run was ignored. Both are usage errors now. Test: parser test.
- [x] [Review][Patch] LOW, reproduced: the runner printed `error.message` of an import-time error (can quote a value) and accepted a definition without `name`, `tables` or `plan`. Now the error class only, and the shape is checked. Test: "the runner refuses a definition of the wrong shape".
- [x] [Review][Patch] LOW, not reproducible with postgres.js (it does not read them), fixed fail-closed: `assertLocalDatabase` now also refuses `?hostaddr=`, `?service=`, `PGHOSTADDR` and `PGSERVICE`. Test added.
- [x] [Review][Patch] LOW: docs (`3-database.md`, harness JSDoc) now say the target hash is of name and oid, the fingerprint covers the order, the applied file is tied to its rollback file, and what `--all-planned` also reverts. The restore dry run's `would-skip` was untested; test added (it passed, coverage only).
- [x] [Review][Decision] **Decided by the owner 2026-11-29: confirmed.** The dry-run role is read only **with** `BYPASSRLS` (checked: `readonly_2` has it). The dry run needs `BYPASSRLS` (it sets `row_security = off`, so a filtered role fails loudly instead of showing an empty plan; the docs say so). AC 4 and Design Decision 4 still say the dry run "can be a read-only role". The code is deliberate and safe; the owner should confirm that a read-only role without `BYPASSRLS` is not a supported dry-run role, or ask for a variant. Until then read AC 4 / DD4 with this correction.
- [x] [Review][Decision] **Decided by the owner 2026-11-29: accept as it is.** If the process dies after the commit and before `<name>.applied.json` is written, the apply is committed with no record; a restore then needs `--all-planned`, which also reverts a row another writer had set to the planned value. Options: (a) accept and rely on the printed `applied table:id` lines and the operator check (current); (b) write a "pending" marker before the transaction and settle it after (more code, a second file state). Not unambiguous, so not changed.

Dismissed: restore reuses the old guard values (a later edit of a guard column makes a restore skip that row: the fail-safe direction, by design); `--all-planned` reverting another writer's value (documented flag, see the decision above); old rollback files without `target` (no production file exists yet) and an override flag for another target (the stable hash removes the failover case); duplicate `(table, id)` in a plan (already refused by `prepareChanges`); values not checked against the column type (the database rejects them and the transaction rolls back); one query per row (volumes fine); Windows file permissions (documented limit); hard-coded fixture dates in the leak list; the boolean guard test cannot tell an overwrite from a skip by value (a boolean has two values, the `applied: 0` count catches it); `Target:` prints the database name (not a secret; now documented); the Linux-only runner smoke test (the Windows proof was by hand).

For the consumer stories (11.11, 11.15, 11.16, 11.21), add: the plan order is part of the fingerprint, so a plan must order its rows (`orderBy`).

## Dev Notes

### Architecture & UX Gate Findings

- **Gate 1 and Gate 3: already run epic-wide, and this story is the result.** `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` (`swept: true`, 2026-11-27, owner answers 2026-11-28):
  - **Finding G3-1** (Gate 3, tooling gap) created this story: no story owned the "active event" selector or the data-script safety harness, which six Epic 11 stories need under the owner's backfill rule of 2026-11-26. The cutoff exists only inside the list query (`past-cutoff-sql.ts`) and in the inline `isPastEvent` expression in `resolvers.ts`; the only backfill script (`apps/backend/scripts/backfill-overnight-end-dates.ts`) has `--apply` but no rollback copy.
  - **Owner answer Q3 (2026-11-28): "Story 0.55 stays in Epic 0."** It is reusable tooling, Epic 12's retention sweep (12.9) can use the same harness, and it must land before 11.16 and 11.21.
  - **No IaC gap** for this story: it adds a library and a runner script, no Lambda, queue, host or database object. The recompute (11.7) and healing (11.12) steps that will call the selector run inside the existing five-minute `job-engine-sweep`, which the sweep already covers.
  - **Depends:** none. Story 0.51 (row-count ratchet) is done and is a constraint on the tests here (Testing Requirements). Stories 11.9 and 11.19 are done on this branch and are not touched.
- **Lightweight guard (no subagent call):** the scope is two SQL builders, id-returning selectors, a script harness library with a thin runner, and tests. No new external service, queue, Lambda, data entity, column, dependency or infrastructure. The one thing the sweep did not spell out is the meaning of "writer credential": no variable by that name exists in the code (checked: the nearest precedents are `DEDUP_REVIEW_APPLY_DATABASE_URL`, a write role held in a separate GitHub environment, `PROD_READONLY_DATABASE_URL`, and "point `DATABASE_URL` at the database to change"). That is a decision of this story, not a missing prerequisite, and is Design Decision 4. No fresh Gate 1 or Gate 3.
- **Gate 2 (UI complexity and reusability): not applicable.** The story has no UI, no component, no hook, no screen and no copy. No split.
- **Also carried from the readiness report ("AC corrections" for stories this one feeds):** 11.7 and 11.12 cap the rows each run handles (they share the sweep Lambda's 300 s budget) and say whether a null `highlight_rules_version` counts as older; 11.16 chooses its pins with `isOnlineOnlyPlace(text, keywords)`; 11.21 calls the keywords step through the `callVendor` adapter, never Gemini directly. None of that is built here, but the selector and harness must make those uses possible (the selector takes a `now`, returns ids that a caller can slice, and the harness plan step may return a capped list).

### Design Decisions

Each is a real fork. They are repeated, with options and a recommendation, in the Pre-Coding Approval Gate for explicit confirmation before coding starts. The draft of the story assumes the recommended option in every one.

1. Where the rule lives and how it is split (SQL builder vs pure function vs backend selector).
2. Whether "active" has a weekday guard.
3. Soft-deleted events and the injected `now`.
4. What "the writer credential" is.
5. The local-only guard for tests.
6. The rollback copy: a file or a backup table, and where the file goes.
7. The harness shape and what it can change.
8. Which consumers use the harness and which only the selector.
9. Whether the existing `backfill-overnight-end-dates.ts` moves onto the harness.
10. What a dry run prints.
11. Test fixtures and hygiene.

### Data Type Compatibility & Migration Requirements

**No changes required.** The story reads `schedules.event_start_date`, `schedules.event_end_date` (both `date`, the start is `NOT NULL`), `schedules.timezone` (`text`), `schedules.timezone_status` (enum `RESOLVED` / `NEEDS_CLARIFICATION`, nullable) and `events.deleted_at`, and passes them to the existing `schedule_past_cutoff_date` SQL function (migration 0090, `timestamptz`, `text`, `text`, `integer`). No column, enum, GraphQL type, shared type or TypeScript model changes, so no migration, no backfill and no codegen diff. Dates stay `YYYY-MM-DD` strings in TypeScript; the rollback file stores `date` values as the same strings and `timestamp` values as an explicit ISO form (Design Decision 7). Verification: the fixture tests of AC 3 and the round-trip test of AC 5(d) prove the end-to-end alignment.

### Current code state, what changes, and what must be preserved

- **`packages/graphql-select/past-cutoff-sql.ts`.** Today `buildPastCutoffDateSql(cutoff, timezoneCol, timezoneStatusCol)` takes `{ instant, hidePastEventsAfterDays }` and the schedule's time-zone columns, and emits `schedule_past_cutoff_date($instant::timestamptz, tz, tz_status::text, $days::integer)`. The SQL function (migration 0090) uses the schedule's zone only when `timezone_status = 'RESOLVED'`, and UTC otherwise, including for an invalid zone name. **Changes:** nothing in this file. **Preserve:** its behaviour and its tests; the new module only calls it.
- **`packages/graphql-select/drizzle-where.ts`** (`overlaps` case) is the list's form of the same rule. It adds a weekday guard on `applicableDaysOfWeek`. **Not changed.**
- **`resolvers.ts`, `isPastEvent` (~line 3798).** The complementary form: `daterange(start, COALESCE(end, start), '[]') && daterange(cutoff, NULL, '[]')`, with **no** weekday guard. **Not changed.** (Story 11.13 owns moving the raw-date readers to the display columns.) The selector's "active" at zero grace days equals the negation of `isPastEvent`'s date test; the consistency test (AC 3) pins that.
- **`packages/graphql-select/active-only.ts`.** `activeOnly(table)` is mandatory for tables with `deletedAt` under the AD-8 lint invariant. `events` has `deleted_at`; **`schedules` has no `deleted_at`**, so it must not be wrapped (a schedule is removed with its event, `ON DELETE CASCADE`).
- **`apps/backend/scripts/backfill-overnight-end-dates.ts`** and **`src/lib/events/backfill-overnight-end-dates.ts`.** The only backfill precedent: a find function, then an apply function in one transaction with a per-row guard (the update re-checks the end date it planned from), `--apply` flag, no rollback copy, runs against whatever `DATABASE_URL` points at. **Changes:** nothing (Design Decision 9). **Preserve:** the per-row-guard pattern, which the harness adopts.
- **`apps/backend/src/lib/events/dedup-review-export.ts`.** Has `runInReadOnlyTransaction` (`REPEATABLE READ, READ ONLY`) and `runInWriteTransaction` (`READ COMMITTED`, `lock_timeout` 15 s, `statement_timeout` 120 s, search path `public, extensions`). The harness uses the same ideas with its own small helpers, so a generic harness does not import from a dedup feature module (Design Decision 7).
- **`apps/backend/src/db/client.ts`.** One module-level `db` built from `DATABASE_URL` at import, `max: 1`, `prepare: false`. The writer connection must **not** reuse this singleton, so the harness opens its own client from the writer variable through an injected factory.
- **`apps/backend/scripts/run-tests-with-row-count-ratchet.ts`** (Story 0.51). `pnpm --filter backend test` fails if any table holds more rows afterwards. This is why the rollback copy is a file, not a backup table (Design Decision 6), and why every fixture is removed in cleanup.
- **`apps/backend/src/schema/events-past-cutoff-timezone.test.ts`.** The DB fixture pattern for cutoff tests: far-future fixture years such as 2033, a name prefix, cleanup. Model the new tests on it.
- **Package rules (`project-context.md`).** `packages/domain` is pure (no drizzle, no Node-only code, 100% coverage); DB-coupled query builders live in `packages/graphql-select` or `apps/backend`; graphql-select tests are `tsx --test` with pure SQL-shape checks; DB-executing tests live in `apps/backend` (node:test). Epic 11/12 block: read it before touching schedules or the list query; this story does not change them.

### Hand-off to the consumers

| Consumer | Uses | Notes for its story |
|---|---|---|
| 11.7 recompute step (sweep Lambda) | selector (condition or ids) | Runs in the Lambda, so no local rollback file. It caps the rows it handles per run (300 s budget) and says whether a null `highlight_rules_version` counts as older. Design Decision 8. |
| 11.11 layer-1 backfill | selector + harness | Operator-run script. |
| 11.12 display-flag sweep (sweep Lambda) | selector (condition or ids) | As 11.7. |
| 11.15 layer-2 backfill (local Claude session) | selector + harness | Dry run lists posts worth re-scraping for the owner to pick; images are blurred locally (owner answer Q2). |
| 11.16 clear online-only pins | selector + harness | Chooses pins with `isOnlineOnlyPlace(text, keywords)`. |
| 11.21 re-geocode of active schedules | selector + harness | Calls the keywords step through `callVendor`; applies `shouldInheritAccountDefaultLocation` itself for a schedule with no text (Story 11.19, Decision 6). |

**Verified column types of the per-row guard (review decision, 2026-11-29).** Supported, each covered by a local-database test (apply, restore, guard skipping a changed row): text, date, number (double precision), boolean, jsonb (object) and text array. Refused at plan time (exit 2, error names the column, never a value): `timestamp` / `timestamptz` (millisecond `Date` in JavaScript against microseconds in Postgres) and `json` (not `jsonb`). jsonb matches both stored forms: the application's drizzle write path stores an object as a jsonb STRING (double encoded; production `schedules.location_details` holds only that form, 6,201 non-null values read 2026-11-29) and raw SQL stores a real object; a write keeps the form the row has. Restoring from NULL on a row that held a real object writes the string form (a NULL carries no form; production has no object rows).

**Contract for a script's author (review patch):**
- A definition must write only through the executor the harness gives it, never through the module `db` of `src/db/client.ts` (that writes through `DATABASE_URL` and bypasses the writer credential and the rollback copy). The runner imports the definition module before any refusal check, so import-time side effects also run before a refusal.
- `--rollback-dir` outside `apps/backend/.data-script-rollback/` is not git-ignored.
- The runner `scripts/run-data-script.ts` has no test of its own (thin, accepted).

**Race-pack step of 11.11 (gate note):** the harness is update-only (Design Decision 7). The race-pack step feeds events through the 11.10 matcher, which can add suggestion rows or merge events, so create-story 11.11 must decide how that step writes: the existing matcher and merge path with its journal, or an extension of the harness (inserts and deletes would need their own rollback encoding).

The selector returns "active" at the moment of `now`; a script that runs over several minutes passes one `now` for the whole run so the dry-run list and the apply list agree.

### Project Structure Notes

- `packages/graphql-select/` gains `active-sql.ts` and `active-sql.test.ts` (flat layout, like `past-cutoff-sql.ts`).
- `apps/backend/src/lib/data-scripts/` is a new directory (library code, unit-testable, no process exit, no `process.env` reads inside the core; the environment, argument list, connection factory and clock are parameters).
- `apps/backend/scripts/` gets only the thin runner. `apps/backend` is built with `tsc` and `module: NodeNext`, so relative imports use the `.js` suffix.
- Tests use `node:test` (backend) and `tsx --test` (graphql-select).
- No new package, no change to `turbo.json` or CI.

### References

- `_bmad-output/planning-artifacts/epics.md`: Story 0.55 (lines ~1359-1372); consumers 11.7, 11.11, 11.12, 11.15, 11.16, 11.21.
- `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md`: G3-1, Q3 and the owner answers.
- `_bmad-output/planning-artifacts/story-content-structure.md`, `story-split-gate.md`; `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md` (slice C1).
- `_bmad-output/project-context.md` (Epic 11/12 block; testing and code-organization rules); PRD `prds/festgrid-prd-2026-07-10-2047/prd.md`.
- `packages/graphql-select/past-cutoff-sql.ts`, `past-cutoff-sql.test.ts`, `active-only.ts`, `drizzle-where.ts`; `packages/database/migrations/0090_bug_096_schedule_past_cutoff_date.sql`; `packages/database/schema.ts` (`schedules`, `events`).
- `apps/backend/scripts/backfill-overnight-end-dates.ts`, `src/lib/events/backfill-overnight-end-dates.ts`, `src/lib/events/dedup-review-export.ts`, `src/db/client.ts`, `scripts/run-tests-with-row-count-ratchet.ts`, `src/schema/events-past-cutoff-timezone.test.ts`.
- `docs/infrastructure/3-database.md` (read-only and write role docs); Story 11.19 file (format and decisions this story builds on).

## Global Rules References

- [x] `_bmad-output/project-context.md` (read; "Planned changes in flight: Epic 11 and Epic 12" block applied)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] `_bmad-output/planning-artifacts/story-split-gate.md` and the Epic 11 readiness sweep
- [x] Architecture spine (`festgrid-architecture-spine.md`): AD-8 (`activeOnly`), AD-32 (no Gemini call is made here), AD-60 (domain functions pure with 100% tests: not triggered, no domain function is added, see Design Decision 1)
- [x] Infrastructure docs: checked, no diagram update needed (`docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` change only when a service, queue, Lambda, scraper, database, host or major library changes; none does)
- [x] PRD (`prd.md`): no functional requirement changes; the story is tooling

## Implementation Plan (Rule-Compliant)

- **File Change Plan** (the dev agent stages these files by name, nothing else)
  - `packages/graphql-select/active-sql.ts` (new), `active-sql.test.ts` (new), `index.ts` (export).
  - `apps/backend/src/lib/data-scripts/active-selector.ts` (new) + `active-selector.test.ts` (new).
  - `apps/backend/src/lib/data-scripts/data-script-harness.ts` (new; types, argument parser, credential check, plan/apply/restore) + `data-script-harness.test.ts` (new); a separate `rollback-file.ts` (+ test) if the gate approves the split.
  - `apps/backend/scripts/run-data-script.ts` (new, thin runner).
  - `apps/backend/src/lib/test-support/assert-local-database.ts` (new, Design Decision 5) + its test.
  - `.gitignore` (one line for the default rollback directory).
  - Docs: `docs/infrastructure/3-database.md` (write-role section, one short paragraph), `_bmad-output/project-context.md` (one line in the Epic 11 block).
  - **Not touched:** `epics.md` (no gap found; the consumers' `Depends` already name 0.55), `backlog.yaml`, `resolvers.ts`, `drizzle-where.ts`, `past-cutoff-sql.ts`, any `.graphql`, any migration, `apps/backend/src/env.ts`, `apps/backend/src/db/client.ts`, `backfill-overnight-end-dates.*`, `docs/infrastructure/architecture-diagram.md`, IaC, GitHub workflows.
- **Rule Mapping**
  - One cutoff, never re-implemented → AC 1; BUG-096 complement rule in `past-cutoff-sql.ts`.
  - `activeOnly(events)` on the soft-deleted table, no wrapper on `schedules` → AD-8 and the lint invariant; Design Decision 3.
  - Pure date rule vs DB-coupled builders → package rules in `project-context.md`; Design Decision 1.
  - Row-count ratchet and test cleanup → Story 0.51; AC 3, 5, 8; Design Decisions 6 and 11.
  - No production, no writer credential, no AWS, no real data in tests → owner requirements 1 to 3 and the cloud-session rules; AC 5, 6, 8; Design Decisions 4 and 5.
  - Dry run by default, apply refused without the credential, rollback copy, restore → owner backfill rule (2026-11-26); AC 4.
  - Environment values never printed → cloud-session rule; AC 4, 5(h); Design Decision 10.
  - Planning isolation: this story file is the only planning output; code lands in the dev-story step after the gate.
- **Verification Plan**
  - Unit: `pnpm --filter @festgrid/graphql-select test` (SQL shape); `pnpm --filter @festgrid/backend test` (selector fixtures, harness tests, row-count ratchet must pass).
  - Static: `tsc` and lint for `graphql-select` and `backend`; the AD-8 lint invariant passes on the new SQL; no GraphQL codegen diff; no migration file.
  - Runtime evidence (local database only): the dry-run test shows the fixture snapshot unchanged, no rollback file, and a write inside the dry run failing at the database; the round-trip test shows every changed row restored; the refusal test shows the connection factory never called.
  - Hygiene checks: `git status` lists only the planned files; grep of the new files and the captured test output finds no connection string, no real name or caption; no `.env` file was read.
  - Not run, by design: anything against production, a real writer credential, AWS, or any non-local host.

## Pre-Coding Approval Gate

**Approval state: APPROVED 2026-11-29 (recorded below).** Each decision lists the options, the consequence of each and a recommendation; the story above is drafted on the recommended option of each.

- [x] Scope confirmation (the eight ACs; no consumer script is written here; no data changes; nothing runs against production)
- [x] Architecture and boundary confirmation (SQL builders in `packages/graphql-select`, selectors and harness in `apps/backend`, no domain function, no migration, no GraphQL, no IaC)
- [x] Testing plan confirmation (local database only, injected synthetic environment, far-future fixtures, row-count ratchet respected)
- [x] Design decisions 1 to 11 answered (below)
- [x] Explicit human approval state: **APPROVED 2026-11-29**.
  - How: the owner delegated gate answers for slice C1 to the supervising local Claude Code session, typing the delegation in the cloud session (`session_017B8j2afZ11VACLSEQAe8AH`) and in the local session, and asked to be consulted only on new decisions. None of these eleven points was new, so the owner was not asked.
  - Decided by the local session: option A for Design Decisions 1 to 11, checked against the owner's backfill rule of 2026-11-26 and the Epic 11 consumer stories. A merged event has `deleted_at` set (`merge-events.ts`), so Decision 3 also excludes merged events; state this in a test name or comment.
  - One correction to Decision 7: "no consumer needs inserts or deletes" is not certain. The race-pack step of Story 11.11 feeds events through the 11.10 matcher, which can add suggestion rows or merge events. The v1 harness stays update-only; **create-story 11.11 must decide how that step writes** (the existing matcher and merge path with its journal, or an extension of the harness). Put this line in the hand-off notes.
  - The owner can overrule any point at pull request review.
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted (Gate 1 and 3: Epic 11 sweep, this story is the prerequisite it created; Gate 2: not applicable, no UI)

### Design decisions to confirm

**1. Where the rule lives and how it is split.**
- Option A (recommended): the SQL builders (`buildActiveScheduleCondition`, `buildActiveEventCondition`) in `packages/graphql-select/active-sql.ts`, because they wrap `buildPastCutoffDateSql` and the AD-8 `activeOnly` helper that already live there; the id-returning functions (`selectActiveScheduleIds`, `selectActiveEventIds`) and all database tests in `apps/backend/src/lib/data-scripts/`, with an injectable executor and `now`. No domain function, because the date arithmetic is in SQL (one cutoff, never re-implemented).
- Option B: also add a pure `isScheduleActive(schedule, now)` in `packages/domain` for the date rule (the epic AC allows "`packages/domain` for the pure date rule"). Rejected as the default: it would be a second implementation of the cutoff in TypeScript (time-zone handling, `RESOLVED` status, invalid zones) that can drift from migration 0090; it only makes sense if a consumer must decide in memory without a query, and none of the six does today. Choose B only if you want that; it would carry the 100% domain coverage rule and need a parity test against the SQL.
- Option C: put everything (builders and selectors) in `packages/graphql-select`. Rejected: that package's tests are pure SQL-shape checks without a database, so the fixture tests of AC 3 could not live next to the code.

**2. Does "active" have a weekday guard?** (The list's `overlaps` adds a guard on `applicableDaysOfWeek`; `isPastEvent` has none.)
- Option A (recommended): no guard, the literal owner rule ("end date, else start date, is not past"). A recurring schedule that skips today is still active until its end date; backfills should reach every event the user can still open.
- Option B: add the list's weekday guard, so a schedule not running today is not active. Rejected: the owner's rule does not mention it, `isPastEvent` has none, and a backfill that skips a Saturday-only event on a Tuesday would leave it stale until Saturday.
- Consequence either way: the choice is pinned by a test (AC 3).

**3. Soft-deleted events and the clock.**
- Option A (recommended): exclude soft-deleted events (`activeOnly(events)`, so their schedules are excluded too) and take `now` as an injected parameter that defaults to the current instant. A backfill should not touch deleted events, and an injected clock makes the fixture tests and the dry-run/apply lists deterministic.
- Option B: include soft-deleted events (pure date rule only). Rejected: Epic 11 backfills would spend Gemini or geocoding cost on rows no one can see.
- Option C: keep the clock internal (`new Date()` inside). Rejected: the "ended yesterday / ends today" tests would be time-of-day dependent.
- Note: an event with no schedule is never active under any option.

**4. What "the writer credential" is.** No variable of that name exists today; the precedents are `DEDUP_REVIEW_APPLY_DATABASE_URL` (a write role in a separate GitHub environment), `PROD_READONLY_DATABASE_URL` (read only) and "point `DATABASE_URL` at the database".
- Option A (recommended): a dedicated variable, `DATA_SCRIPT_WRITER_DATABASE_URL`, holding the connection string of a role that may write. A dry run reads only the normal `DATABASE_URL` (it can be a read-only role, which must have `BYPASSRLS`; owner decision 2026-11-29); `--apply` and `--restore --apply` read only the writer variable and never fall back to `DATABASE_URL`, so a stray `DATABASE_URL` pointing at production can never be written to by accident. The harness reads it from an injected environment object; only the thin runner passes `process.env`. It is not added to `apps/backend/src/env.ts` (that file is the Lambda runtime environment, and this variable must never exist there). Tests inject a made-up value pointing at the local database through a connection factory.
- Option B: `DATABASE_URL` plus an extra flag or acknowledgement (for example `--i-have-the-writer-credential`). Rejected: a flag is not a credential; `--apply` would work against whatever `DATABASE_URL` points at, which is how the overnight script behaves today.
- Option C: reuse `DEDUP_REVIEW_APPLY_DATABASE_URL`. Rejected: it names a different job and a different GitHub environment; sharing it would widen who can run any data script.
- Option D: check the connected role's privileges (for example refuse unless the role can write) instead of a variable. Can be added later as a second check; not enough alone, because a superuser connection string in `DATABASE_URL` would pass it.
- Follow-up if A is approved: the variable name is documented in `docs/infrastructure/3-database.md`; how the owner stores it (local `.env.local`, a secret manager) is the owner's, and this story neither reads nor sets it.

**5. The local-only guard for tests.**
- Option A (recommended): a test-support helper, `assertLocalDatabase()`, that every new DB test calls first; it refuses unless the host of `DATABASE_URL` is `localhost`, `127.0.0.1`, `::1` or a unix-socket path, and its error message never contains the connection string. The harness itself stays general (it must be able to run against production later, on the owner's go-ahead); only the tests are pinned to local.
- Option B: also add a `--require-local` flag to the harness runner for operators. Cheap, but adds a code path no consumer needs; can be added when one asks.
- Option C: no guard, rely on the developer's environment. Rejected: the owner's requirement is that this story is testable on the local database only, and the guard turns that into a failing test instead of a habit.
- Out of scope either way: any change to existing tests.

**6. The rollback copy: medium and location.**
- Option A (recommended): a JSON file, written before the first update, `0600`, with a version number, script name, run time, and for each changed row the table name, id, and the changed columns' before and after values. Default directory: a git-ignored folder (`apps/backend/.data-script-rollback/`, one `.gitignore` line), overridable with `--rollback-dir`; the file name carries the script name and a timestamp; the path is printed. A file needs no migration, does not conflict with the row-count ratchet (Story 0.51 fails the suite if a table holds more rows), and travels with the operator's machine, which is where the apply runs. Rollback files can hold real event values, so they are never committed (git-ignored) and never printed.
- Option B: a backup table in the database (for example `data_script_backups`). Rejected as the default: it needs a migration and a new table, grows production data, and trips the row-count ratchet in every test that applies. Its upside is that the copy sits next to the data; the harness can grow a second sink later, since the sink is a parameter.
- Option C: both. Rejected for v1 (two code paths, two sets of tests).
- Consequence of A: a copy exists only where the apply ran; an apply from a CI job or a Lambda has no durable file system, which is why the sweep steps use the selector only (Decision 8).

**7. The harness shape and what it can change.**
- Option A (recommended): a library in `apps/backend/src/lib/data-scripts/` plus a thin runner in `apps/backend/scripts/`. A script is a `DataScriptDefinition`: a `name`, the tables it may change (an explicit map, so restore knows which tables a file may name), and a `plan(executor, context)` that returns `PlannedChange[]` (table, id, outcome label, the changed columns' before values and after values). The harness owns the modes, the credential check, the read-only dry run, the rollback file, the one write transaction (with the same `lock_timeout` and `statement_timeout` as the dedup apply, and `public, extensions` on the search path), the per-row guard (`UPDATE ... WHERE id = ? AND <planned columns equal their before values>`) and restore. v1 supports updates of existing rows only (no insert, no delete), and column values that are JSON-safe (strings, numbers, booleans, null, arrays and objects, and `Date`, written as a tagged ISO form); any other value is rejected at plan time with a clear error. The core reads no `process.env`, does not call `process.exit`, and takes the clock, environment, argument list, connection factory and rollback sink as parameters (testable, and reusable from another runtime). The harness has its own few lines for the read-only and write transaction wrappers rather than importing them from `dedup-review-export.ts`, so a generic harness does not depend on a feature module (the dedup code is not refactored).
- Option B: a base class or a CLI framework (commander and the like). Rejected: a new dependency and more surface for six small consumers.
- Option C: also support inserts and deletes in v1. Rejected: no consumer needs them (11.11, 11.15, 11.16 and 11.21 update existing rows); the first one that does can extend the format, which carries a version number.

**8. Which consumers use the harness and which only the selector.** The recompute (11.7) and healing (11.12) steps run inside the existing `job-engine-sweep` Lambda, which has no durable file system, no operator at a terminal and no `--apply` flag.
- Option A (recommended): the epic's "used by" is read as: 11.11, 11.15, 11.16 and 11.21 (operator-run scripts) use the selector **and** the harness; 11.7 and 11.12 (Lambda sweep steps) use the **selector** (the id list or the SQL condition) and keep their own batch cap; if either needs a first one-off catch-up run by an operator, that run goes through the harness. The AC text is satisfied, and the story records the distinction so 11.7 and 11.12 do not invent a file-based rollback inside a Lambda.
- Option B: make the harness core fully runtime-agnostic and require 11.7 and 11.12 to use it too, with a database-backed rollback sink. Rejected: needs a backup table (see Decision 6 B) and a migration this story does not ask for.
- Option C: drop 11.7 and 11.12 from the consumers. Rejected: they need the selector and the epic names them.

**9. The existing overnight backfill script.**
- Option A (recommended): leave `backfill-overnight-end-dates.ts` and its lib untouched. It is a one-off that is already described as such; moving it would change a script that works and is not part of any consumer story.
- Option B: migrate it onto the harness so the only backfill in the repo has the same safety. Reasonable follow-up; costs a second review surface here. Can be done as a separate story.

**10. What a dry run (and an apply) prints.**
- Option A (recommended): counts by outcome (for example: `planned`, `would-skip`, `applied`, `skipped-changed-since-plan`), the ids of the affected rows in a capped list (the first 50 per outcome, with the total), the rollback file path on apply, and the mode banner (`DRY RUN: nothing was written`). Never a column value, a caption, a name or a connection string. The planned values exist only in the rollback file on apply. Exit codes: `0` success (including a dry run), `2` refused (credential missing, usage error), `1` any other failure.
- Option B: also print the before and after values in the dry run so the owner can review them. Rejected as the default: values can be real event names and captions, which must not reach logs or shared terminals; a consumer script may add its own non-sensitive summary (dates and counts) in its own output.
- Option C: print all ids without a cap. Rejected: a six-figure id list buries the counts; the full list is in the rollback file after apply.

**11. Test fixtures and hygiene.**
- Option A (recommended): made-up events and schedules in a far-future year (2033 and 2034), a fixed name prefix, one fixed `now` per test file, cleanup in `after`, rollback files in an operating-system temporary directory removed in cleanup, and a final assertion that the fixture tables hold no more rows than before. The harness tests use a made-up test definition that changes a schedule's end date, so no real script is needed.
- Option B: a dedicated test database or schema. Rejected by the owner's earlier decision (Story 0.49: no dedicated test database, schema or template copy).

## Testing Requirements

- [x] Unit tests: SQL shape of the two builders (`graphql-select`); the argument parser, the credential check and the rollback-file format and validation (`backend`).
- [x] Integration tests (local database only): the selector fixture matrix and list-complement test; the harness dry run, apply, rollback round trip, restore, per-row guards, failed-write and failed-transaction cases.
- [x] Component tests: none (no UI).
- [x] Accessibility tests: none (no UI).
- [x] E2E tests: none required (no route, control or screen).
- [x] Row-count ratchet: each new test file passed through the row-count ratchet with no table holding more rows afterwards (per-file runs, as the whole-repo run exceeds the session limit).
- [x] Hygiene: no environment value printed, no `.env` read, no real data in fixtures, no connection to a non-local host.

## Deliverables Checklist

- [x] `buildActiveScheduleCondition` and `buildActiveEventCondition` exported from `@festgrid/graphql-select`, SQL-shape tested
- [x] `selectActiveScheduleIds` and `selectActiveEventIds` with injected executor and `now`, fixture-tested on the local database
- [x] The harness: dry run default (read-only transaction), `--apply` refused without the writer credential, rollback file written before the change, one guarded transaction, `--restore`
- [x] Thin runner in `apps/backend/scripts/`
- [x] Local-only test guard and the git-ignored rollback directory
- [x] Docs: writer variable and harness contract (JSDoc, `3-database.md`, project-context line)
- [x] Consumers' `Depends` lines verified; hand-off table kept in Dev Notes
- [x] Dev Agent Record filled in

## Out of Scope

- Any consumer script or step: 11.7, 11.11, 11.12, 11.15, 11.16, 11.21 (they use this story's output).
- Any run against production, any real writer credential, AWS, or a non-local database; any data change.
- Migrating `backfill-overnight-end-dates.ts` onto the harness (Design Decision 9).
- A database-backed rollback sink or a backup table (Design Decision 6); inserts and deletes in the harness (Design Decision 7).
- A per-run row cap in the harness (the sweep steps own their caps; a script's plan step may return a capped list).
- Changing `isPastEvent`, the list's `overlaps`, or moving raw-date readers to the display columns (Story 11.13).
- Any GraphQL, migration, IaC, workflow or `apps/backend/src/env.ts` change.
- Editing `backlog.yaml` or `epics.md`.

## Definition of Done

- [x] All acceptance criteria satisfied
- [x] Required tests passing (`graphql-select`; the new `backend` files through the row-count ratchet, per-file)
- [x] Type checks passing for touched packages (`graphql-select`, `backend`); eslint clean on the touched backend folders (`src/lib/data-scripts`, `src/lib/test-support`) and `lint:invariants`; the whole-repo lint and test suites are not run in this environment (CI)
- [x] No GraphQL schema or codegen diff; no migration file; no new dependency
- [x] No environment value printed, no `.env` file read, no connection to a non-local host during the work
- [x] Docs of Task 5.1 updated in the same change
- [x] Committed on `claude/slice-c1` (never on master), named files staged only, sprint status moved by the workflow tools; nothing pushed, merged or opened as a pull request without the owner's instruction

## Completion Status

- [x] Implemented 2026-11-29; status review (Pre-Coding Approval Gate approved the same day, see above)

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation and implementation)

### Debug Log References

- Implementation and review follow-up: DB tests ran on the LOCAL database only, each file through `run-tests-with-row-count-ratchet.ts`; no production database, AWS or writer credential was used, no environment value was printed and no `.env` file was read. The shell's connection setting was only classified (loopback host), never printed. Story creation itself (earlier) ran nothing against a database.

### Implementation Plan

- `graphql-select/active-sql.ts`: `buildActiveScheduleCondition` (COALESCE(end, start) >= `buildPastCutoffDateSql` at zero grace days, no weekday guard) and `buildActiveEventCondition` (`activeOnly(events)` plus EXISTS over schedules; this also excludes merged events, which carry `deleted_at`).
- `backend/lib/data-scripts`: `active-selector.ts` (sorted ids), `rollback-file.ts` (versioned JSON, mode 0600, `wx`, fsync), `data-script-harness.ts` (dry run in a REPEATABLE READ READ ONLY transaction; `--apply` only from `DATA_SCRIPT_WRITER_DATABASE_URL`; rollback file before the first update; one READ COMMITTED transaction, `lock_timeout` 15 s, `statement_timeout` 120 s; per-row guard `WHERE id AND columns = before`; `--restore` swaps before and after with its own rollback file; counts and ids only in output).
- `backend/scripts/run-data-script.ts`: thin runner; `test-support/assert-local-database.ts`: local-only guard used by every new DB test.

### Completion Notes List

- 2026-11-29 implementation: all eight ACs done, option A for decisions 1 to 11. Update-only harness; the race-pack hand-off note for 11.11 is in Dev Notes.
- Tests run (local database only, per-file, as the whole-repo run exceeds the limit): `graphql-select` suite 68 pass; backend `active-selector.test.ts` 15 pass, `data-script-harness.test.ts` 20 pass (includes parser tests), `rollback-file.test.ts` 9 pass, `assert-local-database.test.ts` 3 pass; each of these through `run-tests-with-row-count-ratchet.ts`, no table grew. The whole backend suite was not run (instructed). No unrelated failures seen in the files run.
- Checks (implementation): `tsc --noEmit` clean (backend and graphql-select), `pnpm lint` backend 0 errors (pre-existing warnings only) and `lint:invariants` clean, graphql-select lint clean with `--max-warnings 0`. Whole-repo suites were not run in this environment; per-file runs only.
- 5.2: the `Depends` lines of 11.7, 11.11, 11.12, 11.15, 11.16 and 11.21 in `epics.md` all name Story 0.55 (verified read only, not edited).
- Hygiene: no environment value printed, no `.env` read; harness tests use made-up marker strings for the connection settings and a factory that maps them to the local database; the dry-run write is refused by the database (SQLSTATE 25006).

- Story created 2026-11-29, `ready-for-dev` with the Pre-Coding Approval Gate pending. The create-story run stopped at the gate as instructed.
- 2026-11-29 review follow-up (decision A and C plus the required test, and patches 1 to 5): plan-time refusal of `timestamp`/`timestamptz` and `json` columns (error names the column, never a value; tested, including that no rollback file is written); the verified types (text, date, number, boolean, jsonb, text array) each have a local-database test; the hygiene test now forbids the fixture slug values; `assertLocalDatabase` treats an empty host as local only when `PGHOST` is unset, blank or local (test added; its comment says a tunnel to a remote database on `localhost` passes by design); the three contract lines are in Dev Notes and the harness JSDoc.
- **The jsonb guard NEEDED A FIX, and was fixed.** `schedules.location_details` written through the application's own drizzle path is stored as a jsonb string (`jsonb_typeof` = `string`, asserted in the test). The old guard (`column = <before>`) matched that string form but did NOT match a value stored as a real jsonb object (measured: 0 rows matched), so a script would have skipped every such row. The guard now accepts either form (`col = text::jsonb OR col = to_jsonb(text)`), and writes keep the row's form (a real object stays an object; a string or NULL gets the application's string form). Tests cover both forms: apply to a new value and to NULL, restore, and the guard skipping a changed row. Known limit: restoring from NULL on an object-form row writes the string form; a double-encoded string whose whitespace differs from compact JSON makes the guard skip that row (fail-safe, counted).
- Runs (local database only, per file through the ratchet, no table grew): `data-script-harness.test.ts` 29 pass, `assert-local-database.test.ts` 4 pass; `tsc --noEmit` backend clean; eslint on `src/lib/data-scripts` and `src/lib/test-support` clean. The whole-repo suite and lint were not run (limit).
- 2026-11-29: Gate approved by the supervising local session under the owner's delegation (option A for decisions 1 to 11, with a note on Story 11.11).
- No new prerequisite story key was added (Gate 1 and 3 came from the Epic 11 sweep; this story is the prerequisite that sweep created). `backlog.yaml` was not edited (forbidden by the invocation), so no backlog row was promoted.

### File List

- `_bmad-output/implementation-artifacts/0-55-add-one-active-event-selector-and-one-data-script-harness-for-backfills-and-sweeps.md` (new)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status moved by the workflow tool)
- `packages/graphql-select/active-sql.ts`, `active-sql.test.ts` (new), `index.ts` (export)
- `apps/backend/src/lib/data-scripts/active-selector.ts`, `active-selector.test.ts`, `rollback-file.ts`, `rollback-file.test.ts`, `data-script-harness.ts`, `data-script-harness.test.ts` (new)
- `apps/backend/src/lib/test-support/assert-local-database.ts`, `assert-local-database.test.ts` (new)
- `apps/backend/scripts/run-data-script.ts` (new)
- `.gitignore`, `docs/infrastructure/3-database.md`, `_bmad-output/project-context.md` (modified)

### Change Log

- 2026-11-29: story drafted from `epics.md` (Story 0.55), the Epic 11 readiness report (G3-1, Q3) and the owner's three extra requirements.
- 2026-11-29: review follow-up (column-type guard decision, jsonb guard fix, five patches); status stays review.
- 2026-11-29: independent re-review of PR #277 (three subagent layers) on branch `claude/0-55-rereview`: 10 patches with tests, 2 owner decisions open; status stays review.
- 2026-11-29: implemented the selector builders, the selectors, the data-script harness with rollback files, the runner, tests and docs; status review.
- 2026-11-29: review follow-up verified by the orchestrator (per-file ratchet runs: harness 29, assert-local-database 4, active-selector 15, rollback-file 9; graphql-select 68; tsc and eslint clean); status done.
