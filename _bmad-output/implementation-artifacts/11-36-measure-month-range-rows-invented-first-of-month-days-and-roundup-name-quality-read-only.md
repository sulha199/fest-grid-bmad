---
baseline_commit: 6f81e3117ccb703cd8a55d49e61d3609cac4ea14
---

# Story 11.36: Measure month-range rows, invented first-of-month days and roundup name quality read-only

## Story Details

- **Epic:** 11 (Extraction and honest dates)
- **Story ID:** 11.36 (sprint-status key `11-36-measure-month-range-rows-invented-first-of-month-days-and-roundup-name-quality-read-only`)
- **Status:** done
- **Process tier:** Small (a read-only script; no database write, no schema, no prompt). **Where:** local (slice L13; the production read is run by the owner, never by the pipeline session). **Depends on:** nothing (Story 11.33 part A is on `master` and supplies `isWholeMonthRange`).
- **Created:** 2026-12-24 (bmad-create-story, `claude-sonnet-5-5`). Decisions file (tracked source): `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-36.md` (sections "For every story in this batch", "Shared references", "Story 11.36").
- **Source documents:** `epics.md` "Story 11.36"; `sprint-change-proposal-2026-12-23-month-only-event-dates.md` (backlog `CC-261223-j4n`) **Section 7 (the specification of this story)**, Sections 1, 4.1 and 9; `measure-core-name-dedup.ts` (Story 11.32, the pattern). Read only, never edited here: AD-30, AD-58, AD-63, the PRD, the dedup matcher (`match-event-to-existing.ts`, `match-scoring.ts`), the extraction prompt, schema and fingerprint.
- **Owner decisions that bind this story:** option A for month-only dates (one `schedules` row first to last day, `date_precision = 'month'`; 2026-12-23). The owner's answer to the proposal's Q-l keeps the name-quality part of this story. Scope is this story only (decisions file, 2026-12-24): Stories 11.33, 11.34, 11.35, 11.37, 11.28 and 11.29 are not touched; **no write to production, including relabelling the precedent rows** (`IDEA-261223-mmq` is a later, owner-run story). The story records the outcome; it **does not reclassify any row** and edits no other document.
- **Delivery (owner, standing rules):** one pull request, merged by the owner, never by hand; merge `origin/master` before every push; the story is never set to `done` by an agent. The diff changes `apps/backend/scripts/` only (two new files), so the merge deploys nothing that runs in production (no Lambda imports the script).
- **Two parts, two owners of the work:** the **build** (Tasks 1 to 7, the dev agent, offline, local Postgres, fictional fixtures) and the **owner's run** (the section "Owner steps", the local root session with the owner's per-step go-ahead, on production). The dev agent never connects to production, never reads `.env.local`, and leaves the owner steps unticked.

## Story

**As the owner**, **I want** a read-only measurement of the whole-month rows already stored as ordinary days, of the first-of-month days the model invented for calendar items, and of the name quality of roundup- and curator-sourced events, with two samples I label myself before I open any count, **So that** Story 11.34 gets a decision made on labelled data (not a guess), Story 11.37 gets prior evidence on month-placeholder pairs, and the AD-63 note gets the share of month-only look-alikes among active events.

## Acceptance Criteria

AC 1 to 4 are the four criteria of `epics.md`. AC 5 to 11 fix meanings the epic leaves open, from Section 7 of the proposal and the rules of this repository (marked *derived*); "Meanings fixed at story creation" in Dev Notes records them for the owner to confirm at the Pre-Coding Approval Gate.

**The script and the measurements (AC 1)**

1. **One read-only script, D1 to D6 as counts only.** `apps/backend/scripts/measure-month-dates.ts` (new) runs its queries in `runInReadOnlyTransaction` (`apps/backend/src/lib/events/dedup-review-export.ts`; `REPEATABLE READ, READ ONLY`, `search_path` with `extensions`), calls `assertRoleBypassesRls` first (a role that cannot bypass row level security reads every table as empty; the script refuses it with a fixed message and exit code 2, never an empty count), selects **active** events with `buildActiveEventCondition(nowIso, events)` (`packages/graphql-select/active-sql.ts`) at the run instant, selects **not deleted** events with `activeOnly(events)` and `merged_into_event_id IS NULL` (never a hand-written `isNull(events.deletedAt)`: the backend `lint:invariants` pass fails on it), and compares names and places **only** through the existing domain functions of `@festgrid/domain/events` (`normalizeEventNameForMatch`, `hasVenueMatch`, `venueTextsSamePlace`, `isWholeMonthRange`), never a second copy. The `counts` mode prints the six measurements D1 to D6 of the proposal's Section 7 as counts only.
   - **Output is counts only** (AC 8): no id, name, URL, core text or account identifier on stdout, in the log or in an error.

**The sample and the blind labelling (AC 2)**

2. **A sample step that writes private files; the owner labels before any count is opened.** A second mode, `sample --seed <integer> --out <directory>`, draws the two samples of AC 9 and writes **three files** into `<directory>`, which must be outside the repository or inside a folder named `private/` (gitignored: `.gitignore` line `private/`); any other directory inside the repository is refused with exit code 2 and nothing is written (the rule of `isAllowedOutputDirectory`, Story 11.32, **imported**, not copied):
   - **events labels file** `month-dates-events-labels.tsv`: one row per sampled event with exactly `index`, `post_url`, `event_name`, `label` (empty). No other information. The owner fills `label` with `EVENT` (a visitor could attend it), `NOT AN EVENT` or `UNSURE`.
   - **pairs labels file** `month-dates-pairs-labels.tsv`: one row per sampled pair with exactly `index`, `a_post_url`, `a_event_name`, `b_post_url`, `b_event_name`, `label` (empty); no other information. Labels: `SAME`, `DIFFERENT`, `UNSURE`.
   - **counts file** `month-dates-sample-counts.tsv`: a first line with the seed, the sample sizes and the generation instant, then one block per sample with the ids and the measured attributes of each sampled row.
   - All three files are created with the `wx` flag (never overwritten: an existing file refuses the run; a failure on a later file removes the earlier ones of this run), and the script prints the **sha256 of each file**, the seed and the sample sizes. The step never prints a URL, name or id. The post URL of an event comes from `pickPostUrl` (Story 11.32, imported), else `(no post)`.
   - **The order of the owner's run is fixed by the proposal ("before any count is opened")**: sample, label, record the two labels hashes in this story, **then** `counts` and `decide` (Owner steps).

**The name rule and the record (AC 3)**

3. **The decision rule of Section 7 is applied as written, by code.** A third mode, `decide --events-labels <file> --pairs-labels <file> --counts-file <file>` (all three local, under the same directory rule), reads the owner's filled labels files and the counts file, joins on `index` (strict parsers: a blank, unknown or repeated label, a missing or repeated index, a header that does not match and a counts file whose first line disagrees with its rows are refused naming the index only, never a URL), and prints counts only: the label counts, the result of the Section 7 decision rule (or a line that no candidate meets it, leaving the decision to the owner, Meaning 8), and the pair label counts as prior evidence for Story 11.37 (never a pass bar).
   - The **story file** then records (by the owner, Owner steps) the outcome and each labels file's sha256; it does not reclassify a row and names no document change. Story 11.34 reads the outcome; AD-63's note reads the D6 share.
   - D1 and D2 are kept as their own functions that do not depend on the name-quality code, so dropping that part stays a deletion, not a rewrite.

**Who runs it, and the tests (AC 4)**

4. **The owner runs it through the approved read-only route with a go-ahead per step; the tests are offline.** The script reads `DATABASE_URL` from the environment only (no default, no fallback, no `.env.local` read) and refuses an unset one with exit code 2. **Run route (the Story 11.32 owner decision of 2026-12-23, applied here because `sample` writes post URLs and event names to files):** every production step runs **from the owner's machine** with the `backup_ro` login (BYPASSRLS, read only) set as `DATABASE_URL` for that one command; no GitHub runner workflow is added (a runner artifact or log of a public repository is world-readable). The pipeline session never connects to production. **Local-Postgres tests with fictional fixtures cover every count** (Testing Requirements). **No file under `apps/` other than the script and its test changes**; nothing under `packages/`; `match-event-to-existing.ts` and `match-scoring.ts` are not touched.

**Privacy and safety (derived)**

5. **Counts only on stdout; no secret in any output.** stdout, stderr and thrown messages never contain an event name, core name, URL, id, account identifier, database URL or driver error text (a database error prints its class and SQLSTATE only, `describeUnexpectedFailure`). The only strings printed from the database are members of closed lists (`SCHEDULE_STAGES`, the source kinds, the status values of `event_match_candidates`). A test feeds fixtures whose names, cores and URLs carry a marker string and asserts the marker appears in no printed line of any mode and in the files only where AC 2 allows it.
6. **Exit codes and refusal.** Exit 0 on a completed run, 1 on a failure, 2 on a refusal (no `DATABASE_URL`, a role that cannot bypass RLS, an `--out` or file directory inside the repository outside `private/`, an unknown mode or argument, a missing or invalid `--seed` (an integer from 0 to 4294967295), an existing sample file). Arguments are validated **before** any database connection is opened; the module imports no connection at load (the real one is wired only under `require.main === module`).
7. **Offline build, deterministic samples.** Every function that reads the clock takes `now` as a parameter (testing rule "Time in Tests"). Both samples are a pure function of the sorted candidates and the integer seed (`seededRandom`, Story 11.32, imported): the same data and seed give the same samples, and the story records the seed.
8. **No write, and no change outside the script.** The script holds no `INSERT`, `UPDATE`, `DELETE` or DDL (a source-scan test asserts it and asserts it imports no writer and no top-level database client), the transaction is read only (a test proves a write inside it fails), and the diff changes no file under `apps/` other than `apps/backend/scripts/measure-month-dates.ts` and `apps/backend/scripts/measure-month-dates.test.ts`.

**Samples (derived)**

9. **Sample sizes and balance.** Both samples are drawn as Section 7 specifies, then shuffled by the generator before the `index` is assigned, so the order carries no stratum or case information. A pair appears once.
10. **Few labelled items.** `decide` handles a small or empty labels file (header only, zero sampled) and says why in its output (AC 3).
11. **Private files stay private.** The three files are the only place a name or URL may be written; the story file, the test, comments and logs hold none (fixtures are fictional, `CLAUDE.md` section 5).

## Tasks / Subtasks

- [x] **Task 1: The pure counting core (AC 1, 5, 7)**
  - [x] 1.1 In `apps/backend/scripts/measure-month-dates.ts`, define plain row types (`MonthEventRow`) and the pure counting functions over arrays of them (D1, D2, D3, D6).
  - [x] 1.2 The pair builder and its counts (D4 and D5).
  - [x] 1.3 `formatMeasurement(...)` returns the printed lines (counts only); no function returns or logs a name, id or URL except the file writers of Task 3.
- [x] **Task 2: The readers (AC 1, 4, 8)**
  - [x] 2.1 Reader functions taking a `DbExecutor` (type from `apps/backend/src/lib/events/set-event-primary-post.ts`), all written with the Drizzle table objects; chunked `inArray` reads (500). The query lists name the columns they need.
- [x] **Task 3: The sample step and the files (AC 2, 6, 7, 9, 11)**
  - [x] 3.1 `drawEventSample(candidates, seed)` and `drawPairSample(pairs, seed)` (`seededRandom`, the final shuffle, the index).
  - [x] 3.2 `writeSampleFiles(dir, files, repoRoot)`: the directory rule (`isAllowedOutputDirectory`), `wx` writes for the three files, cleanup of the earlier ones when a later write fails, every cell with tabs, CR and LF replaced by a space, the sha256 of each file returned.
- [x] **Task 4: The decision (AC 3, 10)**
  - [x] 4.1 `parseEventLabels`, `parsePairLabels`, `parseCountsFile` (strict, a leading byte order mark stripped, the label spelling `NOT AN EVENT` accepted in any case and with single spaces, underscores or hyphens).
  - [x] 4.2 `decideNameRule(labelled)` implementing AC 3; `formatDecision(...)` (counts only); `reportPairLabels(...)`.
- [x] **Task 5: The entry point (AC 4, 5, 6)**
  - [x] 5.1 `parseArgs` (`counts`, `sample --seed --out`, `decide --events-labels --pairs-labels --counts-file`; unknown input exits 2) before any connection, `DATABASE_URL` from the environment only, `runMonthDates(io)` with injected `readOnly`, `now`, `log`, `error`, the real connection (`openProductionConnection`, the same wiring as `measure-core-name-dedup.ts`, which does not export it) only under `require.main === module`, `process.exit` at the end. Imports from `./measure-core-name-dedup.js`: `isAllowedOutputDirectory`, `seededRandom`, `pickPostUrl`, `EXIT_OK`, `EXIT_FAILED`, `EXIT_REFUSED`, `UsageError`, `RefusalError` (that file is **not edited**).
- [x] **Task 6: Tests (AC 1 to 11)** in `apps/backend/scripts/measure-month-dates.test.ts`, as the Testing Requirements list. Run through the repository's check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm; rebuild the `packages/domain` and `packages/database` dist first.
- [x] **Task 7: Dev notes and records.** Record in the Dev Agent Record the exact command lines the owner runs (all three modes), the output shape, and any meaning the code had to fix beyond this story's list. Do **not** edit AD-30, AD-58, AD-63, the PRD, `epics.md`, the proposal or any other file.

### Review Findings

Code review round 1 (2026-12-25): Blind Hunter, Edge Case Hunter and Acceptance Auditor all ran; no layer failed. Rules read: this session and all three layers read `backend-database.md`, `security.md` and `testing.md`. No write path to production was found; privacy and scope held. 5 decision-needed and 9 patch, all resolved; 1 more recorded as dismissed; 6 further findings dismissed in triage.

- [x] [Review][Decision] How a negative term enters the D6 share. [measure-month-dates.ts]
- [x] [Review][Decision] Blind labelling is discipline only: `decide` takes labels and counts file without checking the printed sha256 or that both come from one sample run. Options: require the hashes as `decide` arguments / embed seed and row count in each file and compare / leave as documented discipline. [measure-month-dates.ts]
- [x] [Review][Decision] Weighting of the stratified sample in the decision output. [measure-month-dates.ts]
- [x] [Review][Decision] How multi-month rows count in D4/D5. [measure-month-dates.ts]
- [x] [Review][Decision] Whether D2 splits or filters by stage. [measure-month-dates.ts]
- [x] [Review][Patch] The same event pair could be emitted twice; key the pair set by the unordered pair [measure-month-dates.ts]
- [x] [Review][Patch] `sample` printed the candidate and pair counts before the owner labels, beyond the AC 2 list (seed, sizes, hashes); remove them from the `sample` output and pin it with a test [measure-month-dates.ts:runSample]
- [x] [Review][Patch] TSV cells that start with `=`, `+`, `-` or `@` run as formulas when the owner opens the label file in a spreadsheet; prefix with `'` and strip U+2028 and U+0085 [measure-month-dates.ts]
- [x] [Review][Patch] `process.exit(code)` right after `console.log` can truncate piped stdout on Windows (the sha256 lines the owner must record); set `process.exitCode` instead [measure-month-dates.ts]
- [x] [Review][Patch] The production connection has no `statement_timeout`, `idle_in_transaction_session_timeout` or `search_path`, and `--out` is validated only after the long read; check the output directory first and set the timeouts [measure-month-dates.ts]
- [x] [Review][Patch] `runDecide` lets a missing or unreadable labels or counts file fall to the generic handler (exit 1) instead of a refusal (exit 2) [measure-month-dates.ts]
- [x] [Review][Patch] The integration `sample` test fails on a populated local database; isolate the sample call to the fixtures [measure-month-dates.test.ts]
- [x] [Review][Patch] The "write inside the read-only transaction" test accepts any rejection; assert SQLSTATE 25006 or the read-only message [measure-month-dates.test.ts]
- [x] [Review][Patch] `decideNameRule` reports the wrong reason in one no-evidence case; report a `no-evidence` reason [measure-month-dates.ts]
- [x] [Review][Dismiss] Reads load every live event, schedule and post link without chunking (Task 2.1 asked for prefilters and chunks): the Dev Agent Record already documents the departure and no count changes; not deferred.

Round 1 resolution (2026-12-25): the owner answered the decisions in the review session (AskUserQuestion; the decisions file for this story did not cover them); for the blind-labelling finding, `decide` prints the sha256 of the three files it reads, no file format change for it; the counts file first line gains an optional `strata=a,b,c`. Patch handling: "Apply every patch" (owner, same session). Patches applied in `measure-month-dates.ts` and its test; the test file passes through `run-check.ts`, and `tsc --noEmit` of the backend reports no error. The full suite is verified by CI on the pull request (decisions file, owner 2026-12-25).

### Owner steps (not for the dev agent; the local root session with the owner's per-step go-ahead; production, read only)

The order is the proposal's: **no count is opened before the labels exist.**

- [x] **O1. Sample run** (`sample --seed <n> --out <repo>\private\month-dates`, from the owner's machine with the `backup_ro` login as `DATABASE_URL` for that one command), after the owner's go-ahead. Record the seed, the two sample sizes and **the sha256 of the two labels files and of the counts file** printed by the run (counts only; no URL, name or id in this file).
- [x] **O2. Blind labelling.** The owner fills the `label` column of **both labels files without opening the counts file** and without running `counts`. Recompute the two labels hashes after labelling and record them in this story **before** O3.
- [x] **O3. Counts run** (`counts`, same login and route, after a second go-ahead).
- [x] **O4. Decide** (`decide --events-labels ... --pairs-labels ... --counts-file ...`, local files only): record the outcome and the owner's decision in this story.
- [x] **O5. Hand-off.** Give the outcome to Story 11.34's creator, the D6 share to the AD-63 note, D1's size to `IDEA-261223-mmq` (the labelled check of the precedent rows) and the pair label report to Story 11.37 as prior evidence only. No document is edited by this story.

## Production run record

Hashes and dates only. Read only, run from the owner's machine with the `backup_ro` login, one go-ahead per step (run by the local root session on the owner's word).

- **O1, sample (2026-12-25, commit `3de58798`, go-ahead given in the root session):** seed `20261225`; exit 0.
  - `month-dates-events-labels.tsv` sha256 `5f0a06f62a30ce841102aac01c1f0e8413c8241938fa63ef03f985d2ff316f45`
  - `month-dates-pairs-labels.tsv` sha256 `74e6517d2d861f9b588ba3cb0b25d13af3a572418307bc275f0a4ab26e081ff7`
  - `month-dates-sample-counts.tsv` sha256 `9b29dfc50624c75cd41608af93a4a16f03f8b8e8c91e08d588b0b4196ea81b7a` (not opened before labelling)
- **O2, labelling (2026-12-25, before `counts` was run; the counts file was not opened).** Deviation from the blind owner labelling of AC 2, on the owner's instruction in the root session ("label first, send me only those you are unsure of"): part of the events and most pairs were labelled by the root Claude session from the post captions and slides and shown to the owner in chat; the owner labelled the rest and the ones the session was unsure of.
  - sha256 after labelling: events `52145c14377eba9a96ee8e8bab04ff6c1bb32659f83ea7c5dcb6fc32e68a33c4`, pairs `3e268a2fd662eb9f18b51083ef522841335e7859e49eeff6b67b50a828761ab8`.
- **O3, counts (2026-12-25, commit `b1e46958`, autopilot go-ahead of the owner):** exit 0, read only. A first run from the commit before the precision fix was made by mistake and its figures were discarded (read only, nothing changed).
- **O4, decide (2026-12-25, local files only):** input sha256 equal to the recorded ones (events `52145c14377eba9a96ee8e8bab04ff6c1bb32659f83ea7c5dcb6fc32e68a33c4`, pairs `3e268a2fd662eb9f18b51083ef522841335e7859e49eeff6b67b50a828761ab8`, counts `9b29dfc50624c75cd41608af93a4a16f03f8b8e8c91e08d588b0b4196ea81b7a`).
  - **Owner decision (2026-12-25, root session)** recorded and handed to Story 11.34; the owner was told that the choice changes the plan of Story 11.34.
- **O5, hand-off (recorded here; no other document edited):** Story 11.34, the AD-63 note, `IDEA-261223-mmq` and Story 11.37 (prior evidence only) received their figures.

## Dev Notes

### Architecture and technical constraints

- **A local, owner-run, read-only operator script, not application code.** It lives in `apps/backend/scripts/` beside `measure-core-name-dedup.ts` (Story 11.32, the pattern; see its header), `count-display-flag-drift.ts` and `measure-city-check.ts`: pure counting, sampling and formatting functions over plain rows, a thin reader over a `DbExecutor`, a `run...(io)` with injected dependencies, the real connection opened only under `require.main === module`. No Lambda imports it. **Nothing here belongs in `packages/ui` or `packages/domain`**. Story 11.35 writes its own `decideMonthPlaceholderMatch` in `packages/domain` and must not import from this script.
- **Reuse, never re-implement** (`project-rules/backend-database.md`): `normalizeEventNameForMatch`, `hasVenueMatch`, `venueTextsSamePlace` (a venue text is compared only through these), `isWholeMonthRange` (Story 11.33), `buildActiveEventCondition` and `activeOnly` (`@festgrid/graphql-select`; "never write an `AT TIME ZONE` or a cutoff date in a script"), `runInReadOnlyTransaction` and `assertRoleBypassesRls`, `DedupReviewRoleError`, `describeUnexpectedFailure`, `SCHEDULE_STAGES` (`@festgrid/shared-types`), and from the 11.32 script `isAllowedOutputDirectory`, `seededRandom`, `pickPostUrl`, the exit codes and the error classes.
- **Soft delete (AD-8).** The active set uses `buildActiveEventCondition`; every other live set uses `activeOnly(events)` plus `merged_into_event_id IS NULL` (a merge also sets `deleted_at`).
- **Jsonb trap.** The script reads no `events.links`, so the BUG-063 double encoding does not apply; nothing here needs `#>> '{}'`.
- **`similarity()` / pg_trgm is not used.** `runInReadOnlyTransaction` still sets the search path.
- **Privacy (public repository, public Actions logs).** Counts only on stdout; names and URLs only in the private files; no real data in the story file, the test, a comment or a log. Fixtures are fictional (`Fixture Roundup Night 2090`, `https://example.test/p/...`); active fixtures are dated in 2090 and past ones in 2020, so they stay active or past at any real "now" (the precedent of `count-display-flag-drift.test.ts`).
- **Role and connection.** The `backup_ro` login (BYPASSRLS, read only; `docs/infrastructure/3-database.md`), run from the owner's machine for one command at a time, as in Story 11.32. `readonly_2` returns 0 rows on every table since migration 0084, which is why the RLS refusal exists. The local link to production is slow: the owner should expect minutes.
- **State management and loaders:** none (no UI). **No analytics events** (AD-5 not triggered), **no locale keys** (AD-6 not triggered, no user-facing text). **No cloud or external service** is set up, so `SETUP_WALKTHROUGH.md` is not touched. **No schema change**, so no Drizzle-kit migration (AD-3 is not triggered).

### Meanings fixed at story creation (the owner confirms or corrects them at the Pre-Coding Approval Gate)

Twelve meanings fill places where Section 7 is short of a fully testable definition (the populations, the source kinds, the pair proxies, the D6 units, the sample weighting, the no-result case, the precision column, own location, the file layout, the run order). None changes a decision of the owner; each is the plainest reading. Two have an operational effect:

9. **The `date_precision` column.** First written not to read the column. **Replaced 2026-12-25 (owner, root session):** `month` rows were written to production on 2026-12-24 (a calendar roundup), so the script now reads the column and prints the `month` rows apart.
12. **Run order.** The Owner steps follow the proposal: sample, label, then counts.

### Current state of the files this story changes (read at story creation, against `origin/master` `6f81e311`)

No existing file is modified. Two new files: `apps/backend/scripts/measure-month-dates.ts` and `apps/backend/scripts/measure-month-dates.test.ts`. Read-only references:

- `apps/backend/scripts/measure-core-name-dedup.ts` (Story 11.32, done): the shape to follow and the source of the imported helpers (`isAllowedOutputDirectory`, `seededRandom`, `pickPostUrl`, `UsageError`, `RefusalError`, the exit codes). `openProductionConnection` is local to it, so the new script carries its own short copy.
- `apps/backend/scripts/measure-core-name-dedup.test.ts`: the test shape (`node:test`, `assertLocalDatabase()`, fixtures inserted by the test and removed in `test.after`, a stub executor for the RLS refusal, the read-only proof by a failing write, the source-scan test).
- `apps/backend/src/lib/events/dedup-review-export.ts`: `runInReadOnlyTransaction`, `assertRoleBypassesRls`. `apps/backend/src/lib/events/dedup-review-failure.ts`: `describeUnexpectedFailure`.
- `packages/graphql-select/active-sql.ts`: `buildActiveEventCondition`, `activeOnly`.
- `packages/domain/src/events/normalize-month-schedule.ts` (Story 11.33): `isWholeMonthRange(start, end)`; `normalizeEventNameForMatch` and `hasVenueMatch` in `match-scoring.ts`; `venueTextsSamePlace` in `venue-text-match.ts`. All are exported from `@festgrid/domain/events`.
- `packages/database/schema.ts`: `events`, `posts`, `schedules`, `eventPosts`, `eventMatchCandidates`, `eventMerges`.
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-23-month-only-event-dates.md` Section 7 (the specification).

**What must be preserved:** the dedup matcher, scoring, the AI floor, the extraction prompt and schema, the 11.32 script and every other script are untouched; the script changes no database row, env variable, workflow or document.

### Data Type Compatibility & Migration Requirements

**No changes required.** No schema, GraphQL, API contract or shared type changes; the script reads existing columns. `schedules.event_start_date` and `event_end_date` are `date` (the driver returns `YYYY-MM-DD` strings); `events.core_event_name` is nullable `text`; `posts.grouping_reason` is a Postgres enum read as a string; `events.detail_level` is the `stub` | `full` enum. No migration, no backfill, no rollout concern. Verification: the tests run the readers on the local database with fixtures of each shape and assert the printed counts.

### Architecture & UX Gate Findings

- **Epic 11 readiness report** (`epic-readiness/epic-11-readiness.md`, swept 2026-11-27) predates this story (added 2026-12-23), so it does not cover it. The lightweight guard was applied: Gate 1 and Gate 3 were checked fresh for this story only, inline, against the code read above (the Story 11.32 precedent; no subagent was started because the owner has not authorised one for this run).
- **Gate 1 (architecture and infrastructure): no gap.** No API surface, no external service, no queue or Lambda, no IaC; a local read-only script that touches no write path, no `apps/infrastructure` file and no workflow. The "`backup_ro` through the GitHub runner" route named in the proposal has no workflow that runs an arbitrary script, and the owner's Story 11.32 decision (both runs from the owner's machine, no runner workflow) applies unchanged because `sample` writes URLs.
- **Gate 2 (UI complexity and reusability): not applicable.** No screen, no component, no hook, no design token.
- **Gate 3 (foundational and cross-cutting dependencies): no gap.** Every dependency exists: the active-event selector (Story 0.55), the read-only wrapper and RLS refusal (AD-45's export), the domain name and venue functions, `isWholeMonthRange` (Story 11.33 part A, on `master`, status `review`; accepted as a prerequisite per the owner's standing rule), and the 11.32 helpers. No i18n, analytics, shell or code-generator dependency.
- **New prerequisite stories added to `sprint-status.yaml`:** none.
- **Anything outside the story?** No migration, GraphQL change, prompt change, or change to AD-30, AD-58 or AD-63 or the PRD is needed (the decisions file's stop-and-ask list), so nothing was escalated.

### Previous story intelligence

- **Story 11.32** (the direct precedent, `done`): a three-mode, read-only script with a blind-labelled sample and a pure decision rule. Its reviews found, and this story applies from the start: a seed restricted to 0 to 4294967295 (the generator is `seed >>> 0`); the output-directory guard written as `relative === '..' || relative.startsWith('..' + path.sep)` (already in the imported function); the sample files written so that a failure of a later one removes the earlier ones; header consistency between the counts file and its rows; a byte order mark stripped from spreadsheet-saved labels files. **Expect small counts on production** and make every zero case (an empty sample, a header-only labels file) work end to end.
- **Story 11.33** (part A, `review`): `date-precision-month-write.ratchet.test.ts` scans for `'month'` writes. This script writes nothing, but its test fixtures must not insert `date_precision`.
- **Test hygiene (testing.md, the row-count ratchet):** the fixtures insert `events`, `schedules` (cascade), `posts`, `event_posts` (cascade from events and posts) and possibly `event_match_candidates` and `event_merges` (cascade from events); delete every one of them in `test.after` by the ids the test created, never a blanket delete.

### Git intelligence

`6f81e311` is the current `origin/master`; `d325ef33` is this batch's decisions-file commit; `ad32fe64` and `a6c0fa9d` are the Story 11.27 close-out and its merge. The last commits touching `apps/backend/scripts` are the Story 11.32 series (`measure-core-name-dedup.ts`, built then hardened over two review rounds), which this story follows. No dependency or library change is needed.

### Latest technical information

No external library, API or version question: `postgres` (postgres.js), `drizzle-orm`, `node:crypto`, `node:fs` and `node:test` are already used by the sibling scripts at the repository's pinned versions. No web research was needed.

### Project Structure Notes

- Two new files in `apps/backend/scripts/`, named `measure-month-dates.ts` (the proposal's proposed name) and `measure-month-dates.test.ts`. A cross-import from `./measure-core-name-dedup.js` is deliberate (reuse, and the file may not be edited by this story); if that file later moves its helpers, this script follows in the same change.
- Variance: none from the unified structure. The proposal's "proposed" script name is kept.

### References

- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-23-month-only-event-dates.md`: Section 1, **Section 7 (D1 to D6, the sample, the decision rule)**, Section 4.1, Section 8 (`IDEA-261223-mmq`), Section 9 (A14, A15, Q-a, Q-j, Q-l).
- `_bmad-output/planning-artifacts/epics.md`: "Story 11.36" and "Story 11.34" and "Story 11.37".
- `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-36.md` (the batch rules and the Story 11.36 section).
- `_bmad-output/project-rules/backend-database.md` (dedup entry points, venue text rule, soft delete), `security.md`, `testing.md`; `project-context.md` ("Schedule date precision (Story 11.33)").
- `docs/infrastructure/3-database.md` (the `backup_ro` role), `docs/infrastructure/7-event-dedup.md` (read only; **not** updated: no dedup flow changes, so `diagrams/event-dedup-flow.html` is not touched).
- Spine AD-8 (soft delete), AD-30 Rule 7 (read only), AD-58 (read only), AD-63 (read only; the note that reads D6), AD-45 (the read-only export pattern), AD-60 Rule 5 (core names are matching inputs, never displayed or logged as text).

## Global Rules References

- `_bmad-output/project-context.md` and the area files `project-rules/backend-database.md`, `security.md`, `testing.md` (read at creation; `apps/backend/CLAUDE.md` makes them mandatory for this path).
- `_bmad-output/planning-artifacts/story-content-structure.md` (this file's section order and status vocabulary) and `story-split-gate.md` (the gates, Gate Findings above).
- Architecture spine `festgrid-architecture-spine.md`: AD-8, AD-30 Rule 7, AD-45, AD-58, AD-60 Rule 5, AD-63 (all read only).
- `docs/infrastructure/index.md` and `3-database.md` (read-only roles).
- `CLAUDE.md` sections 5 (post URLs: chat only, never in repository files; this story file has none) and 6 (status moves and pull requests).

## Implementation Plan (Rule-Compliant)

**File Change Plan**

| File | Change |
|---|---|
| `apps/backend/scripts/measure-month-dates.ts` | **New.** Pure counting, pairs, sampling and file writers, the decision, readers, entry point. |
| `apps/backend/scripts/measure-month-dates.test.ts` | **New.** Pure tests and local-Postgres integration tests (fictional fixtures, cleanup in `test.after`). |
| `_bmad-output/implementation-artifacts/11-36-...md` (this file) | Dev Agent Record and checkboxes only; the owner's run record goes into "Owner steps" by the owner. |
| `_bmad-output/implementation-artifacts/sprint-status.yaml` | Status row only, as the workflow directs. |

Nothing else. In particular **not** `measure-core-name-dedup.ts`, `match-event-to-existing.ts`, `match-scoring.ts`, anything under `packages/`, `epics.md`, the proposal, the spine, the PRD, a workflow, `docs/` or `design-artifacts/`.

**Rule Mapping**

| Decision | Rule |
|---|---|
| Names, venues and whole-month ranges only through domain functions | `backend-database.md` dedup entry points |
| `buildActiveEventCondition` for the active set; `activeOnly` for the live set | Story 0.55; AD-8 and the backend invariants lint |
| `runInReadOnlyTransaction` + `assertRoleBypassesRls` | The AI-review export precedent; an empty answer must not pass for a real one |
| Counts only; names and URLs only in private files | `CLAUDE.md` section 5; the public repository and public Actions logs; AD-60 Rule 5 |
| Every production step from the owner's machine, one go-ahead each | The decisions file (batch rule; 2026-12-16 and 2026-12-24) and the Story 11.32 route decision |
| No account row read | `backend-database.md` ("reads no account username, account id, caption or email"): this script reads no account table at all |
| Fictional fixtures, 2090 and 2020 dates, cleanup, no `.env.local` | `testing.md` row-count ratchet; the decisions file |
| Time passed in, never read inside | `testing.md` "Time in Tests" |
| Dist rebuild before backend tests; compare failures with `mailbox-runner/test-baseline.json`; use `run-check.ts` / `run-act-with-checks.ts` | The decisions file (owner, 2026-12-24) |

**Verification Plan**

1. Pure tests (no database) for every counting function, the pair builder, both sample draws, the decision (every branch and boundary), the file parsers and the writers.
2. Integration tests on the local throwaway Postgres (`DATABASE_URL`, port 55432 when the service is stopped) for each reader and for the whole `counts`, `sample` and `decide` flow, with fixtures of every class.
3. A source-scan test: no write statement, no import of a writer, no top-level `db/client` import, no `.env.local`.
4. The repository's check tooling (`run-check.ts` for lint including `lint:invariants`, types and tests) after rebuilding the `packages/domain` and `packages/database` dist folders; compare failures with `mailbox-runner/test-baseline.json`.
5. A dry read of the printed output of each mode on the fixtures, to confirm counts only.
6. **Review:** the script reads production data, so the review is not skipped (acceptance review against every AC, an edge-case pass, a blind pass, **every claim reproduced**), as for Story 11.32. Open review patches go to the owner after each round, with the answer recorded with its source.

## Pre-Coding Approval Gate

This gate belongs to the owner and is **not delegated**; a message from a peer session or a sub-agent is never the owner's approval.

- [x] Scope confirmed: one read-only script and its test; no write, no schema, no prompt, no change to the matcher, the spine, the PRD, `epics.md` or any other file under `apps/`; no relabelling of the precedent rows.
- [x] Architecture and boundary confirmed: the script lives in `apps/backend/scripts/`, reuses the domain functions, the read-only wrapper and the 11.32 helpers (a cross-import, not an edit), adds nothing to `packages/`; every production run is from the owner's machine with the `backup_ro` login, one go-ahead per step, no GitHub runner workflow.
- [x] The twelve "Meanings fixed at story creation" confirmed.
- [x] Testing plan confirmed (local Postgres, fictional fixtures, every count, both samples, the decision, source-scan, read-only proof, privacy markers).
- [x] The owner steps O1 to O5 and their order confirmed.
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: no gap found, no prerequisite story added (Architecture & UX Gate Findings); Story 11.33 part A (`isWholeMonthRange`) is on `master` at `review`, accepted as a prerequisite.
- **Explicit human approval state: APPROVED** by the owner on 2026-12-24 (source: the decisions file `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-36.md`, section "Gate approval 2026-12-24"; gate questions 1 to 4 of 5; the other meanings stand as written).

## Testing Requirements

All tests in `apps/backend/scripts/measure-month-dates.test.ts` (`node:test`, as the sibling scripts' tests), local database only (`assertLocalDatabase()` first), fictional fixtures, a fixed `now` passed into every function that reads the clock, cleanup in `test.after` of every row created (events cascade to schedules, event posts, suggestions and merges; delete posts by the ids the test made), the row-count ratchet stays green (check one file with `npx tsx scripts/run-tests-with-row-count-ratchet.ts <file>` and `GEOAPIFY_API_KEY=test-geoapify-key`).

- **D1 to D6:** each measurement with fictional fixtures covering its boundaries, splits and exclusions (soft-deleted and merged events excluded), zero cases included.
- **Samples:** every balancing branch; zero candidates (header-only files); the same seed and data give the identical sample twice; a different seed gives a different order; each sample is a subset of its candidates; a pair never appears twice.
- **Files:** the directory rule (a temp directory outside the repository accepted; a `private` folder inside it accepted; any other repository directory refused with exit 2 and nothing written; a folder named `..x`); `wx` (a second run into the same directory refuses); a failure writing the counts file removes the two labels files; the events labels file has exactly its four columns and the pairs labels file its six, with the fixtures' names and URLs and no other information; the counts file has its first line, both blocks and their columns; tabs and newlines in a name become spaces; the printed sha256 equals the file's.
- **Decision (pure):** every branch and boundary. Parsers: a blank, unknown, repeated or missing label or index, a wrong header, a counts file that disagrees with its first line, a leading byte order mark, `not an event`, `NOT_AN_EVENT` and `Not  An  Event` accepted, a Windows line ending: refused or accepted as specified, naming the index and no URL.
- **Privacy and safety:** markers in names, cores and URLs never appear on stdout or stderr of any mode (the files hold them only where AC 2 allows); a database failure prints the class and SQLSTATE only; the RLS refusal (a stub executor returning `bypass: false`) exits 2 with the fixed message and no counts; the unset `DATABASE_URL`, an unknown mode, a missing `--seed`, a negative and a larger-than-32-bit seed exit 2 before any connection; a write inside the script's transaction fails (a read-only proof as in `count-display-flag-drift.test.ts`); the source-scan test (no `insert`, `update`, `delete`, `drop`, `alter`, `truncate` of a table, no import of `resolve-suggested-match`, `merge-events` or a writer, no top-level `db/client` import).
- **Not run in CI as a prod check:** nothing in this story connects to production; the owner steps are outside the tests.

## Deliverables Checklist

- [x] `apps/backend/scripts/measure-month-dates.ts` with the three modes (`counts`, `sample`, `decide`)
- [x] `apps/backend/scripts/measure-month-dates.test.ts`
- [x] The exact command lines for the owner's runs recorded in the Dev Agent Record
- [ ] Review done (acceptance, edge cases, blind pass, claims reproduced) and its patches recorded
- [x] `sprint-status.yaml` row set by the workflow (never `done` by an agent)
- [ ] Owner steps O1 to O5 (the owner's, after the build; recorded by the owner)

## Out of Scope

- **Reclassifying or relabelling any stored row**, including the precedent rows (`IDEA-261223-mmq`, an owner-run labelled check after this story, through the data-script harness). Nothing is written to production.
- **Stories 11.33, 11.34, 11.35, 11.37, 11.28 and 11.29**, the extraction prompt, schema and fingerprint, the replay gate, the dedup matcher (`match-event-to-existing.ts`, `match-scoring.ts`: read only), AD-30, AD-58, AD-63, the PRD, `design-artifacts/` and any document edit (the story records the outcome only).
- **Parts of rule M that Story 11.35 builds and shadows.**
- **A GitHub runner workflow** (`.github/workflows/...`, a new secret) for any mode (owner decision of Story 11.32, 2026-12-23, applied here).
- **Editing `measure-core-name-dedup.ts`** (its helpers are imported as exported).
- **Running the script on production** (the dev agent never does; Owner steps O1 to O5).
- **Prompt, schema, fingerprint, migration, GraphQL, web or locale changes**: none (no replay gate: AD-61).

## Definition of Done

- All eleven acceptance criteria satisfied, and each Section 7 measurement (D1 to D6, both samples, the decision) printed as counts only.
- `measure-month-dates.test.ts` passes on the local database, the row-count ratchet is green, failures compared with `mailbox-runner/test-baseline.json` show nothing new.
- Lint (including `lint:invariants`) and type checks pass for `apps/backend`; verified through `run-check.ts` / `run-act-with-checks.ts`.
- The review (acceptance, edge cases, blind pass, claims reproduced) is done and its open patches have gone to the owner with the answer recorded with its provenance.
- No file outside the two new files and the story's own bookkeeping changed; `origin/master` merged into the branch before the push.
- The owner's run (O1 to O5) is **not** part of the dev agent's Definition of Done; the story reaches `done` only when the owner decides, after recording the outcome.

## Completion Status

- Created 2026-12-24 (`ready-for-dev`); claimed `in-progress` through the early status pull request (CLAUDE.md section 6); built 2026-12-24 by `bmad-dev-story` and set to `review` with the code. The owner's instruction of 2026-12-25 (root session): set `done` once all the work is finished. Steps O1 to O5 were run that day; the story is `done`.
- Build tasks 1 to 7, the build deliverables, the review (findings and resolution above) and the steps O1 to O5 are done. Merged by pull requests #444 (script) and #451 (rows marked `month` counted apart).

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (bmad-create-story, 2026-12-24); claude-sonnet-5-5 (bmad-dev-story, 2026-12-24)

### Debug Log References

- Local database: a throwaway Postgres cluster on port 55432 (113 migrations applied), `DATABASE_URL` set for the command only; the native service was stopped.
- A test-runner quirk: with `tsx --test` the printed source line of a failed assertion can name the wrong test; the failing test was found by running it alone with `--test-name-pattern`.

### Implementation Plan

The script follows the Story 11.32 shape: pure functions over plain rows, thin readers over a `DbExecutor`, `runMonthDates(io)` with injected `readOnly`, `now`, `log`, `error`, and the real connection opened only under `require.main === module`. Helpers imported from `measure-core-name-dedup.ts` (not edited): `isAllowedOutputDirectory`, `seededRandom`, `pickPostUrl`, `NO_POST`, exit codes, `UsageError`, `RefusalError`.

**Owner command lines** (production steps run from the owner's machine, `backup_ro` URL as `DATABASE_URL` for that one command, from `apps/backend`, one go-ahead per step):

1. O1: `DATABASE_URL=<backup_ro url> npx tsx scripts/measure-month-dates.ts sample --seed <integer> --out <repo>\private\month-dates`
2. O2: label both labels files (`month-dates-events-labels.tsv`: `EVENT` / `NOT AN EVENT` / `UNSURE`; `month-dates-pairs-labels.tsv`: `SAME` / `DIFFERENT` / `UNSURE`), without opening `month-dates-sample-counts.tsv`; recompute the two sha256 values and record them here.
3. O3: `DATABASE_URL=<backup_ro url> npx tsx scripts/measure-month-dates.ts counts`
4. O4: `npx tsx scripts/measure-month-dates.ts decide --events-labels <file> --pairs-labels <file> --counts-file <file>` (local files only, outside the repository or under `private/`).

**Output shape.** `sample`: seed, sample sizes, three `sha256` lines. `counts`: live and active event totals and D1 to D6, counts only. `decide`: label counts, the decision output and the pair label report.

**Where the build departs from the story text (none changes an AC meaning):**
- Task 2.1 describes SQL prefilters and per-table chunked reads. The readers instead read all live events, all their schedules and all their post links with three joined queries (`activeOnly` plus `merged_into_event_id IS NULL`). Same counts, simpler; chunking (500) is used for the ledger and URL reads. The queries name their columns.
- `writeSampleFiles` has an optional fourth argument (the file writer, default `fs.writeFileSync`) so the test can force a failure on the third file.
- Other departures are readings of the measurement definitions, recorded in the review.

### Completion Notes List

- Verification run through `mailbox-runner/src/run-check.ts` from the repository root: `--kind lint` (includes `lint:invariants`): 8 of 8 tasks passed; `--kind build`: 8 of 8 passed; `--kind test` (unfiltered, local throwaway Postgres): the backend task passed, failures in `infrastructure` (CI-wiring tests that read workflow files), `web` (one test) and `@festgrid/ui` (dependency-name entries). This story changes no workflow, web or UI file (two new files under `apps/backend/scripts/`), so the failures are not caused by it; they were not compared against a clean `master` run and are not in the old `test-baseline.json` (recorded 2026-12-01), so the owner or the review should confirm they are pre-existing.
- `apps/backend/scripts/measure-month-dates.test.ts`: all passing; run alone through `run-tests-with-row-count-ratchet.ts` with `GEOAPIFY_API_KEY=test-geoapify-key`, exit 0 (no rows left).
- Covered: every count (D1 to D6) with fictional fixtures (2090 active, 2020 past), both samples and determinism, the three files and the directory rule, `wx` and cleanup, the parsers, every branch of the decision, the refusals (exit 2 before any connection), the RLS refusal, the database failure message (class and SQLSTATE only), privacy markers on stdout, the read-only proof (a write in the transaction fails), a source scan (no write, no writer import, no client import, no `.env.local`).
- No production connection was made, `.env.local` was not read, nothing outside the two new files and the story bookkeeping changed.
- The owner steps O1 to O5 are unticked and not the dev agent's. The review deliverable is open.

### File List

- `apps/backend/scripts/measure-month-dates.ts` (new)
- `apps/backend/scripts/measure-month-dates.test.ts` (new)
- `_bmad-output/implementation-artifacts/11-36-measure-month-range-rows-invented-first-of-month-days-and-roundup-name-quality-read-only.md` (this file: tasks, gate state, Status, Dev Agent Record)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status row)

### Change Log

- 2026-12-24: story created from `sprint-change-proposal-2026-12-23-month-only-event-dates.md` Section 7 (bmad-create-story).
- 2026-12-24: built (bmad-dev-story): `measure-month-dates.ts` with `counts`, `sample` and `decide`, and its test; Pre-Coding Approval Gate state recorded from the decisions file; status `review`.
- 2026-12-25: script reads `date_precision` (#451); steps O1 to O5 run and recorded; owner decision recorded; status `done`.
