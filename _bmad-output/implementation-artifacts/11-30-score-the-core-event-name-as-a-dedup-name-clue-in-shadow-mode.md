# Story 11.30: Score the core event name as a dedup name clue, in shadow mode

## Story Details

- Epic: 11 (Extraction and honest dates)
- Story ID: 11.30 (sprint-status key `11-30-score-the-core-event-name-as-a-dedup-name-clue-in-shadow-mode`)
- Status: done
- **Process tier:** Full (ingestion write path). **Where:** cloud (slice C10). **Depends on:** nothing open (Stories 11.4, 11.10 and 11.11 are done). Independent of Stories 11.14, 11.27 and 11.32. Story 11.31 (slice L10) and Story 11.35 (slice C12) build on this one.
- **Created:** 2026-12-24 (`bmad-create-story`, `claude-sonnet-5-5`). Backlog row: `CC-261223-ed3` (proposal; promoted by this story).
- **Source documents:** `epics.md` "Story 11.30" (the acceptance criteria are the contract); `sprint-change-proposal-2026-12-23-dedup-core-name-clue.md` Sections 1, 2.2, 4.1 (the rule), 6, 9; spine AD-30 Rule 7 (planned rule B, line 2123), AD-45 Rule 3, AD-60 Rule 5, AD-61; `docs/infrastructure/7-event-dedup.md`.
- **Decisions that bind this story** (tracked source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C10.md`, sections "For every story in this batch", "Shared references", "Story 11.30"):
  - **D1** (owner, 2026-12-23): the clue never lifts a pair to `high`.
  - Proposal Section 9, answered "setuju semua rekomendasi A": Q-a the AI review export carries numbers only (`coreNameSimilarity`, `coreLift`), never the core text; Q-d stage 2 is a backlog row only (`IDEA-261223-roc`) and is NOT built; Q-f the AI floor refuses a pair whose `mid` came only from the clue until Story 11.31 lifts it; Q-j the merge route's restage rule is not part of this story.
  - The existing scoring and matching constants and the race-pack path do NOT change. Today's candidate query, its row-based limit included, is NOT edited: the core-name search is used only when the switch is on.
  - **Delivery rules** (owner, standing): one code pull request, never merged by an agent, no auto-merge; no production database, no AWS, no writer credential, no paid scrape, no Gemini run; the repository is public (fictional fixtures only, no real post URLs, captions, account or event names in any committed file or PR text; stage named files only); use the repo's check tooling (`run-check.ts`, `run-act-with-checks.ts`), rebuild `packages/domain` and `packages/database` dist before backend tests, compare failures with `mailbox-runner/test-baseline.json`; merge `origin/master` (never rebase) before every push; the dev story leaves the story at `review`; it is set `done` after a code review with no open `[Review][Patch]` or `[Review][Decision]` item (owner, chat in the root session, 2026-12-24: "set done saat nanti selesai"; this replaces the earlier "never `done`").
  - **Parallel story 11.33 (slice C11)** edits `minScheduleDayDifference`, `buildDateAndLinkAdmission` and the date admission path. On a conflict in those files keep BOTH sides; an overlap of logic goes to the root session. In the barrel `packages/domain/src/events/index.ts` keep both sides' exports.
  - **The Pre-Coding Approval Gate is not delegated.** Only the owner answers it; a message from the root, a decider or a peer is not an approval.

## Story

As a visitor,
I want two posts about one event to be suggested as the same event even when one post frames the name differently,
so that fewer duplicates stay in the list; and the owner wants the clue measured in shadow first, because a wrong auto-link cannot be undone.

## Acceptance Criteria

Criteria 1 to 11 are the criteria of `epics.md` "Story 11.30", numbered as in the proposal (Section 4.2), with the owner's decisions above applied. Criteria 12 to 15 (marked *derived*) fix meanings the epic leaves open; "Meanings fixed at story creation" in Dev Notes gives the reason for each, for the owner to confirm at the Pre-Coding Approval Gate.

1. **The pure helper.** **Given** one pure helper in `packages/domain` (proposed `decideMatchTierWithCoreName`), **then** it returns today's `decideMatchTier` decision unchanged and the with-clue decision of the proposal's Section 4.1; when the clue does not apply it returns the reason as a `coreGate` code (`short-core`, `contradiction`, `activity-mismatch`, `no-anchor`, `outside-window`). The existing scoring and matching constants and the race-pack path are unchanged. [AD-30 Rule 7, planned rule B]
2. **Switch off = today.** **Given** `DEDUP_CORE_NAME_CLUE` is off (the default), **when** an event is ingested, **then** the decision used (tier, candidate, score, every signal and the write) is identical to today's: a ratchet test runs the fixture set through today's code path (a test-local reference copy of today's query and `decideMatchTier` call) and the new path and compares the used decision field by field. Today's candidate query, including its row-based limit, is not edited.
3. **Shadow, off.** **And** with the switch off the with-clue decision is still computed (a separate read-only core-leg query inside a savepoint) and logged; a failure there is caught, logged as `coreGate: 'shadow-error'`, and never aborts or changes the ingestion (a test forces the failure and proves the ingestion result and its transaction are intact).
4. **Switch on.** **Given** the switch is on, **then** the candidate query also finds candidates by the core name (`buildRacePackNameCondition`, moved to a shared name and reused; bare indexed columns left of `%`), its limit counts events, not event by schedule rows, and the with-clue decision is the one used. A test reads the SQL the query runs and proves both legs keep bare indexed columns left of `%`.
5. **Never `high`.** **And** the clue never produces `high`: a property test over generated inputs asserts it; named tests cover the D1 case and an indirect case.
6. **The log line.** **And** the `event_dedup_decision` line gains `shadowTier`, `shadowCandidateEventId`, `coreNameSimilarity`, `coreAdmitted`, `coreLift`, `coreGate` and `coreNameClue`, numbers, ids and codes only; a test fails if a name, a core name or an account id appears in the line. [AD-60 Rule 5]
7. **One helper everywhere; export and floor.** **And** the backlog drain and `evaluateBacklogRow`, the AI review export (through `evaluateBacklogRow`) and the moderator re-extract preview and Apply (through `evaluateIngestionMatch`) call the same helper; a source-scan test finds no second tier derivation. The export's evidence gains `coreNameSimilarity` and `coreLift` (a number and a boolean, never the core text), so `evidenceHash` changes once: pending pairs read as `stale-evidence` once, and the skill's reader (`dedup_report.py`) changes in the same pull request (`schemaVersion` stays 1, as `project-rules/backend-database.md` says). The AI floor refuses a pair whose `mid` came only from the clue (`coreLift: true`) until Story 11.31 lifts it. [AD-45 Rule 3, planned clause]
8. **Evaluation mode.** **And** a read-only evaluation mode on the drain script (`--core-name-shadow --evaluate-only`, SELECT only) re-scores active in-window pairs of existing events as ingestion would with the clue on, and prints counts by `coreGate` and by tier change plus a list of pairs **by event id only**; it refuses a role that cannot bypass row level security (`assertRoleBypassesRls`). No session runs it against production.
9. **The switch.** **And** the switch is read in one place (`apps/backend/src/env.ts`, `=== 'true'`), set by the stack with the default `'false'` (`process.env.DEDUP_CORE_NAME_CLUE || 'false'`, the `TIER_MERGE_ENABLED` pattern) on every Lambda whose code runs the matcher (the Ingestor, the AI-processor Lambda that runs the re-extract preview and the API Lambda that runs the re-extract Apply: found by a search, listed in Dev Notes), and passed from the repository variable by the deploy job in `ci.yml`; an infrastructure test pins each Lambda's default.
10. **Integration cases.** **And** local-Postgres integration tests with fictional fixtures cover eight cases, among them each `coreGate` code and null and empty cores (identical to today when core equals raw on both sides).
11. **Coverage and documents.** **And** `packages/domain` stays at 100% coverage; `docs/infrastructure/7-event-dedup.md` (the clue, the switch, the new log fields, a Logs Insights query for `coreLift` and `coreGate` counts, the evaluation mode), `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html` and its status section, and `_bmad-output/project-rules/backend-database.md`'s dedup note are updated; AD-30's `[PLANNED: Story 11.30]` marks become `[BUILT, switch off]`. No prompt, schema or fingerprint change (AD-61: "a code rule that leaves prompt text and schema identical needs no gate"); no migration (`idx_events_core_event_name_trgm` exists).
12. *(derived)* **The helper's contract.** The helper takes `MatchDecisionInput` plus the two core names, the two activity types and `coreNameSimilarity: number | null`, and returns `today` (the exact `decideMatchTier` result), `withClue` (the final tier after the D1 cap, with the clue's score), `coreGate` (`null` when every gate holds) and `coreLift`. `coreNameSimilarity: null` means "the clue is not evaluated": `withClue` equals `today` and `coreGate` is `null`. The caller, not the helper, picks which of the two is used (the switch). `decideMatchTier` and the score functions are called by production code **only** from this helper (AC 7's source scan names the allowed files).
13. *(derived)* **Switch off, the used path is the helper's `today`.** With the switch off, every ingestion path (including the race-pack path and its ordinary fallback) uses `today`; with it on, ingestion, `evaluateBacklogRow` and the preview and Apply use `withClue`. The race-pack search (`findRacePackMatch`) keeps its own query and window and uses `today` in both modes (it already reads the core name); the clue applies to the ordinary search only.
14. *(derived)* **The AI floor reason.** The floor returns the new reason `core-name-only` when `signals.coreLift` is true and `signals.tier` is `mid`; it is added to `DedupReviewSkipReason`, to the reader's `FLOOR_REASONS` and to the runbook list. An attended `accept-override` (FIND-124) is unchanged (it skips the floor by design).
15. *(derived)* **Documents and the board.** AD-30's mark and the doc edits of AC 11 are made by this story and no other planning document is edited (the PRD Section 3.7 sentence, the proposal and `project-context.md`'s planned-changes block stay for the owner). The backlog row `CC-261223-ed3` is promoted (Section "Backlog promotion" in Dev Notes).

## Tasks / Subtasks

- [x] **Task 1: the pure helper in `packages/domain`** (AC: 1, 5, 12)
  - [x] 1.1 New `packages/domain/src/events/core-name-match.ts` (+ `core-name-match.test.ts`): `decideMatchTierWithCoreName`, the activity-compatibility function (`areActivityTypesCompatible`), the core-input function (reuse `selectRacePackNameInput`, or rename it and keep the old name as a delegate; behaviour unchanged), the gate codes type (`CoreNameGate`), the with-clue decision as AC 1 and Dev Notes "The helper" say. Export from `index.ts` (keep 11.33's exports).
  - [x] 1.2 Unit tests at 100% lines, branches, functions: each gate code; null and empty cores; core equal to raw; the D1 case and the indirect case; `coreNameSimilarity: null`.
  - [x] 1.3 Property test (seeded generator, no new dependency): over several thousand generated inputs the clue never gives `high`, never lowers today's tier, and with a gate failing or `coreNameSimilarity: null` the result equals `today`.
  - [x] 1.4 `public-api.test.ts` / coverage badge only if the barrel check or the badge needs it (`pnpm coverage:badge`; commit the badge if coverage moves).
- [x] **Task 2: the shared core-name condition and the candidate search** (AC: 2, 3, 4, 13)
  - [x] 2.1 Move `buildRacePackNameCondition` to a shared name (proposed `buildCoreNameCondition`, new `apps/backend/src/lib/events/core-name-condition.ts`, with the candidate-core expression and the core similarity expression beside it); `findRacePackMatch` and the existing race-pack test import it from there. The SQL is unchanged byte for byte for the race-pack path.
  - [x] 2.2 Refactor `scoreCandidates` so the per-candidate evaluation (load candidate, organizer, links, day diff, helper call) is one function used by both the used path and the shadow path; the used path with the switch off must produce the same `MatchResult` as today (AC 2).
  - [x] 2.3 The with-clue query (switch on): same admission, exclusions and same-source-post guard, grouped per event, the limit counts **events**.
  - [x] 2.4 The shadow query (switch off): read-only, inside a savepoint, errors caught (`coreGate: 'shadow-error'`); today's query is not touched. *(Built as a nested `tx.transaction`, a savepoint in postgres.js; see Dev Agent Record, finding 1.)*
  - [x] 2.5 `findMatchingEvent` keeps its signature and result (existing tests untouched); a sibling function returns the match **and** the clue data for the log; `evaluateIngestionMatch` returns the clue data on its evaluation object; `writeIngestionDecision` hands it to the log builder.
- [x] **Task 3: the switch and the log line** (AC: 6, 9)
  - [x] 3.1 `env.ts`: `dedupCoreNameClue: process.env.DEDUP_CORE_NAME_CLUE === 'true'` (interface comment like `tierMergeEnabled`); no other file reads `process.env.DEDUP_CORE_NAME_CLUE` (a source-scan test).
  - [x] 3.2 `build-dedup-decision-log.ts`: the seven fields; the log test for AC 6 (a fixture whose names, core name and account id are unmistakable strings, asserted absent from the serialised line).
  - [x] 3.3 `festgrid-backend-stack.ts`: `DEDUP_CORE_NAME_CLUE: process.env.DEDUP_CORE_NAME_CLUE || 'false'` on the Ingestor, AI-processor and API Lambdas; `ci.yml` prod deploy step passes `${{ vars.DEDUP_CORE_NAME_CLUE }}`; the infrastructure test (pattern of the `TIER_MERGE_ENABLED` test: exactly three Lambdas carry it, named, default / empty / `true`).
- [x] **Task 4: lockstep readers** (AC: 7, 14)
  - [x] 4.1 `drain-match-backlog.ts`: split a stored-pair evaluation function out of `evaluateBacklogRow` (needed by Task 5), compute `coreNameSimilarity` with the same `similarity()` call, call the helper; `BacklogEvaluation` gains the clue fields; `decide`-from-switch reads `env.dedupCoreNameClue`.
  - [x] 4.2 `dedup-review-export.ts` and `packages/domain/src/events/dedup-review-evidence.ts`: `signals.coreNameSimilarity` and `signals.coreLift` (the evidence hash covers them by construction). Keep the evidence free of the matching-input words that `race-pack-window-isolation.ratchet.test.ts` forbids (`coreEventName`, `core_event_name`, `activityType`, `activity_type`), including in comments.
  - [x] 4.3 `packages/domain/src/events/dedup-review-apply.ts`: the floor reason `core-name-only` and its tests; `.claude/skills/moderator-dedup-review/dedup_report.py` (`validate_signals` requires the two new signals, `FLOOR_REASONS`, the printed signals line and the evidence section) and `test_dedup_report.py` fixtures.
  - [x] 4.4 A source-scan test (ratchet): no production file under `apps/backend/src` other than the helper's callers named in the test calls `decideMatchTier`, `computeMatchScore` or `classifyMatchTier` directly; a negative control proves the scan can fail.
- [x] **Task 5: the evaluation mode** (AC: 8)
  - [x] 5.1 New `apps/backend/src/lib/events/core-name-shadow-evaluation.ts` (+ test): enumerates active in-window pairs, evaluates each through the stored-pair function of Task 4.1 with the clue on, returns counts by `coreGate`, counts by tier change and the id-only list.
  - [x] 5.2 `apps/backend/src/drain-event-match-backlog.ts`: `--core-name-shadow` (valid only with `--evaluate-only`; `--moderator-id` not required in this mode), runs in `runInReadOnlyTransaction`, calls `assertRoleBypassesRls` first, prints the report; argument tests.
- [x] **Task 6: tests on local Postgres** (AC: 2, 3, 4, 5, 10)
  - [x] 6.1 `match-event-to-existing.core-name.test.ts` (new): the ratchet of AC 2 over the fixture set, the forced shadow failure of AC 3, the query shape of AC 4, the eight cases of AC 10, the D1 and indirect cases at the database level, the per-event limit (one event with several matching schedules does not crowd out other events).
  - [x] 6.2 Existing suites stay green unchanged: `match-event-to-existing.test.ts`, `.race-pack.test.ts` (only the import of the condition builder changes), `drain-match-backlog.test.ts`, `dedup-review-export.test.ts`, `dedup-review-apply.test.ts`, `build-dedup-decision-log.test.ts`, `process-ingestion-job*.test.ts`, `race-pack-window-isolation.ratchet.test.ts`.
- [x] **Task 7: documents** (AC: 11, 15)
  - [x] 7.1 `docs/infrastructure/7-event-dedup.md` (clue, switch, log fields, Logs Insights query, evaluation mode, the floor reason, the one-time `stale-evidence`); one line in `docs/infrastructure/2-backend.md` where the other switches are listed.
  - [x] 7.2 `event-dedup-flow.html` (the candidate step, the tier step, the status section); `project-rules/backend-database.md` dedup note; spine AD-30 marks `[PLANNED: Story 11.30]` to `[BUILT, switch off]` (only these marks).
- [x] **Task 8: checks and hand-off** (all)
  - [x] 8.1 Run the checks through `run-check.ts` / `run-act-with-checks.ts` for `packages/domain`, `apps/backend`, `apps/infrastructure`, plus `python3 -m unittest` for the skill's test file; rebuild `packages/domain` and `packages/database` dist first; compare failures with `mailbox-runner/test-baseline.json`.
  - [x] 8.2 Merge `origin/master` into the branch before the push; open the pull request; leave it for the owner to merge; set the story to `review`; `done` only after a code review with no open item (owner, 2026-12-24).

### Review Findings

Code review 2026-12-24, range `63f787c..17c706c` (Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three read the four rule files).

- [x] [Review][Patch] The logged `coreLift` was broader than the helper's, and Story 11.31 samples this field; align them [apps/backend/src/lib/events/match-event-to-existing.ts:595]
- [x] [Review][Patch] With the switch on, a candidate found only by the core name could be returned as the match where today finds none; fixed in `pickBest` [apps/backend/src/lib/events/match-event-to-existing.ts:387]
- [x] [Review][Patch] The database test of the indirect case (AC 5) did not prove what it names; assert the expected tier [apps/backend/src/lib/events/match-event-to-existing.core-name.test.ts: "indirect case"]
- [x] [Review][Patch] `runCoreNameShadow` catches every failure as `shadow-error` and records nothing about the cause; log the error class name or code only (no text), so a systematic failure can be told from a one-off [apps/backend/src/lib/events/match-event-to-existing.ts: runCoreNameShadow catch]
- [x] [Review][Patch] `parseArgs` tests `moderatorId !== undefined` for the `--core-name-shadow --evaluate-only` conflict, so `--moderator-id` with no value slips past it; track a `sawModeratorId` flag [apps/backend/src/drain-event-match-backlog.ts: parseArgs]
- [x] [Review][Defer] A question about the clue's gate list; the code follows the story, so it is a spec question for the Story 11.31 sample, not a defect here — deferred, for Story 11.31
- [x] [Review][Defer] The evaluation mode lists pairs with a cross self-join of `events` and `similarity()` as a function (no trigram index), and its cap keeps the oldest pairs; read-only and owner-run, so slow or biased, not wrong — deferred, before the first run against production
- [x] [Review][Defer] `evaluateStoredPair` reads the switch from the script's own environment, so after Story 11.31 turns it on in the Lambdas a clue-queued pair exports as `tier: low` and the floor says `low-tier` before `core-name-only`; documented in the dev notes — deferred, Story 11.31
- [x] [Review][Defer] The core input is trimmed differently in SQL and in JS, so a whitespace-only core can differ between admission and scoring; no real data known — deferred, low
- [x] [Review][Defer] `dedup-tier-single-derivation.ratchet.test.ts` strips comments with a regex (a `/*` inside a string hides code), reads `process.cwd()`, scans only `apps/backend/src` and misses a destructured `process.env` read — deferred, low
- [x] [Review][Defer] AD-30's amended paragraph in the spine still names `buildRacePackNameCondition` (renamed `buildCoreNameCondition`); Task 7.2 limited the spine edit to the marks — deferred, doc only
- Not a finding, for the owner: the infrastructure test (the new default pin) could not run in the sandbox (TLS), so it is proven only by CI on the pull request.

## Dev Notes

### Meanings fixed at story creation (for the owner to confirm at the Pre-Coding Approval Gate)

1. **The helper returns both decisions; the caller picks.** AC 1 says the helper returns "today's decision unchanged and the with-clue decision". The switch is applied by the caller (`findMatchingEvent`, `evaluateBacklogRow`), so the helper stays pure and the "used = today with the switch off" proof is a comparison of two returned values. *Why:* a pure function has no switch to forget.
2. **The D1 cap is proven by the property test of Task 1.3,** not assumed.
3. **The log fields describe the with-clue decision against today's.** `shadowTier` is the final tier of the with-clue decision; `shadowCandidateEventId` is its candidate **only when it differs from the candidate used** (otherwise `null`); `coreNameSimilarity` is the similarity of the core inputs of the used or shadow candidate (`null` when no candidate); `coreAdmitted` is true when the shadow candidate was found only by the core name; `coreLift` is true when the clue changed the decision; `coreGate` is the gate code of the pair that decided, `shadow-error`, or `null`; `coreNameClue` is `off` or `on`. With the switch **on**, the with-clue decision is the used one: `shadowTier` equals the used tier and `shadowCandidateEventId` is `null` (the log is diagnostic, the used decision is exact). With no candidate at all and no shadow candidate: `shadowTier: 'none'`, the other fields `null` or `false`, `coreGate: null`.
4. **Stored pairs (drain, export, apply) read the switch from their own process environment.** `evaluateBacklogRow` uses `env.dedupCoreNameClue` like ingestion. The dedup-review workflows and the local drain script do not get the repository variable in this story (unset is off). *Effect:* with the switch off in a workflow, a pair queued by the clue (switch on in the Lambdas) is read without the clue and the floor refuses it with another reason before `core-name-only`; with it on, `core-name-only` applies. Whether the workflows should see the variable is Story 11.31's decision (it turns the switch on). *Why not always evaluate stored pairs with the clue:* it would make the used tier of the drain and the export differ from today's with the switch off, which AC 2 forbids for the decision used.
5. **`core-name-only` is a new floor reason** (AC 14) rather than reusing `low-tier` or `no-anchor`, so a reviewer can read why a pair is escalated. It is added to the closed list in three places (domain, reader, runbook).
6. **The evaluation mode's pair set:** pairs of active events (not merged, not deleted, not linked to the same source post) that ingestion could compare; the newer event (by `created_at`, then `id`) plays "new" and the older "candidate", evaluated as `evaluateBacklogRow` does. A cap of 5,000 pairs is applied and printed when reached. It prints ids, counts and codes only (no names, slugs, URLs or core names).
7. **Gate 2 was not run as a subagent:** the story has no screen, component, hook or UI utility, so there is nothing for Freya to evaluate (see "Architecture & UX Gate Findings").

### The helper (what to build in `packages/domain`)

Inputs: `MatchDecisionInput` (today's), `newCoreName`, `candidateCoreName`, `newActivityType`, `candidateActivityType` (each `string | null | undefined`), `coreNameSimilarity: number | null`. Outputs: `today`, `withClue`, `coreGate`, `coreLift` (AC 12). `decideMatchTier` is called in production code only from this helper; with `coreNameSimilarity === null` the result is `today`, `coreGate = null`, `coreLift = false`.

Do not change `MATCH_SCORE_WEIGHTS`, `classifyMatchTier`, `decideMatchTier` or any threshold. Never import anything from a database or ORM module. The place is `packages/domain/src/events/` (the helper is dedup-specific, not a generic cross-entity mechanism). **Reusable function: it lives in `packages/domain`** (project rule), and it is backend-only in practice (no React, no DB).

### Current state of the files this story changes (read at story creation, against `31c2efe`)

| File | Today | This story changes | Must be preserved |
|---|---|---|---|
| `apps/backend/src/lib/events/match-event-to-existing.ts` (411 lines) | `findMatchingEvent`: one row per event×schedule from `events ⋈ schedules`, `buildDateAndLinkAdmission`, same-source-post guard, a row-based `LIMIT`; `findRacePackMatch` (own query, core name, own window, `buildRacePackNameCondition`); `scoreCandidates` loads each candidate, resolves organizer, links, day diff and calls `decideMatchTier` directly. `MatchSignals` has 12 fields. | `buildRacePackNameCondition` moves to a shared name; `scoreCandidates` calls the helper and uses `today` or `withClue` by mode; the with-clue query and the shadow query are added beside today's; `MatchResult`/the new sibling carry the clue data; `MatchSignals` may gain optional fields | Today's query text and its `LIMIT` (rows); `CANDIDATE_LIMIT` and `NAME_SIMILARITY_FLOOR` values; `export { DATE_WINDOW_DAYS }`; the race-pack query and the signals it sets (`racePackLink`, `windowDays`); the tier ranking of candidates; the `#>> '{}'` unwrap of `events.links` (BUG-063) |
| `apps/backend/src/lib/events/drain-match-backlog.ts` (201 lines) | `evaluateBacklogRow` reads two events and schedules, organizer via `resolveOrganizerMatch`, calls `decideMatchTier`; the drain's merge condition | split the stored-pair evaluation out; add `coreNameSimilarity` SQL and the helper; `BacklogEvaluation` gains clue fields | the drain's merge condition; the stale rules; the no-stub-flag behaviour of the drain; `formatBacklogEvaluation` output (extend, do not reorder) |
| `apps/backend/src/lib/events/dedup-review-export.ts` (366 lines) | builds `signals` from `evaluation.decision` (+ `nameSimilarity`, `minDayDiff`, organizer, shared link); evidence hash over the canonical evidence | add the two signals | account data never enters the evidence (no username, account id, caption); `schemaVersion` 1; the words forbidden by `race-pack-window-isolation.ratchet.test.ts` |
| `packages/domain/src/events/dedup-review-evidence.ts` | `DedupReviewSignals` (11 fields); generic sorted-key canonical form (any new field changes the hash) | two fields | `canonical()` untouched |
| `packages/domain/src/events/dedup-review-apply.ts` | `checkDedupReviewFloor` returns the first failing reason (`already-high`, `low-tier`, `undone-before`, `no-anchor`, ...) | `core-name-only` after `low-tier` | order of the other reasons; `accept-override` skips the floor |
| `apps/backend/src/lib/ingestor/evaluate-ingestion-match.ts` | calls `findMatchingEvent`; the preview and Apply call it too | returns the clue data | `resolveStubSource` and the existing organizer handling |
| `apps/backend/src/lib/ingestor/build-dedup-decision-log.ts` and `write-ingestion-decision.ts` | 17-field line; `writeIngestionDecision` builds it after the write | seven fields; pass the clue data | ids and numbers only; the `high`, `mid` and `low` writes are not touched |
| `apps/backend/src/env.ts` (615 lines), `apps/infrastructure/lib/festgrid-backend-stack.ts`, `.github/workflows/ci.yml`, `festgrid-backend-stack.test.ts` | `TIER_MERGE_ENABLED` (AI-processor only), `STAGE_WRITES_ENABLED` (AI-processor and API) are the pattern | one switch | existing switches and their tests |
| `apps/backend/src/drain-event-match-backlog.ts` | CLI: `--moderator-id` (required), `--exclude`, `--evaluate-only`, `--apply`, `--scan-stubs` | `--core-name-shadow` | all existing flags and their output; `--scan-stubs` |
| `.claude/skills/moderator-dedup-review/dedup_report.py` (+ `test_dedup_report.py`) | `validate_signals` requires 5 booleans, `score`, `nameSimilarity`, `minDayDiff`; `FLOOR_REASONS` lists eight reasons | validate and print the two signals; add the reason | the report shape (`schemaVersion` 1); its other checks |

### The candidate searches (SQL guardrails)

- **Switch off:** today's query is not edited. The shadow runs **after** today's decision is made, in `SAVEPOINT core_name_shadow` ... `ROLLBACK TO SAVEPOINT` on failure, `RELEASE SAVEPOINT` on success (the `schedule_count_log` savepoint in `write-ingestion-decision.ts` is the precedent). It uses `buildCoreNameCondition(newCoreInput)`, the same `buildDateAndLinkAdmission`, the same exclusions and guard, grouped per event, then evaluates those events and today's candidate events with the helper. Both the query and the evaluation are inside the `try`.
- **Switch on:** one query with the same admission, exclusions and guard, `GROUP BY events.id`, the limit counting events. A test reads the SQL (`PgDialect().sqlToQuery`, the pattern at `match-event-to-existing.race-pack.test.ts` line 276) and asserts the bare columns `events.event_name` and `events.core_event_name` stand on the left of every `%`; the `pg_indexes` check of Story 11.10 already proves both partial GIN indexes exist (do not add a migration).
- **Traps carried over:** (1) a similarity filter may wrap the columns, the `%` leg may not; (2) `events.links` is a jsonb *string*: never add a new raw cast over it, reuse `buildDateAndLinkAdmission`; (3) an `EXPLAIN` on the small local table proves nothing about the indexes (Story 11.10): do not use a plan as evidence; (4) 11.33 changes `buildDateAndLinkAdmission`'s signature in parallel: call it as it stands on the merged branch, never copy it.
- **The deferred finding of Story 11.10** ("`CANDIDATE_LIMIT` caps event-schedule rows, not events") is closed for the with-clue query only (AC 4); today's query keeps it by AC 2.

### Lambdas that run the matcher (found by a search, 2026-12-24)

| Lambda (stack construct) | Why it runs the matcher | Entry |
|---|---|---|
| `IngestorLambda` (`apps/backend/src/lambdas/ingestor.ts`) | `processIngestionJob` → `evaluateIngestionMatch` | the queue consumer |
| `AIProcessorLambda` (`lambdas/ai-processor.ts`) | the re-extract preview: `reextract-preview-handler.ts`, `generate-reextraction-preview.ts` → `build-reextraction-preview.ts` → `evaluateIngestionMatch` | the engine job `reextract-post` phase 2 |
| `ApiLambda` (`lambdas/api.ts`) | the re-extract Apply: `resolvers.ts` → `apply-post-reextraction.ts` → `evaluateIngestionMatch` + `writeIngestionDecision` | GraphQL mutation |

No other Lambda imports `match-event-to-existing.ts`, `evaluate-ingestion-match.ts`, `drain-match-backlog.ts` or `apply-post-reextraction.ts` (the scraper, notifier and webhook Lambdas do not; `backfill-race-pack-links.ts`, the drain script, the export and apply scripts and the `dedup-review-*` workflows run outside Lambda). **The dev repeats the search** (`grep` for the five module names under `apps/backend/src/lambdas` and their imports) and corrects this table in the story's Dev Agent Record if a Lambda was missed; the infrastructure test must list exactly the Lambdas found.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **No mismatch found.** `events.core_event_name` and `events.activity_type` are plain `text`, nullable (no CHECK); `EventInsertValues` and `events.$inferSelect` already carry `coreEventName` and `activityType` as `string | null`. Stored values: `activity_type` may be null, a code-rule type, or a model value in any case; `core_event_name` may be null, empty or equal to the raw name.
- Impacted fields/contracts: `MatchSignals` (internal TypeScript interface), `DedupDecisionLog` (log JSON), `BacklogEvaluation` (internal), `DedupReviewSignals` (the export JSON consumed by `dedup_report.py`: two new fields, `coreNameSimilarity: number`, `coreLift: boolean`), `DedupReviewSkipReason` (one new member), `BackendEnv` (one boolean). No GraphQL type, no web type.
- Required DB migration changes: **No changes required** (`idx_events_core_event_name_trgm`, migration 0106, and `idx_events_event_name_trgm`, 0065, exist; no column, enum or CHECK is added).
- Required TypeScript type changes: the interfaces above; `signals.coreNameSimilarity` is a finite number (a stored pair always has one), never `NaN`.
- Backward compatibility and rollout notes: dark by default. **The export contract changes once:** `evidenceHash` covers the two new fields, so the pairs pending at deploy read `stale-evidence` for any decisions made against an older export (the reader and the writer ship in one pull request; the skill's preflight pins the checkout to master's head). Nothing is deployed to the workflows' secrets. The switch reaches the Lambdas only after the owner sets the repository variable and redeploys (Story 11.31); the status quo is `'false'`.
- Verification checks: the infrastructure test (three Lambdas, default `'false'`); the ratchet of AC 2; the log test of AC 6; the evidence test (hash changes, no core text); `tsc` of `packages/domain`, `apps/backend`, `apps/infrastructure`; the reader's unit tests.

### Architecture & UX Gate Findings

- **Epic-wide sweep:** `epic-readiness/epic-11-readiness.md` has `swept: true` (2026-11-27). Gate 1 and Gate 3 are **not re-run**; the sweep and the proposal's own impact analysis (Section 2.1, item 3.4: "no migration, no queue, no Lambda added; one environment variable on the Lambdas that run the matcher") are cited. The sweep predates this story (it covers 11.1 to 11.22), so the lightweight guard was applied: this story adds **no** external service, data entity, queue, Lambda or infra dependency; it adds one environment variable, one read-only query and one pure helper inside the existing ingestion, AI-processor and API Lambdas. The three-queue and AI-gateway rules of `2-backend.md` are untouched (the matcher stays in the ingestion consumer; the re-extract preview and Apply keep calling `evaluateIngestionMatch`). `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` need no change (CLAUDE.md section 4 is not triggered: no service, queue, Lambda, scraper, database, host or library is added).
- **Gate 2 (UI complexity and reusability): No gap found; not run as a subagent.** The story builds no screen, component, hook or utility for the web, touches nothing in `apps/web` or `packages/ui`, and the moderator suggestion screen it feeds is unchanged. `DESIGN.md` and `EXPERIENCE.md` were not loaded because no UI is in scope.
- **Gate 3 cross-check against `project-context.md` and the area files:** the reusable logic is in `packages/domain` and is dependency-free of DB and Node modules (the SQL stays in `apps/backend`; `packages/graphql-select` is not needed). The shared condition builder is backend-only. No i18n, analytics provider, app shell or code generator is involved.
- **Result:** no prerequisite story was added to `sprint-status.yaml` or `epics.md`.

### Package boundaries and cross-cutting checks (from the persistent rules)

- **State management:** none (no web code). **Loaders:** none (no UI; the work is a synchronous step inside the ingestion transaction and a read-only query). **i18n locale keys:** none. **Analytics (PostHog) events:** none: the only observability is the `event_dedup_decision` log line and the Logs Insights query (AD-60 Rule 5; ids, numbers and codes only).
- **Dependencies:** no package is added. `zod` stays in `apps/web`, `ajv` in `apps/backend`; the helper uses neither.
- **Query DSL (AD-1/AD-2):** not applicable; this is the write-path matcher, not an event collection read. No new endpoint, no GraphQL change.
- **Schema (AD-3):** no change, so no Drizzle migration; had one been needed it would ship as drizzle-kit generated SQL.
- **Cloud or external service setup:** no new service. The repository variable `DEDUP_CORE_NAME_CLUE` follows the `TIER_MERGE_ENABLED` pattern, which is documented in `docs/infrastructure/2-backend.md` and not in `SETUP_WALKTHROUGH.md` (no secret, no account); this story adds the same one line there and in `7-event-dedup.md`. The owner sets the variable only in Story 11.31.
- **Security (project rules):** the log, the export and the evaluation output carry no event name, core name, caption, handle or account id (AD-60 Rule 5; the repo and its Actions logs are public). The evaluation mode refuses a role that cannot bypass RLS (an empty result would pass for a clean one). No credential is added; no GraphQL field is added (so `auth-surface.ratchet.test.ts` is not touched).

### Previous story intelligence

- **Story 11.10 (done):** `findRacePackMatch` and `buildRacePackNameCondition` are the precedent for the core-name search (bare columns left of `%`, `selectRacePackNameInput`); `scoreCandidates` was extracted for it. Its review left findings this story must not trip over: a window-isolation ratchet that is a source-string grep (`race-pack-window-isolation.ratchet.test.ts` forbids `RACE_PACK_DATE_WINDOW_DAYS` in the drain, the floor and `match-scoring.ts`, and the evidence words `coreEventName`, `core_event_name`, `activityType`, `activity_type` in the export and the evidence file: **the new code in those files must not contain them, comments included**). The re-extract Apply logs no `racePack` field (deferred; not this story).
- **Story 11.11 (done):** filled the stored core names of old events. A wrong stored core can create a wrong suggestion: this is why the clue never gives `high` and is measured in shadow.
- **Story 11.23 (done, slice C4a):** the switch pattern: `tierMergeEnabled` in `env.ts`, `|| 'false'` in the stack, the variable in `ci.yml`, an infrastructure test with default, empty and `true` cases, a shadow log line that is still written with the switch off.
- **Story 11.4 / 11.13 (done):** `event-matching-inputs-not-exposed.ratchet.test.ts` keeps `coreEventName` and `activityType` out of every GraphQL type and UI source: do not expose either; the log carries only numbers, ids and codes.
- **Story 11.33 (in progress, slice C11):** the parallel story edits `minScheduleDayDifference` and `buildDateAndLinkAdmission`, the barrel, and `7-event-dedup.md` and `event-dedup-flow.html` (its own AC 8 and AC 13). Expect textual conflicts in the docs, the diagram and the barrel: keep both sides. Story 11.35 (rule M, slice C12) will import the shared core-name condition and the helper's input shape built here, so name them well and export them.
- **Story 11.32 (in progress, slice L11):** independent; read-only measurement of the core names. Its story file is not an input here.

### Git intelligence

Recent commits on master (`git log`): `31c2efe decisions(s-C10)` (the decisions file of this slice), `c12e0db` and `a56d892` (slice C6 status), `b3a7a9f` and `64f5a49` (slice C11 part A status). Patterns to follow: one domain file with a 100% test and a barrel export, a thin backend change, decision-log fields documented in `7-event-dedup.md`, a pull request opened and never merged by the agent, status pull requests built from a fresh `origin/master`.

### Latest technical information

No library is added or upgraded. PostgreSQL `pg_trgm`: `%` uses the `pg_trgm.similarity_threshold` GUC and the code does not rely on it (explicit `similarity()` filter), neither may the new queries; GIN trigram indexes serve `%` on the bare indexed column only. Supabase keeps `pg_trgm` in the `extensions` schema (`runInReadOnlyTransaction` sets the search path for the evaluation mode). A failed statement aborts the whole Postgres transaction, hence the savepoint for the shadow query (rollback to the savepoint also clears the aborted state). Drizzle: `tx.execute(sql`SAVEPOINT ...`)` is the existing pattern; no nested `tx.transaction`. **Corrected at dev time:** with postgres.js a bare `SAVEPOINT` does not keep the outer transaction alive after a failed statement (the driver rethrows the first failed query when the outer scope ends); the shadow uses a nested `tx.transaction` (a savepoint with its own error scope). See the Dev Agent Record, finding 1.

### Project Structure Notes

- New: `packages/domain/src/events/core-name-match.ts` (+ test); `apps/backend/src/lib/events/core-name-condition.ts`, `core-name-shadow-evaluation.ts` (+ tests), `match-event-to-existing.core-name.test.ts`; a source-scan ratchet test beside the existing ones in `apps/backend/src/lib/events/`. No new top-level folder, no new package. No variance from the unified structure.
- The SQL and the savepoint live in `apps/backend`; `packages/domain` gets only the pure part (no DB or ORM module leaks into it).

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 11.30" (line 6996), "Added 2026-12-23" paragraph (line 6490)]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-23-dedup-core-name-clue.md` Sections 1, 2.2, 4.1, 6, 9]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-30 Rule 7 planned amendment (line 2123), AD-45 Rule 3, AD-60 Rule 5 (line 4125), AD-61 (line 4133)]
- [Source: `_bmad-output/project-context.md` "Planned changes in flight: Epic 11 and Epic 12"; `_bmad-output/project-rules/backend-database.md` "Event dedup entry points"; `security.md`; `testing.md`]
- [Source: `docs/infrastructure/7-event-dedup.md`, `docs/infrastructure/2-backend.md` (switch pattern, line 43); `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`]
- [Source: `_bmad-output/implementation-artifacts/11-10-match-new-race-pack-posts-into-the-main-event-through-the-dedup-scoring.md`; `11-11-backfill-active-events-from-stored-data-with-the-healing-sweep.md`; `11-23-tier-merge-in-shadow-mode.md`; `11-33-...md` (overlap)]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` (swept); `epic-11-12-execution-slices.md` row C10]
- [Source: code read at story creation: `match-event-to-existing.ts`, `drain-match-backlog.ts`, `dedup-review-export.ts`, `evaluate-ingestion-match.ts`, `write-ingestion-decision.ts`, `build-dedup-decision-log.ts`, `packages/domain/src/events/match-scoring.ts` (lines 440 to 673), `race-pack-match.ts`, `dedup-review-evidence.ts`, `dedup-review-apply.ts`, `env.ts`, `festgrid-backend-stack.ts`, `ci.yml`, `drain-event-match-backlog.ts`, `dedup_report.py`]

### Backlog promotion

This story derives from the Sprint Change Proposal `sprint-change-proposal-2026-12-23-dedup-core-name-clue.md`, which is the `ref` of backlog row `CC-261223-ed3` (the deterministic match of `backlog-spec.md` section 13). The row gets `status: promoted` and `stories: [11-30-...]`. The parts of the proposal this story does not cover are already child rows (`IDEA-261223-roc` stage 2, `IDEA-261223-7pt` correcting old cores, and the two skipped ideas), and Stories 11.31 and 11.32 are the proposal's other two stories (each adds its own key to the row when created). No new child row is needed.

## Global Rules References

- [x] `_bmad-output/project-context.md` (core, index, "Planned changes in flight: Epic 11 and Epic 12"; Code Organization rules for `packages/domain`)
- [x] `_bmad-output/project-rules/backend-database.md` (Event dedup entry points), `security.md` (ids and numbers only in logs; no auth or public field touched), `testing.md` (100% domain coverage, row-count ratchet, time in tests)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (canonical order and status vocabulary)
- [x] Architecture spine: AD-30 Rule 7, AD-45 Rule 3, AD-60 Rule 5, AD-61 (`_bmad-output/planning-artifacts/festgrid-architecture-spine.md`)
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `7-event-dedup.md`; PRD Section 3.7 (read by grep, not whole)

## Implementation Plan (Rule-Compliant)

**File Change Plan**

- NEW `packages/domain/src/events/core-name-match.ts`, `core-name-match.test.ts`; EDIT `packages/domain/src/events/index.ts` (export; keep 11.33's), `race-pack-match.ts` only if the core-input function is shared by renaming, `dedup-review-evidence.ts` (two signals), `dedup-review-apply.ts` and its test (reason `core-name-only`); `docs/badges/domain-coverage.json` only if coverage moves.
- NEW `apps/backend/src/lib/events/core-name-condition.ts`, `core-name-shadow-evaluation.ts`, `core-name-shadow-evaluation.test.ts`, `match-event-to-existing.core-name.test.ts`, a source-scan ratchet test (name it by the rule it pins, for example `dedup-tier-single-derivation.ratchet.test.ts`).
- EDIT `apps/backend/src/lib/events/match-event-to-existing.ts`, `drain-match-backlog.ts` (+ its test), `dedup-review-export.ts` (+ its test), `apps/backend/src/lib/ingestor/evaluate-ingestion-match.ts`, `write-ingestion-decision.ts`, `build-dedup-decision-log.ts` (+ its test), `apps/backend/src/env.ts`, `apps/backend/src/drain-event-match-backlog.ts` (+ its test), `match-event-to-existing.race-pack.test.ts` (import only).
- EDIT `apps/infrastructure/lib/festgrid-backend-stack.ts`, `festgrid-backend-stack.test.ts`; `.github/workflows/ci.yml` (one env line and a comment on the deploy step).
- EDIT `.claude/skills/moderator-dedup-review/dedup_report.py`, `test_dedup_report.py` (and `SKILL.md` only if it lists the floor reasons).
- EDIT docs: `docs/infrastructure/7-event-dedup.md`, `docs/infrastructure/2-backend.md` (one line), `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`, `_bmad-output/project-rules/backend-database.md`, spine AD-30 marks (`festgrid-architecture-spine.md`, only the `[PLANNED: Story 11.30]` marks).
- NOT touched: weights, thresholds and constants in `match-scoring.ts`; `findRacePackMatch`'s query; `RACE_PACK_DATE_WINDOW_DAYS` use; any prompt, response schema, fingerprint or request-lock fixture; `packages/database` (no migration); any GraphQL file; `apps/web`; `packages/ui`; `mergeEvents` and the resolve path; `expire-*` scripts; the `dedup-review-*` workflows; the PRD; the proposal; `project-context.md`; decisions files.

**Rule Mapping**

| Story decision | Rule |
|---|---|
| One pure helper, 100% covered, no DB import | project-context "Code Organization (Domain vs UI)" and the rule on DB/Node leakage; testing.md "Unit Test Requirement" |
| One tier derivation, a source-scan test | backend-database.md "Event dedup entry points" ("never re-derive a tier elsewhere") |
| Shared name condition, bare columns, no migration | the Story 11.10 index rule; AD-30 Rule 7 planned rule B |
| Savepoint, caught shadow error | the `schedule_count_log` precedent; AD-30 Rule 7 observability |
| Log numbers, ids and codes only | AD-60 Rule 5; security.md; public repo |
| Evidence gains numbers, never the core text; reader in the same PR | backend-database.md "AI-review evidence export" (`schemaVersion` stays 1) |
| Switch read in one place, stack default `'false'`, `ci.yml`, infra test | the `TIER_MERGE_ENABLED` / `STAGE_WRITES_ENABLED` pattern; security.md "Infra-wide checks" |
| Diagram and docs updated in the same change | backend-database.md ("any change to the dedup flow ... must update that diagram") |
| No migration, no prompt change | AD-61 ("a code rule that leaves prompt text and schema identical needs no gate") |
| Fictional fixtures, ids only in docs | public-repository rule (project privacy rules; CLAUDE.md section 5) |

**Verification Plan**

- `packages/domain`: `pnpm --filter @festgrid/domain test` (c8 at 100%), through `run-check.ts --kind test`.
- `apps/backend`: the new and the existing suites listed in Task 6.2 through the row-count ratchet runner on the seeded local database (`scripts/cloud-db-setup.sh` first; rebuild `packages/domain` and `packages/database` dist first); lint and `tsc`.
- `apps/infrastructure`: `festgrid-backend-stack.test.ts` (new switch test) and `invariant-sweep.test.ts` stay green.
- `python3 -m unittest` on the skill's `test_dedup_report.py`.
- Failures compared with `mailbox-runner/test-baseline.json`; no claim of green without it.
- Runtime check (offline only): run the evaluation mode on the local seeded database (`--core-name-shadow --evaluate-only`) and read the counts; nothing is run against production, AWS or Gemini.

## Pre-Coding Approval Gate

State: **APPROVED by the owner on 2026-12-24**, as written (popup of the root session, answer "Approve (Recommended)", request gate-11.30-1798084607400-1). Recorded here by the root after the run.

- [x] Scope confirmation (ACs 1 to 15; stage 2 and the restage rule stay out; the switch stays off)
- [x] Architecture and boundary confirmation (helper in `packages/domain`, SQL and savepoint in `apps/backend`, three Lambdas, no migration, no prompt change)
- [x] Testing plan confirmation (domain 100% plus a property test; local-Postgres cases of AC 10; the switch-off ratchet; the infrastructure test)
- [x] The "Meanings fixed at story creation" (items 1 to 7), especially item 3 (log semantics) and item 4 (stored pairs read the switch from their own environment; the workflows do not get the variable here)
- [x] Explicit human approval state (Default: pending approval)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: no gap found, no prerequisite story added

## Testing Requirements

- [x] Unit tests (`packages/domain`, 100%): the helper, the activity-compatibility function, the evidence and floor changes
- [x] Property test: never `high` from the clue, never below today
- [x] Integration tests on local Postgres (fictional fixtures): the switch-off ratchet, the forced shadow failure, the query shape, the eight cases of AC 10, the per-event limit, the D1 and indirect cases
- [x] Log test (AC 6), evidence test (AC 7), source-scan ratchets (one tier derivation; one reader of the switch)
- [x] Infrastructure test (three Lambdas, default `'false'`)
- [x] Reader unit tests (`dedup_report.py`)
- [x] E2E tests: not applicable (no user flow changes; the moderator screen is unchanged)

## Deliverables Checklist

- [x] The helper and its tests at 100% coverage
- [x] The shared condition builder, the with-clue query and the savepointed shadow query
- [x] The switch (`env.ts`, stack, `ci.yml`, infrastructure test)
- [x] The seven log fields and their test
- [x] Lockstep: drain, export, apply floor, reader, preview and Apply through `evaluateIngestionMatch`
- [x] The evaluation mode of the drain script
- [x] Docs, the dedup flow diagram and its status section, the project-rules note, AD-30 marks
- [x] Pull request opened from a branch with `origin/master` merged in; status `review`; not merged by the agent

## Out of Scope

- **Turning the switch on** and reading the shadow log: Story 11.31 (the owner sets the repository variable and redeploys; the blind sample; the old-pair scan).
- **Stage 2:** backlog row `IDEA-261223-roc`, not built (Q-d).
- **The merge route's restage rule** and the activity-mismatched class (D2): Story 11.32's route and later stories (Q-j).
- **Correcting wrong stored core names:** `IDEA-261223-7pt`.
- **Lifting the AI floor clause:** Story 11.31, after moderators have accepted at least 10 core-lifted pairs.
- **Giving the dedup-review workflows the switch variable:** Story 11.31's decision (Dev Notes, item 4).
- Any change to weights, thresholds, `MID_PROMOTION_MAX_DAY_DIFF`, the stub repeat, `DATE_WINDOW_DAYS`, `SHARED_LINK_DATE_WINDOW_DAYS`, `RACE_PACK_DATE_WINDOW_DAYS`, the race-pack path, any prompt, schema or fingerprint; any migration; any web or UI change; the PRD, `project-context.md` and the proposal; running anything against production.

## Definition of Done

- [ ] AC satisfaction (1 to 15)
- [ ] Required tests passing (compared with `mailbox-runner/test-baseline.json`)
- [ ] Lint and type checks passing for touched packages (`packages/domain`, `apps/backend`, `apps/infrastructure`)
- [ ] `packages/domain` at 100% coverage and the coverage badge current
- [ ] The row-count ratchet passes (no test leaves rows)
- [ ] The documents of AC 11 are updated in the same pull request
- [ ] Status set to `review` by the dev story; `done` after a code review with no open item (owner, 2026-12-24)

## Completion Status

- [x] Implementation complete, status `review` (2026-12-24). The Definition of Done boxes below are left for the code review; the Pre-Coding Approval Gate section is the owner's to record and is not edited by the dev story.

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation)

### Debug Log References

- `run-check.ts --kind test` (full, unfiltered): every task passed except `infrastructure#test` (35 failures, all of `festgrid-backend-stack.test.ts` and `invariant-sweep.test.ts`, the new test included). Cause: the sandbox has no trusted TLS chain to `registry.npmjs.org` (`FetchError ... self-signed certificate in certificate chain` while CDK bundles the Lambdas), so no stack can be synthesized here. Unchanged tests fail the same way, so it is the environment, not this change; the new infrastructure test could not run here and is unproven until CI runs it.
- `--kind lint` and `--kind build` (unfiltered): all 8 tasks pass. `python3 -m unittest test_dedup_report`: 167 tests OK (1 skipped). `node scripts/coverage-badge.mjs --check`: current, 100%.

### Completion Notes List

- Built: the pure helper (`core-name-match.ts`, property test), `buildCoreNameCondition`, `findMatchingEventWithClue` (switch off: today's query and decision, shadow beside it; on: the with-clue query, grouped per event), the seven log fields, the switch (`env.ts`, stack on three Lambdas, `ci.yml`), `evaluateStoredPair` shared by the drain, `evaluateBacklogRow`, the export and the evaluation mode, evidence signals `coreNameSimilarity` and `coreLift`, floor reason `core-name-only`, the reader, ratchets, docs and AD-30 mark.
- Lambdas found by repeating the search: Ingestor, AI-processor (re-extract preview; it also runs `processIngestionJob` inline) and API (re-extract Apply). The table in Dev Notes is correct.
- **Finding 1 (deviates from Dev Notes "Latest technical information").** A bare `SAVEPOINT` statement does not protect a transaction opened with postgres.js `sql.begin`: the driver records any failed query (`uncaughtError`) and rethrows it when the outer scope ends, so a caught shadow failure would still roll back the whole ingestion. The shadow therefore runs in a nested `tx.transaction(...)`, which the driver makes a savepoint with its own error scope. A test forces a real `1 / 0` failure and proves the outer transaction commits. The same latent flaw exists in `countEventSchedulesSafely` (write-ingestion-decision.ts); not changed here.
- **Finding 2 (a gap in the story, fixed).** A candidate found only by the core name had no "today" decision; it is now handled by the helper's gates, and a refused one is dropped and its gate is reported (`coreGate`), as the AC 10 cases expect.
- Log semantics (Dev Notes, meaning 3), as built: `describeClue` reports the gate of the closest refused candidate when no candidate remains.
- Switch reader: `isDedupCoreNameClueOn()` in `env.ts` (also feeds `BackendEnv.dedupCoreNameClue`); `loadBackendEnv()` needs `BACKEND_PORT`, which scripts and some Lambdas lack.
- The AD-30 text still names `buildRacePackNameCondition` (now `buildCoreNameCondition`); only the mark was changed, as AC 15 says. Left for the owner.
- Not done / limits: the new infrastructure test could not run in this sandbox (see Debug Log). The evaluation mode was not run against the seeded database as a CLI; its module is covered by a database test. No Verification Plan command was skipped otherwise.
- Pre-Coding Approval Gate: the decisions file records the owner's approval of 2026-12-24; the gate section of this file still reads "pending approval" because only the owner records it. Not edited.

### File List
- .claude/skills/moderator-dedup-review/SKILL.md
- .claude/skills/moderator-dedup-review/dedup_report.py
- .claude/skills/moderator-dedup-review/test_dedup_report.py
- .github/workflows/ci.yml
- _bmad-output/planning-artifacts/diagrams/event-dedup-flow.html
- _bmad-output/planning-artifacts/festgrid-architecture-spine.md
- _bmad-output/project-rules/backend-database.md
- apps/backend/src/drain-event-match-backlog.test.ts
- apps/backend/src/drain-event-match-backlog.ts
- apps/backend/src/env.ts
- apps/backend/src/lib/ai-processor/rehost-post-image.test.ts
- apps/backend/src/lib/ai-processor/upload-face-blur-thumbnail.test.ts
- apps/backend/src/lib/events/dedup-review-export.test.ts
- apps/backend/src/lib/events/dedup-review-export.ts
- apps/backend/src/lib/events/drain-match-backlog.test.ts
- apps/backend/src/lib/events/drain-match-backlog.ts
- apps/backend/src/lib/events/match-event-to-existing.race-pack.test.ts
- apps/backend/src/lib/events/match-event-to-existing.ts
- apps/backend/src/lib/ingestor/build-dedup-decision-log.test.ts
- apps/backend/src/lib/ingestor/build-dedup-decision-log.ts
- apps/backend/src/lib/ingestor/evaluate-ingestion-match.ts
- apps/backend/src/lib/ingestor/write-ingestion-decision.ts
- apps/infrastructure/lib/festgrid-backend-stack.test.ts
- apps/infrastructure/lib/festgrid-backend-stack.ts
- docs/infrastructure/2-backend.md
- docs/infrastructure/7-event-dedup.md
- packages/domain/src/events/dedup-review-apply.test.ts
- packages/domain/src/events/dedup-review-apply.ts
- packages/domain/src/events/dedup-review-evidence.test.ts
- packages/domain/src/events/dedup-review-evidence.ts
- packages/domain/src/events/index.ts
- apps/backend/src/lib/events/core-name-condition.ts
- apps/backend/src/lib/events/core-name-shadow-evaluation.test.ts
- apps/backend/src/lib/events/core-name-shadow-evaluation.ts
- apps/backend/src/lib/events/dedup-tier-single-derivation.ratchet.test.ts
- apps/backend/src/lib/events/match-event-to-existing.core-name.test.ts
- packages/domain/src/events/core-name-match.test.ts
- packages/domain/src/events/core-name-match.ts
- _bmad-output/implementation-artifacts/11-30-score-the-core-event-name-as-a-dedup-name-clue-in-shadow-mode.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

## Change Log

- 2026-12-24: Story 11.30 implemented (helper, shadow query, switch, log fields, lockstep readers, evaluation mode, docs). Status `review`.
