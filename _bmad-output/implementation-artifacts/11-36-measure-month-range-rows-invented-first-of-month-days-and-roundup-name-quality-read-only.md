---
baseline_commit: 6f81e3117ccb703cd8a55d49e61d3609cac4ea14
---

# Story 11.36: Measure month-range rows, invented first-of-month days and roundup name quality read-only

## Story Details

- **Epic:** 11 (Extraction and honest dates)
- **Story ID:** 11.36 (sprint-status key `11-36-measure-month-range-rows-invented-first-of-month-days-and-roundup-name-quality-read-only`)
- **Status:** done
- **Process tier:** Small (a read-only script; no database write, no schema, no prompt). **Where:** local (slice L13; the production read is run by the owner, never by the pipeline session). **Depends on:** nothing (Story 11.33 part A is on `master` and supplies `isWholeMonthRange`; the script does not read the new column, see Meaning 9).
- **Created:** 2026-12-24 (bmad-create-story, `claude-sonnet-5-5`). Decisions file (tracked source): `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-36.md` (sections "For every story in this batch", "Shared references", "Story 11.36").
- **Source documents:** `epics.md` "Story 11.36"; `sprint-change-proposal-2026-12-23-month-only-event-dates.md` (backlog `CC-261223-j4n`) **Section 7 (the specification of this story)**, Section 4.1 (the name rule inputs, rule M terms, "Extraction" name rule), Section 1 (finding 2 and the owner decision), Section 9 (Q-a, Q-j, Q-l, A14, A15); `measure-core-name-dedup.ts` (Story 11.32, the pattern). Read only, never edited here: AD-30, AD-58, AD-63, the PRD, the dedup matcher (`match-event-to-existing.ts`, `match-scoring.ts`), the extraction prompt, schema and fingerprint.
- **Owner decisions that bind this story:** option A for month-only dates (one `schedules` row first to last day, `date_precision = 'month'`; month-only events are stored, daily and weekly routine events are not, monthly ones are; 2026-12-23). The owner's answer to the proposal's Q-l is **reading 1** (a day or a single month is a date), so the "day-precision only" fallback of AC 3 is **not taken** and the name-rule part stays. Scope is this story only (decisions file, 2026-12-24): Stories 11.33, 11.34, 11.35, 11.37, 11.28 and 11.29 are not touched; **no write to production, including relabelling the precedent rows** (`IDEA-261223-mmq` is a later, owner-run story). The story records the counts, the label result and the chosen name rule; it **does not reclassify any row** and edits no other document.
- **Delivery (owner, standing rules):** one pull request, merged by the owner, never by hand; merge `origin/master` before every push; the story is never set to `done` by an agent. The diff changes `apps/backend/scripts/` only (two new files), so the merge deploys nothing that runs in production (no Lambda imports the script).
- **Two parts, two owners of the work:** the **build** (Tasks 1 to 7, the dev agent, offline, local Postgres, fictional fixtures) and the **owner's run** (the section "Owner steps", the local root session with the owner's per-step go-ahead, on production). The dev agent never connects to production, never reads `.env.local`, and leaves the owner steps unticked.

## Story

**As the owner**, **I want** a read-only measurement of the whole-month rows already stored as ordinary days, of the first-of-month days the model invented for calendar items, and of the name quality of roundup- and curator-sourced events, with two samples I label myself before I open any count, **So that** Story 11.34 gets a name rule picked on labelled data (not a guess), Story 11.37 gets prior evidence on month-placeholder pairs, and the AD-63 note gets the share of month-only look-alikes among active events.

## Acceptance Criteria

AC 1 to 4 are the four criteria of `epics.md`. AC 5 to 11 fix meanings the epic leaves open, from Section 7 of the proposal and the rules of this repository (marked *derived*); "Meanings fixed at story creation" in Dev Notes gives the reason for each, for the owner to confirm at the Pre-Coding Approval Gate.

**The script and the measurements (AC 1)**

1. **One read-only script, D1 to D6 as counts only.** `apps/backend/scripts/measure-month-dates.ts` (new) runs its queries in `runInReadOnlyTransaction` (`apps/backend/src/lib/events/dedup-review-export.ts`; `REPEATABLE READ, READ ONLY`, `search_path` with `extensions`), calls `assertRoleBypassesRls` first (a role that cannot bypass row level security reads every table as empty; the script refuses it with a fixed message and exit code 2, never an empty count), selects **active** events with `buildActiveEventCondition(nowIso, events)` (`packages/graphql-select/active-sql.ts`) at the run instant wherever a measurement says "active", selects **not deleted** events with `activeOnly(events)` and `merged_into_event_id IS NULL` (never a hand-written `isNull(events.deletedAt)`: the backend `lint:invariants` pass fails on it), and compares names **only** through `normalizeEventNameForMatch` and places **only** through `hasVenueMatch` and `venueTextsSamePlace` (all from `@festgrid/domain/events`). A whole-month range is recognised with `isWholeMonthRange` (same package), never a second copy of the month arithmetic. The `counts` mode prints, as counts only (no id, name, URL or text):
   - **D1 (whole-month rows stored as `day`, the precedent class).** Schedules of not-deleted events whose `event_start_date` is the first day of a month and whose `event_end_date` is the last day of **the same month** (`isWholeMonthRange`), counted as rows and as distinct events, split by: **active or past** (the event's state at the run instant), **source kind** (`roundup`, `curator`, `other`; Meaning 3), **stage** (the six values of `SCHEDULE_STAGES`), and **with or without a start time**. Also the **multi-month** rows (start on the first day of a month, end on the last day of a **later** month) with the same four splits.
   - **D2 (invented first days).** Schedules of roundup- or curator-sourced, not-deleted events with `event_start_time IS NULL` and (`event_end_date IS NULL` or `event_end_date = event_start_date`), counted **by day of the month** (1 to 31), on two bases (all not deleted, and active). **Excess on day 1** = the count on day 1 minus the mean count of days 2 to 28; printed with the mean to one decimal and the note "a lower bound: a model may also invent other days".
   - **D3 (name quality of roundup- and curator-sourced events).** On two bases (active, and all not deleted), per source kind: the number of events by **token count** of the normalised core name, else the normalised raw name (`0`, `1`, `2`, `3 or more`; tokens = the whitespace split of the `normalizeEventNameForMatch` result, empty tokens dropped) crossed with **own location text present** (any schedule of the event has a non-blank `location`) and **geocoded** (any schedule has both `latitude` and `longitude`). And, for each candidate rule, the number of events it would **drop**: **R1** at least 2 tokens; **R2** at least 2 tokens or own location (the proposal's default); **R3** at least 3 tokens or own location; **R4** at least 2 tokens **and** own location (an event that fails the rule is dropped).
   - **D4 (would-be M1 pairs)** and **D5 (would-be M2 pairs)**, from the proxies of Meaning 4 (the D1 rows, and the D2 day-1 rows read as their month): D4 = a **later-created**, not-deleted, not-merged event from a **different post** with a `day` schedule inside the proxy's month and a **strong name** (Meaning 5); D5 = the same with the dated event created **before** the proxy. Printed: the pair counts by case and by **place anchor** (`hasVenueMatch` or `venueTextsSamePlace` on any schedule pair: yes or no) and by name relation (`EQUAL` or `CONTAINMENT`); and how many pairs already have an `event_match_candidates` row (counted **by status**, either direction) or an `event_merges` row (merge not undone, or only an undone one) between the two events.
   - **D6 (share).** `(distinct active events with at least one D1 whole-month row + the D2 day-1 excess on the active base) / active events`, as a percentage to one decimal, with the line "AD-63 note threshold: 1%: above | not above". An event counted by both terms makes the share slightly high; the two terms are printed beside it (Meaning 6).
   - **Output is counts only** (AC 8): no id, name, URL, core text or account identifier on stdout, in the log or in an error.

**The sample and the blind labelling (AC 2)**

2. **A sample step that writes private files; the owner labels before any count is opened.** A second mode, `sample --seed <integer> --out <directory>`, draws the two samples of AC 9 and writes **three files** into `<directory>`, which must be outside the repository or inside a folder named `private/` (gitignored: `.gitignore` line `private/`); any other directory inside the repository is refused with exit code 2 and nothing is written (the rule of `isAllowedOutputDirectory`, Story 11.32, **imported**, not copied):
   - **events labels file** `month-dates-events-labels.tsv`: one row per sampled event with exactly `index`, `post_url`, `event_name`, `label` (empty). **No token count, source kind, location flag, stratum, id or date.** The owner fills `label` with `EVENT` (a visitor could attend it), `NOT AN EVENT` (a performer, a theme, a slogan) or `UNSURE`.
   - **pairs labels file** `month-dates-pairs-labels.tsv`: one row per sampled pair with exactly `index`, `a_post_url`, `a_event_name`, `b_post_url`, `b_event_name`, `label` (empty), `a` being the month-only look-alike and `b` the dated event; **no case, name relation, anchor, suggestion or merge information**. Labels: `SAME`, `DIFFERENT`, `UNSURE`.
   - **counts file** `month-dates-sample-counts.tsv`: first line `# seed=<n> events=<k> pairs=<m> generated=<ISO instant>`; then a block `# events` with its header and one row per sampled event (`index`, `event_id`, `source_kind`, `tokens`, `own_location`, `geocoded`, `stratum`), and a block `# pairs` with its header and one row per sampled pair (`index`, `a_event_id`, `b_event_id`, `case` (`D4` or `D5`), `name_relation`, `place_anchor`, `suggestion`, `merge`).
   - All three files are created with the `wx` flag (never overwritten: an existing file refuses the run; a failure on a later file removes the earlier ones of this run), and the script prints the **sha256 of each file**, the seed and the sample sizes. The step never prints a URL, name or id. The post URL of an event is its primary post's `post_url` (`events.post_id`), else its oldest linked post by `published_at`, else `(no post)` (`pickPostUrl`, Story 11.32, imported).
   - **The order of the owner's run is fixed by the proposal ("before any count is opened")**: sample, label, record the two labels hashes in this story, **then** `counts` and `decide` (Owner steps).

**The name rule and the record (AC 3)**

3. **The decision rule of Section 7 is applied as written, by code.** A third mode, `decide --events-labels <file> --pairs-labels <file> --counts-file <file>` (all three local, under the same directory rule), reads the owner's filled labels files and the counts file, joins on `index` (strict parsers: a blank, unknown or repeated label, a missing or repeated index, a header that does not match and a counts file whose first line disagrees with its rows are refused naming the index only, never a URL), and prints counts only:
   - the event label counts (`EVENT`, `NOT AN EVENT`, `UNSURE`) and `n` (labels without `UNSURE`), by stratum and by source kind;
   - for each of R1 to R4: the labelled `NOT AN EVENT` items it drops, the labelled `EVENT` items it drops, whether the `EVENT` drops are **at most 1 in 10** of the labelled `EVENT` items (integer test: `eventDropped × 10 ≤ eventLabelled`);
   - **the name rule**: among the rules that meet the limit, the one that drops the most `NOT AN EVENT` items; a tie goes to the simpler rule in the order **R2, then R1, then R4, then R3**; **fewer than 10 labelled items (`n < 10`): R2**; when no rule meets the limit the output reads `NO RULE MEETS THE LIMIT`, names R2 as the proposal's default **not chosen by the data**, and leaves the decision to the owner (Meaning 8);
   - the pair label counts (`SAME`, `DIFFERENT`, `UNSURE`) **by case (D4, D5) and by place anchor**, printed as prior evidence for Story 11.37 and never as a pass bar.
   - The **story file** then records (by the owner, Owner steps) the chosen rule, the counts, the D6 share and each labels file's sha256; it does not reclassify a row and names no document change. Story 11.34 reads the rule; AD-63's note reads the D6 share.
   - Under the owner's answer "day-precision only" (proposal Q-l; **not taken**, 2026-12-23) the script would keep D1 and D2 only. The script therefore keeps D1 and D2 as their own functions that do not depend on the name-rule code, so the fallback stays a deletion, not a rewrite.

**Who runs it, and the tests (AC 4)**

4. **The owner runs it through the approved read-only route with a go-ahead per step; the tests are offline.** The script reads `DATABASE_URL` from the environment only (no default, no fallback, no `.env.local` read) and refuses an unset one with exit code 2. **Run route (the Story 11.32 owner decision of 2026-12-23, applied here because `sample` writes post URLs and event names to files):** every production step runs **from the owner's machine** with the `backup_ro` login (BYPASSRLS, read only) set as `DATABASE_URL` for that one command; no GitHub runner workflow is added (a runner artifact or log of a public repository is world-readable). The pipeline session never connects to production. **Local-Postgres tests with fictional fixtures cover every count** (Testing Requirements). **No file under `apps/` other than the script and its test changes**; nothing under `packages/`; `match-event-to-existing.ts` and `match-scoring.ts` are not touched.

**Privacy and safety (derived)**

5. **Counts only on stdout; no secret in any output.** stdout, stderr and thrown messages never contain an event name, core name, URL, id, account identifier, database URL or driver error text (a database error prints its class and SQLSTATE only, `describeUnexpectedFailure`). The only strings printed from the database are members of closed lists (`SCHEDULE_STAGES`, the three source kinds, the status values of `event_match_candidates`). A test feeds fixtures whose names, cores and URLs carry a marker string and asserts the marker appears in no printed line of any mode and in the files only where AC 2 allows it.
6. **Exit codes and refusal.** Exit 0 on a completed run, 1 on a failure, 2 on a refusal (no `DATABASE_URL`, a role that cannot bypass RLS, an `--out` or file directory inside the repository outside `private/`, an unknown mode or argument, a missing or invalid `--seed` (an integer from 0 to 4294967295), an existing sample file). Arguments are validated **before** any database connection is opened; the module imports no connection at load (the real one is wired only under `require.main === module`).
7. **Offline build, deterministic samples.** Every function that reads the clock takes `now` as a parameter (testing rule "Time in Tests"). Both samples are a pure function of the sorted candidates and the integer seed (`seededRandom`, Story 11.32, imported): the same data and seed give the same samples, and the story records the seed.
8. **No write, and no change outside the script.** The script holds no `INSERT`, `UPDATE`, `DELETE` or DDL (a source-scan test asserts it and asserts it imports no writer and no top-level database client), the transaction is read only (a test proves a write inside it fails), and the diff changes no file under `apps/` other than `apps/backend/scripts/measure-month-dates.ts` and `apps/backend/scripts/measure-month-dates.test.ts`.

**Samples (derived)**

9. **Sample sizes and balance.** *Events:* drawn from the **active** roundup- or curator-sourced events, ordered by event id before the draw. Fewer than 30: **all**. 30 or more: **30**, up to 10 from each token stratum (`0-1`, `2`, `3+`; the stratum of an event is the bucket of its name-rule token count), a stratum with fewer than 10 giving its places to the others in the order `0-1`, `2`, `3+`. *Pairs:* the D4 and D5 pairs together, ordered by (a id, b id); fewer than 20: **all**; 20 or more: **20**, up to 10 D4 and up to 10 D5, one case giving its places to the other. Both samples are then shuffled by the generator before the `index` is assigned, so the order carries no stratum or case information. A pair (a, b) appears once even when `a` is both a D1 and a D2 proxy.
10. **Fewer than 10 labelled items.** `decide` reads `n` after `UNSURE` is removed; with `n < 10` the rule is R2 and the output says why (AC 3). An empty labels file (header only, zero sampled) is valid and gives `n = 0`.
11. **Private files stay private.** The three files are the only place a name or URL may be written; the story file, the test, comments and logs hold none (fixtures are fictional, `CLAUDE.md` section 5).

## Tasks / Subtasks

- [x] **Task 1: The pure counting core (AC 1, 5, 7)**
  - [x] 1.1 In `apps/backend/scripts/measure-month-dates.ts`, define plain row types (`MonthEventRow`: id, name, core, created at, source kind, active flag, primary post id and url, post ids, schedules with start, end, start time, stage, location, latitude, longitude) and the pure functions over arrays of them: `sourceKindOf(groupingReason, detailLevel)` (Meaning 3), `nameKey(row)` (`normalizeEventNameForMatch` of core else raw), `tokenBucket(key)`, `passesNameRule(rule, tokens, ownLocation)` for R1 to R4, `countWholeMonthRows(rows)` (D1, with `isWholeMonthRange` and the multi-month test), `countFirstDayExcess(rows)` (D2), `countNameQuality(rows)` (D3), `countShare(...)` (D6).
  - [x] 1.2 `findMonthProxies(rows)` (Meaning 4), `isStrongName(keyA, keyB)` (Meaning 5), `buildMonthPairs(proxies, datedEvents)` (D4 and D5, the case by `created_at` with the id as the tie-break, `place_anchor` through `hasVenueMatch` / `venueTextsSamePlace`), `countPairs(pairs, ledger)`.
  - [x] 1.3 `formatMeasurement(...)` returns the printed lines (counts only); no function returns or logs a name, id or URL except the file writers of Task 3.
- [x] **Task 2: The readers (AC 1, 4, 8)**
  - [x] 2.1 Reader functions taking a `DbExecutor` (type from `apps/backend/src/lib/events/set-event-primary-post.ts`), all written with the Drizzle table objects: the active event ids (`buildActiveEventCondition`); the not-deleted, not-merged events with their primary post's `grouping_reason`, `detail_level`, `core_event_name`, `created_at` (a left join to `posts`); the schedules of the roundup-/curator-sourced events and the whole-month and multi-month candidate rows (SQL prefilter: start on day 1, end not null and the day after it day 1, end after start; the classification itself stays in `isWholeMonthRange`); the dated candidate events inside the proxies' months (one date-range read, then the pure month test); `event_posts` (shared-post test); the existing `event_match_candidates` and `event_merges` rows between the pair events (D4 and D5 ledger; sample step also reads the primary and oldest linked post URLs). One query per table over the ids, in chunks of 500 (`inArray`). The query lists name the columns they need; **none selects `schedules.date_precision`** (Meaning 9).
- [x] **Task 3: The sample step and the files (AC 2, 6, 7, 9, 11)**
  - [x] 3.1 `drawEventSample(candidates, seed)` and `drawPairSample(pairs, seed)` (the balance of AC 9, `seededRandom`, the final shuffle, the index).
  - [x] 3.2 `writeSampleFiles(dir, files, repoRoot)`: the directory rule (`isAllowedOutputDirectory`), `wx` writes for the three files, cleanup of the earlier ones when a later write fails, every cell with tabs, CR and LF replaced by a space, the sha256 of each file returned.
- [x] **Task 4: The decision (AC 3, 10)**
  - [x] 4.1 `parseEventLabels`, `parsePairLabels`, `parseCountsFile` (strict, a leading byte order mark stripped, the label spelling `NOT AN EVENT` accepted in any case and with single spaces, underscores or hyphens).
  - [x] 4.2 `decideNameRule(labelled)` implementing AC 3 with integer tests, the tie order R2, R1, R4, R3, the `n < 10` default and the `NO RULE MEETS THE LIMIT` branch; `formatDecision(...)` (counts only); `reportPairLabels(...)`.
- [x] **Task 5: The entry point (AC 4, 5, 6)**
  - [x] 5.1 `parseArgs` (`counts`, `sample --seed --out`, `decide --events-labels --pairs-labels --counts-file`; unknown input exits 2) before any connection, `DATABASE_URL` from the environment only, `runMonthDates(io)` with injected `readOnly`, `now`, `log`, `error`, the real connection (`openProductionConnection`, the same wiring as `measure-core-name-dedup.ts`, which does not export it) only under `require.main === module`, `process.exit` at the end. Imports from `./measure-core-name-dedup.js`: `isAllowedOutputDirectory`, `seededRandom`, `pickPostUrl`, `EXIT_OK`, `EXIT_FAILED`, `EXIT_REFUSED`, `UsageError`, `RefusalError` (that file is **not edited**).
- [x] **Task 6: Tests (AC 1 to 11)** in `apps/backend/scripts/measure-month-dates.test.ts`, as the Testing Requirements list. Run through the repository's check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm; rebuild the `packages/domain` and `packages/database` dist first.
- [x] **Task 7: Dev notes and records.** Record in the Dev Agent Record the exact command lines the owner runs (all three modes), the output shape, and any meaning the code had to fix beyond this story's list. Do **not** edit AD-30, AD-58, AD-63, the PRD, `epics.md`, the proposal or any other file.

### Review Findings

Code review round 1 (2026-12-25): Blind Hunter, Edge Case Hunter and Acceptance Auditor all ran; no layer failed. Rules read: this session and all three layers read `backend-database.md`, `security.md` and `testing.md`. No write path to production was found; privacy and scope held. 5 decision-needed and 9 patch, all resolved; 1 more recorded as dismissed; 6 further findings dismissed in triage.

- [x] [Review][Decision] Negative D2 day-1 excess lowers the D6 numerator, so the 1% AD-63 verdict can read "not above" — `countShare` adds `d2ActiveExcess` as is (Meaning 6 calls it a "lower bound"). Options: clamp at 0 / keep literal and print the term / other. [measure-month-dates.ts:296]
- [x] [Review][Decision] Blind labelling is discipline only: `decide` takes labels and counts file without checking the printed sha256 or that both come from one sample run. Options: require the hashes as `decide` arguments / embed seed and row count in each file and compare / leave as documented discipline. [measure-month-dates.ts:878]
- [x] [Review][Decision] Name-rule drops are counted unweighted over a sample stratified by token count (10 per stratum), so R1-R4 may look better or worse than on the real population; the counts file carries no stratum population. Options: add stratum populations and report weighted and per-stratum drops / print per-stratum drops only / accept. [measure-month-dates.ts:821]
- [x] [Review][Decision] A multi-month whole-month-shaped row counts as a dated day in D4/D5 (`datedMonthsOf` skips only single-month ranges); the Dev Agent Record calls it the literal reading of Meaning 4. Options: skip any `classifyMonthRange` hit / keep. [measure-month-dates.ts:344]
- [x] [Review][Decision] D2 counts every roundup or curator day-1 row with no time and no end whatever its stage; a registration-deadline row on the 1st may be real, yet it enters the day-1 excess and the 1% share. Options: filter by stage (name which stages) / keep and print the stage split. [measure-month-dates.ts:155]
- [x] [Review][Patch] The same event pair is emitted twice, as (a,b) and (b,a), when both are month proxies with a dated day in the other's month; D4/D5 counts and the 20-pair sample double count it. Key the pair set by the unordered pair [measure-month-dates.ts:391]
- [x] [Review][Patch] `sample` prints the candidate and pair counts before the owner labels, beyond the AC 2 list (seed, sizes, hashes); remove them from the `sample` output and pin it with a test [measure-month-dates.ts:runSample]
- [x] [Review][Patch] TSV cells that start with `=`, `+`, `-` or `@` run as formulas when the owner opens the label file in a spreadsheet; prefix with `'` and strip U+2028 and U+0085 [measure-month-dates.ts:614]
- [x] [Review][Patch] `process.exit(code)` right after `console.log` can truncate piped stdout on Windows (the sha256 lines the owner must record); set `process.exitCode` instead [measure-month-dates.ts:1164]
- [x] [Review][Patch] The production connection has no `statement_timeout`, `idle_in_transaction_session_timeout` or `search_path`, and `--out` is validated only after the long read; check the output directory first and set the timeouts [measure-month-dates.ts:1138]
- [x] [Review][Patch] `runDecide` lets a missing or unreadable labels or counts file fall to the generic handler (exit 1) instead of a refusal (exit 2) [measure-month-dates.ts:878]
- [x] [Review][Patch] The integration `sample` test asserts the fixture rows appear in the sampled files, but the sample draws from every local active roundup or curator event, so it fails on a populated local database; isolate the sample call to the fixtures [measure-month-dates.test.ts:899]
- [x] [Review][Patch] The "write inside the read-only transaction" test accepts any rejection; assert SQLSTATE 25006 or the read-only message [measure-month-dates.test.ts:935]
- [x] [Review][Patch] `decideNameRule` labels the R2 default as `most-dropped` when no rule drops anything (n >= 10 but zero NOT AN EVENT); report a `no-evidence` reason [measure-month-dates.ts:821]
- [x] [Review][Dismiss] Reads load every live event, schedule and post link without chunking (Task 2.1 asked for prefilters and chunks): the Dev Agent Record already documents the departure and no count changes; not deferred.

Round 1 resolution (2026-12-25): the owner answered the decisions in the review session (AskUserQuestion; the decisions file for this story did not cover them): (1) clamp the D6 day-1 excess at 0; (2) `decide` prints the sha256 of the three files it reads, no file format change for it; (3) per-stratum drops plus a population-weighted view, the rule is still chosen by the unweighted rule of section 7 (the counts file first line gains an optional `strata=a,b,c`); (4) multi-month rows stay counted as dated, the literal reading of Meaning 4; (5) D2 and D6 unchanged, plus a day-1 split by stage. Patch handling: "Apply every patch" (owner, same session). Patches applied in `measure-month-dates.ts` and its test; the test file passes 32 of 32 through `run-check.ts`, and `tsc --noEmit` of the backend reports no error. The full suite is verified by CI on the pull request (decisions file, owner 2026-12-25).

### Owner steps (not for the dev agent; the local root session with the owner's per-step go-ahead; production, read only)

The order is the proposal's: **no count is opened before the labels exist.**

- [x] **O1. Sample run** (`sample --seed <n> --out <repo>\private\month-dates`, from the owner's machine with the `backup_ro` login as `DATABASE_URL` for that one command), after the owner's go-ahead. Record the seed, the two sample sizes and **the sha256 of the two labels files and of the counts file** printed by the run (counts only; no URL, name or id in this file).
- [x] **O2. Blind labelling.** The owner fills the `label` column of **both labels files without opening the counts file** and without running `counts`. Recompute the two labels hashes after labelling and record them in this story **before** O3.
- [x] **O3. Counts run** (`counts`, same login and route, after a second go-ahead): record D1 to D6 (counts only) in this story.
- [x] **O4. Decide** (`decide --events-labels ... --pairs-labels ... --counts-file ...`, local files only): record the chosen name rule (or `NO RULE MEETS THE LIMIT` and the owner's decision), the label counts and the pair label report in this story.
- [x] **O5. Hand-off.** Tell Story 11.34's creator the rule (its `monthNameDropped` default R2 is replaced by it); give the D6 share to the AD-63 note; give D1's size to `IDEA-261223-mmq` (the labelled check of the precedent rows) and the pair label report to Story 11.37 as prior evidence only. No document is edited by this story.

## Production run record

Counts, hashes and ids only. Read only, run from the owner's machine with the `backup_ro` login, one go-ahead per step (run by the local root session on the owner's word).

- **O1, sample (2026-12-25, commit `3de58798`, go-ahead given in the root session):** seed `20261225`; sampled events 30, sampled pairs 20; exit 0; about 15 seconds.
  - `month-dates-events-labels.tsv` sha256 `5f0a06f62a30ce841102aac01c1f0e8413c8241938fa63ef03f985d2ff316f45`
  - `month-dates-pairs-labels.tsv` sha256 `74e6517d2d861f9b588ba3cb0b25d13af3a572418307bc275f0a4ab26e081ff7`
  - `month-dates-sample-counts.tsv` sha256 `9b29dfc50624c75cd41608af93a4a16f03f8b8e8c91e08d588b0b4196ea81b7a` (not opened before labelling)
- **O2, labelling (2026-12-25, before `counts` was run; the counts file was not opened).** Deviation from the blind owner labelling of AC 2, on the owner's instruction in the root session ("label first, send me only those you are unsure of"):
  - events 1 to 18: labelled by the owner; events 19 to 30: labelled by the root Claude session from the post captions and slides;
  - pairs 3 and 11: labelled by the owner (the two the session was unsure of); the other 18: labelled by the session from the post captions and shown to the owner in chat. One post of pair 7 was deleted, so that pair was judged from the event names.
  - Result: events 29 EVENT, 0 NOT AN EVENT, 1 UNSURE; pairs 19 SAME, 1 DIFFERENT.
  - sha256 after labelling: events `52145c14377eba9a96ee8e8bab04ff6c1bb32659f83ea7c5dcb6fc32e68a33c4`, pairs `3e268a2fd662eb9f18b51083ef522841335e7859e49eeff6b67b50a828761ab8`.
- **O3, counts (2026-12-25, commit `b1e46958`, autopilot go-ahead of the owner):** exit 0, read only. A first run from the commit before the precision fix was made by mistake and its figures were discarded (read only, nothing changed). Counts:
  - live events 7910, active events 1421.
  - D1, whole-month rows stored as `day`, single month: rows 145, events 136 (active rows 65, events 60; past rows 80, events 76); by source roundup 5 / curator 32 / other 108 rows; by stage event 137, registration 8; with a start time 5, without 140. Multi month: rows 26, events 26 (active 21, past 5; roundup 2, curator 10, other 14; all stage event, no start time).
  - D1, rows already marked `month`: rows 106, events 106, all active.
  - D2, all not deleted: day 1 has 132 rows, mean of days 2 to 28 is 70.7, excess 61.3 (by stage: event 127, announcement 4, preparation 1). Active base: day 1 has 65 rows, mean 25.6, excess 39.4 (event 60, announcement 4, preparation 1).
  - D3, active base: roundup 221 events, curator 721; events dropped by R1 / R2 / R3 / R4: roundup 13 / 11 / 42 / 192, curator 28 / 12 / 50 / 358. All not deleted: roundup 494, curator 2697; dropped: roundup 35 / 19 / 69 / 285, curator 129 / 53 / 174 / 1141.
  - D4 and D5: 374 month proxies; strong-name pairs 52 (D4 34, D5 18); place anchor D4 yes 11 / no 23, D5 yes 3 / no 15; name relation D4 EQUAL 21 / CONTAINMENT 13, D5 EQUAL 10 / CONTAINMENT 8; existing suggestion none 50, pending 2; existing merge none 52.
  - **D6:** month-only look-alikes **7.0%** (60 active events with a whole-month `day` row + excess 39.4, over 1421); with the events already marked `month` added **14.5%** (166 + 39.4). AD-63 note threshold 1%: above on both.
- **O4, decide (2026-12-25, local files only):** input sha256 equal to the recorded ones (events `52145c14377eba9a96ee8e8bab04ff6c1bb32659f83ea7c5dcb6fc32e68a33c4`, pairs `3e268a2fd662eb9f18b51083ef522841335e7859e49eeff6b67b50a828761ab8`, counts `9b29dfc50624c75cd41608af93a4a16f03f8b8e8c91e08d588b0b4196ea81b7a`).
  - Event labels: EVENT 29, NOT AN EVENT 0, UNSURE 1 (n = 29). By stratum 0-1: 10 / 0 / 0; 2: 9 / 0 / 1; 3+: 10 / 0 / 0. By source: roundup 8 / 0 / 0, curator 21 / 0 / 1.
  - EVENT items dropped in the sample: R1 10, R2 4, R3 8, R4 20; NOT AN EVENT dropped: 0 for every rule. Population-weighted (frame 942, indicative): R1 4.4%, R2 1.7%, R3 7.4%, R4 59.8% of EVENT items lost.
  - Script result: `NO RULE MEETS THE LIMIT` (R2 named as the default, not chosen).
  - **Owner decision (2026-12-25, root session): no name filter.** Every item is kept whatever its name. The owner saw the four sampled events R2 would drop, and that the choice changes the plan of Story 11.34.
  - Pair labels, prior evidence for Story 11.37 only: D4 anchor yes SAME 4, no SAME 6; D5 anchor yes SAME 1, no SAME 8 and DIFFERENT 1; all SAME 19, DIFFERENT 1. Labelled as described in O2.
- **O5, hand-off (recorded here; no other document edited):**
  - **Story 11.34:** apply **no name rule** to month-only items of roundup and curator posts. This replaces the planned default R2 (`monthNameDropped`), which the proposal (Section 4.1 and Section 7) and `epics.md` still describe; its creator follows this record.
  - **AD-63 note:** D6 is 7.0% (look-alikes only) and 14.5% (with marked `month` events).
  - **`IDEA-261223-mmq`:** 145 single-month rows stored as `day` (136 events), plus 26 multi-month rows.
  - **Story 11.37:** the pair labels above, as prior evidence only.

## Dev Notes

### Architecture and technical constraints

- **A local, owner-run, read-only operator script, not application code.** It lives in `apps/backend/scripts/` beside `measure-core-name-dedup.ts` (Story 11.32, the pattern; see its header), `count-display-flag-drift.ts` and `measure-city-check.ts`: pure counting, sampling and formatting functions over plain rows, a thin reader over a `DbExecutor`, a `run...(io)` with injected dependencies, the real connection opened only under `require.main === module`. No Lambda imports it. It belongs in neither `packages/domain` (it is not reusable production logic; the rules it needs already exist there and are **called**, not copied) nor the web. The persistent facts about reusable logic are therefore answered: **nothing here belongs in `packages/ui` or `packages/domain`**. The strong-name helper of Meaning 5 is a measurement helper; Story 11.35 writes its own `decideMonthPlaceholderMatch` in `packages/domain` and must not import from this script.
- **Reuse, never re-implement** (`project-rules/backend-database.md`): `normalizeEventNameForMatch`, `hasVenueMatch`, `venueTextsSamePlace` (a venue text is compared only through these), `isWholeMonthRange` (Story 11.33), `buildActiveEventCondition` and `activeOnly` (`@festgrid/graphql-select`; "never write an `AT TIME ZONE` or a cutoff date in a script"), `runInReadOnlyTransaction` and `assertRoleBypassesRls`, `DedupReviewRoleError`, `describeUnexpectedFailure`, `SCHEDULE_STAGES` (`@festgrid/shared-types`), and from the 11.32 script `isAllowedOutputDirectory`, `seededRandom`, `pickPostUrl`, the exit codes and the error classes.
- **Soft delete (AD-8).** The active set uses `buildActiveEventCondition`; every other live set uses `activeOnly(events)` plus `merged_into_event_id IS NULL` (a merge also sets `deleted_at`). Section 7's definition: "Not deleted = `events.deleted_at IS NULL AND merged_into_event_id IS NULL`".
- **Jsonb trap.** The script reads no `events.links`, so the BUG-063 double encoding does not apply; nothing here needs `#>> '{}'`.
- **`similarity()` / pg_trgm is not used.** Names are compared only as normalised token sequences (Meaning 5); `runInReadOnlyTransaction` still sets the search path.
- **Privacy (public repository, public Actions logs).** Counts only on stdout; names and URLs only in the private files; no real data in the story file, the test, a comment or a log. Fixtures are fictional (`Fixture Roundup Night 2090`, `https://example.test/p/...`); active fixtures are dated in 2090 and past ones in 2020, so they stay active or past at any real "now" (the precedent of `count-display-flag-drift.test.ts`).
- **Role and connection.** The `backup_ro` login (BYPASSRLS, read only; `docs/infrastructure/3-database.md`), run from the owner's machine for one command at a time, as in Story 11.32. `readonly_2` returns 0 rows on every table since migration 0084, which is why the RLS refusal exists. The local link to production is slow (about 15 KB/s measured for `pg_dump`): the queries are bounded reads (some thousand events), but the owner should expect minutes.
- **State management and loaders:** none (no UI). **No analytics events** (AD-5 not triggered), **no locale keys** (AD-6 not triggered, no user-facing text). **No cloud or external service** is set up, so `SETUP_WALKTHROUGH.md` is not touched. **No schema change**, so no Drizzle-kit migration (AD-3 is not triggered).

### Meanings fixed at story creation (the owner confirms or corrects them at the Pre-Coding Approval Gate)

Each one is a place where Section 7 is short of a fully testable definition. None changes a decision of the owner; each is the plainest reading.

1. **Active bases.** Section 7 says "active" for the active-event bases and "all not deleted" for D3's second base; D1 and D2 take "not deleted" as the population and **split or print the active subset** (D1: active or past; D2: two bases). "Past" means not active at the run instant.
2. **The events sample is drawn from active events.** Section 7 does not say which population; the labelling should use posts a visitor can still see, and the name rule is for new items, which are active when stored.
3. **Source kinds.** `roundup` = the event's primary post (`events.post_id`) has `grouping_reason = 'roundup'`; `curator` = `detail_level = 'stub'` and not roundup (the proposal's definition; ingestion itself decides "curator-sourced" by whether the post is organizer-authored, `resolveStubSource`, but that needs the account tables, which this script never reads, so the stored `detail_level` stands in for it); `other` = the rest. An event with no primary post is `curator` only when it is a stub.
4. **Proxies of a month-only event** (the proposal: "the D1 rows, and the D2 day-1 rows read as their month"): a proxy is an event with a D1 whole-month row (that row's month), or a D2 day-1 row of a roundup- or curator-sourced event (that date's month); an event may have several proxy months, and a pair is one (proxy event, dated event) per month. The dated side's qualifying schedule is a schedule whose start date lies inside the month, that is **not** itself a whole-month row and **not** a D2 day-1 row of a roundup- or curator-sourced event (so two roundup items do not pair here; that is the M3 case, outside D4 and D5).
5. **Strong name** (proposal Section 4.1, rule M terms), measured here without the database: the name key of each side is `normalizeEventNameForMatch(trim(core_event_name) else event_name)`; **strong** when the keys are equal with at least 2 tokens (`EQUAL`), or one key contains the other as a whole-token sequence (`CONTAINMENT`: the shorter's tokens appear contiguous in the longer) with the shorter at least 2 tokens. The "similar name" arm of rule M (trigram similarity at least 0.5 with a place anchor) is **not** measured: D4 and D5 say "a strong name". The place anchor is printed beside so the owner sees how many strong-name pairs would pass under the `place` switch value of Story 11.35.
6. **D6 units.** D1 counts schedule rows, D6 counts events: the first term is the number of **distinct active events** with at least one single-month whole-month row (multi-month rows are not month-only proxies); the second term is the D2 day-1 excess on the active base (rows, a lower bound); an event with both terms is counted twice. The two terms and the share are printed so the owner can read the error. The "1%" line is the AD-63 note's, quoted by the proposal.
7. **The labelled samples are unweighted.** The events sample is stratified by token count with equal allocation, and the decision rule of Section 7 counts labelled items as drawn (no weighting by stratum size), exactly as written. `decide` prints the label counts by stratum and source kind so the owner can see how much a small stratum drives the result.
8. **No rule meets the limit.** Section 7 does not cover the case where every rule drops more than 1 in 10 of the labelled `EVENT` items. The script prints `NO RULE MEETS THE LIMIT`, the four rows of the table, and names R2 as the proposal's default **without choosing it**; the owner decides (Story 11.34's default R2 stands until then). It never picks a rule that breaks the limit.
9. **The `date_precision` column is not read.** Story 11.36 runs **before** Story 11.34 writes any `month` row, so every stored row is `day`, and the queries name their columns so they work whether the production deploy of Story 11.33 part A has happened or not. If the script is re-run after Story 11.34's release, `month` rows would be counted in D1 as "stored as `day`"; the header comment says so and the story names it as a limit. (Reading the column is a later change.) **Replaced 2026-12-25 (owner, root session):** Story 11.33 part A was followed by a write of `month` rows to production on 2026-12-24 (a calendar roundup), so the assumption above no longer holds. The script now reads the column: D1 counts only whole-month rows stored as `day` and prints the `month` rows apart, and D6 is printed twice (look-alikes only, and with the events already marked `month`), each with its own 1% verdict. D2 to D5 and the name rule are unchanged.
10. **"Own location text" of a stored event** = any schedule with a non-blank `location`. The stored text of a roundup or curator event is not an inherited account default: inheritance applies only when the publisher is a confirmed organizer or venue (`shouldInheritAccountDefaultLocation`, `resolve-account-and-locations.ts`), which a roundup or curator post's publisher is not in the usual case. A roundup post published by a confirmed organizer account could still carry an inherited text; the labelled sample is the check on that.
11. **The counts file is one file with two blocks** (the epic says "a counts file"); the labels files are two (events, pairs).
12. **Run order.** The epic lists D1 to D6 first and the sample second; the proposal says labels come "before any count is opened". The Owner steps follow the proposal: sample, label, then counts. (Story 11.32 ran counts first because its counts did not describe the labelled items.)

### Current state of the files this story changes (read at story creation, against `origin/master` `6f81e311`)

No existing file is modified. Two new files: `apps/backend/scripts/measure-month-dates.ts` and `apps/backend/scripts/measure-month-dates.test.ts`. Read-only references:

- `apps/backend/scripts/measure-core-name-dedup.ts` (Story 11.32, done): the shape to follow and the source of the imported helpers (`isAllowedOutputDirectory`, `seededRandom`, `pickPostUrl`, `UsageError`, `RefusalError`, the exit codes). It exports its pure functions; `openProductionConnection` is local to it, so the new script carries its own 14-line copy.
- `apps/backend/scripts/measure-core-name-dedup.test.ts`: the test shape (`node:test`, `assertLocalDatabase()`, fixtures inserted by the test and removed in `test.after`, a stub executor for the RLS refusal, the read-only proof by a failing write, the source-scan test).
- `apps/backend/src/lib/events/dedup-review-export.ts`: `runInReadOnlyTransaction`, `assertRoleBypassesRls`. `apps/backend/src/lib/events/dedup-review-failure.ts`: `describeUnexpectedFailure`.
- `packages/graphql-select/active-sql.ts`: `buildActiveEventCondition`, `activeOnly`.
- `packages/domain/src/events/normalize-month-schedule.ts` (Story 11.33): `isWholeMonthRange(start, end)` is true for a first-to-last-day range of one month; `normalizeEventNameForMatch` and `hasVenueMatch` in `match-scoring.ts`; `venueTextsSamePlace` in `venue-text-match.ts`. All are exported from `@festgrid/domain/events`.
- `packages/database/schema.ts`: `events` (`eventName`, `coreEventName`, `postId`, `detailLevel` (`stub` | `full`), `mergedIntoEventId`, `deletedAt`, `createdAt`), `posts` (`groupingReason`, `postUrl`, `publishedAt`), `schedules` (`eventStartDate` and `eventEndDate` are `date`, `eventStartTime`, `stage`, `location`, `latitude`, `longitude`), `eventPosts`, `eventMatchCandidates` (`eventId`, `candidateEventId`, `status`, `createdAt`), `eventMerges` (`winnerEventId`, `loserEventId`, `undoneAt`).
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-23-month-only-event-dates.md` Section 7 (the specification; its definitions are reproduced in AC 1 to 3).

**What must be preserved:** the dedup matcher, scoring, the AI floor, the extraction prompt and schema, the 11.32 script and every other script are untouched; the script changes no database row, env variable, workflow or document.

### Data Type Compatibility & Migration Requirements

**No changes required.** No schema, GraphQL, API contract or shared type changes; the script reads existing columns. `schedules.event_start_date` and `event_end_date` are `date` (the driver returns `YYYY-MM-DD` strings, which `isWholeMonthRange` and the day-of-month parse expect); `event_start_time` is `time` and is only tested for null; `events.core_event_name` is nullable `text` (a null, empty and whitespace-only core all fall back to the raw name); `posts.grouping_reason` is a Postgres enum read as a string; `events.detail_level` is the `stub` | `full` enum. The new `schedules.date_precision` column (Story 11.33) is deliberately not read (Meaning 9). No migration, no backfill, no rollout concern. Verification: the tests run the readers on the local database with fixtures of each shape (a null, blank and whitespace core; a schedule with a null end date; an end date equal to the start date; a start time and none; a past and a future event) and assert the printed counts.

### Architecture & UX Gate Findings

- **Epic 11 readiness report** (`epic-readiness/epic-11-readiness.md`, swept 2026-11-27) predates this story (added 2026-12-23), so it does not cover it. The lightweight guard was applied: Gate 1 and Gate 3 were checked fresh for this story only, inline, against the code read above (the Story 11.32 precedent; no subagent was started because the owner has not authorised one for this run).
- **Gate 1 (architecture and infrastructure): no gap.** No API surface, no external service, no queue or Lambda, no IaC; a local read-only script that touches no write path, no `apps/infrastructure` file and no workflow. The "`backup_ro` through the GitHub runner" route named in the proposal has no workflow that runs an arbitrary script, and the owner's Story 11.32 decision (both runs from the owner's machine, no runner workflow) applies unchanged because `sample` writes URLs.
- **Gate 2 (UI complexity and reusability): not applicable.** No screen, no component, no hook, no design token.
- **Gate 3 (foundational and cross-cutting dependencies): no gap.** Every dependency exists: the active-event selector (Story 0.55), the read-only wrapper and RLS refusal (AD-45's export), `normalizeEventNameForMatch`, the venue functions, `isWholeMonthRange` (Story 11.33 part A, on `master`, status `review`; accepted as a prerequisite per the owner's standing rule), and the 11.32 helpers. No i18n, analytics, shell or code-generator dependency.
- **New prerequisite stories added to `sprint-status.yaml`:** none.
- **Anything outside the story?** No migration, GraphQL change, prompt change, or change to AD-30, AD-58 or AD-63 or the PRD is needed (the decisions file's stop-and-ask list), so nothing was escalated.

### Previous story intelligence

- **Story 11.32** (the direct precedent, `done`): a three-mode, read-only script with a blind-labelled sample and a pure decision rule. Its reviews found, and this story applies from the start: a seed restricted to 0 to 4294967295 (the generator is `seed >>> 0`); the output-directory guard written as `relative === '..' || relative.startsWith('..' + path.sep)` (already in the imported function); the two sample files written so that a failure of the second removes the first; header consistency between the counts file and its rows; a byte order mark stripped from spreadsheet-saved labels files; a minimum number of decidable labels before a route is printed (here: `n < 10` gives R2, the proposal's own floor); the "active events" figure per type keyed by the canonical value. Its owner run found 0 eligible pairs: **expect small counts on production** and make every zero case (an empty sample, a header-only labels file) work end to end.
- **Story 11.33** (part A, `review`): the schema comment says only Story 11.34 writes `month`; `date-precision-month-write.ratchet.test.ts` scans for `'month'` writes. This script writes nothing, but its test fixtures must not insert `date_precision`.
- **Test hygiene (testing.md, the row-count ratchet):** the fixtures insert `events`, `schedules` (cascade), `posts`, `event_posts` (cascade from events and posts) and possibly `event_match_candidates` and `event_merges` (cascade from events); delete every one of them in `test.after` by the ids the test created, never a blanket delete.

### Git intelligence

`6f81e311` is the current `origin/master`; `d325ef33` is this batch's decisions-file commit; `ad32fe64` and `a6c0fa9d` are the Story 11.27 close-out and its merge. The last commits touching `apps/backend/scripts` are the Story 11.32 series (`measure-core-name-dedup.ts`, built then hardened over two review rounds), which this story follows. No dependency or library change is needed.

### Latest technical information

No external library, API or version question: `postgres` (postgres.js), `drizzle-orm`, `node:crypto`, `node:fs` and `node:test` are already used by the sibling scripts at the repository's pinned versions. No web research was needed.

### Project Structure Notes

- Two new files in `apps/backend/scripts/`, named `measure-month-dates.ts` (the proposal's proposed name) and `measure-month-dates.test.ts`. A cross-import from `./measure-core-name-dedup.js` is deliberate (reuse, and the file may not be edited by this story); if that file later moves its helpers, this script follows in the same change.
- Variance: none from the unified structure. The proposal's "proposed" script name is kept.

### References

- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-23-month-only-event-dates.md`: Section 1 (finding 2, the owner decision), **Section 7 (D1 to D6, the sample, the decision rule)**, Section 4.1 ("Extraction" name rule, the rule M terms), Section 8 (`IDEA-261223-mmq`), Section 9 (A14, A15, Q-a, Q-j, Q-l).
- `_bmad-output/planning-artifacts/epics.md`: "Story 11.36" and "Story 11.34" (the reader of the name rule) and "Story 11.37" (the reader of the pair labels).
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
| `apps/backend/scripts/measure-month-dates.ts` | **New.** Pure counting, proxies, pairs, sampling and file writers, the decision rule, readers, entry point. |
| `apps/backend/scripts/measure-month-dates.test.ts` | **New.** Pure tests and local-Postgres integration tests (fictional fixtures, cleanup in `test.after`). |
| `_bmad-output/implementation-artifacts/11-36-...md` (this file) | Dev Agent Record and checkboxes only; the owner's run record goes into "Owner steps" by the owner. |
| `_bmad-output/implementation-artifacts/sprint-status.yaml` | Status row only, as the workflow directs. |

Nothing else. In particular **not** `measure-core-name-dedup.ts`, `match-event-to-existing.ts`, `match-scoring.ts`, anything under `packages/`, `epics.md`, the proposal, the spine, the PRD, a workflow, `docs/` or `design-artifacts/`.

**Rule Mapping**

| Decision | Rule |
|---|---|
| Names, venues and whole-month ranges only through domain functions | `backend-database.md` dedup entry points; the epic's "compares names only through `normalizeEventNameForMatch` and places through `hasVenueMatch` / `venueTextsSamePlace`" |
| `buildActiveEventCondition` for the active set; `activeOnly` for the live set | Story 0.55; AD-8 and the backend invariants lint |
| `runInReadOnlyTransaction` + `assertRoleBypassesRls` | The AI-review export precedent; an empty answer must not pass for a real one |
| Counts only; names and URLs only in private files | `CLAUDE.md` section 5; the public repository and public Actions logs; AD-60 Rule 5 |
| Every production step from the owner's machine, one go-ahead each | The decisions file (batch rule; 2026-12-16 and 2026-12-24) and the Story 11.32 route decision |
| No account row read | `backend-database.md` ("reads no account username, account id, caption or email"): this script reads no account table at all |
| Fictional fixtures, 2090 and 2020 dates, cleanup, no `.env.local` | `testing.md` row-count ratchet; the decisions file |
| Time passed in, never read inside | `testing.md` "Time in Tests" |
| Dist rebuild before backend tests; compare failures with `mailbox-runner/test-baseline.json`; use `run-check.ts` / `run-act-with-checks.ts` | The decisions file (owner, 2026-12-24) |

**Verification Plan**

1. Pure tests (no database) for every counting function, the proxies and pair builder, the strong-name helper, both sample draws, the decision rule (every branch and boundary), the file parsers and the writers.
2. Integration tests on the local throwaway Postgres (`DATABASE_URL`, port 55432 when the service is stopped) for each reader and for the whole `counts`, `sample` and `decide` flow, with fixtures of every class (below).
3. A source-scan test: no write statement, no import of a writer, no top-level `db/client` import, no `.env.local`, no `date_precision` in a select list.
4. The repository's check tooling (`run-check.ts` for lint including `lint:invariants`, types and tests) after rebuilding the `packages/domain` and `packages/database` dist folders; compare failures with `mailbox-runner/test-baseline.json`.
5. A dry read of the printed output of each mode on the fixtures, to confirm counts only.
6. **Review:** the script reads production data, so the review is not skipped (acceptance review against every AC, an edge-case pass, a blind pass, **every claim reproduced**), as for Story 11.32. Open review patches go to the owner after each round, with the answer recorded with its source.

## Pre-Coding Approval Gate

This gate belongs to the owner and is **not delegated**; a message from a peer session or a sub-agent is never the owner's approval.

- [x] Scope confirmed: one read-only script and its test; no write, no schema, no prompt, no change to the matcher, the spine, the PRD, `epics.md` or any other file under `apps/`; no relabelling of the precedent rows.
- [x] Architecture and boundary confirmed: the script lives in `apps/backend/scripts/`, reuses the domain functions, the read-only wrapper and the 11.32 helpers (a cross-import, not an edit), adds nothing to `packages/`; every production run is from the owner's machine with the `backup_ro` login, one go-ahead per step, no GitHub runner workflow.
- [x] The twelve "Meanings fixed at story creation" confirmed (in particular 2: the sample is drawn from active events; 4 and 5: the proxies and the strong-name test; 6: the D6 units; 8: no rule meets the limit; 9: `date_precision` not read; 12: the run order sample, label, counts).
- [x] Testing plan confirmed (local Postgres, fictional fixtures, every count, both samples, the decision rule, source-scan, read-only proof, privacy markers).
- [x] The owner steps O1 to O5 and their order confirmed.
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: no gap found, no prerequisite story added (Architecture & UX Gate Findings); Story 11.33 part A (`isWholeMonthRange`) is on `master` at `review`, accepted as a prerequisite.
- **Explicit human approval state: APPROVED** by the owner on 2026-12-24 (source: the decisions file `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-36.md`, section "Gate approval 2026-12-24"; Meanings 2, 4, 5, 6, 8 and 12 and the production route are confirmed there, gate questions 1 to 4 of 5; the other meanings stand as written).

## Testing Requirements

All tests in `apps/backend/scripts/measure-month-dates.test.ts` (`node:test`, as the sibling scripts' tests), local database only (`assertLocalDatabase()` first), fictional fixtures, a fixed `now` passed into every function that reads the clock, cleanup in `test.after` of every row created (events cascade to schedules, event posts, suggestions and merges; delete posts by the ids the test made), the row-count ratchet stays green (check one file with `npx tsx scripts/run-tests-with-row-count-ratchet.ts <file>` and `GEOAPIFY_API_KEY=test-geoapify-key`).

- **D1:** a first-to-last-day row of a 31-day, a 30-day and a leap February (29) and a non-leap February (28) month; a row ending one day early or late (not whole-month); a row from the first to the last day of a **later** month (multi-month, counted apart); a single-day row on the first; a row with a null end (never D1); the splits: an active and a past event, `roundup`, `curator` and `other` sources, each of the six stages, with and without a start time; a soft-deleted and a merged event (excluded); rows counted and distinct events counted (an event with two such rows counts once as an event).
- **D2:** a roundup and a curator event with no time and no end (counted), with end = start (counted), with an end after the start (not counted), with a start time (not counted), an `other`-source event (not counted); day-of-month 1, 2, 28, 29, 30 and 31; the excess on day 1 against the mean of days 2 to 28 (including a zero mean and a negative excess); both bases (all not deleted, active) differ on a past event.
- **D3:** token buckets 0 (a name that normalises to empty: only a year or symbols), 1, 2 and 3 or more; a core that is null, empty and whitespace-only falls back to the raw name; a core used in preference to a different raw name; own location (a non-blank and a whitespace-only `location`); geocoded (both coordinates, only one); R1 to R4 drops on a grid of those cases, each rule's boundary (2 tokens, 3 tokens, with and without location), per source kind and per base.
- **D4 and D5:** a proxy with a later-created dated event of a strong name inside its month (D4), an earlier-created one (D5), equal `created_at` (the id breaks the tie), the dated event outside the month, the same post on both sides (excluded), a soft-deleted or merged dated event (excluded), a dated event whose qualifying schedule is itself a whole-month row or a roundup day-1 row (excluded), a name that is `EQUAL`, `CONTAINMENT` (contiguous tokens), a one-token shorter name (not strong), containment that is not contiguous (not strong), a year or bracket difference that normalises equal (strong); the place anchor by equal text, by `venueTextsSamePlace` and by coordinates within `hasVenueMatch`'s radius, and none; an existing `event_match_candidates` row in either direction by each status, an `event_merges` row not undone and one undone; a proxy with two months; a pair that two proxy rows would produce twice (counted once).
- **D6:** the two terms and the share, an event counted by both terms, the 1% line above and not above, zero active events (no division).
- **Samples:** fewer than 30, exactly 30 and more than 30 events; strata `0-1`, `2`, `3+` with plenty of each, with one empty stratum, with a stratum of 3; fewer than 20, exactly 20 and more than 20 pairs with plenty of both cases and with one case only; zero candidates (header-only files); the same seed and data give the identical sample twice; a different seed gives a different order; each sample is a subset of its candidates; a pair never appears twice.
- **Files:** the directory rule (a temp directory outside the repository accepted; a `private` folder inside it accepted; any other repository directory refused with exit 2 and nothing written; a folder named `..x`); `wx` (a second run into the same directory refuses); a failure writing the counts file removes the two labels files; the events labels file has exactly its four columns and the pairs labels file its six, with the fixtures' names and URLs and **no** stratum, source kind, case or id token anywhere; the counts file has its first line, both blocks and their columns; tabs and newlines in a name become spaces; the printed sha256 equals the file's.
- **Decision rule (pure):** `n < 10` gives R2 (and `n = 9` vs `n = 10` at the boundary, `UNSURE` excluded from `n`); the limit at exactly 1 in 10 `EVENT` drops (inside) and just over (outside); the rule with the most `NOT AN EVENT` drops wins; each tie order (R2 over R1, R1 over R4, R4 over R3); a rule that drops more but breaks the limit loses to one that meets it; no rule meets the limit gives `NO RULE MEETS THE LIMIT` and chooses nothing; zero `EVENT` labels; an empty labels file (`n = 0`). Parsers: a blank, unknown, repeated or missing label or index, a wrong header, a counts file that disagrees with its first line, a leading byte order mark, `not an event`, `NOT_AN_EVENT` and `Not  An  Event` accepted, a Windows line ending: refused or accepted as specified, naming the index and no URL.
- **Privacy and safety:** markers in names, cores and URLs never appear on stdout or stderr of any mode (the files hold them only where AC 2 allows); a database failure prints the class and SQLSTATE only; the RLS refusal (a stub executor returning `bypass: false`) exits 2 with the fixed message and no counts; the unset `DATABASE_URL`, an unknown mode, a missing `--seed`, a negative and a larger-than-32-bit seed exit 2 before any connection; a write inside the script's transaction fails (a read-only proof as in `count-display-flag-drift.test.ts`); the source-scan test (no `insert`, `update`, `delete`, `drop`, `alter`, `truncate` of a table, no import of `resolve-suggested-match`, `merge-events` or a writer, no top-level `db/client` import, no `date_precision`).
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
- **Stories 11.33, 11.34, 11.35, 11.37, 11.28 and 11.29**, the extraction prompt, schema and fingerprint, the replay gate, the dedup matcher (`match-event-to-existing.ts`, `match-scoring.ts`: read only), AD-30, AD-58, AD-63, the PRD, `design-artifacts/` and any document edit (the story records the counts, the labels result and the chosen rule only).
- **The similar-name arm of rule M and the M3 case** (two roundup items of one month): Story 11.35 builds and shadows them; this story measures D4 and D5 with the strong-name test only.
- **A GitHub runner workflow** (`.github/workflows/...`, a new secret) for any mode (owner decision of Story 11.32, 2026-12-23, applied here).
- **Reading `schedules.date_precision`** (Meaning 9) and **editing `measure-core-name-dedup.ts`** (its helpers are imported as exported).
- **Running the script on production** (the dev agent never does; Owner steps O1 to O5).
- **Prompt, schema, fingerprint, migration, GraphQL, web or locale changes**: none (no replay gate: AD-61).

## Definition of Done

- All eleven acceptance criteria satisfied, and each Section 7 measurement (D1 to D6, both samples, the decision rule) printed as counts only.
- `measure-month-dates.test.ts` passes on the local database, the row-count ratchet is green, failures compared with `mailbox-runner/test-baseline.json` show nothing new.
- Lint (including `lint:invariants`) and type checks pass for `apps/backend`; verified through `run-check.ts` / `run-act-with-checks.ts`.
- The review (acceptance, edge cases, blind pass, claims reproduced) is done and its open patches have gone to the owner with the answer recorded with its provenance.
- No file outside the two new files and the story's own bookkeeping changed; `origin/master` merged into the branch before the push.
- The owner's run (O1 to O5) is **not** part of the dev agent's Definition of Done; the story reaches `done` only when the owner decides, after recording the rule.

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

The script follows the Story 11.32 shape: pure functions over plain rows (D1 to D6, proxies, pairs, samples, parsers, the decision), thin readers over a `DbExecutor`, `runMonthDates(io)` with injected `readOnly`, `now`, `log`, `error`, and the real connection opened only under `require.main === module`. Helpers imported from `measure-core-name-dedup.ts` (not edited): `isAllowedOutputDirectory`, `seededRandom`, `pickPostUrl`, `NO_POST`, exit codes, `UsageError`, `RefusalError`.

**Owner command lines** (production steps run from the owner's machine, `backup_ro` URL as `DATABASE_URL` for that one command, from `apps/backend`, one go-ahead per step):

1. O1: `DATABASE_URL=<backup_ro url> npx tsx scripts/measure-month-dates.ts sample --seed <integer> --out <repo>\private\month-dates`
2. O2: label both labels files (`month-dates-events-labels.tsv`: `EVENT` / `NOT AN EVENT` / `UNSURE`; `month-dates-pairs-labels.tsv`: `SAME` / `DIFFERENT` / `UNSURE`), without opening `month-dates-sample-counts.tsv`; recompute the two sha256 values and record them here.
3. O3: `DATABASE_URL=<backup_ro url> npx tsx scripts/measure-month-dates.ts counts`
4. O4: `npx tsx scripts/measure-month-dates.ts decide --events-labels <file> --pairs-labels <file> --counts-file <file>` (local files only, outside the repository or under `private/`).

**Output shape.** `sample`: seed, candidate and sample sizes, three `sha256` lines. `counts`: live and active event totals; D1 (single and multi month, rows and distinct events by total, state, source, each stage, start time); D2 (counts by day of month 1 to 31, mean of days 2 to 28, excess on day 1, on the all-not-deleted and the active base); D3 (events by source, token bucket, own location, geocoded, and the events each of R1 to R4 would drop, on both bases); D4/D5 pair counts by case, anchor, name relation, existing suggestion status and merge; D6 share with the "AD-63 note threshold: 1%: above | not above" line. `decide`: label counts (by stratum and source kind), the R1 to R4 table, `NAME RULE: Rn` or `NO RULE MEETS THE LIMIT`, and the pair label report by case and anchor.

**Where the build departs from the story text (none changes an AC meaning):**
- Task 2.1 describes SQL prefilters and per-table chunked reads. The readers instead read all live events, all their schedules and all their post links with three joined queries (`activeOnly` plus `merged_into_event_id IS NULL`), and the whole-month and dated tests run in the pure functions. Same counts, simpler; chunking (500) is used for the ledger and URL reads. The queries name their columns and none selects the precision column.
- AC 1 D4/D5 "by status, either direction": a pair with several suggestion rows is counted once, under its newest status (`suggestionOf`); `other` stands for a status outside the closed list.
- Meaning 4: a multi-month row is not a proxy and is not a whole-month row, so a multi-month schedule starting in the month counts as a dated schedule of the dated side (literal reading).
- Meaning 6: "active events" in D6 is the number of live rows flagged active by the one active-event condition.
- `writeSampleFiles` has an optional fourth argument (the file writer, default `fs.writeFileSync`) so the test can force a failure on the third file.
- Task 1.2 names: `buildMonthPairs(proxies, rows)` takes all live rows as the dated side; `countShare` takes the three numbers.

### Completion Notes List

- Verification run through `mailbox-runner/src/run-check.ts` from the repository root: `--kind lint` (includes `lint:invariants`): 8 of 8 tasks passed; `--kind build`: 8 of 8 passed; `--kind test` (unfiltered, local throwaway Postgres): the backend task passed, 15 failures in `infrastructure` (nine CI-wiring tests that read workflow files), `web` (one test) and `@festgrid/ui` (five dependency-name entries). This story changes no workflow, web or UI file (two new files under `apps/backend/scripts/`), so the failures are not caused by it; they were not compared against a clean `master` run and are not in the old `test-baseline.json` (recorded 2026-12-01), so the owner or the review should confirm they are pre-existing.
- `apps/backend/scripts/measure-month-dates.test.ts`: 27 tests (23 top level, the integration one with 4 subtests), all passing; run alone through `run-tests-with-row-count-ratchet.ts` with `GEOAPIFY_API_KEY=test-geoapify-key`, exit 0 (no rows left).
- Covered: every count (D1 to D6) with fictional fixtures (2090 active, 2020 past), month lengths including leap February, both samples with every balancing branch and determinism, the three files and the directory rule, `wx` and cleanup, the parsers, every branch of the decision rule, the refusals (exit 2 before any connection), the RLS refusal, the database failure message (class and SQLSTATE only), privacy markers on stdout, the read-only proof (a write in the transaction fails), a source scan (no write, no writer import, no client import, no `.env.local`, no precision column).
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
- 2026-12-25: script reads `date_precision` (#451); steps O1 to O5 run and recorded; owner decision: no name filter; status `done`.
