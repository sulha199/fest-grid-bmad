# Story 11.35: Match month placeholders and real dates in shadow mode (rule M)

## Story Details

- Epic: 11 (Extraction and honest dates)
- Story ID: 11.35 (sprint-status key `11-35-match-month-placeholders-and-real-dates-in-shadow-mode-rule-m`)
- Status: done
- **Process tier:** Full (ingestion write path). **Where:** cloud, backend only (slice C12, branch `claude/s-C12`, not a `-preview` branch). **Depends on:** Story 11.30 (done) and Story 11.33 part A (done: `schedules.date_precision`). Independent of Story 11.34 for building; the shadow log has month items only after Story 11.34's release. Story 11.37 (slice L14) builds on this one.
- **Created:** 2026-12-24 (`bmad-create-story`, `claude-sonnet-5-5`). Backlog row: `CC-261223-j4n` (already `promoted`; this story's key is appended).
- **Source documents:** `epics.md` "Story 11.35" (the acceptance criteria are the contract); `sprint-change-proposal-2026-12-23-month-only-event-dates.md` section 4.1 and the "Owner decision" block; spine AD-30 (planned amendment CC-261223-j4n, items 2 to 4), AD-58, AD-60 Rule 5; Story 11.30 and Story 11.33 story files; `docs/infrastructure/7-event-dedup.md`.
- **Decisions that bind this story** (tracked source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C12.md`, sections "For every story in this batch", "Shared references", "Story 11.35"):
  - Autopilot run. Ordinary questions are answered from recorded decisions; only a question that matters a lot stops the run (owner, slice prompt 2026-12-25).
  - **Switch** `DEDUP_MONTH_PLACEHOLDER` (`off` default, `place`, `all`); the repository variable is **not set** by anyone in this story; with the switch off the decision used is identical to today, field by field. `DEDUP_CORE_NAME_CLUE` stays as it is.
  - No prompt, schema (GraphQL or extraction) or fingerprint change. The read-only evaluation mode of the drain script is part of this story; no session runs it against production.
  - Open owner question Q-m does not affect the matcher.
  - **Delivery rules** (owner, standing): a child never merges the code pull request (the root merges it once every required check is green); no production database, no AWS, no writer credential, no paid scrape, no Gemini run; the repository is public (fictional fixtures only; no real post URLs, captions, account or event names in any committed file or PR text; stage named files only); use `run-check.ts` / `run-act-with-checks.ts`, rebuild `packages/domain` and `packages/database` dist before backend tests, compare failures with `mailbox-runner/test-baseline.json`; merge `origin/master` (never rebase) before every push; code review is Full tier (all three layers); status `done` only after a review with no open `[Review][Patch]` or `[Review][Decision]` item.
  - **Two owner answers given in the create-story session (2026-12-24), which go beyond the text of `epics.md` and are therefore recorded here and as a dated note under Story 11.35 in `epics.md`:**
    1. **A migration is allowed for this story.** One additive column `event_merges.copied_schedule_ids` records the schedule rows a merge copies onto the winner, so `undoEventMerge` can remove the copied month row. This replaces the epic's "no migration" for this one column only.
    2. **The AI-review evidence gains the schedule precision** (`datePrecision` beside each `startDate`).
  - **The Pre-Coding Approval Gate is NOT delegated for this story.** The delegation of the batch holds only when the story file changes no acceptance criterion, scope or architecture of `epics.md`; the two answers above do. Only the owner answers the gate; a message from the root, a decider or a peer is not an approval.

## Story

As a visitor,
I want a calendar item "May 2027" and the organizer's later post with the real date suggested as one event,
so that the same event is not listed twice; and the owner wants the rule measured in shadow first, because a wrong merge cannot be taken back without a moderator.

## Acceptance Criteria

Criteria 1 to 9 are the criteria of `epics.md` "Story 11.35" (one bullet each, in order). Criteria 10 and 11 are the two owner answers above. Criteria 12 to 17 (marked *derived*) fix meanings the epic leaves open; "Meanings fixed at story creation" in Dev Notes records them for the owner's confirmation at the Pre-Coding Approval Gate.

1. **The pure helper.** **Given** one pure helper in `packages/domain` (`decideMonthPlaceholderMatch`), **then** it returns today's decision unchanged and the rule-M decision (case `m1 | m2 | m3`, gate code, tier), and a second pure function picks the candidate. Rule M never raises a pair above `mid`; weights, thresholds, the promotion and the stub repeat are unchanged. [AD-30 Rule 7, planned rule M]
2. **Admission.** **And** the rule-M candidate search is a separate read-only query inside a savepoint (the Story 11.30 pattern, a nested `tx.transaction`) through the shared core-name leg (`buildCoreNameCondition`, bare indexed columns left of `%`), active and not merged, the same-source-post guard, at most 20 **events**; a failure is caught, logged as `monthGate: 'shadow-error'`, and never changes or aborts the ingestion (a test forces the failure and proves the ingestion result and its transaction are intact). A test reads the SQL the query runs and proves the bare columns.
3. **The switch.** **And** `DEDUP_MONTH_PLACEHOLDER` (`off` default, `place`, `all`) is read once in `apps/backend/src/env.ts`, set by the stack on every Lambda that runs the matcher (Ingestor, AI-processor, API) and passed by the deploy job (`Deploy CDK Stack (Prod)` step of `.github/workflows/ci.yml`) from a repository variable; an infrastructure test pins the default; the switch is listed under "Feature switches and tunables" in `SETUP_WALKTHROUGH.md`. **Off: the decision used is identical to today** (a ratchet over the fixture set compares field by field); the rule-M decision is still computed and logged. `place` and `all` let rule M act on a wider set of pairs. The repository variable is not set.
4. **The merge winner rule.** **And** in `resolveSuggestedMatch` (no switch): when a moderator accepts a pair of a month-only placeholder and a dated event, the dated event is kept as the winner; otherwise the candidate wins as today. *(Narrowed by the owner on 2026-12-25 after dev, see "Differences" item 10; the text of this criterion is kept as written.)* Tests: the dated event keeps its primary post, slug, `detail_level` and `notified_at`; the placeholder's roundup post link, favorites and aliases move to it; the copied month row is hidden from display; `undoEventMerge` restores both events and removes the copied row (criterion 10 builds the journal that makes this possible).
5. **The log line.** **And** the `event_dedup_decision` line gains `monthRule` (`m1 | m2 | m3 | null`), `monthShadowTier`, `monthCandidateEventId`, `monthGate`, `monthNameOnly`, `monthPlaceAnchor`, `monthRuleSwitch`, numbers, ids and codes only (a test fails on a name, a core name or an account id). [AD-60 Rule 5]
6. **One helper everywhere; export and floor.** **And** the backlog drain and `evaluateBacklogRow`, the AI review export (through `evaluateBacklogRow`) and the moderator re-extract preview and Apply (through `evaluateIngestionMatch`) call the same helper (a source-scan test finds no second derivation of rule M). The AI floor refuses a pair whose `mid` came only from rule M (one constant, removed later with the owner's go-ahead); the export's evidence gains `monthRule` and `monthNameOnly` (codes only), `evidenceHash` changes once (pending pairs read `stale-evidence` once), and the skill's reader `dedup_report.py` changes in the same pull request (`schemaVersion` stays 1).
7. **Evaluation mode.** **And** a read-only evaluation mode on the drain script (`--month-rule-shadow --evaluate-only`, SELECT only, refuses a role that cannot bypass row level security via `assertRoleBypassesRls`) prints counts and a list by event id only. No session runs it against production.
8. **Local-Postgres tests, fictional fixtures.** **And** tests cover each case, each gate and each mode, and a property test proves that rule M never yields `high`.
9. **Coverage and documents.** **And** `packages/domain` stays at 100% coverage; `docs/infrastructure/7-event-dedup.md` (the switch, the fields, a Logs Insights query for `monthRule` and `monthGate` counts, the evaluation mode), `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html` and its status section, and `_bmad-output/project-rules/backend-database.md`'s dedup note are updated; AD-30's `[PLANNED: Story 11.35]` marks become `[BUILT, switch off]`. No prompt or schema change of the extraction; the only migration is the one of criterion 10.
10. *(owner answer 1)* **The undo journal.** **And** one additive migration, generated by `drizzle-kit generate` (never a hand-set journal `when`, BUG-095; number = the next free one when the story runs, `0113` on `origin/master` at story creation), adds `event_merges.copied_schedule_ids jsonb NOT NULL DEFAULT '[]'` (ids only). `mergeEvents` records the id of every schedule row it copies onto the winner (step 3). `undoEventMerge` deletes, from those ids, the rows that are still `month` precision and that nothing references (no `calendar_additions` row, active or soft-deleted), then re-derives the winner's flags through `refreshEventDerivedFields`; copied `day` rows stay as today (Story 3.6w); a journal row from before this migration has `[]` and leaves its copied rows, as today. `merge-events-grants.test.ts` and `docs/infrastructure/3-database.md` are updated for the undo-only `schedules` delete (owner role; `dedup_review_apply` gets no DELETE and no new grant). `migrations-journal-order.ratchet.test.ts` passes; the migration is applied twice locally (the second run a no-op).
11. *(owner answer 2)* **Precision in the evidence.** **And** each schedule of the AI-review evidence carries `datePrecision` (`day | month`, a code) beside `startDate`, built from `schedules.date_precision`; the evidence type, the export, the reader (`validate_*` and the printed schedule line) and the evidence tests change in the same pull request as criterion 6's fields, so `evidenceHash` changes once, not twice. The floor's other checks are unchanged.
12. *(derived)* **The helper's contract.** The helper takes the used pair decision plus the facts of both events it needs (schedule rows with precision, places, names, activity types, countries, `created_at`, ids) and returns `today` unchanged, the rule-M `case`, `gate`, `nameStrength`, `placeAnchor`, `nameOnly`, `lift` and `final`. The caller, not the helper, picks which decision it acts on (the switch). The candidate choice is a second pure function in the same file (`pickMonthPlaceholderCandidate`).
13. *(derived)* **Composition with the core-name clue and the race-pack path.** "Today" is the decision the matcher uses now (with or without `DEDUP_CORE_NAME_CLUE`). With the switch acting, a rule-M candidate is used only when rule M lifted it, and at most as `mid`. The race-pack search returns before rule M runs (its fields are neutral).
14. *(derived)* **Stored pairs.** `evaluateStoredPair` (the drain, `evaluateBacklogRow`, the export, the evaluation mode) calls the helper for the two stored events, reads the mode from its own process environment (as Story 11.30 does for the clue), reports the rule-M fields whatever the mode, and uses the rule-M tier only when the mode acts.
15. *(derived)* **Settled country.** A small private (exported-for-test) function of the helper's file derives an event's settled country from its schedule rows; AD-63's open Q2 is not decided by this story.
16. *(derived)* **The AI floor reason.** The floor returns the new reason `month-rule-only`; it is added to `DedupReviewSkipReason`, the reader's `FLOOR_REASONS` and the runbook list. The constant `MONTH_RULE_FLOOR_MIN_MODERATOR_ACCEPTS` names the number of moderator accepts after which the owner may remove the clause; the floor refuses unconditionally. An attended `accept-override` is unchanged.
17. *(derived)* **Documents and the board.** AD-30's marks and the doc edits of criterion 9 are made by this story; no other planning document is edited (the PRD, the proposal and `project-context.md` stay for the owner). `epics.md` Story 11.35 gets a dated note for the two owner answers (done at story creation). The backlog row `CC-261223-j4n` gets this story's key and one carved-out child row for the moderator dialog copy (see Out of Scope).

## Tasks / Subtasks

- [x] **Task 1: the pure helper in `packages/domain`** (AC: 1, 12, 13, 15)
  - [x] 1.1 New `packages/domain/src/events/month-placeholder-match.ts` (+ `.test.ts`): `decideMonthPlaceholderMatch`, `pickMonthPlaceholderCandidate`, the case function, `MonthRuleGate` (`shadow-error` is the backend's), name strength, place anchor, settled country (AC 15); export from `index.ts` (keep every other story's exports).
  - [x] 1.2 Unit tests at 100% lines, branches, functions.
  - [x] 1.3 Property test (seeded generator, no new dependency).
  - [x] 1.4 `pnpm coverage:badge` and commit `docs/badges/domain-coverage.json` only if the coverage moves.
- [x] **Task 2: the migration, the journal and the undo** (AC: 4, 10)
  - [x] 2.1 `packages/database/schema.ts`: `copiedScheduleIds: jsonb('copied_schedule_ids').$type<string[]>().default([]).notNull()` on `eventMerges`; `drizzle-kit generate`; migration `0113_*.sql` (or the next free number), its snapshot and the journal entry; `migrations-journal-order.ratchet.test.ts` green; applied twice locally.
  - [x] 2.2 `merge-events.ts`: step 3 collects the copied rows' ids; step 10 writes them to the journal row (an insert into `eventMerges`, no other write in the `mergeEvents` body).
  - [x] 2.3 `undoEventMerge`: delete the journalled copies that are `month` and unreferenced (`NOT EXISTS` over `calendar_additions`), then `refreshEventDerivedFields(executor, winnerId)`; a missing row, a row now `day`, or a referenced row is left without an error.
  - [x] 2.4 `merge-events-grants.test.ts`: the undo-only delete list becomes `['eventSlugAliases', 'schedules']` with a comment; `docs/infrastructure/3-database.md` (the "Write access for the dedup review apply" section keeps its `` `UPDATE` on ... `` and `` `INSERT` on ... `` sentences intact, and says that undo, a moderator action under the owner role, now also deletes copied month rows; merges journalled before the migration leave theirs).
  - [x] 2.5 Tests: merge then undo removes the copied month row; the row is kept when a calendar addition references it; an old journal row (`[]`) leaves it; a merge with no copy journals `[]`; undo restores both events and the winner's flags.
- [x] **Task 3: the merge winner rule** (AC: 4)
  - [x] 3.1 `resolve-suggested-match.ts`: on ACCEPT read both events' schedule precisions through one pure domain predicate (`isMonthOnlySchedules`) and pick the winner (AC 4); `winnerEventId` in the result is the real winner (prove with a test that the moderator notification stays right). Update the doc comment of the function and `backend-database.md`.
  - [x] 3.3 *(owner 2026-12-25)* Narrow the winner rule; tests first, local Postgres, undo for both; the two Story 11.33 notification tests keep their expectations.
  - [x] 3.2 Tests (AC 4); `dedup-review-apply.test.ts` stays green unchanged.
- [x] **Task 4: the switch** (AC: 3)
  - [x] 4.1 `env.ts`: `getDedupMonthPlaceholderMode()` (`'off' | 'place' | 'all'`, anything else is `off`) read once; `BackendEnv.dedupMonthPlaceholder`; no other file reads `process.env.DEDUP_MONTH_PLACEHOLDER` (source-scan test, the pattern of `dedup-tier-single-derivation.ratchet.test.ts`).
  - [x] 4.2 `festgrid-backend-stack.ts`: `DEDUP_MONTH_PLACEHOLDER: process.env.DEDUP_MONTH_PLACEHOLDER || 'off'` on the three Lambdas of the `DEDUP_CORE_NAME_CLUE` list (repeat the search); `ci.yml` deploy step passes `${{ vars.DEDUP_MONTH_PLACEHOLDER }}` with a comment; the infrastructure test (exactly three Lambdas carry it, default `'off'`, empty, `place`, `all`); `SETUP_WALKTHROUGH.md` table row; one line in `docs/infrastructure/2-backend.md`.
- [x] **Task 5: the admission query and the matcher** (AC: 2, 3, 13)
  - [x] 5.1 The admission query (new file under `apps/backend/src/lib/events/`, no circular import with `match-event-to-existing.ts`); a SQL-reading test proves bare columns left of `%`.
  - [x] 5.2 `findMatchingEventWithClue` (or a sibling that keeps its signature and result): after today's decision, run rule M inside a nested `tx.transaction` and return the month data for the log; with the mode `off` the returned `match` is today's object, unchanged.
  - [x] 5.3 `evaluateIngestionMatch` returns the month data; `writeIngestionDecision` and `build-dedup-decision-log.ts` write the seven fields (AC 5); `build-dedup-decision-log.test.ts` asserts the exact key set and the no-name test.
- [x] **Task 6: lockstep readers** (AC: 6, 11, 14, 16)
  - [x] 6.1 `drain-match-backlog.ts`: `evaluateStoredPair` calls the helper, `BacklogEvaluation` gains the month fields; the drain's merge condition is untouched.
  - [x] 6.2 `dedup-review-export.ts`, `dedup-review-evidence.ts`: `signals.monthRule`, `signals.monthNameOnly`, schedule `datePrecision`; keep the words that `race-pack-window-isolation.ratchet.test.ts` forbids out of those files, comments included.
  - [x] 6.3 `dedup-review-apply.ts` (the floor): `month-rule-only`, the constant, tests; `.claude/skills/moderator-dedup-review/dedup_report.py` and `test_dedup_report.py` (signals validated and printed, `FLOOR_REASONS`, the schedule line with precision) and `SKILL.md` if it lists the floor reasons.
  - [x] 6.4 A source-scan ratchet: no production file under `apps/backend/src` derives rule M outside the helper and its callers named in the test; a negative control proves the scan can fail.
- [x] **Task 7: the evaluation mode** (AC: 7)
  - [x] 7.1 New `apps/backend/src/lib/events/month-rule-shadow-evaluation.ts` (+ test), the pattern of `core-name-shadow-evaluation.ts`; returns counts and the id-only list; capped, the cap printed when reached.
  - [x] 7.2 `drain-event-match-backlog.ts`: `--month-rule-shadow` valid only with `--evaluate-only`, `--moderator-id` not required, `runInReadOnlyTransaction`, `assertRoleBypassesRls` first, argument tests (including `--moderator-id` with no value, the Story 11.30 review finding).
- [x] **Task 8: tests on local Postgres** (AC: 2, 3, 4, 8, 10)
  - [x] 8.1 `match-event-to-existing.month-rule.test.ts` (new): the ratchet of AC 3 over the fixture set (mode `off`, core clue off and on), the forced shadow failure of AC 2, the query shape, the cases of AC 8, the modes `place` and `all`, the per-event limit.
  - [x] 8.2 Existing suites stay green unchanged: `match-event-to-existing.test.ts`, `.race-pack.test.ts`, `.core-name.test.ts`, `drain-match-backlog.test.ts`, `dedup-review-export.test.ts`, `dedup-review-apply.test.ts`, `resolve-suggested-match*.test.ts`, `merge-events*.test.ts`, `build-dedup-decision-log.test.ts`, `process-ingestion-job*.test.ts`, `race-pack-window-isolation.ratchet.test.ts`, `date-precision-month-write.ratchet.test.ts`.
- [x] **Task 9: documents and the board** (AC: 9, 17)
  - [x] 9.1 `docs/infrastructure/7-event-dedup.md`, `event-dedup-flow.html` (status section), `project-rules/backend-database.md` dedup note, spine AD-30 marks `[PLANNED: Story 11.35]` to `[BUILT, switch off]` (only these marks).
  - [x] 9.2 `backlog.yaml` (done at story creation; the dev checks `backlog-check.py` is clean).
- [x] **Task 10: checks and hand-off** (all)
  - [x] 10.1 Run the checks through `run-check.ts` / `run-act-with-checks.ts` for `packages/domain`, `packages/database`, `apps/backend`, `apps/infrastructure`, plus `python3 -m unittest` for the skill's test file; rebuild `packages/domain` and `packages/database` dist first; compare failures with `mailbox-runner/test-baseline.json`.
  - [x] 10.2 Merge `origin/master` into the branch before the push; open the pull request; leave the merge to the root; set the story to `review`.

## Dev Notes

### Meanings fixed at story creation (for the owner to confirm at the Pre-Coding Approval Gate)

Ten meanings were fixed at story creation (cases, name-only, gate codes, log semantics, the stored score, stored pairs reading their own process environment, the unconditional floor, undo removing only copied `month` rows, admission-only candidates never `high`, Gate 2 not run) and confirmed by the owner at the gate. Those with an operational effect:

6. **Stored pairs read the mode from their own process environment** (Story 11.30, meaning 4). Whether the workflows see the variable is Story 11.37's decision.
7. **The floor refuses unconditionally** (AC 16): nothing in the database says a pair came from rule M, so code cannot count accepts. Story 11.37 and the owner count.
8. **Undo removes only copied `month` rows** (AC 10): a copied `day` row keeps the Story 3.6w behaviour (a user may have used it since). Deletion is guarded by "nothing references it" and is a hard delete because `schedules` has no `deleted_at`; `calendar_additions.schedule_id` cascades, hence the guard, which also covers soft-deleted additions.
10. **Gate 2 was not run:** the story has no screen, component, hook or UI utility.

### Differences between the code and the acceptance criteria (recorded at hand-off, 2026-12-25; no AC text changed; item 10 records the owner's narrowing of AC 4)

Items 1 to 9 record readings of AC 2, 3, 6, 10, 13, 14 and 16 taken at hand-off (no AC text changed). Those that name code or operations:

4. **AC 3: the ratchet "field by field"** compares the decision used with the mode `off` with a recorded golden of today's decision over five fixtures, with the core clue off and on, and with the rule-M admission query forced to fail, picked out by the query's own SQL shape, not by call order.
5. **AC 10: undo also refreshes the winner's derived fields** only when the journal lists copied rows; a journal with `[]` runs exactly the code of before.
6. **Task 3.1:** `resolvers.ts` needed no change: `winnerEventId` is the real winner (a test proves the notification).
7. **Task 1.4:** coverage stays 100%, so `docs/badges/domain-coverage.json` is unchanged.
8. **Where the code lives:** the shared same-source-post guard moved to `same-source-post-guard.ts` (so the admission file has no import cycle with the matcher); `MonthRuleData` and the admission query are in `month-placeholder-admission.ts`; the rule-M step (`runMonthRule`) stays in `match-event-to-existing.ts`.
10. **AC 4 and the winner rule narrowed (owner, 2026-12-25, option "Organizer tetap menang"; decisions file `s-C12.md`, section "Merge winner rule 2026-12-25").** The first build made a dated roundup stub beat a month-only ORGANIZER event, which lost its primary post and its Story 11.33 notification (`resolve-suggested-match-notify.test.ts` failed, two tests). After the narrowing a month-only organizer-authored event keeps its primary post and notification; `epics.md` carries a dated note; AC 4's text is kept as written.
9. **`month_rule_shadow_error`** (class name only) is the console line of a caught failure, as `core_name_shadow_error` is.

### The helper (what to build in `packages/domain`)

Inputs are plain data, no DB type. `packages/domain` must stay dependency-free of DB and Node modules; the helper is dedup-specific and goes in `packages/domain/src/events/` beside `core-name-match.ts`. **Reusable function: it lives in `packages/domain`** (project rule); it is backend-only in practice (no React, no DB). Do not change `MATCH_SCORE_WEIGHTS`, `classifyMatchTier`, `decideMatchTier`, `decideMatchTierWithCoreName` or any threshold.

### Current state of the files this story changes (read at story creation, against `9ed84c6`)

| File | This story changes | Must be preserved |
|---|---|---|
| `apps/backend/src/lib/events/match-event-to-existing.ts` | rule M run after today's decision, in its own nested transaction; month data returned beside `clue`; `buildSameSourcePostGuard` shared | today's query and its `LIMIT 20` rows; the race-pack path and its signals; `evaluateCandidates`/`pickBest` behaviour for today's candidates; `export { DATE_WINDOW_DAYS }`; the `#>> '{}'` unwrap of `events.links` (BUG-063); with the mode `off` the returned `match` |
| `apps/backend/src/lib/events/core-name-condition.ts` | none (imported) | the SQL byte for byte |
| `packages/domain/src/events/core-name-match.ts` | none (imported) | all of it |
| `apps/backend/src/lib/events/resolve-suggested-match.ts` | the winner rule (AC 4); `winnerEventId` is the real winner | the `FOR UPDATE` lock, the clue and note writes, REJECT, the typed errors, the `via` rule |
| `apps/backend/src/lib/events/merge-events.ts` | journal the copies; undo deletes unreferenced copied month rows and refreshes the winner | every other step and its journal column; `mergeEvents` writes no table the grant doc does not name; the loser is soft-deleted, never hard-deleted |
| `packages/database/schema.ts` (`eventMerges`) | `copiedScheduleIds` | nothing else; `migrations-journal-order.ratchet.test.ts` |
| `apps/backend/src/lib/events/drain-match-backlog.ts` | + the helper and the month fields | the drain's merge condition, stale rules, `formatBacklogEvaluation` order |
| `apps/backend/src/lib/events/dedup-review-export.ts`, `packages/domain/src/events/dedup-review-evidence.ts` | `monthRule`, `monthNameOnly`, schedule `datePrecision` | no account data, no core text; the forbidden words of `race-pack-window-isolation.ratchet.test.ts`; `schemaVersion` 1 |
| `packages/domain/src/events/dedup-review-apply.ts` | `month-rule-only` | the other reasons and their order; `accept-override` |
| `apps/backend/src/lib/ingestor/evaluate-ingestion-match.ts`, `write-ingestion-decision.ts`, `build-dedup-decision-log.ts` | month data carried and 7 more fields | ids, numbers and codes only; the `high`, `mid`, `low` writes |
| `apps/backend/src/env.ts`, `festgrid-backend-stack.ts` (+ test), `.github/workflows/ci.yml`, `SETUP_WALKTHROUGH.md` | one more switch with three values (the `DEDUP_CORE_NAME_CLUE` pattern) | the existing switches and their tests |
| `apps/backend/src/drain-event-match-backlog.ts` | `--month-rule-shadow` | every existing flag |
| `.claude/skills/moderator-dedup-review/dedup_report.py` (+ test, `SKILL.md`) | validate and print the new signals and precision; add the reason | the report shape (`schemaVersion` 1), its other checks |

### The admission query (SQL guardrails)

- The admission query uses `activeOnly(events)`, `merged_into_event_id IS NULL`, `buildCoreNameCondition(coreInput)`, `buildSameSourcePostGuard(postId)`, `GROUP BY events.id`, `LIMIT 20` events, and runs only when the new item can have a rule-M candidate.
- **Traps carried over:** (1) the similarity filter may wrap the columns, the `%` leg may not; (2) `events.links` is a jsonb *string*: never add a raw cast over it; (3) an `EXPLAIN` on the small local table proves nothing about indexes: do not use a plan as evidence; (4) a bare `SAVEPOINT` does not protect a postgres.js transaction (Story 11.30 finding 1): use the nested `tx.transaction`; (5) never four concurrent queries on one connection (`backend-database.md`): run the reads one after another.
- **Data path check (Gate 3 condition):** the evaluation loads every candidate's full schedule rows through `evaluateCandidates`, so no new select is needed.

### Lambdas that run the matcher

The same three as Story 11.30: `IngestorLambda`, `AIProcessorLambda` (re-extract preview; it also runs `processIngestionJob` inline) and `ApiLambda` (re-extract Apply). **The dev repeats the search** (`grep` for `match-event-to-existing`, `evaluate-ingestion-match`, `drain-match-backlog`, `apply-post-reextraction` under `apps/backend/src/lambdas` and their imports) and the infrastructure test lists exactly the Lambdas found.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **one addition** (the journal column of owner answer 1); no mismatch otherwise. `schedules.date_precision` is `text NOT NULL DEFAULT 'day'` with a CHECK (11.33) and `DatePrecision` is in `packages/shared-types`.
- Impacted fields/contracts: `event_merges.copied_schedule_ids` (new, `jsonb NOT NULL DEFAULT '[]'`, `string[]`, ids only); `eventMerges` Drizzle type; `DedupDecisionLog` (7 fields), `BacklogEvaluation`, `DedupReviewSignals` (`monthRule: 'm1' | 'm2' | 'm3' | null`, `monthNameOnly: boolean`), `DedupReviewScheduleEvidence` (`datePrecision: DatePrecision`), `DedupReviewSkipReason` (`month-rule-only`), `BackendEnv` (`dedupMonthPlaceholder`). No GraphQL type, no web type.
- Required DB migration changes: one `ALTER TABLE "event_merges" ADD COLUMN "copied_schedule_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;` generated by `drizzle-kit generate` (journal `when` never hand-set), no data backfill, no index, no CHECK.
- Required TypeScript type changes: the interfaces above.
- Backward compatibility and rollout notes: the migrator runs before the deploy (`db-migrate` before `deploy-infrastructure`); old Lambda code inserts journal rows without the column and gets `[]`, and its `select()` ignores it. Merges journalled before the migration have `[]`, so their undo leaves copied rows as today (stated in the docs). The evidence contract changes once: `evidenceHash` covers the new fields, so pending pairs read `stale-evidence` once; the reader and the writer ship in one pull request. Dark by default: the switch is `off` and nobody sets the repository variable. The role `dedup_review_apply` needs no new grant (table-level INSERT/UPDATE on `event_merges`; it never undoes).
- Verification checks: `migrations-journal-order.ratchet.test.ts`; the migration applied twice; `merge-events-grants.test.ts`; the merge/undo tests of Task 2.5; the switch-off ratchet; the log test; the evidence test (hash changes, no core text); `tsc` of the four packages; the reader's unit tests.

### Architecture & UX Gate Findings

- **Epic-wide sweep:** `epic-readiness/epic-11-readiness.md` is `swept: true` (2026-11-27) but covers stories 11.1 to 11.22 only. The lightweight guard found this story adds something the sweep did not anticipate (an additive migration on a journal table and a changed undo), so Gate 1 and Gate 3 were run fresh for this story (one architect pass, 2026-12-24). Gate 2 was not run: the story has no UI.
- **Gate 1 (architecture and infrastructure): gap, small, absorbed.** Nothing bypasses the backend, calls an external service from the frontend or adds an API surface; the switch has its IaC (stack, `ci.yml`, infrastructure test) and the migration is drizzle-kit generated. Absorbed items: `merge-events-grants.test.ts` asserts the undo deletes only from `event_slug_aliases` and must list `schedules` too; `docs/infrastructure/3-database.md` says "the script never undoes a merge" and "No DELETE" and gains one sentence on the owner-role undo; `mergeEvents` itself must stay free of deletes; the rollout order is safe. Checked at creation: only `calendar_additions.schedule_id` references `schedules.id` (cascade), and the GraphQL `undoEventMerge` runs in the API Lambda (the app role).
- **Gate 3 (foundational and cross-cutting): gap, small, absorbed, no prerequisite story.** "Settled country" has no function in `packages/domain` and AD-63's Q2 (its definition) is open. The story absorbs a small private function in the helper's file (AC 15), recorded as a meaning for the owner's confirmation. No i18n, analytics, app shell, code generator or GraphQL change is involved.
- **Result:** no prerequisite story was added to `sprint-status.yaml` or `epics.md`. `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` need no change (CLAUDE.md section 4 is not triggered).

### Package boundaries and cross-cutting checks (from the persistent rules)

- **State management:** none (no web code). **Loaders:** none. **i18n locale keys:** none. **Analytics (PostHog) events:** none; the only observability is the `event_dedup_decision` line and its Logs Insights query (AD-60 Rule 5).
- **Dependencies:** no package is added; `zod` stays in `apps/web`, `ajv` in `apps/backend`; the helper uses neither.
- **Query DSL (AD-1/AD-2):** not applicable (write-path matcher, no event collection read, no endpoint). **Schema (AD-3):** the one migration ships as a drizzle-kit generated SQL file checked into the repository.
- **Cloud or external service setup:** none new; the repository variable follows the `DEDUP_CORE_NAME_CLUE` pattern, listed in `SETUP_WALKTHROUGH.md` (one table row) and in `7-event-dedup.md` and `2-backend.md`. Nobody sets the variable in this story.
- **Security (project rules):** the log, the export and the evaluation output carry no event name, core name, caption, handle or account id; the evaluation mode refuses a role that cannot bypass RLS; no credential, no GraphQL field and no public field is added (`auth-surface.ratchet.test.ts` untouched).

### Previous story intelligence

- **Story 11.30 (done, reviewed):** the pattern: helper returns both decisions and the caller picks; nested `tx.transaction` for the shadow (a bare `SAVEPOINT` fails with postgres.js); `parseArgs` conflict tracking with a `saw...` flag; the error class name only in the shadow error log; the infrastructure test could not run in the cloud sandbox (TLS) and is proven by CI. Deferred there and relevant here: stored pairs read the switch from their own environment.
- **Story 11.33 (done, parts A and B):** `mergeEvents` copies `datePrecision`; the undo clause and the evidence precision were deferred to this story by the owner; `date-precision-month-write.ratchet.test.ts` forbids writing `'month'` outside the extraction: the merge copy carries the value from an existing row and must not trip it (re-read the ratchet); `isNotificationOwedAfterWrite` and `gainedFirstDisplayedDayRow` read the winner.
- **Story 11.10:** the window-isolation ratchet (forbidden words in the drain, floor, evidence and export files).
- **Story 11.36 (review):** its findings are Story 11.34's input, not rule M's.

### Git intelligence

Recent commits on `claude/s-C12`: `9ed84c6 chore(s-C12): decisions file for slice C12 (Story 11.35)`, then master merges (`bf617c4`, `967de8a` Epic 15 readiness). Patterns to follow: one domain file with a 100% test and a barrel export, a thin backend change, decision-log fields documented in `7-event-dedup.md`, a pull request opened and never merged by the child.

### Latest technical information

No library is added or upgraded. PostgreSQL `pg_trgm`: GIN trigram indexes serve `%` on the bare indexed column only. Supabase keeps `pg_trgm` in the `extensions` schema. A failed statement aborts the whole Postgres transaction; with postgres.js only a nested `tx.transaction` isolates it (Story 11.30 finding 1). Drizzle: a jsonb column written as `[]` through the ORM is a real array, so no `#>> '{}'` unwrap is needed for `copied_schedule_ids` (the unwrap rule is for `events.links`, written double-encoded).

### Project Structure Notes

- New: `packages/domain/src/events/month-placeholder-match.ts` (+ test); `apps/backend/src/lib/events/` the admission query file and `month-rule-shadow-evaluation.ts` (+ tests), `match-event-to-existing.month-rule.test.ts`, one source-scan ratchet; one migration and its snapshot. No new top-level folder, no new package. The SQL and the savepoint live in `apps/backend`; `packages/domain` gets the pure part only.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 11.35"; "Added 2026-12-23" paragraph for CC-261223-j4n]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-23-month-only-event-dates.md` sections 4.1 (Rule M), 4.4 (AD-30 amendment), 9]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-30 (planned amendment CC-261223-j4n), AD-58, AD-60 Rule 5, AD-63 Q2]
- [Source: `_bmad-output/project-context.md` "Planned changes in flight: Epic 11 and Epic 12"; `_bmad-output/project-rules/backend-database.md` ("Event dedup entry points", "Schedule date precision"), `security.md`, `testing.md`]
- [Source: `docs/infrastructure/7-event-dedup.md`, `2-backend.md`, `3-database.md` ("Write access for the dedup review apply"); `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`]
- [Source: Story files `11-30-score-the-core-event-name-as-a-dedup-name-clue-in-shadow-mode.md`, `11-33-store-month-only-dates-with-a-precision-marker-and-keep-them-out-of-day-filters-day-matching-and-notifications.md` (Differences items, review deferrals)]
- [Source: code read at story creation: `core-name-match.ts`, `match-event-to-existing.ts`, `core-name-condition.ts`, `drain-match-backlog.ts`, `dedup-review-export.ts`, `dedup-review-evidence.ts`, `dedup-review-apply.ts`, `resolve-suggested-match.ts`, `merge-events.ts`, `merge-events-grants.test.ts`, `evaluate-ingestion-match.ts`, `build-dedup-decision-log.ts`, `match-scoring.ts`, `venue-text-match.ts`, `normalize-month-schedule.ts`, `env.ts`, `festgrid-backend-stack.ts`, `ci.yml`, `schema.ts` (`eventMerges`, `schedules`)]

### Backlog promotion

This story derives from the Sprint Change Proposal `sprint-change-proposal-2026-12-23-month-only-event-dates.md`, the `ref` of backlog row `CC-261223-j4n` (already `promoted`); this story's key is appended to its `stories`. One part not covered is carved into a child row: the moderator duplicate-events dialog copy (`IDEA-261224-*`, parent `CC-261223-j4n`). The proposal's other stories (11.34, 11.37) are not yet created and add their own keys. Matches no other row.

## Global Rules References

- [x] `_bmad-output/project-context.md` (core, index, "Planned changes in flight: Epic 11 and Epic 12"; Code Organization rules for `packages/domain`)
- [x] `_bmad-output/project-rules/backend-database.md` (Event dedup entry points, Schedule date precision, one connection per Lambda), `security.md` (ids and numbers only in logs; no auth or public field touched), `testing.md` (100% domain coverage, row-count ratchet, time in tests)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (canonical order and status vocabulary)
- [x] Architecture spine: AD-30 Rule 7 and Rule 9, AD-58, AD-60 Rule 5 (`_bmad-output/planning-artifacts/festgrid-architecture-spine.md`)
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `3-database.md`, `7-event-dedup.md`; PRD FR147 and Section 3.7 (read by grep, not whole)

## Implementation Plan (Rule-Compliant)

**File Change Plan**

- NEW `packages/domain/src/events/month-placeholder-match.ts`, `month-placeholder-match.test.ts`; EDIT `packages/domain/src/events/index.ts` (export; keep every other export), `dedup-review-evidence.ts` (+ test), `dedup-review-apply.ts` (+ test); a pure `isMonthOnlySchedules` predicate in `packages/domain`; `docs/badges/domain-coverage.json` only if coverage moves.
- NEW `packages/database/migrations/0113_*.sql` (next free number), its `meta/*_snapshot.json`; EDIT `packages/database/schema.ts`, `migrations/meta/_journal.json` (by `drizzle-kit generate` only).
- NEW `apps/backend/src/lib/events/` the admission query file, `month-rule-shadow-evaluation.ts`, `month-rule-shadow-evaluation.test.ts`, `match-event-to-existing.month-rule.test.ts`, a source-scan ratchet test (name it by the rule it pins).
- EDIT `apps/backend/src/lib/events/match-event-to-existing.ts`, `merge-events.ts`, `merge-events-grants.test.ts`, `resolve-suggested-match.ts` (+ tests), `drain-match-backlog.ts` (+ test), `dedup-review-export.ts` (+ test), `apps/backend/src/lib/ingestor/evaluate-ingestion-match.ts`, `write-ingestion-decision.ts`, `build-dedup-decision-log.ts` (+ test), `apps/backend/src/env.ts`, `apps/backend/src/drain-event-match-backlog.ts` (+ test), `apps/backend/src/schema/resolvers.ts` only if the accept path's notification reads need the real winner (re-read; change only if a test proves it).
- EDIT `apps/infrastructure/lib/festgrid-backend-stack.ts`, `festgrid-backend-stack.test.ts`; `.github/workflows/ci.yml` (one env line and a comment on the deploy step); `SETUP_WALKTHROUGH.md` (one table row).
- EDIT `.claude/skills/moderator-dedup-review/dedup_report.py`, `test_dedup_report.py` (and `SKILL.md` if it lists the floor reasons).
- EDIT docs: `docs/infrastructure/7-event-dedup.md`, `2-backend.md` (one line), `3-database.md` (undo and the journal), `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`, `_bmad-output/project-rules/backend-database.md`, spine AD-30 marks (`festgrid-architecture-spine.md`, only the `[PLANNED: Story 11.35]` marks).
- NOT touched: weights, thresholds and constants in `match-scoring.ts`; `core-name-match.ts` and `findRacePackMatch`'s query; `buildDateAndLinkAdmission` and `minScheduleDayDifference` (11.33's); any prompt, response schema, fingerprint or request-lock fixture; any GraphQL file; `apps/web`; `packages/ui`; the `dedup-review-*` workflows; the PRD; the proposal; `project-context.md`; decisions files.

**Rule Mapping**

| Story decision | Rule |
|---|---|
| One pure helper, 100% covered, no DB import | project-context "Code Organization (Domain vs UI)" and the DB/Node leakage rule; testing.md "Unit Test Requirement" |
| One tier derivation and one rule-M derivation, source-scan tests | backend-database.md "Event dedup entry points" (never re-derive a tier elsewhere) |
| Admission by the shared core-name leg, bare columns, no new index | the Story 11.10 index rule; AD-30 Rule 7 |
| Nested transaction, caught shadow error | Story 11.30 finding 1; AD-30 Rule 7 observability |
| Log numbers, ids and codes only | AD-60 Rule 5; security.md; public repo |
| Evidence gains codes, never names; reader in the same PR | backend-database.md "AI-review evidence export" (`schemaVersion` stays 1) |
| Switch read in one place, stack default `'off'`, `ci.yml`, infrastructure test | the `DEDUP_CORE_NAME_CLUE` / `TIER_MERGE_ENABLED` pattern; security.md "Infra-wide checks" |
| Winner rule in `resolveSuggestedMatch` only | AD-30 Rule 9 (one place a suggestion is resolved) |
| Journal column by drizzle-kit, ids only, no hand-set `when` | AD-3; BUG-095 journal rule; `merge-events-grants.test.ts` |
| Diagram and docs updated in the same change | backend-database.md (any change to the dedup flow updates the diagram) |
| Fictional fixtures, ids only in docs | public-repository rule (CLAUDE.md section 5) |

**Verification Plan**

- `packages/domain`: `pnpm --filter @festgrid/domain test` (c8 at 100%) through `run-check.ts --kind test`.
- `apps/backend`: the new and existing suites of Task 8 through the row-count ratchet runner on the seeded local database (`scripts/cloud-db-setup.sh` first; rebuild `packages/domain` and `packages/database` dist first); lint and `tsc`.
- `packages/database`: `migrations-journal-order.ratchet.test.ts`; the migration applied twice locally.
- `apps/infrastructure`: `festgrid-backend-stack.test.ts` (new switch test) and `invariant-sweep.test.ts` (may not run in the cloud sandbox because of TLS, as in Story 11.30; proven by CI then).
- `python3 -m unittest` on the skill's `test_dedup_report.py`.
- Failures compared with `mailbox-runner/test-baseline.json`; no claim of green without it.
- Runtime check (offline only): run the evaluation mode on the local seeded database (`--month-rule-shadow --evaluate-only`) and read the counts; nothing runs against production, AWS or Gemini.

## Pre-Coding Approval Gate

State: **approved by the owner, recorded by the dev (2026-12-25).** The gate was not delegated to the root session (the two owner answers of 2026-12-24 change the scope of `epics.md` Story 11.35); the owner answered it directly in the root session's dialog (decisions file `s-C12.md`, sections "Gate 2026-12-25" and "Gate approval 2026-12-24"). The owner accepted the readings of Meanings 1, 7 and 8.

- [x] Scope confirmation (ACs 1 to 17; stage 2 of rule M, the moderator dialog copy and the web stay out; the switch stays off and nobody sets the variable)
- [x] Architecture and boundary confirmation (helper in `packages/domain`, SQL and nested transaction in `apps/backend`, three Lambdas, one additive migration on `event_merges`, no prompt or GraphQL change)
- [x] Testing plan confirmation (domain 100% plus a property test; the local-Postgres cases of AC 8; the switch-off ratchet; the merge and undo tests; the infrastructure test)
- [x] The "Meanings fixed at story creation" (items 1 to 10)
- [x] The settled-country definition of AC 15 (AD-63's Q2 stays open)
- [x] Explicit human approval state: approved by the owner (2026-12-24 and 2026-12-25, see above)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: both gaps found are small and absorbed (Dev Notes, "Architecture & UX Gate Findings"); no prerequisite story was added

## Testing Requirements

- [x] Unit tests (`packages/domain`, 100%): the helper, the candidate choice, the settled country, the month-only predicate, the evidence and floor changes
- [x] Property test: rule M never yields `high`
- [x] Integration tests on local Postgres (fictional fixtures): the switch-off ratchet (core clue off and on), the forced shadow failure, the query shape, the cases of AC 8, the modes `place` and `all`, the per-event limit, merge and undo with the journal, the winner rule
- [x] Log test (AC 5), evidence test (AC 6 and 11), source-scan ratchets (one rule-M derivation; one reader of the switch)
- [x] Infrastructure test (three Lambdas, default `'off'`)
- [x] Reader unit tests (`dedup_report.py`)
- [x] E2E tests: not applicable (no user flow changes in the web; the moderator screen is unchanged)

## Deliverables Checklist

- [x] The helper and its tests at 100% coverage
- [x] The migration, the journal column, the undo that removes the copied month row
- [x] The winner rule in `resolveSuggestedMatch`
- [x] The admission query, the rule-M step in the matcher with the mode applied
- [x] The switch (`env.ts`, stack, `ci.yml`, `SETUP_WALKTHROUGH.md`, infrastructure test)
- [x] The seven log fields and their test
- [x] Lockstep: drain, export (with precision), floor reason, reader, preview and Apply through `evaluateIngestionMatch`
- [x] The evaluation mode of the drain script
- [x] Docs, the dedup flow diagram and its status section, the project-rules note, AD-30 marks
- [x] Pull request: opened by the pipeline after this run, from the branch `claude/s-C12` with `origin/master` merged in (the child never merges it); status `review`

## Out of Scope

- **Turning the switch on** and reading the shadow log: Story 11.37 (labelling before the log, the owner sets the repository variable, the stored-pair scan).
- **Stage 2** of rule M: backlog row `IDEA-261223-kwd`.
- **The moderator duplicate-events dialog copy** (`apps/web/locales`, `DuplicateEventsPage.mergeConfirmDescription`): after the winner rule the sentence is wrong for some accepted pairs. The branch is backend only; the change is carved into a child backlog row.
- **Counting accepted rule-M pairs in code** (a stored marker on the suggestion): not built (Meaning 7).
- **Giving the dedup-review workflows the switch variable:** Story 11.37's decision.
- **Epic 13 uses:** rule M never merges pairs of different months.
- Any change to weights, thresholds, `MID_PROMOTION_MAX_DAY_DIFF`, the stub repeat, `DATE_WINDOW_DAYS`, `SHARED_LINK_DATE_WINDOW_DAYS`, `RACE_PACK_DATE_WINDOW_DAYS`, the race-pack path, `DEDUP_CORE_NAME_CLUE`, any prompt, extraction schema or fingerprint; any GraphQL or web change; the PRD, `project-context.md` and the proposal; running anything against production.

## Definition of Done

- [x] AC satisfaction (1 to 17)
- [x] Required tests passing (compared with `mailbox-runner/test-baseline.json`) -- **except `apps/infrastructure`: proven by CI, not run green here** (see Completion Notes)
- [x] Lint and type checks passing for touched packages (`packages/domain`, `packages/database`, `apps/backend`, `apps/infrastructure`) -- lint 8 of 8 and build 8 of 8 pass here; the `apps/infrastructure` *tests* are proven by CI, not run green here
- [x] `packages/domain` at 100% coverage and the coverage badge current
- [x] The row-count ratchet passes (no test leaves rows)
- [x] The documents of AC 9 are updated in the same pull request
- [x] Status set to `review` by the dev story; `done` after a Full-tier code review with no open `[Review][Patch]` or `[Review][Decision]` item

## Completion Status

- [x] Story file created (2026-12-24), status `ready-for-dev`. The Pre-Coding Approval Gate was approved by the owner (2026-12-24 and 2026-12-25).
- [x] Implemented by `bmad-dev-story` (2026-12-25), status `review`. The Full-tier code review ran (2026-12-24 to 25) and its four patches were fixed in the one follow-up round (2026-12-26), status `review` again; a second follow-up round (2026-12-27, the six round 2 patches) is done and status is `review` again; `done` only after a third review, with no open `[Review][Patch]` or `[Review][Decision]` item. The pull request is opened by the pipeline and merged by the root, never by this child.

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation); claude-sonnet-5-5 (dev story, 2026-12-25)

### Debug Log References

- A stale `packages/domain` or `packages/database` dist made the first backend runs fail (`isMonthOnlySchedules is not a function`, a missing `copiedScheduleIds`): both were rebuilt before the backend tests, as the batch rules say.
- Running `dedup-review-export.test.ts` in parallel with a new test that inserts a pending suggestion changed its `totalPending` count; alone (`--test-concurrency=1`) it passes. The repo runner runs files one by one.

### Completion Notes List

- **Domain:** `decideMonthPlaceholderMatch`, `pickMonthPlaceholderCandidate`, `monthRuleCase`, `settledCountry`, `isMonthOnlySchedules` in `month-placeholder-match.ts`, with a seeded property test. `packages/domain` is at 100% (lines, branches, functions); the badge is unchanged.
- **Migration 0113** (`event_merges.copied_schedule_ids`, generated by `drizzle-kit generate`, applied twice locally, the second a no-op). `mergeEvents` journals the ids it copies; `undoEventMerge` deletes the journalled rows that are still `month` and referenced by nothing, then refreshes the winner. `merge-events-grants.test.ts` and `3-database.md` updated.
- **Winner rule** in `resolveSuggestedMatch` (no switch), narrowed by the owner on 2026-12-25 (see Differences item 10), with undo; the two Story 11.33 notification tests pass unchanged.
- **Switch** `DEDUP_MONTH_PLACEHOLDER` (`env.ts`, stack on the three Lambdas, `ci.yml`, `SETUP_WALKTHROUGH.md`, `2-backend.md`, infrastructure test). Nobody set the variable.
- **Matcher:** the admission query (`month-placeholder-admission.ts`) and the rule-M step run in a nested transaction after today's decision; a forced failure is logged as `shadow-error` and leaves the result and the transaction intact. Seven log fields and their tests.
- **Readers in lockstep:** `evaluateStoredPair` (drain, `evaluateBacklogRow`, export, evaluation mode), export evidence (`monthRule`, `monthNameOnly`, `datePrecision`), the floor reason `month-rule-only`, `dedup_report.py`, its tests and `SKILL.md`. Evaluation mode `--month-rule-shadow --evaluate-only`. A source-scan ratchet pins one derivation and one reader of the switch.
- **Docs:** `7-event-dedup.md`, `event-dedup-flow.html` (section and status), `backend-database.md`, AD-30 marks `[BUILT, switch off]` plus a dated note of the two owner answers.
- **Verification (run through `run-check.ts` and the files' own runners):** lint passes (8 of 8); build passes (8 of 8); `python3 -B -m unittest test_dedup_report` passes; `pnpm test` passes for `packages/domain`, `packages/database` and `apps/backend`. **Not green overall:** `apps/infrastructure` reports failures (36 in the full parallel run; run alone, `festgrid-backend-stack.test.ts` has 2 failures, the same two as on the clean checkout without this story's changes). They look environmental (the sandbox, as Story 11.30 also found); `mailbox-runner/test-baseline.json` records no failures, so this is **not** claimed green and CI must prove it. The new test `DEDUP_MONTH_PLACEHOLDER is on the Ingestor, AI-processor and API Lambdas only, default "off"` passes.
- **Follow-up round 2026-12-26 (4 review patches, all fixed):** (1) `BacklogEvaluation.monthTodayTier` read by the evaluation mode; (2) `measureCoreSimilarity` in `runMonthRule`; (3) the ratchet is now a golden plus a failure injected by SQL shape; (4) doc comment sentence fixed. `docs/infrastructure/7-event-dedup.md` updated.
- **Follow-up round 2 (2026-12-27, 6 review patches, all fixed):** (1) winner-rule wording in every place (figure node, `7-event-dedup.md`, spine, `resolvers.ts`, `backend-database.md`, `epics.md` note, diagram prose, doc comment); text only. (2) Spine AD-30 amendment made consistent; the floor is documented as unconditional. (3) `7-event-dedup.md` attended-loop sentence. (4) `evaluateMonthRuleShadow` gets an `evaluate` test seam and a new test. (5) `chooseWinnerEventId`: a schedule-less new event no longer wins. (6) Definition of Done boxes annotated. **Verification:** lint 8 of 8 and build 8 of 8 pass through `run-check.ts`; the full test run passes for `packages/domain`, `packages/database`, `apps/backend` and fails only in `apps/infrastructure` (the same environmental failures as before, none of them new; CI must prove it).
- **Fix pass round 3 (2026-12-25, 4 patches, all fixed):** see each item below. A jsonb unwrap was needed in the undo guard (`cannot extract elements from a scalar`, the double-encoded string). New failures against the baseline: only the `apps/infrastructure` ones above (environmental). `packages/domain` stays at 100%. No migration, no commit, no push.
- No production database, AWS, writer credential, Gemini run or paid scrape was used; the evaluation mode was exercised only on the local seeded database through its test.

### File List

- Fix pass (round 3, 2026-12-25): `packages/domain/src/events/month-placeholder-match.ts` and `.test.ts`, `packages/domain/src/geolocation/city-matches-keywords.ts` and `.test.ts`; `apps/backend/src/lib/events/merge-events.ts`, `merge-events.undo-copied-rows.test.ts`, `match-event-to-existing.month-rule.test.ts`; `docs/infrastructure/7-event-dedup.md`; `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`, `festgrid-architecture-spine.md`, `epics.md`; `_bmad-output/implementation-artifacts/backlog.yaml`, this story file and `sprint-status.yaml`
- `packages/domain/src/events/month-placeholder-match.ts` (new), `month-placeholder-match.test.ts` (new), `index.ts`, `dedup-review-evidence.ts`, `dedup-review-evidence.test.ts`, `dedup-review-apply.ts`, `dedup-review-apply.test.ts`
- `packages/database/schema.ts`, `packages/database/migrations/0113_cooing_killraven.sql` (new), `migrations/meta/0113_snapshot.json` (new), `migrations/meta/_journal.json`
- `apps/backend/src/env.ts`, `drain-event-match-backlog.ts`, `drain-event-match-backlog.test.ts`
- Follow-up round 2 (2026-12-27): `apps/backend/src/lib/events/resolve-suggested-match.ts` and `.winner-rule.test.ts`, `month-rule-shadow-evaluation.ts` and `.test.ts`, `apps/backend/src/schema/resolvers.ts` (comment); `docs/infrastructure/7-event-dedup.md`; `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`, `festgrid-architecture-spine.md`, `epics.md`; `_bmad-output/project-rules/backend-database.md`
- Follow-up round: `apps/backend/src/lib/events/match-event-to-existing.ts` and `.month-rule.test.ts`, `drain-match-backlog.ts` and `.month-rule.test.ts`, `month-rule-shadow-evaluation.ts`; `packages/domain/src/events/dedup-review-apply.ts`; `docs/infrastructure/7-event-dedup.md`
- `apps/backend/src/lib/events/`: (winner rule narrowed 2026-12-25: `resolve-suggested-match.ts`, `resolve-suggested-match.winner-rule.test.ts`) `month-placeholder-admission.ts` (new), `same-source-post-guard.ts` (new), `month-rule-shadow-evaluation.ts` (new) and `.test.ts` (new), `month-rule-single-derivation.ratchet.test.ts` (new), `match-event-to-existing.ts`, `match-event-to-existing.month-rule.test.ts` (new), `merge-events.ts`, `merge-events-grants.test.ts`, `merge-events.undo-copied-rows.test.ts` (new), `resolve-suggested-match.ts`, `resolve-suggested-match.winner-rule.test.ts` (new), `drain-match-backlog.ts`, `drain-match-backlog.month-rule.test.ts` (new), `dedup-review-export.ts`, `dedup-review-export.test.ts`
- `apps/backend/src/lib/ingestor/`: `evaluate-ingestion-match.ts`, `write-ingestion-decision.ts`, `build-dedup-decision-log.ts`, `build-dedup-decision-log.test.ts`
- `apps/backend/src/lib/ai-processor/rehost-post-image.test.ts`, `upload-face-blur-thumbnail.test.ts` (the new `BackendEnv` field)
- `apps/infrastructure/lib/festgrid-backend-stack.ts`, `festgrid-backend-stack.test.ts`; `.github/workflows/ci.yml`; `SETUP_WALKTHROUGH.md`
- `.claude/skills/moderator-dedup-review/dedup_report.py`, `test_dedup_report.py`, `SKILL.md`
- `docs/infrastructure/2-backend.md`, `3-database.md`, `7-event-dedup.md`; `_bmad-output/planning-artifacts/epics.md` (dated note); `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`, `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`; `_bmad-output/project-rules/backend-database.md`
- `_bmad-output/implementation-artifacts/11-35-match-month-placeholders-and-real-dates-in-shadow-mode-rule-m.md`, `sprint-status.yaml`

### Review Findings

Full-tier code review, 2026-12-24 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three layers ran and each reported `Rules read:` for `project-context.md`, `backend-database.md`, `security.md`, `testing.md`). No high finding. Each patch below was reproduced by reading the code at the location.

- [x] [Review][Patch] The evaluation mode's tier-change labels used the wrong "today" tier (medium). [apps/backend/src/lib/events/drain-match-backlog.ts, apps/backend/src/lib/events/month-rule-shadow-evaluation.ts] *Fixed 2026-12-26: `BacklogEvaluation.monthTodayTier` is reported and read by the evaluation mode.*
- [x] [Review][Patch] The same pair could be judged differently at ingestion and in the backlog or export (low-medium). [apps/backend/src/lib/events/match-event-to-existing.ts] *Fixed 2026-12-26: `runMonthRule` measures the core similarity (`measureCoreSimilarity`).*
- [x] [Review][Patch] The AC 3 switch-off ratchet could not see a regression of today's path, and its failure injection counted selects (medium). [apps/backend/src/lib/events/match-event-to-existing.month-rule.test.ts] *Fixed 2026-12-26: golden of today's decision plus failure injected by the admission query's SQL shape.*
- [x] [Review][Patch] Broken sentence in the floor's doc comment (low). [packages/domain/src/events/dedup-review-apply.ts] *Fixed 2026-12-26.*

Dismissed as noise or decided (not listed above). Nothing deferred, so nothing was added to `deferred-work.md` or the backlog.

### Review Findings (round 2)

Full-tier code review, round 2, 2026-12-25 (the whole diff `641abb1..HEAD`; Blind Hunter, Edge Case Hunter, Acceptance Auditor all ran; each reported `Rules read:` for `project-context.md`, `backend-database.md`, `security.md`, `testing.md`; this session read the same four). The four round 1 patches were checked in the code and are really fixed. No high finding and no `[Review][Decision]` item: the owner file covers the winner rule, the migration, the precision in the evidence and the unconditional floor. Patches are left as action items.

- [x] [Review][Patch] The merge winner was still described as "always the candidate / the existing event" in several places (figure node, `7-event-dedup.md`, spine AD-30 Rule 9 and amendment item 4, `resolvers.ts` comment, `backend-database.md`, `epics.md` note, diagram prose, doc comment of `resolve-suggested-match.ts`) (medium, text contradicts code). *Fixed 2026-12-27: every place now states the narrowed winner rule. Class sweep: grepped docs, planning artifacts, project rules, backend and domain sources; nothing else found.*
- [x] [Review][Patch] Spine AD-30 amendment CC-261223-j4n was internally inconsistent (header, a doubled clause in item 4, the floor wording in item 3) (low-medium, text). *Fixed 2026-12-27: header says Story 11.35 parts built (items 2, 3, 4); item 4 clause rewritten once; item 3 says the floor refuses unconditionally and the constant is read by nothing; `epics.md` note (dated 2026-12-25) states the same for AC 6/16, AC text unchanged.*
- [x] [Review][Patch] `docs/infrastructure/7-event-dedup.md` (attended decision loop) said nothing about the export or the floor changes (low, text). *Fixed 2026-12-27: the sentence now says only the apply workflow is unchanged and names the evidence fields and the `month-rule-only` floor reason.*
- [x] [Review][Patch] No test proved the evaluation report uses the tier the decision used when `DEDUP_CORE_NAME_CLUE` is on (low-medium, test gap). [apps/backend/src/lib/events/month-rule-shadow-evaluation.test.ts, apps/backend/src/lib/events/month-rule-shadow-evaluation.ts] *Fixed 2026-12-27: `evaluateMonthRuleShadow` takes an optional `evaluate` seam (default `evaluateStoredPair`); the new test fails on the old code.*
- [x] [Review][Patch] `chooseWinnerEventId` let a schedule-less NEW event win (low, edge case). [apps/backend/src/lib/events/resolve-suggested-match.ts] *Fixed 2026-12-27: the candidate wins; the test that asserted the old outcome now asserts the candidate wins (it failed before the fix).*
- [x] [Review][Patch] The Definition of Done boxes for tests and lint of `apps/infrastructure` were ticked while the Completion Notes say "not claimed green" (low, process text). The root already holds the rule that a red required check blocks the merge. [this file, Definition of Done] *Fixed 2026-12-27: the two boxes are annotated.*

Dismissed as noise or decided (not listed above). Nothing deferred, so nothing was added to `deferred-work.md` or the backlog.

### Review Findings (round 3)

Full-tier code review, round 3 (last), 2026-12-25: the whole diff `641abb1..HEAD`. Blind Hunter, Edge Case Hunter and Acceptance Auditor all ran as separate subagents; each reported `Rules read:` for `project-context.md`, `backend-database.md`, `security.md`, `testing.md`; this session read the same four. The owner file `11.35_bmad-code-review-3.md` covers the winner rule, the migration, the evidence precision, the unconditional floor and the gate readings, so no question to the owner was needed. Round 1 and round 2 code fixes are really fixed; the round 2 wording fix was NOT complete in every place (patch 3 below). No high finding, no `[Review][Decision]`. Patches are left as action items.

- [x] [Review][Patch] The place anchor counted a location that names only a city (medium). [packages/domain/src/events/month-placeholder-match.ts] *Fixed 2026-12-25 (fix pass): `anchorView` and `isCityOnlyPlaceText` (`city-matches-keywords.ts`); `hasVenueMatch` is unchanged for its other callers; what the check cannot detect is stated in the code comment and `7-event-dedup.md`. Tests fail on the old code.*
- [x] [Review][Patch] Undo of an older merge could delete a copied month row that a later merge's journal still points to, and the later undo then failed on the foreign key (low-medium; this path did not exist before this story, because copies were never deleted). The undo has no order guard. [apps/backend/src/lib/events/merge-events.ts] *Fixed 2026-12-25 (fix pass): the delete of `undoEventMerge` skips a copied row that the journal of a merge not yet undone names as `previousScheduleId` (jsonb unwrapped for the double-encoded string, BUG-063). Chain test on local Postgres (B into A, A into C, undo in both orders); it fails on the old code. Consequence: after both undos the older merge's copied month row stays on A, as copies did before this story.*
- [x] [Review][Patch] Text that contradicts the code or the owner's decisions remained in several places (low-medium; one finding): (a) `docs/infrastructure/7-event-dedup.md` export "Output" fields; (b) the ACCEPT node title of `event-dedup-flow.html`; (c) the spine AD-30 amendment header and the AD-58 amendment on Story 11.33's parts; (d) `backlog.yaml` `IDEA-261224-src` and the `epics.md` note on the dialog sentence; (e) a pointer from Meanings to Differences item 10 in this story file. *Fixed 2026-12-25 (fix pass): all five places (`backlog-check.py` unchanged from the baseline). Also documented the undo guard.*
- [x] [Review][Patch] The AC 2 forced-failure test picked the query to break by call order (low, test). Pick it by the admission query's SQL shape, as the ratchet does. [apps/backend/src/lib/events/match-event-to-existing.month-rule.test.ts] *Fixed 2026-12-25 (fix pass): the test breaks the admission query picked out by its SQL shape (`failMonthAdmission`, a real division-by-zero inside the savepoint), counts the hit and asserts the core-name query was not the one broken; no call counter.*

Dismissed or already decided (not listed above, no repeat of an earlier finding). Nothing deferred, so nothing was added to `deferred-work.md` or the backlog.

### Review Findings (targeted, round 3 fixes)

Targeted review of the fix commit `6e5cee9` only (owner's scope; no full round). Blind Hunter, Edge Case Hunter and Acceptance Auditor ran as separate subagents; each reported `Rules read:` for `project-context.md`, `backend-database.md`, `security.md`, `testing.md`. Findings were reproduced by the reviewers (local Postgres, snippets, mutations of the fix, all red). No high finding, no `[Review][Patch]`, no `[Review][Decision]`.

Verdict per item:
1. Place anchor: fixed; `hasVenueMatch` is unchanged. Mutation tests fail.
2. Undo guard: chain B into A, A into C, in both undo orders: no foreign key failure, no lost row; the normal single undo is not blocked; the SQL is correct on the double-encoded string, a proper array, `[]` and SQL NULL (zero rows). Removing the guard or the unwrap makes the tests fail.
3. Text contradictions (a) to (e): all gone. `backlog-check.py` shows no failure naming an edited row.
4. Forced-failure test: picks the admission query by its SQL shape, injects a real division by zero, asserts the hit count, `shadow-error` on the month gate and that the core-name gate was not the broken one; it cannot pass without the injection.
Switch `off`: no decision field differs.

Findings, all low, none an open item (fail-safe, shadow only with the switch off, or unreachable from the app):

- [Low] Known limits of the place-anchor check (documented in the code comment and `7-event-dedup.md`); at most `mid` in shadow, and the AI floor refuses every rule-M `mid`. Story 11.37 measures the shadow log before anything acts. [month-placeholder-match.ts `anchorView`, city-matches-keywords.ts `isCityOnlyPlaceText`]
- [Low] The undo guard's raw SQL calls `jsonb_array_elements` on every unundone journal row: a jsonb `null` or object in `repointed_calendar_addition_ids` (for example a double-encoded `"null"`) would make an undo with copied ids throw. Not reachable through the app (column NOT NULL, typed array, written by drizzle); a `jsonb_typeof(...) = 'array'` guard in the `CASE` would harden it. [merge-events.ts]
- [Low] Undo order: undoing the first merge before the second keeps the copied month row on A for good (the guard held it), and the second undo puts the addition on A's copy. This is the consequence already recorded in the fix pass; the clean order is newest merge first; no row is lost and no foreign key fails. A leaked month row is the safe direction. [merge-events.ts]
- [Low] Comments in `drain-event-match-backlog.ts` and `lib/events/drain-match-backlog.ts` compare the drain's merge with the moderator's accept slightly imprecisely; behaviour is right. Optional wording tweak.

Nothing deferred, so nothing was added to `deferred-work.md` or the backlog. No open patch or decision item: status set to `done`.

## Change Log

- 2026-12-25: Fix pass for the four round 3 patches (place anchor, undo order guard, remaining text contradictions, shape-picked forced-failure test); tests first, shown red on the old code. Checks: lint 8 of 8 and build 8 of 8 pass; tests pass for `packages/domain` (100% coverage), `packages/graphql-select`, `packages/visual-audit` and `apps/backend`; `apps/infrastructure` has the same environmental failures as before (`registry.npmjs.org` TLS error in the sandbox; CI must prove them). Status `review`; one targeted review of the fix diff next.
- 2026-12-25: Code review round 3 (last): four patches left as action items. Status stays `review`; `done` after these are fixed.
- 2026-12-27: Follow-up round 2 after the second code review: 6 patches fixed (winner-rule wording and the figure in all places, spine AD-30 amendment and floor wording, one `7-event-dedup.md` sentence, a clue-on evaluation-report test with an `evaluate` seam, a schedule-less new event no longer wins in `chooseWinnerEventId`, Definition of Done annotated). Status `review`.
- 2026-12-25: Code review round 2: six patches left as action items. Status `in-progress`.
- 2026-12-26: Follow-up round after the code review: 4 patches fixed, docs updated. Status `review`.
- 2026-12-24: Story 11.35 created (`ready-for-dev`). Owner answers recorded: one journal-column migration for the undo, schedule precision in the AI-review evidence.
- 2026-12-25 (after dev, owner decision): the merge winner rule narrowed (a month-only organizer event stays the winner); tests, code comment, docs, diagram, spine note, epics note updated; `resolve-suggested-match-notify.test.ts` unchanged and green.
- 2026-12-25: Pre-Coding Approval Gate recorded (owner). Implemented: rule M helper, migration 0113 and the undo of copied month rows, the merge winner rule, the switch, the admission query and matcher step, the seven log fields, the lockstep readers (drain, export with precision, floor reason, `dedup_report.py`), the evaluation mode, tests, documents. Status `review`.
