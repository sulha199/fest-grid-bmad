---
baseline_commit: ed9ec681b59496acea4f19e07a5dbdd5ed7d7755
---

# Story 11.32: Measure core names and registration and announcement pairs read-only, label a sample, route the merge-or-link decision

## Story Details

- **Epic:** 11 (Extraction and honest dates)
- **Story ID:** 11.32 (sprint-status key `11-32-measure-core-names-and-registration-and-announcement-pairs-read-only-label-a-sample-route-the-merge-or-link-decision`)
- **Status:** done
- **Process tier:** Small (a read-only script; no database write, no schema, no prompt). **Where:** local (slice L11; the production read is run by the owner, never by the pipeline session). **Depends on:** nothing (Stories 11.4 and 11.11 are done). Independent of Story 11.30.
- **Created:** 2026-12-23 (bmad-create-story, `claude-sonnet-5-5`). Decisions file (tracked source): `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-32.md` (sections "For every story in this batch", "Shared references", "Story 11.32").
- **Source documents:** `epics.md` "Story 11.32"; `sprint-change-proposal-2026-12-23-dedup-core-name-clue.md` (backlog `CC-261223-ed3`) Section 7 (the specification of this story), Sections 1 to 3 and 9; spine AD-30 Rules 7 and 9, AD-45, AD-60, AD-63 (read only: this story edits none of them); PRD Sections 3.7 rule 4 and 3.20 (read only).
- **Owner decisions that bind this story (2026-12-23):** D1 (the core-name clue is capped at `mid`; stage 1 leaves activity-mismatched pairs as today) and D2 (a registration or announcement post is ideally one event with its main event, but the data decides: this story **documents** the route and the document changes it needs and **does not edit** AD-30, AD-63 or the PRD). No file under `apps/` other than the measurement script and its test changes; the dedup matcher (`match-event-to-existing.ts`, `match-scoring.ts`) is read only.
- **Delivery (owner, standing rules):** one pull request, merged by the owner, never by hand; merge `origin/master` before every push; the story is never set to `done` by an agent. The diff changes `apps/backend/scripts/` only, so the merge deploys nothing that runs in production (the script is never imported by a Lambda).
- **Two parts, two owners of the work:** the **build** (Tasks 1 to 6, the dev agent, offline, local Postgres, fictional fixtures) and the **owner's run** (the section "Owner steps", the local root session with the owner's per-step go-ahead, on production). The dev agent never connects to production, never reads `.env.local`, and leaves the owner steps unticked.

## Story

**As the owner**, **I want** a read-only measurement of the core event names and of the registration and announcement events that sit beside a main event, with a sample I label myself before I see any score, **So that** the merge-or-link question (D2, AD-63 Q1) is decided on data, and Story 11.31 knows whether the core names are filled well enough to switch the clue on.

## Acceptance Criteria

The first four are the criteria of `epics.md`. AC 5 to 10 fix meanings the epic leaves open, from the proposal's Section 7 and the rules of this repository (marked *derived*); the "Meanings fixed at story creation" list in Dev Notes gives the reason for each, for the owner to confirm at the Pre-Coding Approval Gate.

**The script and the measurements (AC 1)**

1. **One read-only script, M1 and M2 as counts only.** `apps/backend/scripts/measure-core-name-dedup.ts` (new) runs its queries in `runInReadOnlyTransaction` (`apps/backend/src/lib/events/dedup-review-export.ts`; `REPEATABLE READ, READ ONLY`, `search_path` with `extensions` so `similarity()` resolves), calls `assertRoleBypassesRls` first (a role that cannot bypass row level security would read as empty tables; the script refuses it with the fixed message and exit code 2, never an empty count), selects active events with `buildActiveEventCondition(nowIso, events)` (`packages/graphql-select/active-sql.ts`) at the run instant, and compares names, dates, places and links **only** through `normalizeEventNameForMatch`, `namesContradict` (only if a measurement needs a contradiction test; M1 and M2 as specified do not), `minScheduleDayDifference`, `hasVenueMatch` and `hasSharedEventLink` from `@festgrid/domain/events`; the stored `events.links` goes through `readStoredEventLinks` (`packages/domain/src/events/stored-event-links.ts`; the column is a jsonb string holding the array, BUG-063). It prints:
   - **M1 (core-name content).** (1) active events; (2) active events whose `core_event_name` is null or blank; (3) of the non-blank cores, the number equal to the raw name **E1** (after lower case, trim and whitespace collapse) and **E2** (after `normalizeEventNameForMatch` on both); (4) non-blank cores with fewer than 2 tokens after `normalizeEventNameForMatch`; (5) events created since `2026-12-16` and in the last 7 days (counted on two bases: all live events, and active events), each with how many have a blank core, and the **fill rate** of the last 7 days on both bases; (6) the `activity_type` distribution over active events and over the active events created in the last 7 days: null, blank, each of the eight `ACTIVITY_TYPES` values exactly, case variants of those values (each variant spelling counted as such) and any other value (AC 8 says how a value is printed); (7) `event_match_candidates` rows created in the last 30 and 90 days by `status` and `resolved_via` (null shown as `none`), and `event_merges` created in the same periods and not undone (`undone_at IS NULL`); (8) **already-merged registration and announcement events** (added at the Pre-Coding Approval Gate, owner, 2026-12-23): the number of events whose `upper(trim(activity_type))` is `REGISTRATION` or `ANNOUNCEMENT` that were merged into another event and the merge not undone, that is, that appear as `event_merges.loser_event_id` in at least one row with `undone_at IS NULL`, **all time** (no date window, any state of the event), printed **split by the two types** and counted once per event (an event with two such rows, or merged again after an undone merge, counts once). Counts only; the route rule and eligibility are **unchanged**. Reason: a merged event has left the active set, so the labelled sample (which draws from active A events) may under-count SAME; the number tells the owner by how much.
   - **M1 gate line.** `fill-rate gate (core filled on at least 90% of events created in the last 7 days): PASS | FAIL | NO DATA` (NO DATA when no event was created in the period), computed on the live-events base and printed beside the active-events base, so the owner sees when the two sit on different sides of the line. Printed together with `E2 share of active events` and the sentence "expected benefit on old events is low" when E2 is above 80% of the non-blank cores of active events (Section 7: "if E2 is above about 80% of active events").
   - **M2 (registration and announcement events against their main event).** The set **A** (active events whose `upper(trim(activity_type))` is `REGISTRATION` or `ANNOUNCEMENT`) against the set **M** (events with `deleted_at IS NULL` and `merged_into_event_id IS NULL` whose `upper(trim(activity_type))` is null, blank or `NONE`, with a schedule whose start date is within 120 days of a schedule start date of the A event; M need not be active, an announcement can follow its event). Pair key `k(e) = normalizeEventNameForMatch(COALESCE(NULLIF(trim(core), ''), event_name))`. Class **EXACT**: `k(A) = k(M)` with at least 2 tokens (whitespace split, empty tokens dropped). Class **NEAR**: the database function `similarity()` of the two `COALESCE(NULLIF(trim(core), ''), event_name)` strings is **above 0.5** and the pair is not EXACT. The relationship columns of AC 4 are computed for every EXACT and NEAR pair; the printed counts are EXACT and NEAR pairs by **A's type × account × post × date position**, and by **gap bucket**, **place** and **redundant**. The five other activity types (`TECHNICAL_MEETING`, `AWARDING`, `SIDE_ACTIVITY`, `OTHER`, `RACE_PACK_COLLECTION`) are counted only: the number of active events of each type (from M1 item 6) and the total EXACT and NEAR pair count per type from the same pairing run, with no relationship table, no sample and no decision (`RACE_PACK_COLLECTION` is for reference only: Story 11.10 handles it).
   - **Eligible pairs** (printed as a count, and the number the route rule needs): EXACT pairs with account relation not `NEITHER` and post relation `DIFFERENT_POSTS`. `SAME_POST` EXACT pairs are an extraction issue: counted and printed ("not labelled"), never sampled. The count of A events that have more than one eligible pair is printed too.
   - **Output is counts only** (AC 8): no id, name, URL, core text or account identifier on stdout, in the log or in an error.

**The sample and the blind labelling (AC 2)**

2. **A sample step that writes two private files; the owner labels before the scores are opened.** A second mode of the script, `sample --seed <integer> --out <directory>`, draws the sample of AC 9 and writes **two files** into `<directory>`, which must be outside the repository or inside a folder named `private/` (gitignored: `.gitignore` line `private/`); any other directory inside the repository is refused with exit code 2 and nothing is written:
   - **labels file** `core-name-d2-labels.tsv`: one row per sampled pair with exactly these columns: `index`, `a_post_url`, `a_event_name`, `m_post_url`, `m_event_name`, `label` (empty). **No score, no relationship, no tier, no class, no activity type, no date** (the activity type is deliberately absent: it would tell the owner which side is the registration; the sampled A is `REGISTRATION` or `ANNOUNCEMENT` by construction and the owner's label question is the same for both). The owner fills `label` with `SAME`, `ACTIVITY`, `UNRELATED` or `UNSURE`.
   - **scores file** `core-name-d2-scores.tsv`: first line `# seed=<n> eligible=<N> sampled=<k> generated=<ISO instant>`; then one row per sampled pair: `index`, `a_event_id`, `m_event_id`, `a_type`, `class`, `account`, `post`, `gap_bucket`, `a_position`, `place`, `redundant`, `matcher_row` (the status of an `event_match_candidates` row between the two events, either direction, or `none`).
   - Both files are created with the `wx` flag (never overwritten: an existing file refuses the run), and the script prints the **sha256 of each file** and the seed, so the owner can write the labels file's hash in this story **before** the scores file is opened. The sample step never prints a URL, name or id.
   - The post URL of an event is its primary post's `post_url` (`events.post_id`); when that is null, its oldest linked post by `published_at`; when none, the cell reads `(no post)` (such a pair is not eligible anyway: `DIFFERENT_POSTS` needs posts on both sides).

**The route (AC 3)**

3. **The decision rule of Section 7 is applied as written, by code, and recorded.** A third mode, `route --labels <labels.tsv> --scores <scores.tsv>`, reads the owner's filled labels file and the scores file (both local, in `private/` or outside the repository; the same directory rule as AC 2), joins them on `index`, refuses a missing, blank or unknown label (it names the index only, never a URL) and prints, as counts only: the label counts, `n` (labels without `UNSURE`), the route and the route's class and document changes. The rule is a pure function, evaluated **in this order** (percentages compared as integers, never floats):
   1. **NOT MATERIAL**: the eligible count in the scores header is below 5 (production, not the sample size). Nothing changes.
   1a. **NO ROUTE below the floor** (added at the review, owner 2026-12-24, see Review Findings): when `n` (labels without `UNSURE`) is below 5, the script prints `NO ROUTE` with a message that names the floor of 5, no document changes, and takes none of the branches below. `n` of 5 or more follows this rule unchanged.
   2. **LEAVE SEPARATE**: `UNRELATED × 100 ≥ 30 × n`.
   3. **MERGE**: `SAME × 100 ≥ 80 × n` and `UNRELATED = 0`.
   4. **LINK**: `ACTIVITY × 100 ≥ 50 × n`.
   5. **BOTH**: otherwise. Split by **one** observable column taken in the order date position (`a_position`), place (`place`), redundant (`redundant`): the first column that has at least one value-class with **at least 5 labelled pairs**, `SAME × 100 ≥ 80 × class n` and `UNRELATED = 0` is the split; those classes take the MERGE route and every other class the LINK route. When no column separates, the route is `NO SEPARATING COLUMN` (nothing changes, the owner decides with the printed table).
   - `n = 0` (all `UNSURE`, or no labels) prints `NO ROUTE: no decidable labels` and takes none of the five branches (NOT MATERIAL still applies first when the eligible count is below 5).
   - For the printed route the script prints the **document changes the route requires** from the Section 7 table (AD-30 Rule 7 gate (c) and Rule 9 restage, AD-63 Rules 2, 3 and 6 with Q1 and the Story 13.2 hiding list, PRD Sections 3.7 rule 4 and 3.20, and the follow-up stories), verbatim from the table, so the owner and the story record carry the same text. **The script edits no document.**
   - The **story file** then records (by the owner, Owner steps) the route, the counts, the labels hash and the fill-rate gate result, and **names** the document changes; it does not make them (D2).

**Who runs it, and the tests (AC 4)**

4. **Relationship columns, defined once.** For each pair (A, M), with `A` the activity event and `M` the main event:
   - `account`: `SAME_ACCOUNT` when the two events have an account in common, `SHARED_LINK` when `hasSharedEventLink(readStoredEventLinks(A.links), readStoredEventLinks(M.links))` is true and they share no account, `BOTH` when both hold, `NEITHER` when neither does. "Have an account in common" means the same account id appears among the `post_account_associations.account_id` of the posts linked to each event through `event_posts` (any of the four roles): the meaning of `buildEventAccountMatchCondition` (`apps/backend/src/lib/events/event-account-match.ts`). The script reads the (event id, account id) pairs of the events in scope in one bulk query written with the Drizzle table objects (`eventPosts`, `postAccountAssociations`), never a raw `FROM post_account_associations` template (the intent of `event-account-match-ratchet.test.ts`), and a test proves the bulk read gives the same answer as `buildEventAccountMatchCondition` on the fixtures.
   - `post`: `SAME_POST` when the two events share any `event_posts.post_id`, else `DIFFERENT_POSTS`.
   - `gap_bucket`: `minScheduleDayDifference` over the two events' schedule start dates in `0-2`, `3-14`, `15-90`, `over-90` days (`Infinity` cannot occur: both events have at least one schedule by construction; a pair without a usable date pair is not generated).
   - `a_position`: A's date span is `[min(start), max(COALESCE(end, start))]` over its schedules, M's span likewise. `BEFORE` when A's span ends more than 2 days before M's span starts; `AFTER` when A's span starts more than 2 days after M's span ends; otherwise `OVERLAP` (within M's span ±2 days).
   - `place`: `VENUE_MATCH` when `hasVenueMatch` is true over the schedules' `location`, `latitude`, `longitude`; `DIFFERENT` when both events have at least one schedule with a location text or a coordinate pair and `hasVenueMatch` is false; `UNKNOWN` when either side has none. (Only `hasVenueMatch` decides a match; this story writes no other venue-string comparison: `project-rules/backend-database.md`.)
   - `redundant`: `YES` when M has a schedule with stage `registration` (for a `REGISTRATION` A) or `announcement` (for an `ANNOUNCEMENT` A) whose date range lies within ±2 days of A's span; else `NO`.
   - `matcher_row`: read **only in the sample step, into the scores file**, never in `counts` mode (the owner must not see what today's matcher did before labelling; the counts mode prints no matcher information).
   - **The owner runs the script through the approved read-only route with a per-step go-ahead.** The pipeline session never connects to production. The script reads `DATABASE_URL` from the environment only (no default, no fallback, no `.env.local` read) and refuses an unset one with exit code 2. **Run route (owner, 2026-12-23):** both the `counts` run and the `sample` run are done **from the owner's machine** with the `backup_ro` login (BYPASSRLS, read only, session-mode pooler) passed as `DATABASE_URL` for that one command; this counts as the local read-only role for the sample step. The `sample` mode writes URLs and event names to local files, so it never runs on a GitHub runner (an Actions artifact of a public repository is readable by anyone). **No GitHub runner workflow** is added by this story (Out of Scope).
   - **Tests on local Postgres with fictional fixtures** cover every count and every relationship class (Testing Requirements). No file under `apps/` other than the script and its test changes.

**Privacy and safety (derived)**

5. **Counts only on stdout; no secret in any output.** The script's stdout, stderr and thrown messages never contain an event name, core name, URL, id, account identifier, database URL or driver error text (a database error prints its class and SQLSTATE code only, as `describeUnexpectedFailure` does in `dedup-review-export.ts`). The only strings printed from the database are the activity-type tokens of AC 8. A test feeds fixtures whose names and URLs contain a marker string and asserts the marker appears in no printed line of `counts` and `sample`, and appears in the files only where AC 2 allows it.
6. **Exit codes and refusal.** Exit 0 on a completed run, 1 on a failure, 2 on a refusal (no `DATABASE_URL`, a role that cannot bypass RLS, an `--out` directory inside the repository outside `private/`, an unknown mode or argument, a missing `--seed`). Arguments are validated **before** any database connection is opened (the module imports no connection at load time: the entry point wires the real one, as `count-display-flag-drift.ts` and `measure-city-check.ts` do).
7. **Offline build, deterministic sample.** Every function that reads the clock takes `now` as a parameter (testing rule "Time in Tests"); the sample draw is a pure function of the sorted eligible pairs and the integer seed (a small seeded generator written in the script, no new dependency), so the same data and seed give the same sample and the story can record the seed.
8. **Activity-type printing.** A value of `activity_type` is printed only when it equals one of the eight `ACTIVITY_TYPES` exactly, or equals one of them after trim and case folding (printed as a variant of that value, with its literal spelling only when the spelling matches `^[A-Za-z_]{1,32}$`); any other value is counted under `other (not printed)`. The column is free text without a CHECK, so an unknown value could be anything and the `counts` log may be public.
9. **Sample size and balance.** Eligible pairs are ordered by (A id, M id) before the draw. Fewer than 20 eligible: **all** of them (so at least 10 whenever at least 10 exist, all when fewer). 20 or more: **20**, up to 10 with a `REGISTRATION` A and up to 10 with an `ANNOUNCEMENT` A; a type with fewer than 10 gives its places to the other type. The sampled pairs are then shuffled by the same generator before the `index` is assigned, so the order carries no type information.
10. **No write, and no change outside the script.** The script holds no `INSERT`, `UPDATE`, `DELETE` or DDL (a source-scan test asserts the file contains none of them and imports no writer), the database transaction is read only (a test proves a write inside it fails), and the diff changes no file under `apps/` other than `apps/backend/scripts/measure-core-name-dedup.ts` and `apps/backend/scripts/measure-core-name-dedup.test.ts`, none under `packages/`, and does not touch `match-event-to-existing.ts` or `match-scoring.ts`.

## Tasks / Subtasks

- [x] **Task 1: The counting core, pure (AC 1, 4, 5, 8)**
  - [x] 1.1 In `apps/backend/scripts/measure-core-name-dedup.ts`, define plain row types (`MeasureEventRow`: id, name, core, activity type, created at, links, post ids, account ids, primary post url, schedules with start, end, stage, location, latitude, longitude; `MatcherRow`) and the pure functions over arrays of them: `measureCoreContent(rows, now)` (M1 items 1 to 6, E1, E2, token counts, fill rate and the gate), `classifyActivityValue(value)` (AC 8), `buildPairs(activityRows, mainRows, similarityOf)` (EXACT and NEAR, the relationship columns of AC 4), `countPairs(pairs)` (the printed tables). `similarityOf` is injected (the database function in production, a fake in a few pure tests).
  - [x] 1.2 `formatMeasurement(...)` returns the printed lines (counts only); no function returns or logs a name, id or URL except the file writers of Task 3.
- [x] **Task 2: The readers (AC 1, 4, 10)**
  - [x] 2.1 Reader functions taking a `DbExecutor` (`apps/backend/src/lib/events/set-event-primary-post.ts` type): the active events (`buildActiveEventCondition`), the M candidate events (not deleted, not merged, activity null/blank/`NONE`, a schedule within 120 days of the A events' schedules, bounded by one date range read first), the schedules, the (event id, account id) pairs and the shared post ids through the Drizzle table objects, the primary and oldest linked post URLs (sample step only), the `event_match_candidates` rows between the sampled events (sample step only), the M1 item 7 counts, and the M1 item 8 count (distinct `event_merges.loser_event_id` with `undone_at IS NULL` whose event's `upper(trim(activity_type))` is `REGISTRATION` or `ANNOUNCEMENT`, per type, all time). One query per table over the event ids of the run; ids passed in chunks of 500 (`inArray`).
  - [x] 2.2 `similarity()` for the NEAR class is the database function over the candidate pairs (in chunks, `unnest` of two text arrays), run inside the read-only transaction, so the number is the one `findMatchingEvent` sees. Do not re-implement trigram similarity in TypeScript.
- [x] **Task 3: The sample step and the files (AC 2, 6, 7, 9)**
  - [x] 3.1 `drawSample(eligiblePairs, seed)`: the seeded generator (mulberry32 over an integer seed), the balance of AC 9, the final shuffle, the index.
  - [x] 3.2 `writeSampleFiles(dir, sample, ...)`: the directory rule (outside the repository root, or under a path segment named `private`), `wx` writes, the two TSV layouts of AC 2 (every cell has tabs, CR and LF replaced by a space), the sha256 of each file printed.
- [x] **Task 4: The route (AC 3)**
  - [x] 4.1 `parseLabelsFile` and `parseScoresFile` (strict: refuse a blank or unknown label, a missing or repeated index, a malformed header).
  - [x] 4.2 `decideD2Route(labelled, eligibleCount)` implementing the order of AC 3 with integer percentage tests, the `BOTH` split in the column order and the class rule, `n = 0`, and the printed document-change text taken from Section 7's table (one constant per route, copied from the proposal).
- [x] **Task 5: The entry point (AC 4, 5, 6)**
  - [x] 5.1 Argument parsing before any connection (`counts`, `sample --seed --out`, `route --labels --scores`; unknown input exits 2), `DATABASE_URL` from the environment only, `runInReadOnlyTransaction(db, ...)` with `assertRoleBypassesRls` first, the failure line that prints the error class and SQLSTATE only, exit codes of AC 6, `db` imported inside `main()` so importing the module opens no connection, `process.exit` at the end (the client keeps the process open).
- [x] **Task 6: Tests (AC 1 to 10)** in `apps/backend/scripts/measure-core-name-dedup.test.ts`, as the Testing Requirements list (including the M1 item 8 count: an undone merge is not counted). Run through the repository's check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm.
- [x] **Task 7: Dev notes and records.** Record in the Dev Agent Record the exact command lines the owner runs (all three modes), the output shape, and any meaning the code had to fix beyond this story's list. Do **not** edit AD-30, AD-63, the PRD or `epics.md`.

### Owner steps (not for the dev agent; the local root session with the owner's per-step go-ahead; production)

- [x] **O1. Counts run** (`counts` mode): run from the owner's machine with the `backup_ro` login as `DATABASE_URL` for that one command, after the owner's go-ahead for this step; record every M1 and M2 count (M1 item 8, the already-merged registration and announcement events by type, included) and the fill-rate gate (PASS / FAIL / NO DATA) in the story file (counts only; never a URL, name or id).
- [x] **O2. Sample run** (`sample --seed <n> --out private/...`, from the owner's machine with the `backup_ro` login as `DATABASE_URL` for that one command), after a second go-ahead. Record the seed.
- [ ] **O3. Blind labelling.** The owner fills the `label` column of the labels file **without opening the scores file**. Record the labels file's sha256 (printed by O2 and recomputed after labelling) in this story **before** O4.
- [ ] **O4. Route** (`route --labels ... --scores ...`): record the route, the label counts and the printed document changes in the story file.
- [ ] **O5. Hand-off.** Name the follow-ups the route needs (Section 7's table) and who runs them (planning: `bmad-correct-course` or `bmad-architecture`, not this story); tell the creator of Story 13.1 that the D2 route is recorded; tell Story 11.31 the fill-rate gate result and the route (its AC 5).

#### Owner run record (2026-12-24)

The owner ran O1 and O2 on 2026-12-24 from their machine (`backup_ro`, read only, seed 20261224). The O1 block below is a **re-run of `counts` on the same day**, made by the session on the owner's request with the same login, so its figures can differ slightly from the first run. No database write.

**O1. `counts` (re-run).** Fill-rate gate: **PASS** (live events and active events). Eligible pairs: **0**.

```text
M1 core-name content
  active events: 1268
  active events with a null or blank core: 0
  non-blank cores: 1268
  core equal to the raw name, E1 (lower case, trim, whitespace collapsed): 1151
  core equal to the raw name, E2 (after normalizeEventNameForMatch on both): 1166
  non-blank cores with fewer than 2 tokens after normalizeEventNameForMatch: 37
M1 events created since 2026-12-16 and in the last 7 days
  since 2026-12-16, live events: 912 events, blank core 2, filled 99.8%
  since 2026-12-16, active events: 490 events, blank core 0, filled 100.0%
  last 7 days, live events: 688 events, blank core 2, filled 99.7%
  last 7 days, active events: 376 events, blank core 0, filled 100.0%
fill-rate gate (core filled on at least 90% of events created in the last 7 days): PASS (live events); active-events base: PASS
E2 share of active events with a core: 92.0%; expected benefit on old events is low
M1 activity_type over active events
  ANNOUNCEMENT: 2
  NONE: 805
  OTHER: 34
  REGISTRATION: 7
  SIDE_ACTIVITY: 24
  null: 396
M1 activity_type over active events created in the last 7 days
  NONE: 319
  OTHER: 33
  REGISTRATION: 3
  SIDE_ACTIVITY: 21
M1 ground-truth volume (rows created in the window)
  event_match_candidates, last 30 days: 487
    status=pending resolved_via=none: 487
  event_merges not undone, last 30 days: 0
  event_match_candidates, last 90 days: 1237
    status=accepted resolved_via=moderator: 56
    status=rejected resolved_via=ai_skill: 18
    status=accepted resolved_via=ai_skill: 16
    status=pending resolved_via=none: 947
    status=expired resolved_via=none: 200
  event_merges not undone, last 90 days: 170
M1 already-merged registration and announcement events (merged into another event, merge not undone, all time, counted once per event)
  REGISTRATION: 0
  ANNOUNCEMENT: 0
M2 registration and announcement pairs (EXACT and NEAR)
  by class, A type, account, post and date position
  EXACT ANNOUNCEMENT NEITHER DIFFERENT_POSTS AFTER: 1
  NEAR ANNOUNCEMENT NEITHER DIFFERENT_POSTS AFTER: 2
  NEAR ANNOUNCEMENT SAME_ACCOUNT DIFFERENT_POSTS AFTER: 1
  NEAR REGISTRATION NEITHER DIFFERENT_POSTS BEFORE: 2
  NEAR REGISTRATION SAME_ACCOUNT DIFFERENT_POSTS AFTER: 4
  NEAR REGISTRATION SAME_ACCOUNT DIFFERENT_POSTS BEFORE: 19
  by class and gap bucket (days)
  EXACT 15-90: 1
  NEAR 15-90: 21
  NEAR 3-14: 1
  NEAR over-90: 6
  by class and place
  EXACT UNKNOWN: 1
  NEAR DIFFERENT: 25
  NEAR UNKNOWN: 3
  by class and redundant
  EXACT NO: 1
  NEAR NO: 28
eligible pairs (EXACT, account not NEITHER, DIFFERENT_POSTS): 0
EXACT pairs on the SAME_POST (an extraction issue, not labelled): 0
A events with more than one eligible pair: 0
M2 other activity types (counts only, no decision; RACE_PACK_COLLECTION is for reference, Story 11.10 handles it)
  TECHNICAL_MEETING: active events 0, EXACT pairs 0, NEAR pairs 0
  AWARDING: active events 0, EXACT pairs 0, NEAR pairs 0
  SIDE_ACTIVITY: active events 24, EXACT pairs 8, NEAR pairs 5
  OTHER: active events 34, EXACT pairs 10, NEAR pairs 54
  RACE_PACK_COLLECTION: active events 0, EXACT pairs 0, NEAR pairs 0
```

**O2. `sample --seed 20261224` (the owner's run).** Eligible 0, sampled 0; the labels file holds its header only.

- labels file sha256: `0fe7af19c2d3f2fbffa499747ebcd257f1af24bafc196ac3fcbd3d859c4a1187`
- scores file sha256: `6307788ac7bf22f45ab76245260bb5e7956a0026357b67b6deebf93a2b480102`

With 0 eligible pairs there is nothing to label. `route` on these two files (run by the session, local files only) printed **NOT MATERIAL**: AD-30 no change; AD-63 counts in Status, Q1 recommendation stands; PRD none; follow-up none. O3 to O5 stay unticked: they are the owner's.

**TEST run of the `--include-ended` path (2026-12-24, not part of the measurement).** `counts`, `sample` and `route` completed; `route` printed `TEST RUN` and `NO ROUTE`. It gave 0 eligible and 0 sampled pairs, so labelling was not exercised: the live REGISTRATION and ANNOUNCEMENT events (7 and 2) are all still active, so there was no ended one to add. Seen in this mode only: the EXACT and NEAR totals of the five other activity types print 0, because the ended-included pair base holds REGISTRATION and ANNOUNCEMENT events only. **Fixed the same day** (owner: 'perbaiki yang perlu diperbaiki'): ended events are now added to the active set instead of replacing it; a re-run of `counts --include-ended` gave the same totals as the normal run. Local run of the test file on a throwaway Postgres: 20 of 21 pass; the one failure is a symlink step that Windows refuses (EPERM); lint passes.


## Dev Notes

### Architecture and technical constraints

- **A local, owner-run, read-only operator script, not application code.** It lives in `apps/backend/scripts/` beside `count-display-flag-drift.ts` and `measure-city-check.ts`, which are its two precedents: pure counting and formatting functions over injected rows, a thin reader, a `main()` that imports the database client only when run, a `require.main === module` guard. No Lambda imports it. It belongs in neither `packages/domain` (it is not reusable production logic; every rule it needs already exists there and is **called**, not copied) nor the web.
- **Reuse, never re-implement** (`project-rules/backend-database.md`): name normalisation (`normalizeEventNameForMatch`), the day gap (`minScheduleDayDifference`), venues (`hasVenueMatch`, never a second venue-string comparison), links (`hasSharedEventLink`, `normalizeEventLinkUrl`, `readStoredEventLinks`), the active-event selector (`buildActiveEventCondition`, Story 0.55: "never write an `AT TIME ZONE` or a cutoff date in a script"), the read-only wrapper and the RLS refusal (`runInReadOnlyTransaction`, `assertRoleBypassesRls`, `DedupReviewRoleError`), `describeUnexpectedFailure` for the failure line, `ACTIVITY_TYPES` (`packages/domain/src/events/extraction-facts.ts`) and `SCHEDULE_STAGES` (`@festgrid/shared-types`) for the closed lists.
- **Soft delete (AD-8):** the active-event set uses `buildActiveEventCondition`; the M set uses the `activeOnly(events)` form through the same module (never a hand-written `isNull(events.deletedAt)`: the backend's `lint:invariants` pass fails on it). `merged_into_event_id IS NULL` is added on M as the spec says (a merge also sets `deleted_at`).
- **Jsonb trap:** `events.links` is a jsonb string holding the array when written through Drizzle; read it with `readStoredEventLinks`, which accepts both forms. Any raw SQL over it must unwrap with `#>> '{}'` first; this script has no need for raw SQL over it.
- **pg_trgm:** `similarity()` is unqualified; `runInReadOnlyTransaction` sets `search_path` to `public, extensions`, which is where Supabase installs `pg_trgm`. A local database with it in `public` is fine too.
- **Privacy (public repository, public Actions logs):** counts only on stdout; names and URLs only in the two private files; no real data in the story file, the test, a comment or a log. Fixtures are fictional (`Fixture Fun Run 2090`, `fixture-account-a`, URLs on `https://example.test/p/...`), and event dates in 2090 so they are active at any real "now" (the precedent of `count-display-flag-drift.test.ts`).
- **Why the sample step is local-only:** the labels file holds real post URLs and event names; a GitHub Actions artifact or log of a public repository is world-readable. Both runs are therefore made from the owner's machine (see "Role and connection"); neither runs on a GitHub runner.
- **Role and connection:** the owner's run route (owner, 2026-12-23) is the `backup_ro` login (BYPASSRLS, read only, session-mode pooler; `docs/infrastructure/3-database.md`) passed as `DATABASE_URL` for that one command from the owner's machine, for both the `counts` and the `sample` run; the script never reads `.env.local`. `readonly_2` may return 0 rows since the RLS migration; the RLS refusal makes that visible instead of reading as zero counts. The local link to production is slow (about 15 KB/s was measured for `pg_dump`): the script's queries are bounded reads (a few thousand rows), but the owner should expect minutes, not seconds.
- **State management and loaders:** none (no UI, no async user-facing process). No analytics events (AD-5 not triggered), no locale keys (AD-6 not triggered, no user-facing text). No reusable component or function that belongs in `packages/ui` or `packages/domain` (decided above). No cloud or external service is set up, so `SETUP_WALKTHROUGH.md` is not touched.

### Meanings fixed at story creation (the owner confirms or corrects them at the Pre-Coding Approval Gate)

Each one is a place where the proposal's Section 7 is short of a fully testable definition. None changes a decision of the owner; each is the plainest reading.

1. **Fill-rate base.** Section 7 says "events created since 2026-12-16 and in the last 7 days". A new event can be past by the time it is created (an extraction of an old post), so counting only active events could miss events the model did fill or not fill. The gate therefore reads the **live** events (not deleted, not merged) created in the last 7 days; the active-events figure is printed beside it. If the two bases fall on different sides of 90%, the owner reads the numbers.
2. **M1 item 7 dates.** "By status and `resolved_via` over the last 30 and 90 days" is read as: rows **created** in the period (`created_at`), grouped by status and `resolved_via`; merges **created** in the period and not undone.
3. **Date position and redundancy** use the span of all of the events' schedules (A: earliest start to latest end; M likewise), with the ±2-day tolerance of `DATE_WINDOW_DAYS`, written here as a script constant `POSITION_TOLERANCE_DAYS = 2` with a comment naming `DATE_WINDOW_DAYS` (import `DATE_WINDOW_DAYS` from `@festgrid/domain/events`; do not duplicate the number).
4. **`NEAR` uses the raw `COALESCE` strings, not the normalised keys** ("trigram similarity of the two `COALESCE` names above 0.5"), because that is the number the matcher's `similarity()` would give; EXACT uses the normalised keys because the proposal says so. A pair can be NEAR with `k(A) = k(M)` only if it is EXACT (EXACT wins).
5. **The five other activity types** get event counts (M1 item 6) and total EXACT and NEAR pair counts. The proposal says "counts only, no decision".
6. **The route is code, not a hand calculation.** AC 3 says the rule is "applied as written"; the `BOTH` split is the one place a hand calculation goes wrong, so the script computes it and a test covers every branch. The route mode reads only the files the owner already holds; it adds no new data.
7. **`place` has three values** (`VENUE_MATCH`, `DIFFERENT`, `UNKNOWN`) as in Section 7. `DIFFERENT` means both sides have a location text or coordinates and `hasVenueMatch` is false; this is deliberately weaker than the matcher's `hasVenueConflict` (a conflict needs far-apart coordinates). It is a column for the split, not a dedup signal.
8. **One pair per (A, M).** An A event with two eligible main events gives two pairs, both can be sampled, and the count of such A events is printed. A pair-level sample matches the rule's `n` (labels), as written.

### Current state of the files this story changes (read at story creation, against `ed9ec681`)

No existing file is modified. Two new files: `apps/backend/scripts/measure-core-name-dedup.ts` and `apps/backend/scripts/measure-core-name-dedup.test.ts`. Read-only references:

- `apps/backend/scripts/count-display-flag-drift.ts` and its test (the shape to copy): pure `count...` and `format...` functions, `db` imported inside `main()`, `process.exit(0)` at the end, a test using `assertLocalDatabase()`, fictional events dated 2090, cleanup in `test.after`, a read-only transaction asserted by a failing `update`, and a source test that the script does not import the client at the top.
- `apps/backend/scripts/measure-city-check.ts`: the injected-reader pattern with exit codes `EXIT_OK = 0`, `EXIT_FAILED = 1`, `EXIT_REFUSED = 2`, an id print cap, "never a text, a name or a place".
- `apps/backend/src/lib/events/dedup-review-export.ts`: `runInReadOnlyTransaction` (`REPEATABLE READ, READ ONLY`, `SET LOCAL search_path TO public, extensions`) and `assertRoleBypassesRls` (`SELECT (rolbypassrls OR rolsuper) ... WHERE rolname = current_user`; throws `DedupReviewRoleError`); `apps/backend/src/dedup-review-export.ts` (`describeFailure`; `describeUnexpectedFailure` from `lib/events/dedup-review-failure.js`).
- `packages/graphql-select/active-sql.ts`: `buildActiveEventCondition(instant, eventsTable)` (a live event with an active schedule; the instant is an ISO string).
- `packages/domain/src/events/match-scoring.ts`: the signatures listed in the Architecture notes (read only; **not edited**); `DATE_WINDOW_DAYS = 2`.
- `apps/backend/src/lib/events/event-account-match.ts`: `buildEventAccountMatchCondition(accountId)` (an `EXISTS` over `event_posts` and `post_account_associations`, any of the four roles) and `event-account-match-ratchet.test.ts` (scans `apps/backend/src` for a raw `FROM post_account_associations`; `scripts/` is outside its scan, but the script follows its intent).
- `packages/database/schema.ts`: `events` (`eventName`, `coreEventName`, `activityType` plain text, `links` jsonb, `postId`, `mergedIntoEventId`, `deletedAt`, `createdAt`), `schedules` (`eventStartDate` and `eventEndDate` are `date`, `stage` text, `location`, `latitude`, `longitude`), `eventPosts`, `posts` (`postUrl`, `publishedAt`), `postAccountAssociations`, `eventMatchCandidates` (`status`, `resolvedVia`, `createdAt`), `eventMerges` (`createdAt`, `undoneAt`).

**What must be preserved:** the dedup matcher, scoring, the AI floor and every other script are untouched; the script must not change a database row, an env variable, a workflow or a document.

### Data Type Compatibility & Migration Requirements

**No changes required.** No schema, GraphQL, API contract or shared type changes; the script reads existing columns (`events.activity_type` and `core_event_name` are plain `text`, nullable; `schedules.event_start_date` and `event_end_date` are `date`, returned by the driver as `YYYY-MM-DD` strings, which is what `minScheduleDayDifference` expects; `events.links` is the jsonb string trap handled by `readStoredEventLinks`). No migration, no backfill, no rollout concern. Verification: the tests run the readers against the local database with fixtures of each shape (a null, blank and whitespace core; a case-variant and an unknown activity type; a links value stored as a jsonb string; a schedule with a null end date) and assert the printed counts.

### Architecture & UX Gate Findings

- **Epic 11 readiness report** (`epic-readiness/epic-11-readiness.md`, swept 2026-11-27) predates this story (it was added 2026-12-23), so it does not cover it. The lightweight guard was applied: Gate 1 and Gate 3 were checked fresh for this story only, inline, against the code read above.
- **Gate 1 (architecture and infrastructure): no gap.** No API surface, no external service, no queue or Lambda, no IaC; a local read-only script that touches no write path. One observation, not a gap of this story: the "backup_ro through the GitHub runner" route named in the proposal has **no workflow that runs an arbitrary script** (the existing `dedup-review-export.yml` runs only its own export). The owner decided on 2026-12-23 that both runs are made from the owner's machine with the `backup_ro` login as `DATABASE_URL` for that one command, and that **no GitHub runner workflow** is added.
- **Gate 2 (UI complexity and reusability): not applicable.** No screen, no component, no hook.
- **Gate 3 (foundational and cross-cutting dependencies): no gap.** Every dependency exists and is done: the active-event selector (Story 0.55), the read-only wrapper and RLS refusal (AD-45's export), the domain matching functions, the core name and activity type columns (Stories 11.4 and 11.11). No i18n, analytics or shell dependency.
- **New prerequisite stories added to `sprint-status.yaml`:** none.

### Previous story intelligence

- **Story 11.16** (`measure-city-check.ts`, Task 2.3): the owner reads the measurement before the change is released; the script prints counts and ids, imports no connection at load, and injects its reader so a test needs no database for the counting. Review rounds on that story caught: output that carried more than counts, guards that were missing, hardened parsing of the owner's answer files, and test hygiene. Apply the same: parse the owner's files strictly, refuse rather than guess, never print text.
- **Story 11.11** (`count-display-flag-drift.ts`): pages of event ids (`PAGE_SIZE = 200`), a read-only transaction proven by a failing write in the test, the test cleans what it creates, and exit 0 whatever the count. This story's exit codes differ (0, 1, 2) because it has refusals.
- **Story 11.10 / 11.11 backfill** (`backfill-race-pack-links.ts`): the proposal and `deferred-work.md` record the exact-case activity-type comparison gap; this story compares `upper(trim(...))` and **counts** case variants (M1 item 6), which is exactly the evidence that gap needs.
- **Test hygiene (testing.md):** the row-count ratchet fails a backend test run that leaves any row. The fixtures insert `events`, `schedules` (cascade), `posts`, `social_media_account_profiles`, `post_account_associations`, `event_posts` (cascade from events and posts), and possibly `event_match_candidates` and `event_merges` (cascade from events); delete every one of them in `test.after`, in dependency order, by the ids the test created, never by a blanket delete.

### Git intelligence

The last commits touching `apps/backend/scripts` are the Story 11.16 series (`feat(11.16)` then review-round `fix(11.16)` commits): the measurement script and its test were hardened over three review rounds, mostly output hygiene and strict parsing, which is what the Testing Requirements here pin from the start. `ed9ec681` is the decisions-file commit of this batch; `7da6006d` merged the planning PR #411 (the proposal, `epics.md` rows, the board rows). No dependency or library change is needed.

### Latest technical information

No external library, API or version question: `postgres` (postgres.js), `drizzle-orm`, `node:crypto`, `node:fs` and `node:test` are already used by the sibling scripts at the repository's pinned versions. PostgreSQL `pg_trgm` `similarity()` is the function the matcher already uses. No web research was needed.

### References

- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-23-dedup-core-name-clue.md`: Section 1 (items 3, 8, 9 and the owner decisions D1 and D2), Section 2.2, Section 3 (table row 11.32), **Section 7** (M1, M2, the sample, the decision rule, the route table), Section 9 (assumptions 9 and 10, Q-g, Q-h, Q-i).
- `_bmad-output/planning-artifacts/epics.md`: "Story 11.32" (line 7033).
- `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-32.md` (decisions D1, D2, the no-`apps/` rule, the review rule).
- `_bmad-output/project-rules/backend-database.md` (the dedup entry points, venue text rule, the jsonb traps, the read-only export), `security.md`, `testing.md`.
- Spine AD-30 Rule 7 (the planned rule B, item 8 on activity-mismatched pairs), AD-45, AD-60, AD-63 Q1 and Rules 2, 3, 6; PRD Sections 3.7 rule 4 and 3.20: read, not edited.
- `_bmad-output/planning-artifacts/story-content-structure.md`, `story-split-gate.md`.

## Global Rules References

- `_bmad-output/project-context.md` and the area files `project-rules/backend-database.md`, `security.md`, `testing.md` (read at creation; `apps/backend/CLAUDE.md` makes them mandatory for this path).
- `_bmad-output/planning-artifacts/story-content-structure.md` (this file's section order and status vocabulary).
- Architecture spine `festgrid-architecture-spine.md`: AD-8 (soft delete), AD-30 Rule 7 and Rule 9 (dedup, read only), AD-45, AD-60 Rule 5 (core names are matching inputs, never displayed or logged as text), AD-63 (read only).
- `docs/infrastructure/index.md` and `3-database.md` (read-only roles; `backup_ro`, BYPASSRLS), `7-event-dedup.md` (the matcher this story measures around; **not** updated: no dedup flow changes, so `diagrams/event-dedup-flow.html` is not touched).
- `CLAUDE.md` sections 5 (post URLs: chat only, never in repo files; the story file has none) and 6 (status moves and pull requests).

## Implementation Plan (Rule-Compliant)

**File Change Plan**

| File | Change |
|---|---|
| `apps/backend/scripts/measure-core-name-dedup.ts` | **New.** Pure counting and formatting, readers, sample draw and file writers, route rule, entry point. |
| `apps/backend/scripts/measure-core-name-dedup.test.ts` | **New.** Pure tests and local-Postgres integration tests (fictional fixtures, cleanup in `test.after`). |
| `_bmad-output/implementation-artifacts/11-32-...md` (this file) | Dev Agent Record and checkboxes only; the owner's run record goes into "Owner steps" by the owner. |
| `_bmad-output/implementation-artifacts/sprint-status.yaml` | Status row only, as the workflow directs. |

Nothing else. In particular **not** `match-event-to-existing.ts`, `match-scoring.ts`, anything under `packages/`, `epics.md`, the spine, the PRD, a workflow or `docs/`.

**Rule Mapping**

| Decision | Rule |
|---|---|
| Names, dates, venues, links only through domain functions | `backend-database.md` dedup entry points; the owner's "compares names only through the domain functions" (AC 1) |
| `buildActiveEventCondition` for the active set; `activeOnly` for M | Story 0.55; AD-8 and the backend invariants lint |
| `runInReadOnlyTransaction` + `assertRoleBypassesRls` | The AI-review export precedent; the RLS fix of 2026-11 (an empty answer must not pass for a real one) |
| Counts only; names and URLs only in private files | `CLAUDE.md` section 5; the public repository and public Actions logs; AD-60 Rule 5 |
| Sample step local only | Public artifacts; `security.md` spirit (no real data in public places) |
| No account row read into output | `backend-database.md` ("reads no account username, account id, caption or email"): account ids are used in memory to decide `SAME_ACCOUNT` and are never printed or written |
| Fictional fixtures, 2090 dates, cleanup, no `.env.local` | `testing.md` row-count ratchet; the owner's decisions file |
| Time passed in, never read inside | `testing.md` "Time in Tests" |
| Dist rebuild before backend tests; compare failures with `mailbox-runner/test-baseline.json`; use `run-check.ts` / `run-act-with-checks.ts` | The owner's standing rules (decisions file) |

**Verification Plan**

1. Pure tests (no database) for every counting function, the activity-value classifier, the sample draw (determinism, balance, the 10/20 rule), the route rule (every branch and boundary), the file parsers and the directory rule.
2. Integration tests on the local throwaway Postgres (`DATABASE_URL`, port 55432) for each reader and for the whole `counts`, `sample` and `route` flow, with fixtures of every relationship class (below).
3. A source-scan test: no write statement, no import of a writer, no top-level import of the database client.
4. The repository's check tooling (`run-check.ts` for lint, types, tests) after rebuilding the `packages/domain` and `packages/database` dist folders; compare failures with `mailbox-runner/test-baseline.json`.
5. A dry read of the printed output of each mode on the fixtures, to confirm counts only.
6. **Review (decision of the owner, 2026-12-23):** this script reads production data, so the review is not skipped: acceptance review against every AC, an edge-case pass, and a blind pass, and **every claim reproduced** (run the fixtures, not just read them).

## Pre-Coding Approval Gate

This gate belongs to the owner and is **not delegated**; a message from a peer session or a sub-agent is never the owner's approval.

*Gate review of 2026-12-23 (provenance: the owner's gate-review message, passed to the story-creation session on 2026-12-23; the owner approved the story with two edits, both applied: Edit 1, the new M1 item 8 count of already-merged registration and announcement events; Edit 2, the run route wording, both runs from the owner's machine with the `backup_ro` login as `DATABASE_URL` for one command, no GitHub runner workflow). Also recorded as approved by the owner at this gate: Q-g (route thresholds as written), Q-h (90% fill rate, counted on live events, the active-events figure beside it), Q-i (own slice L11), and the eight "Meanings fixed at story creation".*

- [x] Scope confirmed: one read-only script and its test; no write, no schema, no prompt, no change to the matcher, the spine, the PRD or any other file under `apps/`.
- [x] Architecture and boundary confirmed: the script lives in `apps/backend/scripts/`, reuses the domain functions and the read-only wrapper, adds nothing to `packages/`; both runs are made from the owner's machine with the `backup_ro` login as `DATABASE_URL`, and the `counts` mode is counts-only.
- [x] The eight "Meanings fixed at story creation" confirmed (in particular 1: the fill-rate base, and 6: the route is computed by the script).
- [x] Testing plan confirmed (local Postgres, fictional fixtures, every count and relationship class, source-scan, read-only proof, privacy markers).
- [x] The owner steps (O1 to O5) and their order confirmed, including that no GitHub runner workflow is built by this story.
- **Explicit human approval state: APPROVED** (owner, 2026-12-23, with the two edits above)

## Testing Requirements

All tests in `apps/backend/scripts/measure-core-name-dedup.test.ts` (`node:test`, as the sibling scripts' tests), local database only (`assertLocalDatabase()` first), fictional fixtures, a fixed `now` passed into every function that reads the clock, cleanup in `test.after` of every row created (events cascade to schedules, event posts, suggestions and merges; delete posts, associations and account profiles by the ids the test made), the row-count ratchet must stay green.

- **M1 counts** (pure and DB): active vs deleted, merged and past events (an event with only past schedules is not active; a soft-deleted and a merged one are not); null, empty and whitespace-only cores; a core equal to the raw name exactly (E1), only after case/space folding (E1), only after `normalizeEventNameForMatch` (E2 but not E1: a year or bracket difference), and not equal; a one-token core and a two-token core; events created before `2026-12-16`, between that date and 7 days ago, and within the last 7 days, each with and without a core, on both bases (live and active), the fill-rate gate at 89.9% (FAIL), 90% (PASS) and with no event in the period (NO DATA); the activity-type distribution: null, blank, each of the eight values, a lowercase and a padded variant, an unknown token (`MYSTERY`), an unknown string with spaces and symbols (counted as `other (not printed)`, its text absent from the output); suggestions by status and `resolved_via` created 10, 60 and 100 days ago (inside the 30- and 90-day windows or neither) and a merge undone vs not undone. **M1 item 8 (already-merged registration and announcement events):** a `REGISTRATION` loser and an `ANNOUNCEMENT` loser with a not-undone merge are counted, each under its own type; a loser whose only merge was **undone** (`undone_at` set) is **not** counted; an event that is the **winner** of a merge is not counted; a loser of another activity type (`NONE`, `RACE_PACK_COLLECTION`, null) is not counted; a case variant and a padded value (`registration`, ` ANNOUNCEMENT `) is counted under its type; an event with two not-undone rows, or a not-undone row after an undone one, counts once; a merge older than 90 days still counts (all time); the count does not change the eligible-pair count, the sample or the route.
- **M2 pairs**: an EXACT pair (same normalised core, two tokens), one-token keys (no EXACT), a NEAR pair above 0.5 and one at or below it (the database `similarity()`), a pair outside the 120-day window, an M that is not active but live (still in M), an M that is deleted or merged (not in M), an M with a non-`NONE` activity type (not in M), an A that is not active (not in A), a core-vs-raw key mix (A with a core, M without).
- **Every relationship class**: `account` (`SAME_ACCOUNT`, `SHARED_LINK` with a link stored as a jsonb string and one with a query string and trailing slash that normalises equal, `BOTH`, `NEITHER`; a test that the bulk account read equals `buildEventAccountMatchCondition` on the fixtures), `post` (`SAME_POST`, `DIFFERENT_POSTS`), `gap_bucket` (0, 2, 3, 14, 15, 90, 91 days at each boundary), `a_position` (`BEFORE`, `OVERLAP` including exactly ±2 days, `AFTER`, multi-day spans), `place` (`VENUE_MATCH` by equal text and by coordinates within 150 m, `DIFFERENT`, `UNKNOWN`), `redundant` (`YES` for a `registration` stage on a `REGISTRATION` A, `YES` for `announcement` on an `ANNOUNCEMENT` A, `NO` for the wrong stage, `NO` for a date outside ±2 days).
- **Other types**: `TECHNICAL_MEETING`, `AWARDING`, `SIDE_ACTIVITY`, `OTHER`, `RACE_PACK_COLLECTION` events counted, with total EXACT and NEAR pair counts and no relationship output.
- **Eligible pairs and `SAME_POST`**: eligible excludes `NEITHER` and `SAME_POST`; the SAME_POST count is printed; the count of A events with more than one eligible pair.
- **Sample**: fewer than 5, 10, 19 and 20 and 40 eligible pairs (all vs 20); balance with plenty of both types, with only one type, and with 3 of one type; the same seed and data give the identical sample twice; a different seed gives a different order; the sample is a subset of the eligible pairs.
- **Files**: the directory rule (a temp directory outside the repository: accepted; a directory named `private` inside it: accepted; any other repository directory: refused with exit 2 and nothing written); `wx` (a second run into the same directory refuses); the labels file has exactly the six columns and the fixtures' names and URLs and no score, class, type, date or id (assert the header and that no relationship token such as `EXACT`, `SAME_ACCOUNT` or `REGISTRATION` appears in it); the scores file has the header line and the columns of AC 2; tabs and newlines in an event name become spaces; the printed sha256 equals the file's.
- **Route rule** (pure): NOT MATERIAL at eligible 4 (and not at 5), LEAVE SEPARATE at exactly 30% UNRELATED (and not at 29%), MERGE at exactly 80% SAME with zero UNRELATED (and not with one UNRELATED, and not at 79%), LINK at exactly 50% ACTIVITY, the order of evaluation (a set that is both LEAVE SEPARATE and LINK gives LEAVE SEPARATE; a set that is NOT MATERIAL by eligible count wins over everything), `UNSURE` excluded from `n`, `n = 0`, `BOTH` with each column splitting (date position first, then place, then redundant), a class of 4 labels (too small) and of 5 (enough), a class with one UNRELATED (rejected), no separating column, and that the printed document-change text is the Section 7 table's text for each route. Parsers: a blank label, an unknown label, a repeated or missing index, a header that does not match: all refused, naming the index and no URL.
- **Privacy and safety**: markers in names, cores and URLs never appear on stdout/stderr of any mode (counts and sample; route reads only the files); a database failure prints the class and SQLSTATE only; the RLS refusal (use a role that cannot bypass, or inject a stub executor returning `bypass: false`) exits 2 with the fixed message and no counts; the unset `DATABASE_URL`, an unknown mode, a missing `--seed` and a non-integer seed exit 2 before any connection; a write inside the script's transaction fails (a read-only proof as in `count-display-flag-drift.test.ts`); the source-scan test (no `insert`, `update`, `delete`, `drop`, `alter`, `truncate` of a table, no import of `resolve-suggested-match`, `merge-events` or a writer, no top-level `db/client` import).
- **Not run in CI as a prod check:** nothing in this story connects to production; the owner steps are outside the tests.

## Deliverables Checklist

- [x] `apps/backend/scripts/measure-core-name-dedup.ts` with the three modes (`counts`, `sample`, `route`)
- [x] `apps/backend/scripts/measure-core-name-dedup.test.ts`
- [x] The exact command lines for the owner's three runs recorded in the Dev Agent Record
- [x] Review done (acceptance, edge cases, blind pass, claims reproduced) and its patches recorded
- [ ] `sprint-status.yaml` row set by the workflow (never `done` by an agent)
- [ ] Owner steps O1 to O5 (the owner's, after the build; recorded by the owner)

## Out of Scope

- **Editing AD-30, AD-63, the PRD, `epics.md` or the slices file.** The route names the document changes; Planning (`bmad-correct-course` or `bmad-architecture`) makes them after the owner records the route. (D2)
- **Any change to the dedup matcher, scoring, the AI floor, the drain, the export** or any file under `apps/` other than the script and its test. Story 11.30 owns the clue.
- **A GitHub runner workflow** (`.github/workflows/...`, a new environment secret) for any mode. The owner decided on 2026-12-23: no GitHub runner workflow; both runs are made from the owner's machine.
- **Running the script on production** (the dev agent never does; Owner steps O1 to O5).
- **The Rule 9 restage story, the clue-code story and the `IDEA-261223-7pt` core-name correction.** They follow the route and the M1 counts; they are named by the route output, not built here.
- **Correcting any core name, activity type or event**; nothing is written.
- **Prompt, schema, fingerprint, migration, GraphQL, web or locale changes**: none (no replay gate: AD-61).

## Definition of Done

- All ten acceptance criteria satisfied, and each Section 7 measurement (M1 items 1 to 8, the gate line, M2 classes and columns, eligible and `SAME_POST` counts) printed as counts only.
- `measure-core-name-dedup.test.ts` passes on the local database, the row-count ratchet is green, failures compared with `mailbox-runner/test-baseline.json` show nothing new.
- Lint (including `lint:invariants`) and type checks pass for `apps/backend`; verified through `run-check.ts` / `run-act-with-checks.ts`.
- The review (acceptance, edge cases, blind pass, claims reproduced) is done and its open patches have gone to the owner with the answer recorded with its provenance.
- No file outside the two new files and the story's own bookkeeping changed; `origin/master` merged into the branch before the push.
- The owner's run (O1 to O5) is **not** part of the dev agent's Definition of Done; the story reaches `done` only when the owner decides, after recording the route.

## Completion Status

- Created 2026-12-23; status `ready-for-dev`. Ultimate context engine analysis completed - comprehensive developer guide created.
- The status moves to `in-progress` through the early status pull request (CLAUDE.md section 6) before any code, to `review` with the code, and never to `done` by an agent.
- Build done 2026-12-23 (dev agent): Tasks 1 to 7 ticked, status `review`. Open: the review of the script that reads production data (acceptance, edge cases, blind pass, claims reproduced; owner's rule, not done by the dev agent) and the owner steps O1 to O5, which stay unticked.

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (bmad-dev-story, 2026-12-23)

### Debug Log References

- Test file run through `run-check.ts --command` (tsx --test) on the local throwaway Postgres (port 55432): 19 tests, 0 failures. The same file through `scripts/run-tests-with-row-count-ratchet.ts` (GEOAPIFY_API_KEY set): 19 pass, ratchet silent (no row left behind).
- First red run: 5 of 13 failed (test-side mistakes: `events.location` is NOT NULL, `event_posts` and `event_match_candidates` unique keys in the fixtures, a `trimEnd()` that ate the empty last label cell, the route rule returns `NO SEPARATING COLUMN` rather than `BOTH` for unseparated mixes, a source-scan regexp that matched `createHash().update`). All fixed in the tests; no script behaviour changed for them.

### Implementation Plan / Completion Notes

**Shape.** One new module, `apps/backend/scripts/measure-core-name-dedup.ts`, beside its two precedents (`count-display-flag-drift.ts`, `measure-city-check.ts`): pure counting, pairing, sample, file and route functions over plain rows; thin readers over a `DbExecutor`; `runMeasure(io)` with injected `readOnly`, `now`, `log`, `error`; the real connection wired only by `openProductionConnection` under `require.main === module`. The module imports no database client at load; the shared read-only wrapper and the RLS check (`runInReadOnlyTransaction`, `assertRoleBypassesRls`, which drag in `db/client`) are imported dynamically inside `openProductionConnection`, after the arguments and `DATABASE_URL` are validated, so a refusal exits 2 before anything connects and before `env.ts` can throw for a missing URL. The script opens its own `postgres` client from `DATABASE_URL`, and ends it. `env.ts` (pulled in by that dynamic import) calls `dotenv.config` on `.env` files only (never `.env.local`) and does not override a `DATABASE_URL` already in the environment; no query goes through the shared `db`.

**Reuse, nothing re-implemented.** Names through `normalizeEventNameForMatch`; dates through `minScheduleDayDifference`; places through `hasVenueMatch`; links through `readStoredEventLinks` + `hasSharedEventLink`; the active set through `buildActiveEventCondition`; M through `activeOnly(events)` (never a hand-written `isNull(events.deletedAt)`); NEAR through the database `similarity()` over `unnest` pairs inside the read-only transaction (so the number is the one `findMatchingEvent` sees); tolerance through `DATE_WINDOW_DAYS` imported (`POSITION_TOLERANCE_DAYS`). The (event, account) pairs are one bulk read through the Drizzle table objects (`eventPosts` joined to `postAccountAssociations`); a test proves it equals `buildEventAccountMatchCondition` for every fixture event and account.

**Meanings the code had to fix beyond the story's list of eight** (none changes a decision of the owner):
1. *Redundant* ("M already has a schedule with stage `registration` / `announcement` within ±2 days of A's dates"): read as that M schedule's whole range lying inside `[A span start - 2, A span end + 2]`. Exactly 2 days counts as `YES`.
2. *A types in the pairing run*: every active event with `upper(trim(activity_type))` in the seven non-`NONE` values is paired (so the five other types get their EXACT and NEAR totals "from the same pairing run"); relationship tables, eligibility and the sample use `REGISTRATION` and `ANNOUNCEMENT` only.
3. *M window*: an M event qualifies when one of its schedule starts is within 120 days of any schedule start of any A event (read in SQL from the distinct A start dates); the pair needs the same relation between that pair's own schedules (a pair is generated only inside its own window).
4. *Fill-rate period "since 2026-12-16"* is the UTC instant `2026-12-16T00:00:00Z`; "last 7 days" is `now - 7 x 24 h`. The live-events read starts at the earlier of the two.
5. *M1 item 7*: `event_match_candidates` rows created in the window grouped by status and `resolved_via` (null printed `none`); merges created in the window and not undone. Item 8 counts distinct `event_merges.loser_event_id` with `undone_at IS NULL` per `upper(trim(activity_type))`, all time, any state of the event, no date window.
6. *Route and labels parsing*: labels are accepted in any case and trimmed (`same` = `SAME`); a labels row with the last empty cell dropped by a spreadsheet (5 cells) is read as a blank label and refused naming the index; a refusal in `route` (bad label, bad header, count mismatch, a directory inside the repository outside `private/`) exits 2. `NO SEPARATING COLUMN` is returned instead of `BOTH` when no column separates (the story's own wording), and the class table is printed for both.
7. *Exit 2 also* for an existing sample file in `--out` (never overwritten) and for an unreadable-by-rule labels or scores file; exit 1 for a database failure (class and SQLSTATE only, via `describeUnexpectedFailure`) or a missing file.
8. *Seed*: an integer, optionally negative, at most 15 digits. The generator is mulberry32 over `seed >>> 0`.

**Known cost, for the owner's expectation.** The NEAR test runs the database similarity over every (A, M) candidate pair inside the 120-day window (not EXACT), in chunks of 1000 pairs, one query per chunk. On production this can be tens of thousands of pairs over a slow link: expect minutes, as the Dev Notes say. The sample step repeats the pairing (no shared state between runs).

**Command lines for the owner** (run from `apps/backend`; PowerShell shown; `DATABASE_URL` is the `backup_ro` URL, set for that one command only, each step after the owner's go-ahead):

```
$env:DATABASE_URL = '<backup_ro url>'; pnpm exec tsx scripts/measure-core-name-dedup.ts counts; Remove-Item Env:DATABASE_URL
$env:DATABASE_URL = '<backup_ro url>'; pnpm exec tsx scripts/measure-core-name-dedup.ts sample --seed <integer> --out <repo>\private\core-name-d2; Remove-Item Env:DATABASE_URL
pnpm exec tsx scripts/measure-core-name-dedup.ts route --labels <repo>\private\core-name-d2\core-name-d2-labels.tsv --scores <repo>\private\core-name-d2\core-name-d2-scores.tsv
```

**Output shape.** `counts`: the `M1 core-name content` block (items 1 to 6), the fill-rate lines on both bases, the gate line `fill-rate gate (...): PASS | FAIL | NO DATA (live events); active-events base: ...`, the `E2 share` line (with "expected benefit on old events is low" above 80%), the activity-type distribution twice, the ground-truth volume (item 7) and the already-merged block (item 8), then the `M2` tables (class x A type x account x post x position; gap; place; redundant), `eligible pairs`, the `SAME_POST` count, the count of A events with more than one eligible pair, and the five other types. `sample`: seed, eligible and sampled counts, the sha256 of each file, and a reminder to label first. `route`: the eligible count, the label counts and `n`, `ROUTE: <route>`, the class table for `BOTH` and `NO SEPARATING COLUMN`, and the Section 7 document changes (verbatim; a test compares each cell with the proposal file).

**Verification run.** `run-check.ts` lint (8 of 8 tasks) and build (8 of 8 tasks) unfiltered: pass. The new test file: 19 of 19, row-count ratchet clean. The full unfiltered test run: see Completion Notes List.

### Completion Notes List

- Counts only on stdout: tests assert that a marker string present in every fixture name, core, URL and in the account data appears in no line of `counts`, `sample` or a failure message, and appears in the labels file only (names and URLs) and the scores file only as ids (no URL, name or marker). The activity-type tokens of AC 8 are the only database strings printed.
- Read only: the source-scan test finds no write call, no `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER` or `TRUNCATE`, no import of a writer or of `match-event-to-existing` / `match-scoring`, no top-level import of the client or of the export module, no `.env.local` and no `dotenv` in the script; an `update` inside `runInReadOnlyTransaction` is rejected by the database.
- Files under `apps/` changed: only the script and its test. No file under `packages/`, no doc, no workflow.
- The owner steps O1 to O5 and the review of this production-reading script (AC and edge-case passes, blind pass, claims reproduced) are NOT done here.
- Full unfiltered `pnpm test -- --continue` through `run-check.ts` against `test-baseline.json` (2026-12-24): backend 4000 tests, 3957 pass, 37 fail; infrastructure (9 CI-wiring tests, e.g. `ci.yml has no job "ci"`) and web (1 test) also fail; the new file's 19 tests pass in that run. The failures are in the dedup-review workflow YAML tests, the golden request lock, KMS key handling, two ratchet scans of `read-jobs.ts` / `libphonenumber-js`, the CI wiring and one web cooldown test; none of them reads or imports the two files this story adds, and the diff touches nothing else. The baseline file is from 2026-12-01 (master `2297c44b`), so they read as new against it; they are not caused by this story, but I did not rerun them on a clean master to prove it. For the owner: compare with master before merging.

### File List

- `apps/backend/scripts/measure-core-name-dedup.ts` (new)
- `apps/backend/scripts/measure-core-name-dedup.test.ts` (new)
- `_bmad-output/implementation-artifacts/11-32-measure-core-names-and-registration-and-announcement-pairs-read-only-label-a-sample-route-the-merge-or-link-decision.md` (Status, Tasks, Dev Agent Record, File List, Change Log)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (the row)

### Change Log

- 2026-12-23: story created from `sprint-change-proposal-2026-12-23-dedup-core-name-clue.md` Section 7 (bmad-create-story).
- 2026-12-23: built `measure-core-name-dedup.ts` (counts, sample, route) and its 19 tests; status `review` (bmad-dev-story). Owner steps and the review of the production-reading script remain open.
- 2026-12-24: O1 and O2 recorded (counts only) and the `--include-ended` path run once on production, read only; route on the O2 files: NOT MATERIAL (0 eligible pairs). Status stays `review`.
- 2026-12-24: review round 2 on `--include-ended` (3 layers): a TEST run now writes its own file names (`core-name-d2-test-*.tsv`), tests now prove the ended pairs and the switch wiring. Status stays `review`.
- 2026-12-24: set `done` on the owner's instruction in the local session ('jika review sudah selesai set sebagai done dan merge'). Route: NOT MATERIAL (0 eligible pairs), so O3 has nothing to label and Section 7 asks for no document change or follow-up. O3 to O5 stay unticked; for Stories 11.31 and 13.1, read the fill-rate gate (PASS) and the route in the Owner run record above.
- 2026-12-24: code review (3 layers): route floor of 5 labels (owner) and 7 patches applied; status stays `review`; owner steps O1 to O5 open.
- 2026-12-24: after O1 and O2 gave 0 eligible pairs (NOT MATERIAL), the owner asked for a TEST switch: `counts` and `sample` accept `--include-ended`, which puts ended (live, not deleted, not merged) registration and announcement events into the pair base so the sample, labelling and route flow can be exercised on real shapes. The scores header gets ` scope=ended-included`, and `route` on such a file prints the label counts, `TEST RUN` and `NO ROUTE` (never a route, never document changes). M1 stays on the active base. It is not part of the D2 measurement; the real O1 to O5 stay as written. (owner, typed in the cloud session, 2026-12-24)

### Review Findings

Review of 2026-12-23 (bmad-code-review; Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three layers returned). Claims reproduced by the Acceptance Auditor: the test file passes 19 of 19 on the local database; `sample --seed -5` exits 0 and `route` then refuses the file. Rules read: this session and each reviewer read project-context.md, backend-database.md, security.md and testing.md (each reviewer's report ends with that line).

- [x] [Review][Decision] Route rule has no minimum number of labels — `decideD2Route` returns MERGE, LEAVE SEPARATE or LINK from any `n >= 1` once eligible is 5 or more (1 SAME and 4 UNSURE gives MERGE and prints the document changes; reproduced by the Edge Case Hunter). AC 3 states the rule "as written" (owner thresholds Q-g), so adding a minimum `n` changes the owner's rule. Options: leave as written, or add a floor (for example NO ROUTE below 10 decidable labels). **Resolved 2026-12-24 (owner, typed in the cloud session, relayed; decisions file `p-11-32.md`, "Relayed answer 2026-12-24"): floor of 5 decidable labels.** NOT MATERIAL (eligible below 5) is evaluated first; then `n < 5` prints NO ROUTE naming the floor, no document changes; `n >= 5` follows AC 3 unchanged. Applied: `MIN_DECIDABLE_LABELS` in `decideD2Route`, message in `formatRoute`, AC 3 item 1a, tests (n = 4 no route, n = 5 routes, NOT MATERIAL still first); test file 19 of 19. [apps/backend/scripts/measure-core-name-dedup.ts, decideD2Route]
- [x] [Review][Patch] Negative or over-32-bit `--seed` gives an unroutable or colliding sample — `parseArgs` accepts `-?\d{1,15}`, the scores header then reads `seed=-5`, which `parseScoresFile` (`seed=(\d+)`) refuses, so the owner labels a whole sample before `route` fails; seeds that differ by 2^32 draw the same sample (`seed >>> 0`). Restrict the seed to 0..4294967295 and add tests. [measure-core-name-dedup.ts:1011, :647, :491]
- [x] [Review][Patch] Output-directory guard accepts a repository folder whose name starts with `..` (for example `<repo>/..x/out`): `!relative.startsWith('..')` is true for `..x/out`, so files with real post URLs can be written inside the public repository outside `private/`. Use `relative === '..' || relative.startsWith('..' + path.sep)`; add a test. Applies to `--out`, `--labels` and `--scores`. [measure-core-name-dedup.ts:581]
- [x] [Review][Patch] The two sample files are not written atomically — if the scores write fails after the labels file is created, a rerun is refused ("already exists") until the owner deletes it by hand. Remove the labels file when the second write fails (or write both to temp names). [measure-core-name-dedup.ts, writeSampleFiles]
- [x] [Review][Patch] "Active events" per other activity type undercounts spelling variants — keyed by `classifyActivityValue`, while the EXACT and NEAR totals beside it use the canonical (trim, upper-case) type; key it by the canonical type so the two figures agree. [measure-core-name-dedup.ts, formatPairCounts and runCounts]
- [x] [Review][Patch] `parseScoresFile` does not check the header against itself — `eligible >= sampled`, `sampled = eligible` when eligible is below 20, `sampled = 20` otherwise; a mismatched labels and scores pair or an edited header flows into the NOT MATERIAL test. Refuse an inconsistent header. [measure-core-name-dedup.ts:647]
- [x] [Review][Patch] A labels file saved by a spreadsheet with a UTF-8 byte order mark is refused by the header check — strip a leading BOM in both parsers. [measure-core-name-dedup.ts, parseLabelsFile]
- [x] [Review][Patch] The comment on the NEAR similarity says it is "the number `findMatchingEvent` sees", but the matcher compares `events.eventName`, while the script compares core-else-name (as AC 1 specifies). Correct the comment; no behaviour change. [measure-core-name-dedup.ts, similarity reader]

Patches 1 to 7 applied 2026-12-24 on the owner's answer 'apply all 7' (typed in the cloud session, relayed); tests extended (negative and over-32-bit seed refused, `..x` folder refused, orphan labels file removed, header consistency, byte order mark); test file 19 of 19. Triage counts: 1 decision-needed (resolved and applied), 7 patch (applied), 0 defer, 14 dismissed. Dismissed (reason): sample may hold one A or M event twice (Meaning 8 fixes one pair per (A, M); the count of such A events is printed); position and redundancy over all schedules (Meaning 3); NEAR pairs not labelled (AC 2 samples EXACT only); NEAR pair count unbounded (known cost recorded in Dev Agent Record, owner expects minutes); `readMainEvents` parameter list, `Promise.all` on one connection, `as never` cast, no statement timeout (no failure scenario at the stated sizes); the `private/` rule trusts `.gitignore` (the story's own rule); test hardness items (global counts in a 2090 fixture, proposal-file coupling the story asks for, weak source scan with the read-only transaction as the real guard); `posts` soft delete (posts has no soft-delete filter in the sibling readers); informational rule notes.

#### Round 2: the `--include-ended` TEST switch (2026-12-24)

Commits `7a236f9c` and `a899a396` only. Blind Hunter, Edge Case Hunter and Acceptance Auditor all returned; the Auditor found no functional violation of the Change Log specification or the ACs.

- [x] [Review][Decision] TEST-run labels joined with a normal-run scores file print a real `ROUTE:` — only the scores header carries the TEST marker, `joinLabels` compares indexes only, and both runs write the same two file names (reproduced by the Edge Case Hunter with synthetic files; needs a mix-up of output folders). Options: give a TEST run its own file names, or leave as is. [apps/backend/scripts/measure-core-name-dedup.ts:528]
- [x] [Review][Patch] The integration test would pass if `--include-ended` added nothing: `pastSchedA` and `reg` already pair in a normal run, `pastA` has no main event it can match, and `added.every` is true on an empty list; add an ended-only pair and assert it [apps/backend/scripts/measure-core-name-dedup.test.ts:684]
- [x] [Review][Patch] Nothing tests that `runCounts` and `runSample` carry the switch through (TEST note, scores scope marker, M1 on the active base); dropping the marker in `runSample` would let a TEST sample give a real route [apps/backend/scripts/measure-core-name-dedup.test.ts]
- [x] [Review][Patch] The assertion `!out.includes('ROUTE: MERGE')` can never fail with an eligible count of 1 [apps/backend/scripts/measure-core-name-dedup.test.ts:322]
- [x] [Review][Patch] The usage block in the module header does not mention `--include-ended` [apps/backend/scripts/measure-core-name-dedup.ts:7]

Dismissed (6): SQL `upper(trim())` strips spaces only while the JS type check also strips tabs and newlines (TEST mode only, and AC 1 words the set as `upper(trim())`); duplicated label tally and repeated marker text (cosmetic); no eligible count in the TEST route output (the specification limits it to label counts, `TEST RUN`, `NO ROUTE`); wording of the mistyped-mode error; TEST note printed once at the top.

Resolved 2026-12-24 (owner: 'terapkan', in the local session): the decision is **option a** (a TEST run writes `core-name-d2-test-labels.tsv` and `core-name-d2-test-scores.tsv`) and all four patches are applied. Passing the two test-labelled and normal-scored paths to `route` by hand is still accepted: the names make the mix-up visible, they do not refuse it.
