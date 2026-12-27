---
baseline_commit: 989ba4a8f9ed7ca9ef8828c2adc23d4202c18542
---

# Story 16.3: Tell clients when the event catalogue has changed

## Story Details

- Epic: 16 (Scout)
- Story ID: 16.3
- Story key: `16-3-tell-clients-when-the-event-catalogue-has-changed`
- Status: done
- Process tier: Full (migration, triggers, GraphQL schema)
- Slice: C21 (batch `s-C21`), one story, one code pull request (backend only; this story has no web half)
- Depends on: Story 16.1 (migration order only; `done`, migration A is `0115_good_masked_marvel`), the API pull request of Story 15.3 (`done`, the `history` branch of `Query.events` is on `master`), Story 16.4 (`done`, it exports `SCOUT_CONDITION_FIELDS`)
- Later stories that read this one: 16.9 (list store compares the version), 16.10 (Scout page). Stories 13.2 and 13.4 must raise `EVENT_SEARCH_RULES_VERSION` (contracts 12.2).

## Story

As a Scout user,
I want the app to know cheaply whether anything changed,
so that it can keep my list and still show new events.

## Acceptance Criteria

Source: `epics.md`, "Story 16.3" (the six criteria, kept in meaning; AC 1 to 6 below follow them in order); `scout-shared-contracts.md` 3.3, 7.1, 7.2, 11 and 12.1; spine AD-71; PRD FR163. Where this file and the contracts differ, the contracts win; a change to a shape is made in the contracts first, in the same pull request. AC 7 and 8 only spell out what the contracts and the owner's decisions already require.

1. **Migration B and what the triggers count.** Given migration B (generated after migration A is on `master`), then the table `event_catalogue_changes`, the function `record_event_catalogue_change()` and the five triggers are exactly those of contracts 3.3, with the base row `(0, 0)`, row level security on and no policy. A database test (real test database) proves: one row per writing transaction (a 50-row insert adds one row); an insert, a delete and a real change of a listed column count; an update of a column that is not listed, an update to the same value and a rolled-back transaction do not; of two overlapping transactions the one that commits last still raises the sum; a role with no right on the table can write events, schedules and posts and cannot write the table.
2. **Every real writer moves the version, the ones that must not do not.** Writes through extraction, a moderator correction, hide and restore, a merge and its undo, the pin repair and a plain SQL update each change the version. A favorite, a calendar addition, a view, a report, a highlight and an image do not.
3. **The field `EventConnection.catalogueVersion`.** It is read only when requested, in its own awaited statement before the search statement. A query-count test shows no extra statement for a list that does not ask. A failed read gives `null` (one log line) and the list is returned. `Query.discovery` and the `history` branch of `Query.events` give `null`.
4. **The 5-minute sweep folds the rows.** `compactCatalogueChanges` is a counted step of `JobEngineSweepSteps`, placed before `retention`. It folds every row except the base row into the base row in one statement and the sum does not change; two at once keep the sum; an error in it does not stop the other steps.
5. **A test keeps the column list honest.** A test fails when a field of `SCOUT_CONDITION_FIELDS`, the default visibility conditions or the default order reads a column that is missing from `CATALOGUE_CHANGE_COLUMNS`, and when the triggers in the database differ from that list. A report by the viewer is the one named exception (`isReportedByCurrentUser`: every card read checks it). The test covers the Scout fields, the default visibility and the default order only (readiness G1-5): it does not cover the other fields of the field map (price, venue type, description, subscription).
6. **The row-count harness folds the table.** `run-tests-with-row-count-ratchet.ts` folds `event_catalogue_changes` (through `compactCatalogueChanges`) before each of its two snapshots, because every test that writes an event now adds a row. The run time of the backend suite and of an extraction write is compared before and after the triggers, and both sets of numbers are recorded in this file (Completion Notes).
7. **Documentation.** `docs/infrastructure/2-backend.md` and `3-database.md` each get one own section for this story (another story's section is not overwritten), the Row Level Security list of `3-database.md` names the new table, and the sweep line of `docs/infrastructure/architecture-diagram.md` mentions the new step.
8. **Nothing else ships.** No web code, no GraphQL type beyond the one field, no new root field (`PUBLIC_ROOT_FIELDS` unchanged), no new Lambda, queue, rule, secret, library or setting, and no change to `lambdas/notifier.ts` (the daily Scout step is Story 16.6).

## Tasks / Subtasks

- [x] **Task 1: Start from a current master** (AC 1)
  - [x] `git fetch origin master`, merge `origin/master` into the working branch (merge, never rebase). Confirm that 16.1 (`0115_good_masked_marvel`), 16.4 (`SCOUT_CONDITION_FIELDS`) and 15.3 (history branch) are on it.
  - [x] Read the end of `packages/database/migrations/meta/_journal.json`. Migration B takes the next index after the newest on `master` (expected `116`). **Check the other open pull requests that add a migration** (`gh pr list`, look at their `packages/database/migrations` files); if another one lands first, delete the unmerged migration file, snapshot and journal entry and generate again (contracts 3, "Procedure").
- [x] **Task 2: Table, schema and migration B** (AC 1)
  - [x] `packages/database/schema.ts`: declare `eventCatalogueChanges` (`xact_id` `bigint({ mode: 'number' })` primary key, `n` `bigint({ mode: 'number' })` not null default 1; no `...timestamps`, no index, no other column), with a comment block that names every hand-written part (function, five triggers, row level security, base row).
  - [x] `pnpm --filter @festgrid/database run generate` (never hand-set `when` or the journal entry). Then hand-append to the generated SQL file, in this order, each separated by `--> statement-breakpoint`: `ENABLE ROW LEVEL SECURITY` with no policy; the base row `INSERT ... (0, 0) ON CONFLICT (xact_id) DO NOTHING`; `CREATE OR REPLACE FUNCTION public.record_event_catalogue_change()` (copy the SQL from contracts 3.3 verbatim, one statement) and `REVOKE ALL ON FUNCTION ... FROM PUBLIC`; the five triggers (`DROP TRIGGER IF EXISTS` then `CREATE TRIGGER`, so a second run is a no-op). Header comment in the style of `0114` / `0115` (what is hand-edited and why).
  - [x] The column lists of the three `UPDATE OF ... WHEN (...)` triggers are AD-71 rule 5, listed in "Migration B and the column list" below. No Supabase-only object: the same file runs on plain Postgres 16.
- [x] **Task 3: The code file `catalogue-version.ts`** (AC 3, 4, 5)
  - [x] Create `apps/backend/src/lib/events/catalogue-version.ts` with `EVENT_SEARCH_RULES_VERSION = 1`, `CATALOGUE_CHANGE_COLUMNS` (the one place the column list is written in code), `readCatalogueVersion()` and `compactCatalogueChanges()` as in contracts 7.2 (details in "The code file" below).
- [x] **Task 4: GraphQL and resolver** (AC 3)
  - [x] `apps/backend/src/schema/events.graphql`: add `catalogueVersion: String` to `EventConnection` with a comment (Story 16.3, null on `Query.discovery` and `history`).
  - [x] `resolvers.ts`, `Query.events` only (own lines; leave the `history` branch at the top and `discovery` untouched): when `getRequestedFieldNames(info).has('catalogueVersion')`, await `readCatalogueVersion()` as its own statement before the first statement that reads `events`, `schedules` or `posts` for the list, and put the value on every return of the flat and the windowed (`perDayLimit`) path, the early empty return included.
  - [x] Run codegen in `apps/backend` (and in `apps/web` if its generated schema file changes: generated files are never edited by hand, take either side on a conflict and run codegen).
- [x] **Task 5: Sweep step** (AC 4)
  - [x] `lib/job-engine/run-job-engine-sweep.ts`: add `compactCatalogue: () => Promise<number>` to `JobEngineSweepSteps`, to `defaultSteps` (`compactCatalogueChanges`) and to the `counted` list **after `recomputeHighlights` and before the `retention` call** (the `counted` loop already runs before `retention`), message `folded {n} catalogue change row(s) into the base row`. Update every object that builds a `JobEngineSweepSteps` (`run-job-engine-sweep.test.ts`; grep for others).
- [x] **Task 6: Row-count harness** (AC 6)
  - [x] `apps/backend/scripts/run-tests-with-row-count-ratchet.ts`: call `compactCatalogueChanges()` immediately before each `snapshotCounts()` (the "before" and the "after"), so the table stays at its base row (count 1 to 1). Keep the rest of the script unchanged. A fold that fails must fail the wrapper loudly (it must never hide a leak).
- [x] **Task 7: Database test for the table and triggers** (AC 1, 2) `packages/database/event-catalogue-changes.schema.test.ts` (or `apps/backend/src/lib/events/catalogue-version.db.test.ts`, whichever has the connections the cases need; see "Tests" below).
  - [x] The seven behaviours of AC 1, each with its negative.
  - [x] The writers of AC 2, through the real function where a precedent exists (table in "Tests").
- [x] **Task 8: Column-coverage test** (AC 5) `apps/backend/src/lib/events/catalogue-version.columns.test.ts` (design in "The column test").
- [x] **Task 9: Resolver tests** (AC 3) in `apps/backend/src/schema/` (a `catalogue-version.test.ts` beside the other query-count tests): not requested = no extra statement; requested = exactly one more, issued before the events select; failed read gives `null` and the list; `Query.discovery` and `history: true` give `null` when asked.
- [x] **Task 10: Sweep tests** (AC 4) in `run-job-engine-sweep.test.ts` (step is called before `retention`; a throwing step does not stop the others) and a database test of `compactCatalogueChanges` (sum unchanged; nothing to fold gives 0 and writes nothing; two at once over two connections keep the sum).
- [x] **Task 11: Time comparison** (AC 6) see "Cost evidence". Record the numbers and the commands in the Completion Notes.
- [x] **Task 12: Documentation** (AC 7) `2-backend.md` (new section "Catalogue version (Story 16.3)"), `3-database.md` (RLS list line, new section "Event catalogue changes (Story 16.3)"), `architecture-diagram.md` (the sweep line).
- [x] **Task 13: Verify** (AC 1 to 8) see the Verification Plan. Rebuild the dist of `packages/domain` and `packages/database` before the backend tests; run tests through the repo tooling (`run-check.ts`, `run-act-with-checks.ts`), not bare pnpm; compare with `mailbox-runner/test-baseline.json`.

### Review Findings

Code review 2026-12-27 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three read the four rule files). Acceptance Auditor: AC 1 to 8 met, migration SQL equals contracts 3.3. 0 decision-needed, 4 patch, 3 defer, 24 dismissed.

- [x] [Review][Patch] (medium) The base row is not recreated when the table is empty and nothing is folded: `HAVING count(*) > 0` skips the insert, so the doc comment of `compactCatalogueChanges` ("The base row is recreated if a seed emptied the table") and the test comment "the fold recreates the base row" are wrong for an empty fold. Harness consequence: on a database whose base row a seed removed, the first fold writes nothing, "before" counts 0 rows for the table, a test commits a write, the second fold then creates the base row and the ratchet reports a false 0 to 1 leak. Fix: insert the base row `(0, 0) ON CONFLICT DO NOTHING` before the "before" snapshot (harness) or inside the fold; correct the comment; make the test insert a fake row first and assert the base row comes back with the right sum. [apps/backend/src/lib/events/catalogue-version.ts:70-82, apps/backend/scripts/run-tests-with-row-count-ratchet.ts:105-115, apps/backend/src/lib/events/catalogue-version.test.ts:40-52] — fixed: the fold's insert now also runs when the base row is missing (`HAVING count(*) > 0 OR NOT EXISTS (...)`, `COALESCE(sum(n), 0)`), doc comment corrected, test rewritten (empty table, and fake row with missing base row).
- [x] [Review][Patch] (low) The test "two compactions at once over two connections keep the sum" asserts only `after >= before`, which a double-counted fold also satisfies, and its comment ("other test files write at the same time") contradicts `catalogue-version.writers.test.ts` ("one file at a time, so nothing else writes", exact `=== 1` deltas). Make the check able to fail (for example compare the base-row `n` plus the remaining rows of the test's own xids against what it inserted, or read `sum` inside a repeatable-read snapshot) and make the two comments agree with `--test-concurrency=1`. [apps/backend/src/lib/events/catalogue-version.test.ts:78-99] — fixed: exact `after === before` (suite runs one file at a time), comments agree with `--test-concurrency=1`.
- [x] [Review][Patch] (low) `measure-catalogue-trigger-cost.ts`: arguments are not validated (0, negative or NaN `writes` or `rounds` give NaN statistics), and the `finally` that re-enables the five triggers does one loop, so one failing `ALTER` leaves the rest disabled; re-enable each trigger separately and check `tgenabled` at the end. [apps/backend/scripts/measure-catalogue-trigger-cost.ts] — fixed: `positiveInt` validation, each trigger re-enabled on its own, every cleanup step separate, `tgenabled` checked at the end (exit 1 and a warning).
- [x] [Review][Patch] (nit) In `catalogue-version.columns.test.ts` the "named exception" JSDoc sits above `JOIN_KEYS` instead of the exception constant, and `findUncoveredColumns` is exported from a test file. [apps/backend/src/lib/events/catalogue-version.columns.test.ts] — fixed: JSDoc moved to `NAMED_EXCEPTIONS`, `findUncoveredColumns` no longer exported.
- [x] [Review][Defer] The column test covers only the Scout fields, the default visibility leaves and the default order (readiness G1-5). Visibility that sits outside the field map (for example `posts.deleted_at`, an account or post status, a schedule-level soft delete) is not introspected, so the docs' statement that only "other fields of the field map" are uncovered is narrower than the real gap; the default-order check reads rendered SQL by regex. Whether AD-71 rule 5 needs more columns is a spine question for the owner. — deferred, outside this story's contract
- [x] [Review][Defer] Nothing enforces that `EVENT_SEARCH_RULES_VERSION` is raised when matching or ordering changes without a data change (a forgotten bump means a client keeps a stale list). Stories 13.2 and 13.4 own the bump; a fingerprint ratchet over the condition builders is a candidate. — deferred, belongs to Epic 13
- [x] [Review][Defer] Client contract of `catalogueVersion` is not written down: `null` (failed read, `Query.discovery`, `history`) should mean "rebuild", and a client must store the version of the FIRST page only, since every page carries a value read before its own search. Also the read is an unindexed `sum(n)` on a public endpoint, so a stalled sweep lets the table grow with no alert. — deferred to Stories 16.9 and 16.10 (client use) and a sweep-log row count

### Review Findings (round 2)

Code review 2026-12-27, round 2, the last one (whole story diff `989ba4a..HEAD`; Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three read the three rule files). The four round-1 patches were checked in code and are really fixed: the fold recreates a missing base row (`OR NOT EXISTS`, test covers an empty table and a fake row with the base row removed; a present base row with nothing to fold writes nothing, shown by `xmin`); the two-connection test asserts `after === before`; `measure-catalogue-trigger-cost.ts` validates its arguments and re-enables each trigger on its own with a final `tgenabled` check; the column-test JSDoc and export are corrected. Acceptance Auditor: AC 1 to 8 met, migration SQL equals contracts 3.3 (function, base row, RLS, five triggers, column lists equal `CATALOGUE_CHANGE_COLUMNS`). 0 decision-needed, 3 patch (all low), 0 new defer, rest dismissed. Per the delegated answer for this batch ("Leave as action items", delegate: decider, `root-consultant-spec.md` 11.1; not the owner's own answer), nothing was patched by the review.

- [x] [Review][Patch] (low) The version read runs before the input validation of `Query.events`. `readCatalogueVersion()` is awaited at `resolvers.ts:3959`, but the `BAD_REQUEST` and `NOT_FOUND` throws (invalid filter, bad location) come later (about lines 4031, 4054, 4075, 4078). A public caller who sends an invalid request and asks for `catalogueVersion` still spends one statement on the single `max: 1` connection of the highest-traffic endpoint. AC 3 ("its own awaited statement before the search statement") is still met if the read moves to just before the first statement that reads `events`, `schedules` or `posts` for the list, after the validation. The Dev Notes line "the read sits right after the argument checks (before the auth probe...)" (Dev Agent Record, Implementation Plan) must then be reworded. [apps/backend/src/schema/resolvers.ts:3959]
  - Fixed (follow-up round 2): the read now sits right before the windowed-mode block, after `requireModerator`/`requireAuth` and every `BAD_REQUEST`, `BAD_USER_INPUT` and `NOT_FOUND` throw and before the first statement that reads `events`, `schedules` or `posts`.
- [x] [Review][Patch] (low) The contract text was not updated with the code (one finding, all places). `compactCatalogueChanges` now returns the number folded and recreates a missing base row (`HAVING count(*) > 0 OR NOT EXISTS (...)`, `COALESCE(sum(n), 0)`), but `scout-shared-contracts.md` 3.3 still gives the compaction statement as `SELECT 0, sum(n) FROM moved HAVING count(*) > 0` with no count and no base-row recreation (and its note that six concurrent folds were checked refers to that statement), and 7.2 gives the signature without saying so. The story says "where this file and the contracts differ, the contracts win; a change to a shape is made in the contracts first, in the same pull request". Anyone who copies the contract SQL loses the base-row guarantee and the harness's stable row count. Fix: put the shipped statement into contracts 3.3 (and the count in the 7.2 line), in this pull request. [_bmad-output/planning-artifacts/scout-shared-contracts.md:155 and 7.2]
  - Fixed: contracts 3.3 holds the shipped statement (count, base-row recreation) and its check note; the 7.2 line says it recreates the base row.
- [x] [Review][Patch] (low) Some tests assert less than their comments say (one finding, all places). (a) `catalogue-version.test.ts:101` says "every row is folded by exactly one of the two" but asserts `a + b >= manyXids.length`; the "folds every row" case asserts `folded >= FAKE_XIDS.length` (line 67): a double count shows only through the later `after === before`; state "at least" in the comment or compare with an exact count. (b) The "two compactions at once" case has no barrier, so on 40 small rows the two statements can run one after the other and the case passes without ever overlapping; hold one fold open in a transaction (or start both from a barrier) so the overlap really happens. (c) `schema/catalogue-version.test.ts:66-68` compares the first list call of the file (`without`) with the second (`withVersion`) as `without + 1`; the first call can carry one-off statements (anonymous bucket built inline, `user_settings`), so run one warm-up call first or compare with a second "without" call. [apps/backend/src/lib/events/catalogue-version.test.ts:67,87-110, apps/backend/src/schema/catalogue-version.test.ts:66-68]
  - Fixed: (a) exact fold counts (`folded === rows to fold`, `a + b === rows to fold`); (b) fold A is held open in a transaction and the test asserts fold B waits for its row locks; (c) a warm-up call before the compared pair, in the flat and the windowed case.

Dismissed (kept short): the `pg_get_triggerdef` regex of the column test (Postgres prints a row-wise `IS DISTINCT FROM` as one comparison per column, so the regex matches, and a non-match would fail the list comparison loudly); `SECURITY DEFINER` owner coupling (the function is created by the migration role, which owns the table; documented, no `EXCEPTION` block on purpose, owner decision); no INSERT trigger on `posts` (a post shows only through an event; `post_id` and `hashtags` are listed per AD-71 rule 5); cost numbers are one run each (recorded as such in the Completion Notes; far from the 20 % stop rule); `bigint({ mode: 'number' })` type invites a `SELECT *` (nothing does it, documented); a fold that fails in the harness hides the test exit code (the story requires it to fail loudly); SIGKILL between `DISABLE` and `finally` in the measurement script (manual local tool, warns on its next run); the JSON.stringify mock in the failed-read test (works today, brittle only if another `db.execute` on the path carries a column object); the lock taken while the migration creates the triggers (one-off, on the deploy). Informational, already covered by the round-1 defers: the version ignores per-user state and fields Scout never reads, and the client contract of `null` and of the first page's version belongs to Stories 16.9 and 16.10.

### Review Findings (round 3)

Code review 2026-12-27, round 3, the third and last (whole story diff `989ba4a..HEAD`, story files only; Blind Hunter, Edge Case Hunter, Acceptance Auditor; each read the three rule files `backend-database.md`, `security.md`, `testing.md`, as its own report states; this session read them too, plus `project-context.md`). The round-2 fixes were checked in the code and are really fixed: the version read sits after every `BAD_REQUEST`, `NOT_FOUND`, `requireAuth` and `requireModerator` throw (`resolvers.ts` about line 4153, pinned by the "invalid request spends no version statement" test); contracts 3.3 holds the shipped compaction statement (equal to `catalogue-version.ts`), the migration function, `REVOKE`, base row, RLS and five triggers equal contracts 3.3, and 7.2 says the base row is recreated; the fold tests are exact (`===`) and really overlap (fold A held open in a transaction); `measure-catalogue-trigger-cost.ts` validates its arguments and re-enables each trigger on its own. Acceptance Auditor: AC 1 to 8 met. 0 decision-needed, 5 patch (all low), 4 defer (new), rest dismissed. Per the delegated answer of round 1 ("Leave as action items", delegate: decider, `decisions/s-C21.md`; not an owner decision), nothing was patched by the review. There is no further round: these items went to the owner, who had them fixed (owner, 2026-12-27; see Completion Notes).

- [x] [Review][Patch] (low) Text that contradicts itself or the code (one finding, all places). (a) Completion Notes (this file, the line "With the triggers disabled for the timing run, this story's own 'version changes' cases fail by design (that run's 41 failures)") says the 41 failures of the disabled-trigger run are this story's cases, while the "Verification Plan commands run" and "round 2" Completion Notes say the same 41 are `infrastructure` (CDK asset bundling) failures and "none in the backend"; the "ratchet reported no leak in either run" line does not say the disabled run had failing tests, and `docs/infrastructure/3-database.md` (Cost bullet) quotes the 1,889 s of that run as the comparison with no caveat. Say plainly which failures belong to which run, and mark the 1,889 s as a run with failing tests. (b) Dev Notes "The code file" says the fold "is safe when two run at once (contracts 3.3, checked with six at once)", while contracts 3.3 now says the six-at-once check was made on the earlier statement. (c) The File List calls the read move "round 3" (`resolvers.ts`, `2-backend.md`), while the Review Findings, Completion Notes and Change Log call it round 2. (d) Completion Notes name 32 backend failures that "fail without it" and, a round later, "none in the backend", and never reconcile them with the `mailbox-runner/test-baseline.json` comparison that Task 13 and the Definition of Done ask for (the file only says the baseline "predates them"): state the final backend result once and the comparison once. [16-3 story file, Completion Notes and File List; docs/infrastructure/3-database.md; scout-shared-contracts.md 3.3]
- [x] [Review][Patch] (low) Some "must not move the version" and "moves it" cases assert less than they claim (one finding, all places). The highlight case asserts only that the sum did not rise after `recomputeStaleHighlights`, never that the event really was recomputed, so a no-op passes (the image case does assert the write); the report case does not assert that the report row exists; the moderator-correction, merge and undo cases assert `delta >= 1` while the file comment says single-writer deltas are exact. Add the proof that the writer ran, and use `=== 1` where the delta is one transaction. [apps/backend/src/lib/events/catalogue-version.writers.test.ts]
- [x] [Review][Patch] (low) The database test asserts exact sums on a database that other files may write to. `rise()` and the overlap case in `event-catalogue-changes.schema.test.ts` assert `before + 1` and `before + 2` against the global `sum(n)`; vitest runs the files of `packages/database` in parallel (the shared node config sets no `fileParallelism: false`), and any other file that commits an `events`, `schedules` or `posts` write while a case runs breaks the equality (the other files mostly write inside rolled-back transactions, so today this is a risk, not a seen failure). The backend counterparts rely on `--test-concurrency=1`; this package has no such guarantee. Pin the file to run alone (a `describe.sequential` does not help across files: use a project or `poolOptions`/`fileParallelism` for this file) or compare only the rows of the test's own transaction. Same cause, other place: the "fold B waits" case holds fold A open and asserts B is still pending after a fixed 400 ms, which proves nothing on a slow machine; read `pg_locks` or `pg_stat_activity` for B's wait instead, and await `bDone` in a `finally` so a failed assertion leaves no running statement. [packages/database/event-catalogue-changes.schema.test.ts; apps/backend/src/lib/events/catalogue-version.test.ts]
- [x] [Review][Patch] (low) `measure-catalogue-trigger-cost.ts` is weaker than its own safety claim. (a) The "local database only" guard is an unanchored regex over the whole URL (`/@(localhost|127\.0\.0\.1|\[::1\])[:/]/`), so a non-local URL that carries `@localhost/` in a query string or password passes, and the script then runs `ALTER TABLE ... DISABLE TRIGGER` and inserts there; parse the host with `new URL(url).hostname`. (b) The `finally` that re-enables the triggers does not run on SIGINT or SIGTERM, so Ctrl-C in a disabled phase leaves the five triggers off on the local database and later local writes silently stop moving the version; add `process.once` handlers that run the same re-enable step. (c) Round 0 always runs "off" first and is not discarded, so a cold start lands on the baseline; discard it or randomise the order, and word the "inside the noise" conclusion in the Completion Notes to match one run of 600 writes per state. [apps/backend/scripts/measure-catalogue-trigger-cost.ts]
- [x] [Review][Patch] (low) The column test reads `pg_get_triggerdef`, which does not show whether a trigger is enabled, and the post-merge check in the docs does not name it either; a trigger left disabled (as the measurement script does on purpose) would freeze the version while the list changes. Add `tgenabled = 'O'` for the five triggers to the database test of AC 1 and to the owner's post-merge check in `3-database.md` and the Verification Plan. [apps/backend/src/lib/events/catalogue-version.columns.test.ts or packages/database/event-catalogue-changes.schema.test.ts; docs/infrastructure/3-database.md]
- [x] [Review][Defer] The version follows data changes only, not time: `hidePastEventsAfterDays` and the viewer's day in the default order move a list with no write, and `EVENT_SEARCH_RULES_VERSION` moves only on a rule change, so a client holding the same string can keep an event that has since passed the cutoff until the next write or the cache's one-day limit (AD-72). Whether the date bucket belongs in the version is a spine question for the owner (AD-71 rule 3, Stories 16.9 and 16.10). — deferred, outside this story's contract
- [x] [Review][Defer] The counter has no epoch: after a table that is emptied and recreated at `(0, 0)`, or a database restore, the sum can return to a value a client already holds, and after a restore or `pg_upgrade` a transaction id can meet a leftover un-folded `xact_id` (`ON CONFLICT DO NOTHING`). AD-71 rule 8 already accepts "a bulk restore is not seen", bounded by the cache's one-day limit; an epoch in the base row is a spine change. — deferred, spine question
- [x] [Review][Defer] The version read has no timeout of its own and sits on the single `max: 1` connection in front of the search; a stalled pooler statement blocks the list until the Lambda limit, and the five row triggers are measured for one extraction write only (no bulk case: a backfill or pin repair over many schedule rows, `mergeEvents`, `ON DELETE CASCADE`). Both are performance questions for the owner (a statement timeout on the read; a statement-level trigger for insert and delete was ruled out by the contracts). — deferred, outside this story's contract
- [x] [Review][Defer] Minor, one place for all: `xactId` is typed `bigint({ mode: 'number' })` (a future `select *` would round ids above 2^53); `has_function_privilege` is tested for `public` only, not for the Supabase `anon`, `authenticated` and `service_role` default grants (a trigger function cannot be called through the REST API); the ordering test matches the SQL text with a regex; no test asks for `catalogueVersion` through an alias, a fragment or together with `totalCount`. — deferred, low

Dismissed (kept short): shard wrappers folding at once (each CI shard has its own database, `shard-plan.ts`); `FOR EACH ROW` cost (decided in contracts 3.3, "do not reopen"); the version being readable by anonymous callers (documented, a bare change count with no user data); a fold that throws before the tests start blocking the run (required: it must fail loudly); `TRUNCATE` and `session_replication_role = replica` not being seen (AD-71 rule 8, documented); one run per state in the cost evidence (disclosed in the Completion Notes, far from the 20 % rule); the base-row and fold behaviour, already checked in round 2. Informational: the Acceptance Auditor found no AC violation.

## Dev Notes

### Planned-changes block and read-before-edit list

- Read before editing: `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (this story touches `apps/backend` and `packages/database` and writes tests). The Epic 11 and 12 block applies in part: this story changes the list query (`Query.events`) and its sorting module is read, not changed. Read the block "Planned changes in flight" before touching `resolvers.ts` `events`; this story adds a field and one statement, it changes no condition, order or select.
- PRD: FR163 (cached event ids and the last-update value), Section 5 "`Query.events` is the highest-traffic endpoint" (the query-count check and "opening Scout with a valid cache must not run the search"). Grep, do not read the whole file.
- Spine: AD-71 is the whole story (read rules 1 to 8). AD-72 rule 6 and 7 say how a client uses the version (Story 16.9, not here). AD-58 rule 5 bans business rules in plpgsql: the function holds none. The spine's `PLANNED` markers are not edited by this story (same as 16.1).
- Decisions (owner, 2026-12-27, `decisions/s-C21.md`): scope is exactly Story 16.3; one pull request, backend only; no production database, AWS, writer credential or paid call, all evidence from a local Postgres or tests with made-up fixtures; **the Pre-Coding Approval Gate is the owner's, not delegated**; no merge to `master` by this story (a merge deploys production and runs the migration); migration B is generated after 0115 and after every other migration on `master` at that time; the sweep step is added in `run-job-engine-sweep.ts` as a counted step before `retention` and `lambdas/notifier.ts` is not changed (that belongs to Story 16.6); the trigger and its function must be light and must never make an event write fail, with the time comparison recorded in the story file; out of scope are the web half of 16.5, Stories 16.6, 16.8, 16.9, 13.2, 13.4 and all of Epic 15.
- Public repository: no caption, post URL, real account or event name, key or database URL in any file, test fixture or pull request. Fixtures use fictional names.

### Current code state, what this story changes, what must be preserved

- `apps/backend/src/schema/resolvers.ts` (UPDATE, `Query.events` at about line 3850): starts with the Story 15.3 `history` branch (`if (history === true || historyCursor != null) { ... return readViewHistoryPage(...) }`), which returns no version and **must stay the first thing in the function** (contracts 12.1). Below it: argument checks, the silent auth probe, `getOrCreateUserSettings`, `resolveRequestNow`, the `fieldMap` from `buildEventFieldMap`, the merged condition (`defaultVisibilityConditions` plus `activeOnly(events)`), then three returns: the windowed path (`perDayLimit`, an early `{ items: [], hasMore: false, totalCount: 0 }` at about line 4258 and a return at about 4336), and the flat path (about 4499, with `totalCount` read only when requested through `getRequestedFieldNames(info).has('totalCount')`, the pattern to copy). **Change:** one conditional statement and the field on every return. **Preserve:** the history branch, every condition, order, select and the `totalCount` laziness; the auth ratchet (`Query.events` stays optional-auth; no top-level `requireAuth` is added).
- `apps/backend/src/schema/events.graphql` (UPDATE): `type EventConnection { items hasMore totalCount discovery }`. Add the one field. `Query.discovery` returns `EventConnection` and builds `{ items, hasMore, totalCount, discovery }` itself (about line 4578): it gets no change, so the field is `null` there by default.
- `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts` (UPDATE): `JobEngineSweepSteps` (13 members), `defaultSteps`, `counted` list of 11 steps run in a loop with one `try`/`catch` each (a failing step logs and the loop goes on), then `retention`, then `announceEnded`. The new step goes at the end of `counted`. **Preserve:** the order of the existing steps, the per-step `try`/`catch`, `retention` after the loop, `announceEnded` last (it needs everything else in its final state).
- `apps/backend/scripts/run-tests-with-row-count-ratchet.ts` (UPDATE): `main()` does `snapshotCounts()` (before), runs the tests, sweeps `vendor_call_locks` and `profile_lookup_attempts`, then `snapshotCounts()` (after) and compares every table. It imports `db` from `../src/db/client.js`. **Change:** fold before each snapshot. **Preserve:** the argv pass-through, shard handling, the two existing sweeps, and the strict comparison of every other table.
- `packages/database/schema.ts` (UPDATE): after the Scout tables of 16.1 add `eventCatalogueChanges`. Preserve every export and the comment style.
- `apps/backend/src/db/row-level-security.test.ts` (UPDATE): the case "every table in the public schema has row level security enabled" covers the new table automatically; add `event_catalogue_changes` to `SERVER_ONLY_TABLES` (the base row means the owner connection sees at least 1 row, `authenticated` and `anon` see 0). No seeded row is needed.
- `packages/database/delete-order.ts` builds the delete order from foreign keys, so the new table (no foreign key) appears with no registration; run `delete-order.test.ts` and `seed.integration.test.ts` (a seed that empties every table must not leave the read broken: `readCatalogueVersion` uses `COALESCE(sum(n), 0)`, so a missing base row reads as 0, and `compactCatalogueChanges` recreates the base row through `ON CONFLICT`, also when nothing is folded).
- Must not change: `lambdas/notifier.ts`, `apps/web`, `packages/ui`, `packages/domain` (nothing is added there), `auth-surface.ratchet.test.ts`, the extraction prompt and schema, `buildDefaultEventDateOrder`, `buildEventFieldMap` (the column test reads them, it does not edit them).

### Migration B and the column list

Contracts 3.3 is the single source for the table, the function, the five triggers and the two statements (read and compaction). Copy the SQL from the contracts file, not from this story, so a later correction there is not missed. Summary of what must be true:

| Part | Contract |
|---|---|
| Table | `event_catalogue_changes (xact_id bigint PRIMARY KEY, n bigint NOT NULL DEFAULT 1)`; no other column or index; base row `(0, 0)`; RLS on, no policy |
| Function | `public.record_event_catalogue_change()`, `LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''`, inserts `(pg_catalog.pg_current_xact_id()::text::bigint, 1) ON CONFLICT (xact_id) DO NOTHING`, `RETURN NULL`; `REVOKE ALL ... FROM PUBLIC`; no business rule |
| Triggers | `trg_events_catalogue_insert_delete`, `trg_schedules_catalogue_insert_delete` (`AFTER INSERT OR DELETE ... FOR EACH ROW`); `trg_events_catalogue_update`, `trg_schedules_catalogue_update`, `trg_posts_catalogue_update` (`AFTER UPDATE OF <columns> ... FOR EACH ROW WHEN ((OLD.a, ...) IS DISTINCT FROM (NEW.a, ...))`) |

`CATALOGUE_CHANGE_COLUMNS` (AD-71 rule 5, database column names, written once in `catalogue-version.ts`):

| Table | Columns |
|---|---|
| `events` | `event_name`, `location`, `types`, `categories`, `post_id`, `deleted_at` |
| `schedules` | `event_id`, `is_main_schedule`, `is_display`, `stage`, `date_precision`, `event_start_date`, `event_end_date`, `event_start_time`, `event_end_time`, `applicable_days_of_week`, `performers`, `latitude`, `longitude`, `timezone`, `timezone_status` |
| `posts` | `hashtags` |

The generated `display_start_date`, `display_end_date` and `display_is_dummy` columns are **not** listed: they follow from `stage`, `is_display` and the dates (schema comment above `displayStartDate`). Everything else must not count (favorites, calendar, views, reports, highlight, prices, links, images, captions, extraction state). `TRUNCATE` fires no row trigger and nothing in the app truncates these tables (contracts 3.3).

**Design points already decided, do not reopen:**

- **One migration.** The table comes from `drizzle-kit generate` (so `schema.ts` and the snapshot stay in step); the function, triggers, RLS and base row are hand-appended to that same file. A separate `--custom` migration would add a second journal entry (contracts 3: "Two migrations"). If the dev sees a reason to split, stop and ask.
- **`FOR EACH ROW`, not statement-level triggers.** The contracts fix it and checked it on a scratch Postgres 16 (a 50-row insert raises the sum by 1). A bulk insert fires the function once per row, but after the first row the `ON CONFLICT DO NOTHING` insert of the same `xact_id` does nothing; the cost recorded in AC 6 shows whether that is light enough.
- **No `EXCEPTION` block in the function.** The function has no failure path of its own (the owner role has the rights; the key is unique per transaction, so the insert never waits for another writer). A handler would open a sub-transaction per row (a cost on the hot path) and would turn a missing table into a silently missed change, which is exactly what AD-71 prevents. "It must never make an event write fail" is shown by the restricted-role test of AC 1 and by the cost run, not by a handler.
- **`SECURITY DEFINER` with an empty `search_path`**, so every name in the body is schema-qualified (`public.event_catalogue_changes`, `pg_catalog.pg_current_xact_id`). Restricted script roles (`dedup_review_apply`, the data-script writer, the Ingestor's role) need no new grant.
- **`xact_id` is never read into JavaScript.** `bigint({ mode: 'number' })` would lose precision past 2^53; the application only runs the sum and the compaction in SQL.

### The code file `apps/backend/src/lib/events/catalogue-version.ts` (contracts 7.2)

```ts
export const EVENT_SEARCH_RULES_VERSION = 1;
export const CATALOGUE_CHANGE_COLUMNS: { events: string[]; schedules: string[]; posts: string[] };
readCatalogueVersion(): Promise<string | null>;   // '<rules>:<sum>'; null and one log line on an error
compactCatalogueChanges(): Promise<number>;       // rows folded
```

- `readCatalogueVersion` runs `SELECT COALESCE(sum(n), 0)::text FROM event_catalogue_changes` on `db` and returns `` `${EVENT_SEARCH_RULES_VERSION}:${sum}` ``. On any error it logs one line (`console.error`, an error name or message only, no SQL parameters) and returns `null`. The string is opaque, compared only for equality. An optional executor parameter (default `db`) is allowed so a test can inject a failing one; the contract's call `readCatalogueVersion()` stays valid.
- `compactCatalogueChanges` runs the compaction of contracts 3.3 as **one statement** and returns the number of rows folded. The contract statement returns nothing, so wrap the count: the `moved` CTE is `DELETE ... RETURNING n`, the insert is a second CTE, and the final `SELECT count(*) FROM moved` is the return value. Keep `HAVING count(*) > 0` so an empty fold writes nothing, with one addition (review round 2026-12-27): `OR NOT EXISTS (base row)`, so a missing base row is recreated even when nothing is folded. It is safe when two run at once (covered by the two-connection test; the six-at-once check of contracts 3.3 was made on the earlier statement).
- `EVENT_SEARCH_RULES_VERSION` rises by 1 in every change that alters which events a list matches or their order without a data change (Stories 13.2 and 13.4). Put that sentence in the file's header comment, with the rule that such a change also extends `CATALOGUE_CHANGE_COLUMNS` and the triggers when it reads a new column.
- This file imports `db` and drizzle only. It is backend-only (it reads the database), so it is **not** in `packages/domain` (project-context: no DB or ORM code there). The column list is a plain string constant; nothing here is imported by the web.

### The version read in `Query.events` (AD-71 rule 7, contracts 7.2)

- Read **only when requested**: `getRequestedFieldNames(info).has('catalogueVersion')`. A list that does not ask runs no extra statement.
- Its **own awaited statement, before the search**, never in parallel and never inside `Promise.all` (READ COMMITTED: the search then sees at least what the version counted, so the error is always a needless rebuild, never a missed change). `db` is one connection in the API Lambda: never four or more statements in flight (`backend-database.md`).
- Place it after the arguments and visibility are built and before the first statement that reads `events`, `schedules` or `posts` for the result. Check what runs before `buildOptimizedDrizzleSelect`: the user settings read and `resolveWithinRadiusConditions` run earlier and read no catalogue table for the result; if you find a statement that does, put the read before it.
- The value goes on every return of the flat and the windowed path. The `history` branch and `Query.discovery` do not set it: `null`.
- A failed read gives `null`, one log line, and the list is returned. `catalogueVersion` is nullable so a failure never fails the list.
- Public data: `Query.events` is optional-auth and the version is a bare change count with no user data, so it is returned to signed-out viewers too. No new root field and no `PUBLIC_ROOT_FIELDS` entry.

### The column test (AC 5, readiness G1-5)

Goal: fail when the list reads a column the triggers do not watch, and when the database triggers differ from the list. Design (the dev may improve it, the guarantees may not shrink):

1. **What the list reads, found by introspection, not by a hand-kept copy.** In `catalogue-version.columns.test.ts`, call `buildEventFieldMap({ userId: 'x', pastCutoff })` and take the entries for the nine `SCOUT_CONDITION_FIELDS` (import from `@festgrid/domain/scout`; the test fails if one of the nine has no entry in the field map). Walk each entry's value recursively and collect every Drizzle `Column` (a plain column, the `{ latColumn, lngColumn }` pair, and the descriptor objects of `scheduleDateRange` and `scheduleEndedBoundary` with `startCol`, `endCol`, `conditionCol`, `precisionCol`, `precisionStartCol`, `precisionEndCol`, `applicableDaysOfWeekCol`, `timezoneCol`, `timezoneStatusCol`, `endTimeCol`, `eventIdCol`, `correlateCol`). Record `{ table, column name }`.
2. **The default visibility conditions.** Build them with `buildEventListVisibilityConditions` (signed-in and signed-out), take each leaf's `field`, look it up in the field map and collect its columns the same way, plus `events.deleted_at` (from `activeOnly(events)`). `isReportedByCurrentUser` is the one named exception: skip it by name and say why in a comment (the report check runs on every card read).
3. **The default order.** Render `buildDefaultEventDateOrder('2026-01-01')` to SQL text (a `PgDialect` `sqlToQuery`) and read the column names of the `s2`, `s3`, `s4` aliases and of `events`/`schedules` with a regular expression, or walk its `queryChunks` for columns, whichever is more robust. `nextSortTimestampSql` reads `date_precision`, `display_end_date`, `display_start_date`, `event_start_time`, `is_display`, `is_main_schedule`, `event_id`.
4. **Join keys and generated columns.** The join columns (`schedules.event_id` is listed anyway; `events.id`, `schedules.id`, `events.post_id` is listed) need no entry beyond what the list has, and `id` columns are covered by insert and delete. A generated column is mapped to its sources by a small named table in the test: `display_start_date`, `display_end_date`, `display_is_dummy` follow from `stage`, `is_display`, `event_start_date`, `event_end_date` (read the comment above `displayStartDate` in `schema.ts` to be exact, and fail the test if a **new** generated column appears that has no mapping).
5. **Compare.** Every collected column must be in `CATALOGUE_CHANGE_COLUMNS[table]` (after generated-column mapping). A failure message names the field, the table and the column and says to extend `CATALOGUE_CHANGE_COLUMNS` and the triggers in a new migration, or to raise `EVENT_SEARCH_RULES_VERSION` when the change is not a column.
6. **Prove the test can fail.** A pure helper `findUncoveredColumns(read, list)` is tested with a column removed from a copy of the list, and with a fake field added to the read set.
7. **List against the database.** Read the five triggers from `pg_trigger` (`tgname`, `tgrelid::regclass`, `tgattr` through `pg_attribute`, and `pg_get_triggerdef` for the `WHEN` clause). For each of the three `UPDATE OF` triggers the columns after `UPDATE OF` and the columns on both sides of the `IS DISTINCT FROM` must equal `CATALOGUE_CHANGE_COLUMNS` for that table as sets; the two `INSERT OR DELETE` triggers must exist on `events` and `schedules`; there must be exactly these five triggers whose function is `record_event_catalogue_change`.
8. **Limit of the test** (readiness G1-5): it covers the Scout fields, the default visibility and the default order. The other fields of the field map (`description`, `isFree`, `venueType`, `adminArea`, subscription match) are not covered because Scout never reads them. Say so in the test's header comment. If this test finds a column that AD-71 rule 5 does not list, that is a **change to the spine list**: stop and ask the owner (do not silently add it to the triggers).

### Tests: what each case calls

Two database connections are needed for "overlapping transactions" and "two compactions at once": the API's `db` is `max: 1`, so two awaited calls on it run one after the other. Create two extra `postgres()` clients in the test (closed in `t.after`), the way other multi-connection tests do (grep `postgres(` in `apps/backend/src` tests before writing a new helper).

| Behaviour | How |
|---|---|
| one row per writing transaction | inside a rolled-back transaction insert 50 schedule rows (fictional names) and read the row count of the table: +1 |
| insert, delete, a real change count; other column, same value, rollback do not | each in its own rolled-back transaction, reading `sum(n)` before and after in the same transaction |
| later commit still changes the version | two connections: A begins and writes, B begins, writes and commits, A commits; read the sum after each commit; then **delete the rows the test created** (committed writes leave real rows: clean up in `t.after`, snapshot-then-delete-created-since; the folded change rows are the harness's business) |
| a role without rights on the table | inside a rolled-back transaction `CREATE ROLE` a stand-in (precedent: `data-script-harness.test.ts`, `row-level-security.test.ts`), `GRANT` it INSERT/UPDATE/DELETE/SELECT on `events`, `schedules` and `posts` only, `SET LOCAL ROLE`, write an event (the sum rises when read back as the owner), then `INSERT INTO event_catalogue_changes` as that role fails with a permission error |
| extraction write | `writeIngestionDecision` (`lib/ingestor/`) or the closest existing test helper that creates an event and its schedule; compare the sum |
| moderator correction | `submitCorrection` as a moderator on a real column of the list (for example the name or the date) |
| hide and restore | the `restoreEvent` mutation with `DELETE` and with `RESTORE` (each moves `deleted_at`) |
| merge and its undo | `mergeEvents` and `undoEventMerge` (precedent: `event-merges.test.ts`, which also counts queries) |
| pin repair | the definition of `clear-online-only-pins.ts` or `regeocode-never-attempted-pins.ts` through the data-script harness, or the update it makes of `latitude`, `longitude`, `location_details`, `location_resolution` (the test names which) |
| plain SQL update | `UPDATE events SET event_name = ...` |
| must NOT move the version | `toggleFavorite`, a calendar addition, `recordEventView`, a report, `recomputeStaleHighlights` (the `highlight` columns), `saveRefreshedPostImages` (image columns of `posts`) |

Where a real writer needs heavy setup, a direct SQL statement that writes exactly the columns that function writes is accepted **only if the test names the function it stands for** in a comment. Prefer the real function. All fixtures use fictional names; every writing test rolls back or cleans up (row-count ratchet).

### Sweep step and harness (contracts 7.2, 11; decision of the root)

- The step is added in `lib/job-engine/run-job-engine-sweep.ts` (this file is 16.3's per contracts 11). It is a **counted** step (returns the number folded; a count above 0 logs one line) placed so it runs before `retention`. Do not touch `lambdas/notifier.ts`: the daily Scout step (`deleteExpiredScoutFilters`) is Story 16.6's and goes last there.
- The step runs in the Scraper Lambda (the existing `job-engine-sweep` rule, every 5 minutes) on the owner connection, so the DELETE and INSERT on the table need no grant. No new Lambda, rule or setting.
- The harness fold is needed because every committed test write of an event now adds a change row; the base row is the only row left after the fold, so `event_catalogue_changes` is 1 before and 1 after. The fold runs before the "before" snapshot too, so rows left by a previous run do not count against this run.

### Cost evidence (AC 6)

The triggers sit on the hottest write path (extraction) so the cost is recorded, not assumed. All local, no production, no paid call.

- **Backend suite:** run `apps/backend/scripts/run-tests-with-row-count-ratchet.ts` (through the repo tooling) on the same local database twice with the five triggers disabled (`ALTER TABLE events DISABLE TRIGGER trg_events_catalogue_insert_delete`, and so on, re-enabled after) and twice enabled; record the wall time of each run and the median. Do it on a quiet machine, same order, and say if the machine was noisy.
- **One extraction write:** a small timing loop (a throwaway script or a test run by hand; commit it only if it is clean, in `apps/backend/scripts/`) that writes N=200 events with their schedules (the shape `writeIngestionDecision` writes, fictional data) once with the triggers disabled and once enabled, in committed transactions that are then cleaned up; record the per-write median and the 95th percentile, and the relative difference.
- **Stop rule (a proposal for the owner to confirm at the gate):** if an extraction write is more than 20% slower with the triggers (the figure the epic uses for Story 16.2), stop and report to the owner with the numbers, as 16.2 does; do not tune the function on your own.
- Write the numbers, the commands and the machine into the Completion Notes. A claim of "light" without numbers does not satisfy AC 6.

### Epic 15 and Epic 13 overlaps (contracts 11, 12.1, 12.2)

- Story 15.3's API pull request is merged: `Query.events` has the `history` branch on top and `events.graphql` has `lastViewedAt`. 16.3 touches only its own lines of `Query.events` and the `EventConnection` type. `navigation-hook.ts`, `notifier.ts` and the web are not touched.
- Epic 13 (Stories 13.2 and 13.4) will change which events a list shows. They raise `EVENT_SEARCH_RULES_VERSION` and extend `CATALOGUE_CHANGE_COLUMNS` and the triggers (contracts 7.2, 12.2). Say so in the header comment of `catalogue-version.ts`; this story does nothing else for them.
- Story 16.9 (list store) and 16.10 (page) will read `catalogueVersion` for the ID search and the card reads; they are not built here. A web document that asks for the field is theirs.

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-16-readiness.md` exists and is `swept: true` (2026-12-25), so Gate 1 and Gate 3 were not re-run for this story. Its findings for this story: **G1-4** (the new triggers write a row for every test that writes an event, so the row-count ratchet would fail: AC 6, Task 6), **G1-5** (the AD-71 rule 5 test cannot run over the whole field map: AC 5, limited to the Scout fields, the default visibility and the default order), and **G3-1** (the trigger migration stays in this story because it touches the hot write path and can then be reverted alone). It lists no new prerequisite story: "No gap without an owning story".
- **Gate 2 (UI complexity and reusability):** not applicable. The story has no UI, component, hook, locale key or analytics event; no subagent call was made (same treatment as Stories 15.2 and 16.1).
- **Lightweight guard (anything outside the sweep?):** the story adds no external service, queue, Lambda, schedule, library, infrastructure or environment variable. The sweep step reuses the existing 5-minute rule; the trigger runs inside the database. Nothing here was missed by the epic sweep. **No gap found; no prerequisite story, no `sprint-status.yaml` entry and no `epics.md` section added.**
- **Infrastructure shard check** (`docs/infrastructure/index.md`, `2-backend.md`, `3-database.md`): the backend shard (sweep, `Query.events`) and the database shard change. The three-queue and AI Gateway rule is not touched (no subscription or extraction logic changes; the triggers only observe the extraction's writes). `high-level-overview.md` needs no change; `architecture-diagram.md` changes only the sweep line (no service, queue, Lambda, scraper, database, hosting provider or major library is added).
- **Cloud or external service setup:** none, so `SETUP_WALKTHROUGH.md` is not touched. Migration B runs on production through the deploy job after the merge, which is the owner's step.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch to repair.** The one value that crosses the layers is the version string.

| Thing | Database | TypeScript | GraphQL |
|---|---|---|---|
| change count | `n bigint` (default 1), `xact_id bigint` | `bigint({ mode: 'number' })` in `schema.ts`; the application never reads either column, only `sum(n)::text` | not exposed |
| the version | `COALESCE(sum(n), 0)::text` (a `numeric` sum cast to text, so no precision is lost) | `string \| null`, `'<EVENT_SEARCH_RULES_VERSION>:<sum>'` | `catalogueVersion: String` (nullable), opaque, compared only for equality |
| column list | trigger `UPDATE OF` and `WHEN` clauses (snake_case) | `CATALOGUE_CHANGE_COLUMNS` (the same snake_case names) | not exposed |

- **Impacted fields/contracts:** `EventConnection.catalogueVersion` (new, nullable, additive); the `eventCatalogueChanges` table export; `JobEngineSweepSteps` (one new required member, so every object that builds one must add it).
- **Required DB migration changes:** one migration (B): `CREATE TABLE`, RLS, base row, function, `REVOKE`, five triggers. Generated by drizzle-kit for the table, hand-appended for the rest. **No backfill:** the table starts at its base row, and the version is a relative value: only equality with an earlier value matters, so history before the migration needs no rows.
- **Required TypeScript type changes:** the table export, `catalogue-version.ts`, the field in the codegen output of `apps/backend` (string union types are unchanged) and, if its schema file changes, of `apps/web` (generated, never edited by hand). `packages/shared-types` is not touched: no web code reads the field in this story, and Stories 16.9 and 16.10 add their own document.
- **Backward compatibility and rollout:** purely additive. An old client never asks for the field. The API deploys with the same `master` push that runs the migration; the API Lambda that reads the table starts after the `db-migrate` job (the deploy waits for it), so the read never meets a missing table; if it ever did, it would log once and return `null`. Triggers start counting from the migration; a write before it is not counted and does not need to be. Reverting migration B alone (drop the five triggers, then the function and table) leaves the rest working because the read returns `null` when the table is missing and the sweep step logs and continues; this is why the migration is its own story (G3-1). One pull request (no web half), so the "API first" rule does not apply here, but the later web halves of 16.5 and 16.9 wait for this API deploy.
- **Verification checks:** the database test of AC 1 reads the live trigger definitions; the column test of AC 5 compares the list with the code and the database; the resolver tests of AC 3 prove the field's behaviour; the migration is applied twice locally (the second run is a no-op).

### State management and async loaders

None in this story: it adds no web code, so no Server State (React Query), URL State (nuqs) or Client Global State (zustand) is added and no loader (Blocking or Non-Blocking) applies. For the record, when Stories 16.9 and 16.10 use the version, it is Server State read with the card reads; that categorisation is theirs. No analytics event (AD-5) and no `next-intl` key (AD-6) is added.

### Package boundaries

- **Reusable function or mechanism:** `readCatalogueVersion`, `compactCatalogueChanges` and `CATALOGUE_CHANGE_COLUMNS` depend on the database (`db`, drizzle) and the column list is read by a database test, so they live in `apps/backend/src/lib/events/catalogue-version.ts` (backend-only), **not** in `packages/domain` (project-context: no DB or ORM code in `packages/domain`; the portable parts are one string constant and no logic). `SCOUT_CONDITION_FIELDS` is imported from `@festgrid/domain/scout` by the test (backend already imports `@festgrid/domain/*` sub-paths; the dist of `packages/domain` must be rebuilt before the backend tests). No new `packages/domain` file, so no 100% domain-coverage item applies. No React, no `packages/ui` component.
- **Dependency rules:** `ajv` only in the backend and `zod` only in the web are not touched; no state-management library, no Firebase, no test framework added. No Supabase client for data (Drizzle only).
- **Schema changes ship as Drizzle-kit generated SQL migration files checked into the repository** (spine AD-3); the hand-appended SQL sits on top of the generated file, never instead of it. The journal `when` is generated, never hand-set, and `migrations-journal-order.ratchet.test.ts` must pass.

### Previous story intelligence

- **Story 16.1 (done) is the precedent for migration style:** `0115_good_masked_marvel` is `drizzle-kit generate` output with hand-added CHECKs, partial indexes and RLS, a header comment, `--> statement-breakpoint` between statements, no policy, no Supabase-only object; its test `scout-tables.schema.test.ts` uses rolled-back transactions, a nested transaction per rejected statement, and reads `information_schema`, `pg_constraint` and `pg_indexes`. Reuse that style for the trigger and function reads (`pg_trigger`, `pg_get_triggerdef`).
- **Story 16.4 (done)** exports `SCOUT_CONDITION_FIELDS` (nine fields) from `packages/domain/src/scout/build-scout-condition.ts`, re-exported by `@festgrid/domain/scout`. Its header comment says Story 16.3's column test compares its columns with that list.
- **Story 16.2 (done)** changed `nextSortTimestampSql` / `buildDefaultEventDateOrder` (date, start time, event id). The order now reads `event_start_time`, which is why it is in the schedules list. Story 16.2 recorded an `EXPLAIN` before and after on 30,000 events; this story's cost evidence follows the same habit.
- **Story 15.3 (done)** put the `history` branch on top of `Query.events` and `lastViewedAt` in `events.graphql`; the version stays out of that branch.
- **Story 16.5 (in progress, API merged)** added a "Feature interests API (Story 16.5)" section to `2-backend.md`: add this story's section beside it, do not edit it.
- Lessons carried over from 16.1 and 15.2: use `inRolledBackTransaction` for every writing case where the case does not need a real commit; seed users and events with unique fictional values; assert constraint and permission failures by name or code; the migration `when` is generated, never hand-set.

### Git intelligence

Latest commits on `master` at story creation: `455282f` (merge of PR 508, slice C17 API), `f364eb4` (merge of PR 506, slice C20 part A, preview), `f12923f` (merge of PR 507), then `a4c3964` (Story 16.1, Scout tables and shared types, migration 0115). The newest migration is `0115_good_masked_marvel` (journal index 115, `when` 1798183606319). Merge `origin/master` before generating, and check the open pull requests of the concurrent sessions (C17 Epic 15, C20 web of 16.5) for a migration of their own: none is planned (contracts 12.1) but verify.

### Latest technical information

No new library or version. Drizzle ORM `^0.30.10` and `drizzle-kit ^0.21.2` are the repository's pins; drizzle-kit 0.21 does not emit CHECKs, partial-index `WHERE`, triggers, functions or row level security, which is why the migration is hand-appended. `pg_current_xact_id()` (PostgreSQL 13 and later; returns `xid8`, 64 bits, so there is no wraparound) is available on Supabase's Postgres and on plain Postgres 16; `::text::bigint` is the cast the contracts fixed. A transaction that only reads has no transaction id, but a trigger fires only on a write, so the id exists. A trigger's `WHEN` clause with a row comparison `(OLD.a, OLD.b) IS DISTINCT FROM (NEW.a, NEW.b)` works for array, enum and time columns. `UPDATE OF <columns>` fires only when a listed column is in the statement's `SET` list, and `WHEN` then filters out a value that did not change. `TRUNCATE` and a session with `session_replication_role = replica` fire no row trigger (AD-71 rule 8: not seen, bounded by the cache's one-day limit).

### Project Structure Notes

- New: `apps/backend/src/lib/events/catalogue-version.ts` and its tests (`catalogue-version.columns.test.ts`, the database test, the resolver test), `packages/database/migrations/0116_*.sql` with `meta/0116_snapshot.json`.
- Updated: `packages/database/schema.ts`, `packages/database/migrations/meta/_journal.json`, `apps/backend/src/schema/events.graphql`, `apps/backend/src/schema/resolvers.ts` (`Query.events` only), `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts` and its test, `apps/backend/scripts/run-tests-with-row-count-ratchet.ts`, `apps/backend/src/db/row-level-security.test.ts`, the generated codegen files, `docs/infrastructure/2-backend.md`, `3-database.md`, `architecture-diagram.md`.
- Conflicts or variances: none found. The names are those of contracts 1: table `event_catalogue_changes`, trigger names `trg_<table>_catalogue_<operation>`, no Postgres enum.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 16 (Scout)" and "Story 16.3"]
- [Source: `_bmad-output/planning-artifacts/scout-shared-contracts.md`, sections 1, 2, 3 (3.3), 7 (7.1, 7.2), 11, 12 (12.1, 12.2)]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-71 (rules 1 to 8), AD-72 rules 6 and 7, AD-58 rule 5, AD-3]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`, G1-4, G1-5, G3-1]
- [Source: PRD `prd.md`, FR163 and "Query.events is the highest-traffic endpoint" (Non-Functional, performance)]
- [Source: `_bmad-output/project-rules/backend-database.md` (migration journal, one connection per Lambda, `Query.events` rules), `security.md`, `testing.md` (row-count ratchet, time in tests)]
- [Source: `docs/infrastructure/2-backend.md`, `3-database.md`, `architecture-diagram.md` (sweep line)]
- [Source: `_bmad-output/implementation-artifacts/16-1-fix-the-scout-data-structure-tables-and-shared-types.md` (migration and database-test precedent), `16-4-turn-saved-filters-into-one-safe-condition.md` (`SCOUT_CONDITION_FIELDS`)]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C21.md` (owner decisions, 2026-12-27)]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (migration journal rule, RLS on every table, `Query.events` is the highest-traffic endpoint, one connection per Lambda, row-count ratchet, time in tests)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-71, AD-72 (consumers), AD-58 rule 5, AD-3
- [x] `_bmad-output/planning-artifacts/scout-shared-contracts.md` sections 1, 2, 3.3, 7.1, 7.2, 11, 12.1
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `3-database.md`, `architecture-diagram.md`

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `packages/database/schema.ts`: `eventCatalogueChanges`.
- `packages/database/migrations/0116_*.sql`, `migrations/meta/0116_snapshot.json`, `migrations/meta/_journal.json`: generated for the table, SQL hand-appended (RLS, base row, function, `REVOKE`, five triggers).
- `apps/backend/src/lib/events/catalogue-version.ts` (new) and tests: `catalogue-version.columns.test.ts` (new), the database test (new), the resolver test (new).
- `apps/backend/src/schema/events.graphql`: `EventConnection.catalogueVersion`.
- `apps/backend/src/schema/resolvers.ts`: `Query.events`, own lines only.
- `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts` and `run-job-engine-sweep.test.ts`: the counted step.
- `apps/backend/scripts/run-tests-with-row-count-ratchet.ts`: fold before each snapshot.
- `apps/backend/src/db/row-level-security.test.ts`: `SERVER_ONLY_TABLES` gets the table.
- Generated: `apps/backend` codegen output; `apps/web` codegen output only if it changes (never edited by hand).
- `docs/infrastructure/2-backend.md`, `3-database.md`, `architecture-diagram.md`.
- Not touched: `lambdas/notifier.ts`, `apps/web` source, `packages/ui`, `packages/domain`, `packages/shared-types`, `auth-surface.ratchet.test.ts`, `apps/infrastructure`, `ci.yml`, `SETUP_WALKTHROUGH.md`, `high-level-overview.md`, the extraction prompt, `buildEventFieldMap`, `buildDefaultEventDateOrder`, `buildDefaultEventVisibilityConditions`, locale files, legal documents.

### Rule Mapping

- AD-71 rules 1 to 8 -> Tasks 2 to 6; AC 1 to 4.
- AD-71 rule 5 and readiness G1-5 -> `CATALOGUE_CHANGE_COLUMNS`, the column test; AC 5.
- Readiness G1-4 -> harness fold; AC 6.
- Contracts 7.2 ("read inside `Query.events` only when requested, in its own awaited statement before the search") and AD-71 rule 7 -> Task 4; AC 3.
- `backend-database.md` "One connection per Lambda": the version read is awaited alone, never in `Promise.all`; the resolver test counts queries (`enableQueryDebug`, `getExecutedQueryCount`, precedent `event-merges.test.ts`).
- `backend-database.md` "`Query.events` is the highest-traffic endpoint": no new unconditional statement, no per-row resolver; every `ORDER BY` still ends in `events.id` (untouched).
- project-context "Migration journal `when` must be strictly increasing" -> generate, never hand-set; `migrations-journal-order.ratchet.test.ts`.
- Persistent rule "schema changes ship as Drizzle-kit generated SQL migration files" -> Task 2 (hand-appended SQL on top of the generated file).
- Spine AD-7 / `security.md` "every root field authorizes up front" -> not applicable: no root field is added; `Query.events` stays optional-auth; `PUBLIC_ROOT_FIELDS` unchanged.
- `testing.md` row-count ratchet -> Task 6 and every test cleans up; "Time in tests" -> fixed `now` in the sweep and resolver tests, no exact value from the real clock.
- Package rule (no DB code in `packages/domain`) -> `catalogue-version.ts` stays in `apps/backend`.
- CLAUDE.md section 4 (diagram upkeep): only the sweep line changes, no service added. Section 8 (legal documents): no trigger applies (see Completion Status).

### Verification Plan

- Local Postgres: apply migration B to a fresh database and to one already at 0115, then run `pnpm --filter @festgrid/database run migrate` again (no-op).
- Rebuild `packages/domain` and `packages/database` dist, then run the backend tests through the repo tooling (`run-check.ts --kind test`, `run-act-with-checks.ts`), and the row-count ratchet script for the new test files (`GEOAPIFY_API_KEY=test-geoapify-key`). Compare with `mailbox-runner/test-baseline.json`: no new failure.
- `tsc` and lint (including `lint:invariants`) for `@festgrid/database` and `backend`; codegen has no uncommitted diff; `migrations-journal-order.ratchet.test.ts`, `delete-order.test.ts`, `seed.integration.test.ts`, `row-level-security.test.ts`, `auth-surface.ratchet.test.ts` stay green.
- The cases of "Tests" and "The column test"; query-count tests for AC 3; the sweep tests for AC 4.
- Cost evidence of AC 6, with numbers in the Completion Notes.
- After the merge (owner step, not this story): the migration runs on production through the deploy job; confirm the table has its base row, five triggers exist and are enabled (`pg_trigger.tgenabled = 'O'`) and RLS is on. Nothing is switched on.

## Pre-Coding Approval Gate

State: **approved by the owner on 2026-12-27** (source: `decisions/s-C21.md`, "Gate approval 2026-12-27", and the gate answers recorded there: migration B is one migration, no `EXCEPTION` block, stop-and-report at more than 20% slower, direct SQL in a writer test only where the real function needs heavy setup and the test names it, a column AD-71 rule 5 does not list is a stop-and-ask). Original wording kept: (the owner answers this gate; a message from another session or a sub-agent is not the owner's answer. Owner, 2026-12-27, `decisions/s-C21.md`, "For every story in this batch").

- [x] Scope confirmation: AC 1 to 8 as written; one table, one function, five triggers, one field, one sweep step, one harness change, tests and documentation; no web, `packages/domain`, `lambdas/notifier.ts` or infrastructure change.
- [x] Architecture and boundary confirmation: contracts 3.3 verbatim for the table, function and triggers; the column list is AD-71 rule 5, written once in `catalogue-version.ts`; the code file is backend-only; the version read is one awaited statement before the search and only when requested; the sweep step is a counted step before `retention` in `run-job-engine-sweep.ts`; `history` and `Query.discovery` give `null`.
- [x] Testing plan confirmation: the cases of the Verification Plan, with the row-count ratchet kept clean and the cost evidence recorded.
- [x] Choices that go beyond the epic's wording, each with its source (confirm or change):
  1. **One migration, generated for the table and hand-appended for the rest** (not a second `--custom` migration). Source: contracts 3 ("Two migrations", procedure: generate, then hand-edit); owner's "`drizzle-kit generate` (its `--custom` form for the hand-written SQL)" read as: use `--custom` only if a split is ever needed.
  2. **No `EXCEPTION` block in the trigger function.** Source: contracts 3.3 (the function as written); AD-71 purpose (a swallowed error is a missed change); cost (sub-transaction per row). "Never make an event write fail" is proven by the restricted-role test and the cost run.
  3. **`compactCatalogueChanges` returns the number of rows folded** by wrapping the contract statement in a count (the contract signature says "rows folded"; the contract SQL itself returns nothing).
  4. **`readCatalogueVersion` may take an optional executor** so a test can inject a failure (the contract call `readCatalogueVersion()` stays valid). Source: contracts opening paragraph ("A story may add a field or parameter to a shape").
  5. **Stop rule of 20%** for the extraction-write time, borrowed from Story 16.2's rule: more than 20% slower stops the story and goes to the owner. The epic and the decisions file set no number; confirm or give another.
  6. **Direct SQL accepted for a writer test only where the real function needs heavy setup**, and only if the test names the function it stands for.
  7. **The spine's PLANNED markers are not edited here** (as in 16.1); they change with the stories that build the client side.
  8. **A column found by the column test that AD-71 rule 5 does not list is a spine change, not a silent trigger change:** stop and ask.
- [x] Explicit approval state: **approved** by the owner, 2026-12-27 (`decisions/s-C21.md`, "Gate approval 2026-12-27").
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep found no prerequisite story for 16.3 (it names G1-4, G1-5 and G3-1 as acceptance criteria); Gate 2 not applicable (no UI); Stories 16.1, 16.4 and 15.3 are `done` on `master`. Confirm only that no gap was found.

## Testing Requirements

- [x] Integration tests: the database test (AC 1, 2), the column test (AC 5), the resolver and query-count tests (AC 3), the sweep tests (AC 4), the `row-level-security.test.ts` addition. Unhappy paths: a restricted role cannot write the table, a failed read gives `null` and still returns the list, a throwing sweep step does not stop the others, an unchanged value and a rollback do not count, a column removed from the list fails the column test.
- [x] E2E tests: none; no user flow exists yet (the first is Story 16.10). State this in the Completion Notes (`testing.md`: E2E for critical user flows only).
- [x] No `packages/domain` unit-test item: nothing is added there.
- [x] Row-count ratchet: every test that commits cleans up what it created; the harness fold keeps the table at its base row; `pnpm --filter backend test` leaves no row.
- [x] Time in tests: the sweep and resolver tests pass a fixed `now`; no assertion depends on the real clock for an exact value.
- [x] Query count: `enableQueryDebug` / `getExecutedQueryCount`, the same helper `event-merges.test.ts` uses.

## Deliverables Checklist

- [x] Migration `0116_*` (or the next free index) with snapshot and journal entry (strictly increasing `when`), applied twice locally
- [x] `eventCatalogueChanges` in `schema.ts`; `catalogue-version.ts`; `EventConnection.catalogueVersion`; the `Query.events` read; the sweep step; the harness fold
- [x] The database test, the column test, the resolver tests and the sweep tests, all green
- [x] `docs/infrastructure/2-backend.md`, `3-database.md` and the sweep line of `architecture-diagram.md` updated
- [x] `tsc`, lint and codegen clean; `row-level-security.test.ts` includes the table
- [x] Completion Notes record: the pre-coding choices as approved, the local migration run (fresh and from 0115), the cost numbers (suite and extraction write, before and after), the legal-documents line, and that no E2E test applies

## Out of Scope

- The web half of Story 16.5 and Stories 16.6 (Scout filter API, daily `deleteExpiredScoutFilters` in `notifier.ts`), 16.8, 16.9 (the list store that compares the version) and 16.10 (the page); Stories 13.2 and 13.4 (they raise `EVENT_SEARCH_RULES_VERSION` later); all of Epic 15; production.
- Any web document, hook, locale key, analytics event or privacy text; any `packages/domain`, `packages/shared-types` or `packages/ui` change.
- A new list endpoint (AD-2 forbids it), a new root field or a `PUBLIC_ROOT_FIELDS` entry.
- Editing the spine's PLANNED markers, `epics.md` or the PRD.
- Anything in the extraction prompt or schema, `buildEventFieldMap`, the default order or the default visibility (read by the column test, not changed).
- A statement-level trigger redesign, a retention policy beyond the 5-minute fold, or a trigger on any table other than `events`, `schedules` and `posts`.
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [x] AC satisfaction (AC 1 to 8)
- [x] Required tests passing (database test, column test, resolver and sweep tests, `row-level-security.test.ts` through the backend row-count ratchet), compared with `mailbox-runner/test-baseline.json`
- [x] Lint and type checks passing for touched packages (`@festgrid/database`, `backend`), codegen without diff
- [x] Accessibility: not applicable (no navbar, list, detail or control change)
- [x] The migration applied twice on a local database; the production check after the merge is the owner's step
- [x] The cost numbers are in the Completion Notes and within the stop rule, or the owner has seen them

## Completion Status

- [x] Implementation complete, status `review` (dev run 2026-12-27, slice C21). The Pre-Coding Approval Gate was approved by the owner on 2026-12-27 (`decisions/s-C21.md`).
- Legal docs: no change (confirmed by the dev: no trigger of CLAUDE.md section 8 applies; the table holds a bare change counter, no personal data, vendor, cookie, retention change, sign-in method, notification, AI use or user content).
- Backlog board: this story matched no backlog row (no row's `ref` names a proposal this story derives from, and none of the open Scout rows is about the catalogue version); no promotion and no child row.

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`), `bmad-dev-story`, 2026-12-27.

### Implementation Plan

Followed the Tasks in order. Decisions taken while building (none changes an AC):

- **Migration B** is `0116_low_shotgun` (journal idx 116, `when` generated, newer than 0115). `drizzle-kit generate` wrote the table; the RLS, base row, function, `REVOKE` and the five triggers are hand-appended to the same file with `--> statement-breakpoint` between them, each trigger as `DROP TRIGGER IF EXISTS` then `CREATE TRIGGER`. No other open pull request adds a migration (checked through the REST API: PRs 509, 388, 315 and 87 touch none). Applied twice to the local database, and twice to a fresh scratch database (second run a no-op), which was then dropped.
- **`catalogue-version.ts`**: `compactCatalogueChanges` wraps the contract statement as `moved` (DELETE ... RETURNING n), `folded` (the INSERT ... ON CONFLICT, a data-modifying CTE that runs even though nothing selects from it) and a final `SELECT count(*) FROM moved`. Both functions take an optional executor (default `db`; Gate choice 4 for the read, the same for the fold so a test can run it over a transaction or a second connection). The error log line carries the error name only.
- **`Query.events`**: the read sits after every argument check and throw (`BAD_REQUEST`, `BAD_USER_INPUT`, `NOT_FOUND`, `requireAuth`, `requireModerator`) and right before the first statement that reads `events` (the auth probe, user-settings, users and user-locations reads run earlier and read no catalogue table), so an invalid request spends no version statement; the value is on the early empty return and the return of the windowed path, and on the flat return. The `history` branch is untouched and still first; `Query.discovery` is untouched (null).
- **Column test**: introspects the real field map, the visibility conditions and the rendered default order. Generated-column sources are read from `information_schema.generation_expression`, so a new generated column needs no hand-kept mapping. A column the list holds but no walked field reads is flagged unless it is one of three join keys (`events.post_id`, `schedules.event_id`, `schedules.is_main_schedule`), named in the test. It found no column that AD-71 rule 5 lacks, so no stop-and-ask was triggered.
- **Writer test** uses the real functions for extraction (`writeIngestionDecision`), moderator correction (`submitCorrection`), hide and restore (`restoreEvent`), merge and undo (`mergeEvents`, `undoEventMerge`), favorite, calendar, view and report (mutations), `recomputeStaleHighlights` and `saveRefreshedPostImages`. Direct SQL stands in for ONE writer, the pin repair (`clear-online-only-pins.ts` / `regeocode-never-attempted-pins.ts`), and the test names it (Gate choice 6).
- **Database test** (`packages/database/event-catalogue-changes.schema.test.ts`) commits one seed event, schedule, post and profile and deletes them in `afterAll`; every writing case is a rolled-back transaction; the overlapping-transaction case uses two extra single-connection clients.

### Debug Log References

- `drizzle-kit generate`; `pnpm --filter @festgrid/database run migrate` twice (clean); a scratch database migrated twice (5 triggers, base row `(0, 0)`); codegen run twice (no further diff).
- A first run of the database test failed on `events.slug` / `schedules.slug` (no database default: the application makes them); fixtures now give a slug. The role case needs `bypassrls` on the stand-in role (RLS is on for `events`); a real script role has it too.

### Completion Notes List

- **Pre-coding choices as approved** (owner, 2026-12-27): one migration (generate for the table, hand-append the rest); no `EXCEPTION` block; the fold returns the number of rows folded; optional executor on the read; stop rule at 20% slower for an extraction write (not reached, see below); direct SQL in a writer test only where the real function needs heavy setup, naming the function (one case, the pin repair); the spine's PLANNED markers not edited; a column AD-71 rule 5 does not list would be a stop-and-ask (none found).
- **Cost evidence (AC 6)**, local Postgres 16 in the dev container (a shared machine, not quiet; phases alternate per round so a slow minute hits both):
  - One extraction write: `NODE_ENV=test GEOAPIFY_API_KEY=test-geoapify-key npx tsx scripts/measure-catalogue-trigger-cost.ts 200 3` in `apps/backend` (committed script; refuses a non-local database): 600 writes per phase of `writeIngestionDecision` (an event, two schedules, post links). Triggers disabled: median 3.63 ms, p95 6.10 ms. Triggers enabled: median 3.61 ms, p95 5.58 ms. Difference: median -0.7 %, p95 -8.7 %. Second run (review round 3, same command, after the script got an untimed warm-up): disabled median 5.58 ms, p95 8.18 ms; enabled median 5.68 ms, p95 7.96 ms; difference +1.8 % and -2.7 %. Each run is 600 writes per state on a shared machine; both differences are within the noise between the runs and far below the 20 % stop rule.
  - Whole backend suite (`pnpm test` in `apps/backend`, which runs `run-tests-with-row-count-ratchet.ts`, `GEOAPIFY_API_KEY=test-geoapify-key`): 1,932 s with the five triggers enabled, 1,889 s with them disabled (`ALTER TABLE ... DISABLE TRIGGER`, re-enabled after; +2.3 %). ONE run each, not two: a run takes about 32 minutes, so the plan's "twice, median" was not done; the difference is within what run-to-run variation on this machine could explain. The 1,889 s run had failing tests (see above), so it is only a rough comparison. The row-count ratchet reported no leak in either run (the harness fold keeps `event_catalogue_changes` at its base row).
- **Verification Plan commands run**:
  - `run-check.ts --kind lint` (8 of 8 tasks) and `--kind build` (8 of 8) pass, unfiltered.
  - `@festgrid/database` vitest: 9 files, 70 tests pass (includes the new database test, `migrations-journal-order.ratchet.test.ts` and `delete-order.test.ts`); `test:seed` passes (2 of 2).
  - Backend suite: the final result and the comparison with `mailbox-runner/test-baseline.json` are under "Review follow-up round 3" below. A run during development had 32 failures outside this story (`scraper.test.ts` daily batch, `get-scrape-targets`, scrape backoff `Invalid time value`); they did not occur in the final run.
  - `run-check.ts --kind test` (all workspaces, 325 s) fails on 41 `infrastructure` (CDK asset bundling) tests; this story changes nothing in `apps/infrastructure`.
  - Codegen: `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts` changed by the one field and are stable under a second run.
- **Review follow-up round (2026-12-27), 4 patches fixed:**
  - ✅ Resolved review finding [medium]: `compactCatalogueChanges` now recreates the base row whenever it is missing, also with nothing to fold (`HAVING count(*) > 0 OR NOT EXISTS (SELECT 1 FROM event_catalogue_changes WHERE xact_id = 0)`, `COALESCE(sum(n), 0)`); a present base row with nothing to fold still writes nothing. The harness needs no change (it folds before the "before" snapshot, so the row is back before it counts). Doc comment, `2-backend.md`, `3-database.md` and the Dev Notes line corrected. Test: `a missing base row reads as 0, and the fold always brings the base row back` (empty table and a fake row with the base row removed); confirmed it FAILS on the old SQL.
  - ✅ Resolved [low]: the two-connection test asserts `after === before` (a fold counted twice raises the sum, a lost fold lowers it); its comment and the file header now say the suite runs one file at a time. The test itself is the guard; it cannot be shown failing without breaking the fold on purpose.
  - ✅ Resolved [low]: `measure-catalogue-trigger-cost.ts` validates `writes` and `rounds` (`positiveInt`; checked by hand: `0` gives "writes must be a whole number of 1 or more", `5 abc` fails the same way, `5 2` runs), re-enables each trigger in its own try, and checks `pg_trigger.tgenabled` at the end (warning and exit code 1). No automated test: the script is a manual local tool that runs `main()` on import and needs a local database.
  - ✅ Resolved [nit]: JSDoc moved to `NAMED_EXCEPTIONS`; `findUncoveredColumns` is no longer exported (nothing imported it).
  - **Same cause, other places fixed:** (a) in the measurement script's `finally`, the cleanup deletes were also one sequence where the first failure skipped the rest: each is now its own step; (b) `setTriggers(false)` in the loop had the same single-loop shape: it now tries every trigger and throws one summary. The row-count harness and the sweep needed nothing (they call the fixed function). No other exported helper in this story's test files.
  - Checks: `catalogue-version.test.ts` and `catalogue-version.columns.test.ts` 9 of 9 pass; `run-check.ts --kind lint` and `--kind build` pass, unfiltered; the four touched test files plus `run-job-engine-sweep.test.ts` pass (26 of 26). The all-workspace `run-check.ts --kind test` was started too, but its output was cut to the last lines by a `tail`, so its pass/fail summary was not seen; the earlier round recorded the pre-existing failures outside this story (32 backend, 41 infrastructure), and this round changes only the files in the File List.
- **Review follow-up round 2 (2026-12-27, the one extra round), 3 low patches fixed:**
  - ✅ Resolved [low]: `Query.events` reads the version after validation (see above). Test: `an invalid request that asks for the version spends no version statement` (`includeSoftDeleted` without a moderator, no `event_catalogue_changes` statement); confirmed it FAILS with the old position (resolver change stashed: 8 pass, 2 fail).
  - ✅ Resolved [low]: contracts 3.3 and 7.2 hold the shipped compaction statement. The "six compactions at once" note is marked as checked on the earlier statement; the shipped one is covered by the new two-connection test.
  - ✅ Resolved [low]: exact fold counts, a real overlap (fold A open in a transaction, fold B asserted to wait), and a warm-up call in the query-count cases. Cases (a) and (b) were not run against a deliberately broken fold: the exact `===` assertions replace the old `>=` ones, so a double count now fails at once; (c) is a stability change with no failing form.
  - **Same cause, other places fixed:** the "read only after validation" cause: no other resolver reads the version (`Query.discovery` and the `history` branch give null). The "comment says more than the assertion" cause: the "folds every row" case, the two-connection case and the file header comment were all made exact; the `schema/catalogue-version.test.ts` windowed case had the same first-call shape as the flat one and got its warm-up too. `2-backend.md` now says the read follows the validation.
  - Checks: the two touched test files 15 of 15 pass; `run-check.ts --kind lint` and `--kind build` pass, unfiltered; the all-workspace `--kind test` (461 s) lists 41 failures, all in `infrastructure` (CDK asset bundling, pre-existing, recorded earlier; that summary does not list backend failures), none in this story's files.
- **Review follow-up round 3 (2026-12-27, done by the root session on the owner's answer, no further review), 5 low patches fixed:**
  - ✅ Resolved [low]: contradicting text (the two 41-failure statements, the six-at-once sentence, the File List round numbers, the backend result).
  - ✅ Resolved [low]: the writer tests prove that each writer ran. The new check showed that the old "view" case wrote nothing (`recordEventView` at level 1 only raises an existing row); it now records level 0 then level 1. Correction, merge and undo deltas are exact (`=== 1`); the highlight case checks the recompute.
  - ✅ Resolved [low]: the database test reads one snapshot per case (`repeatable read`) and looks for the rows of its own transaction ids in the overlap case, so writes of other files cannot move its numbers (5 of 5 runs pass with a second writer adding rows). The two-connection fold test waits on `pg_stat_activity` in place of a fixed delay.
  - ✅ Resolved [low]: `measure-catalogue-trigger-cost.ts` checks the URL's host (a remote URL carrying `@localhost/` is refused), re-enables the triggers on SIGINT and SIGTERM (checked: 5 disabled before Ctrl-C, 0 after, no row left) and runs an untimed warm-up.
  - ✅ Resolved [low]: the database test asserts `tgenabled = 'O'` for the five triggers (with one trigger disabled 3 cases fail); the post-merge check names it.
  - **Final checks:** backend suite, full, with the row-count ratchet: 4,603 tests, 4,598 pass, 0 fail, 5 skipped, 1,938 s; `mailbox-runner/test-baseline.json` has 0 failures, so no new failure. `@festgrid/database` vitest passes. `run-check.ts --kind lint` and `--kind build` pass (8 of 8 each). The `infrastructure` tests were not run again in this round (this story changes nothing there).
- **CI fix (2026-12-27, pull request 532):** the job "Workspace tests" failed on the base-row assertion of the database test. Cause: the database seed deletes every table of the schema, so it dropped the base row of `event_catalogue_changes` (and would send the version backwards); CI seeds before the tests, the local runs had not. `seedDatabase` now leaves this table alone. Checked on an empty database in the CI order (migrate, seed, tests): the test fails without the change and passes with it; the workspace test job (10 of 10 turbo tasks) and the story's backend tests (44 of 44) pass.
- **E2E**: none applies. No user flow exists yet (the first is Story 16.10); the web does not ask for the field.
- **Legal docs: no change.**
- **Owner steps, not done here:** merge to `master`, and the production check after the deploy (table has its base row, five triggers exist and are enabled (`tgenabled = 'O'`), RLS on).
- **Variances recorded, not AC changes:** `apps/web/src/generated/graphql.ts` (generated, never hand-edited) changed because the shared schema gained the field; `blank-expired-post-captions.test.ts` builds a `JobEngineSweepSteps` and got the new member; `compactCatalogueChanges` also takes an optional executor. With the triggers disabled for the timing run, this story's own "version changes" cases fail by design; that run's failure list was not kept. The 41 failures named elsewhere in these notes are `infrastructure` ones and are not that run.

### File List

New:
- `packages/database/migrations/0116_low_shotgun.sql`
- `packages/database/migrations/meta/0116_snapshot.json`
- `packages/database/event-catalogue-changes.schema.test.ts`
- `apps/backend/src/lib/events/catalogue-version.ts`
- `apps/backend/src/lib/events/catalogue-version.test.ts`
- `apps/backend/src/lib/events/catalogue-version.columns.test.ts`
- `apps/backend/src/lib/events/catalogue-version.writers.test.ts`
- `apps/backend/src/schema/catalogue-version.test.ts`
- `apps/backend/scripts/measure-catalogue-trigger-cost.ts` (round 1: validation, per-trigger re-enable; round 3: host check, signal handling, warm-up)

Modified:
- `packages/database/schema.ts`
- `packages/database/seed.ts` (CI fix: the seed leaves `event_catalogue_changes` alone)
- `packages/database/migrations/meta/_journal.json`
- `apps/backend/src/schema/events.graphql`
- `apps/backend/src/schema/resolvers.ts` (`Query.events` only, plus one import; round 2: read moved after validation)
- `apps/backend/src/generated/resolvers-types.ts` (generated)
- `apps/web/src/generated/graphql.ts` (generated)
- `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts`
- `apps/backend/src/lib/job-engine/run-job-engine-sweep.test.ts`
- `apps/backend/src/lib/posts/blank-expired-post-captions.test.ts`
- `apps/backend/scripts/run-tests-with-row-count-ratchet.ts`
- `apps/backend/src/db/row-level-security.test.ts`
- `docs/infrastructure/2-backend.md` (base row sentence, round 1; read after validation, round 2)
- `docs/infrastructure/3-database.md` (base row sentence, round 1; cost and post-merge check, round 3)
- `docs/infrastructure/architecture-diagram.md`
- `_bmad-output/implementation-artifacts/16-3-tell-clients-when-the-event-catalogue-has-changed.md` (this file)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status)
- `_bmad-output/planning-artifacts/scout-shared-contracts.md` (3.3 compaction statement, 7.2 line)

## Change Log

- 2026-12-27: story created from `epics.md` "Story 16.3", `scout-shared-contracts.md` 3.3, 7.1, 7.2, 11, 12.1, spine AD-71 and the C21 decisions (status `ready-for-dev`).
- 2026-12-27: Addressed code review findings - 4 items resolved (follow-up round): base row always recreated by the fold, exact two-fold test, measurement script validation and per-trigger re-enable, column-test nits.
- 2026-12-27: Addressed code review findings - 3 items resolved (extra follow-up round): version read after validation, contracts 3.3 and 7.2 updated, exact and overlapping fold tests.
- 2026-12-27: Story 16.3 implemented (migration 0116, `catalogue-version.ts`, `EventConnection.catalogueVersion`, sweep step `compactCatalogue`, harness fold, tests, documentation); cost evidence recorded; status `review`.
- 2026-12-27: review round 3 patches fixed (5 low), full backend suite green; status `done` (owner).
