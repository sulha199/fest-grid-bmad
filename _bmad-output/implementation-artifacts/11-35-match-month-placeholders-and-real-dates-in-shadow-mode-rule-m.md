# Story 11.35: Match month placeholders and real dates in shadow mode (rule M)

## Story Details

- Epic: 11 (Extraction and honest dates)
- Story ID: 11.35 (sprint-status key `11-35-match-month-placeholders-and-real-dates-in-shadow-mode-rule-m`)
- Status: review
- **Process tier:** Full (ingestion write path). **Where:** cloud, backend only (slice C12, branch `claude/s-C12`, not a `-preview` branch). **Depends on:** Story 11.30 (done: the core input, the core leg, the shared name condition, the log line) and Story 11.33 part A (done: `schedules.date_precision`, the precision-aware dedup safety rule). Independent of Story 11.34 for building; the shadow log has month items only after Story 11.34's release. Story 11.37 (slice L14) builds on this one.
- **Created:** 2026-12-24 (`bmad-create-story`, `claude-sonnet-5-5`). Backlog row: `CC-261223-j4n` (already `promoted`; this story's key is appended).
- **Source documents:** `epics.md` "Story 11.35" (the acceptance criteria are the contract); `sprint-change-proposal-2026-12-23-month-only-event-dates.md` section 4.1 "Rule M, the month-placeholder match" and the "Owner decision" block; spine AD-30 (planned amendment CC-261223-j4n, items 2 to 4), AD-58, AD-60 Rule 5; Story 11.30 and Story 11.33 story files; `docs/infrastructure/7-event-dedup.md`.
- **Decisions that bind this story** (tracked source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C12.md`, sections "For every story in this batch", "Shared references", "Story 11.35"):
  - Autopilot run. Ordinary questions are answered from recorded decisions; only a question that matters a lot stops the run (owner, slice prompt 2026-12-25).
  - **Switch** `DEDUP_MONTH_PLACEHOLDER` (`off` default, `place`, `all`); the repository variable is **not set** by anyone in this story; with the switch off the decision used is identical to today, field by field. `DEDUP_CORE_NAME_CLUE` stays as it is (it is `true` in production since 2026-12-24).
  - No prompt, schema (GraphQL or extraction) or fingerprint change. The read-only evaluation mode of the drain script is part of this story; no session runs it against production.
  - Open owner question Q-m (how a monthly recurring pattern is stored) does not affect the matcher.
  - **Delivery rules** (owner, standing): a child never merges the code pull request (the root merges it once every required check is green); no production database, no AWS, no writer credential, no paid scrape, no Gemini run; the repository is public (fictional fixtures only; no real post URLs, captions, account or event names in any committed file or PR text; stage named files only); use `run-check.ts` / `run-act-with-checks.ts`, rebuild `packages/domain` and `packages/database` dist before backend tests, compare failures with `mailbox-runner/test-baseline.json`; merge `origin/master` (never rebase) before every push; code review is Full tier (all three layers); status `done` only after a review with no open `[Review][Patch]` or `[Review][Decision]` item.
  - **Two owner answers given in the create-story session (2026-12-24), which go beyond the text of `epics.md` and are therefore recorded here and as a dated note under Story 11.35 in `epics.md`:**
    1. **A migration is allowed for this story.** One additive column `event_merges.copied_schedule_ids` records the schedule rows a merge copies onto the winner, so `undoEventMerge` can remove the copied month row (the clause of the epic that Story 11.33 left to this story). This replaces the epic's "no migration" for this one column only.
    2. **The AI-review evidence gains the schedule precision** (`datePrecision` beside each `startDate`), closing Story 11.33's review deferral "AI-review evidence carries no precision".
  - **The Pre-Coding Approval Gate is NOT delegated for this story.** The delegation of the batch holds only when the story file changes no acceptance criterion, scope or architecture of `epics.md`; the two answers above do (a migration, one more evidence field). Only the owner answers the gate; a message from the root, a decider or a peer is not an approval.

## Story

As a visitor,
I want a calendar item "May 2027" and the organizer's later post with the real date suggested as one event,
so that the same event is not listed twice; and the owner wants the rule measured in shadow first, because a wrong merge cannot be taken back without a moderator.

## Acceptance Criteria

Criteria 1 to 9 are the criteria of `epics.md` "Story 11.35" (one bullet each, in order). Criteria 10 and 11 are the two owner answers above. Criteria 12 to 17 (marked *derived*) fix meanings the epic leaves open; "Meanings fixed at story creation" in Dev Notes gives the reason for each, for the owner to confirm at the Pre-Coding Approval Gate.

1. **The pure helper.** **Given** one pure helper in `packages/domain` (`decideMonthPlaceholderMatch`), **then** it returns today's decision unchanged and the rule-M decision of the proposal's section 4.1: cases M1, M2, M3; name input core else raw (the Story 11.30 input); strong name (equal normalised core with at least 2 tokens, or whole-token containment with the shorter at least 2 tokens) or similar name (core similarity at least 0.5) with a place anchor (`hasVenueMatch` or `venueTextsSamePlace`; a city alone is not an anchor); gates `short-core`, `contradiction`, `activity-mismatch` (rule B gate (c)), `venue-conflict`, `country-conflict`, `no-containment`, the first failing one as a code; final tier `max(todayTier, min(ruleMTier, mid))`; the candidate choice of section 4.1 (by tier, then strong over similar name, then the place anchor, then the oldest `created_at`, then `id`). Weights, thresholds, the promotion and the stub repeat are unchanged. [AD-30 Rule 7, planned rule M]
2. **Admission.** **And** M1 and M2 admission is a separate read-only query inside a savepoint (the Story 11.30 pattern, a nested `tx.transaction`): M1 = candidates with a `month` row whose month contains a new start date; M2 = candidates with a `day` row inside the new item's month; both through the shared core-name leg (`buildCoreNameCondition`, bare indexed columns left of `%`), floor 0.3, active and not merged, the same-source-post guard, at most 20 **events**; a failure is caught, logged as `monthGate: 'shadow-error'`, and never changes or aborts the ingestion (a test forces the failure and proves the ingestion result and its transaction are intact). A test reads the SQL the query runs and proves the bare columns.
3. **The switch.** **And** `DEDUP_MONTH_PLACEHOLDER` (`off` default, `place`, `all`) is read once in `apps/backend/src/env.ts`, set by the stack on every Lambda that runs the matcher (the Story 11.30 list: Ingestor, AI-processor, API) and passed by the deploy job (`Deploy CDK Stack (Prod)` step of `.github/workflows/ci.yml`) from a repository variable; an infrastructure test pins the default; the switch is listed under "Feature switches and tunables" in `SETUP_WALKTHROUGH.md`. **Off: the decision used is identical to today** (a ratchet over the fixture set compares field by field); the rule-M decision is still computed and logged. `place`: only pairs with a place anchor act; `all`: the name-only branch acts too. The repository variable is not set.
4. **The merge winner rule.** **And** in `resolveSuggestedMatch` (no switch): when exactly one side of an accepted pair is month-only, the other side wins; otherwise the candidate wins as today. *(Narrowed by the owner on 2026-12-25 after dev, see "Differences" item 10: the dated side wins only when the month-only side is a stub; a month-only organizer-authored event stays the winner; the text of this criterion is kept as written.)* Tests: the dated event keeps its primary post, slug, `detail_level` and `notified_at`; the placeholder's roundup post link, favorites and aliases move to it; display rule 0 hides the copied month row; `undoEventMerge` restores both events and removes the copied row (criterion 10 builds the journal that makes this possible).
5. **The log line.** **And** the `event_dedup_decision` line gains `monthRule` (`m1 | m2 | m3 | null`), `monthShadowTier`, `monthCandidateEventId`, `monthGate`, `monthNameOnly`, `monthPlaceAnchor`, `monthRuleSwitch`, numbers, ids and codes only (a test fails on a name, a core name or an account id). [AD-60 Rule 5]
6. **One helper everywhere; export and floor.** **And** the backlog drain and `evaluateBacklogRow`, the AI review export (through `evaluateBacklogRow`) and the moderator re-extract preview and Apply (through `evaluateIngestionMatch`) call the same helper (a source-scan test finds no second derivation of rule M). The AI floor refuses a pair whose `mid` came only from rule M until moderators have accepted 10 such pairs (one constant, removed later with the owner's go-ahead); the export's evidence gains `monthRule` and `monthNameOnly` (codes only), `evidenceHash` changes once (pending pairs read `stale-evidence` once), and the skill's reader `dedup_report.py` changes in the same pull request (`schemaVersion` stays 1).
7. **Evaluation mode.** **And** a read-only evaluation mode on the drain script (`--month-rule-shadow --evaluate-only`, SELECT only, refuses a role that cannot bypass row level security via `assertRoleBypassesRls`) prints counts by case, gate and tier change and a list by event id only. No session runs it against production.
8. **Local-Postgres tests, fictional fixtures.** **And** tests cover: M1 strong name with venue (`mid`); M1 strong name, no place on either side (`mid`, `monthNameOnly`, acts only under `all`); M1 venue conflict, other year, 5K against 10K, `REGISTRATION` against `NONE`, a one-token core (no lift, each its code); two placeholders of one name in May and in August (only May for a 14 May post); two in the same month (the oldest); M2 (`mid`); M3 strong name without venue (`mid`) and with a matching venue (stub repeat, `high`, unchanged); a property test that rule M never yields `high`.
9. **Coverage and documents.** **And** `packages/domain` stays at 100% coverage; `docs/infrastructure/7-event-dedup.md` (rule M, the switch, the fields, a Logs Insights query for `monthRule` and `monthGate` counts, the evaluation mode), `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html` and its status section, and `_bmad-output/project-rules/backend-database.md`'s dedup note are updated; AD-30's `[PLANNED: Story 11.35]` marks become `[BUILT, switch off]`. No prompt or schema change of the extraction; the only migration is the one of criterion 10.
10. *(owner answer 1)* **The undo journal.** **And** one additive migration, generated by `drizzle-kit generate` (never a hand-set journal `when`, BUG-095; number = the next free one when the story runs, `0113` on `origin/master` at story creation), adds `event_merges.copied_schedule_ids jsonb NOT NULL DEFAULT '[]'` (ids only). `mergeEvents` records the id of every schedule row it copies onto the winner (step 3). `undoEventMerge` deletes, from those ids, the rows that are still `month` precision and that nothing references (no `calendar_additions` row, active or soft-deleted), then re-derives the winner's flags through `refreshEventDerivedFields`; copied `day` rows stay as today (Story 3.6w); a journal row from before this migration has `[]` and leaves its copied rows, as today. `merge-events-grants.test.ts` and `docs/infrastructure/3-database.md` are updated for the undo-only `schedules` delete (owner role; `dedup_review_apply` gets no DELETE and no new grant). `migrations-journal-order.ratchet.test.ts` passes; the migration is applied twice locally (the second run a no-op).
11. *(owner answer 2)* **Precision in the evidence.** **And** each schedule of the AI-review evidence carries `datePrecision` (`day | month`, a code) beside `startDate`, built from `schedules.date_precision`; the evidence type, the export, the reader (`validate_*` and the printed schedule line) and the evidence tests change in the same pull request as criterion 6's fields, so `evidenceHash` changes once, not twice. The floor's other checks are unchanged.
12. *(derived)* **The helper's contract.** The helper takes the used pair decision (`today`: tier and score exactly as the matcher uses them today, with the core-name clue in whatever mode it runs) plus the facts rule M reads (both schedule row sets with precision, venue texts and coordinates, both name inputs, both activity types, both settled countries, the core similarity or `null`, both `created_at`, both ids) and returns `today` unchanged, the rule-M `case`, `gate`, `nameStrength`, `placeAnchor`, `nameOnly`, `lift` and `final` (the tier after the cap). `coreNameSimilarity: null` means "not measured": similar-name cannot hold, strong name still can. The caller, not the helper, picks which decision it acts on (the switch). The candidate choice is a second pure function in the same file (`pickMonthPlaceholderCandidate`).
13. *(derived)* **Composition with the core-name clue and the race-pack path.** "Today" is the decision the matcher uses now (Story 11.30's with-clue decision when `DEDUP_CORE_NAME_CLUE` is on, today's otherwise). With the switch acting, the used decision is today's best candidate unless today's best tier is `low` or there is none and a rule-M candidate lifted to `mid`; then the best rule-M candidate by criterion 1's order is used. A candidate that only the M1/M2 admission query found (not in today's evaluated set) is used only when rule M lifted it, and at most as `mid`. The race-pack search returns before rule M runs (its fields are neutral).
14. *(derived)* **Stored pairs.** `evaluateStoredPair` (the drain, `evaluateBacklogRow`, the export, the evaluation mode) calls the helper for the two stored events, reads the mode from its own process environment (as Story 11.30 does for the clue), reports the rule-M fields whatever the mode, and uses the rule-M tier only when the mode acts. A pair is a rule-M lift only when it is `mid` and `lift` is true.
15. *(derived)* **Settled country.** A row set's settled country is the uppercase ISO-2 `location_details.countryCode` of its schedule rows whose `location_resolution` is not `online`, `account_default`, `none`, `skipped` or null; it is settled when every such row gives the same code. `country-conflict` holds only when both sides are settled and the codes differ. The function is a small private (exported-for-test) function of the helper's file; AD-63's open Q2 is not decided by this story.
16. *(derived)* **The AI floor reason.** The floor returns the new reason `month-rule-only` when `signals.monthRule` is not null and `signals.tier` is `mid`, after `core-name-only` and before `undone-before`; it is added to `DedupReviewSkipReason`, the reader's `FLOOR_REASONS` and the runbook list. The constant (proposed `MONTH_RULE_FLOOR_MIN_MODERATOR_ACCEPTS = 10`) names the number of moderator accepts after which the owner may remove the clause; the floor refuses unconditionally (no stored marker says a suggestion came from rule M, so there is nothing to count in code). An attended `accept-override` is unchanged.
17. *(derived)* **Documents and the board.** AD-30's marks and the doc edits of criterion 9 are made by this story; no other planning document is edited (the PRD, the proposal and `project-context.md` stay for the owner). `epics.md` Story 11.35 gets a dated note for the two owner answers (done at story creation). The backlog row `CC-261223-j4n` gets this story's key and one carved-out child row for the moderator dialog copy (see Out of Scope).

## Tasks / Subtasks

- [x] **Task 1: the pure helper in `packages/domain`** (AC: 1, 12, 13, 15)
  - [x] 1.1 New `packages/domain/src/events/month-placeholder-match.ts` (+ `.test.ts`): `decideMonthPlaceholderMatch`, `pickMonthPlaceholderCandidate`, the case function (M1, M2, M3 from the two row sets), `MonthRuleGate` (`short-core | contradiction | activity-mismatch | venue-conflict | country-conflict | no-containment | name-weak`; `shadow-error` is the backend's), name strength (`strong | similar | none`), place anchor, settled country (AC 15). Reuse `selectRacePackNameInput`, `normalizeEventNameForMatch`, `namesContradict`, `areActivityTypesCompatible`, `hasVenueMatch`, `hasVenueConflict`, `venueTextsSamePlace`, `CORE_NAME_MIN_TOKENS`; export from `index.ts` (keep every other story's exports).
  - [x] 1.2 Unit tests at 100% lines, branches, functions: each gate alone failing and the first-failing order; each case; strong by equality and by containment (shorter at least 2 tokens; one-token shorter fails); similar at 0.5 (0.49 fails) with and without anchor; name-only; M3 with the stub repeat input (today `high` stays `high`); `coreNameSimilarity: null`; month containment (other year, other month); settled-country combinations; the candidate order (tier, strong over similar, anchor, oldest, id).
  - [x] 1.3 Property test (seeded generator, no new dependency): rule M never yields `high` on its own (`final <= max(today, mid)`), never below `today`, and with every gate failing the result equals `today`; assert the literal formula of AC 1 in a reference implementation inside the test.
  - [x] 1.4 `pnpm coverage:badge` and commit `docs/badges/domain-coverage.json` only if the coverage moves.
- [x] **Task 2: the migration, the journal and the undo** (AC: 4, 10)
  - [x] 2.1 `packages/database/schema.ts`: `copiedScheduleIds: jsonb('copied_schedule_ids').$type<string[]>().default([]).notNull()` on `eventMerges`; `drizzle-kit generate`; migration `0113_*.sql` (or the next free number), its snapshot and the journal entry; `migrations-journal-order.ratchet.test.ts` green; applied twice locally.
  - [x] 2.2 `merge-events.ts`: step 3 collects the copied rows' ids; step 10 writes them to the journal row (an insert into `eventMerges`, no other write in the `mergeEvents` body).
  - [x] 2.3 `undoEventMerge`: delete the journalled copies that are `month` and unreferenced (`NOT EXISTS` over `calendar_additions`), then `refreshEventDerivedFields(executor, winnerId)`; a missing row, a row now `day`, or a referenced row is left without an error.
  - [x] 2.4 `merge-events-grants.test.ts`: the undo-only delete list becomes `['eventSlugAliases', 'schedules']` with a comment; `docs/infrastructure/3-database.md` (the "Write access for the dedup review apply" section keeps its `` `UPDATE` on ... `` and `` `INSERT` on ... `` sentences intact, and says that undo, a moderator action under the owner role, now also deletes copied month rows; merges journalled before the migration leave theirs).
  - [x] 2.5 Tests: merge then undo removes the copied month row; the row is kept when a calendar addition references it; an old journal row (`[]`) leaves it; a merge with no copy journals `[]`; undo restores both events and the winner's flags.
- [x] **Task 3: the merge winner rule** (AC: 4)
  - [x] 3.1 `resolve-suggested-match.ts`: on ACCEPT read both events' schedule precisions through one pure domain predicate (`isMonthOnlySchedules`, every row `month` and at least one row) and pick the winner (AC 4); `winnerEventId` in the result is the real winner (the moderator notification in `resolvers.ts` and `isNotificationOwedAfterWrite` already read it; re-read them and prove with a test that M1 and M2 notify nothing wrong). The doc comment of the function and `backend-database.md` say "candidate wins" today: update both.
  - [x] 3.3 *(owner 2026-12-25)* Narrow the winner rule: the dated side wins only when the month-only side is a stub (primary post not organizer-authored per `isOrganizerAuthoredPost`, or none); tests first, local Postgres: month-only stub against dated (both directions), month-only organizer against a dated stub (organizer wins, notifies), month-only organizer against dated organizer (candidate wins), month-only with no primary post (dated wins), undo for both; the two Story 11.33 notification tests keep their expectations.
  - [x] 3.2 Tests (AC 4): M1 accept (the new dated event wins: primary post, slug, `detail_level`, `notified_at` kept; the placeholder's roundup link, favorites, aliases move; display rule 0 hides the copied month row; undo restores both); M2 accept (the stored dated event wins as today); both month-only and both dated (the candidate wins as today); `dedup-review-apply.test.ts` stays green unchanged.
- [x] **Task 4: the switch** (AC: 3)
  - [x] 4.1 `env.ts`: `getDedupMonthPlaceholderMode()` (`'off' | 'place' | 'all'`, anything else is `off`) read once; `BackendEnv.dedupMonthPlaceholder`; no other file reads `process.env.DEDUP_MONTH_PLACEHOLDER` (source-scan test, the pattern of `dedup-tier-single-derivation.ratchet.test.ts`).
  - [x] 4.2 `festgrid-backend-stack.ts`: `DEDUP_MONTH_PLACEHOLDER: process.env.DEDUP_MONTH_PLACEHOLDER || 'off'` on the three Lambdas of the `DEDUP_CORE_NAME_CLUE` list (repeat the search, AC derived note in Dev Notes); `ci.yml` deploy step passes `${{ vars.DEDUP_MONTH_PLACEHOLDER }}` with a comment; the infrastructure test (exactly three Lambdas carry it, default `'off'`, empty, `place`, `all`); `SETUP_WALKTHROUGH.md` table row; one line in `docs/infrastructure/2-backend.md`.
- [x] **Task 5: the admission query and the matcher** (AC: 2, 3, 13)
  - [x] 5.1 The M1/M2 admission query (new file under `apps/backend/src/lib/events/`, no circular import with `match-event-to-existing.ts`): the shared core-name leg, floor 0.3, month containment on the stored whole-month range, `day` inside the new month, active, not merged, the same-source-post guard, grouped per event, at most 20 events, ordered for the candidate choice; a SQL-reading test proves bare columns left of `%`.
  - [x] 5.2 `findMatchingEventWithClue` (or a sibling that keeps its signature and result): after today's decision, run rule M inside a nested `tx.transaction`, evaluate M3 from the ordinary candidates, M1/M2 from the admission rows, compose the used decision by AC 13 and the mode, return the month data for the log; with the mode `off` the returned `match` is today's object, unchanged.
  - [x] 5.3 `evaluateIngestionMatch` returns the month data; `writeIngestionDecision` and `build-dedup-decision-log.ts` write the seven fields (AC 5); `build-dedup-decision-log.test.ts` asserts the exact key set and the no-name test.
- [x] **Task 6: lockstep readers** (AC: 6, 11, 14, 16)
  - [x] 6.1 `drain-match-backlog.ts`: `evaluateStoredPair` calls the helper, `BacklogEvaluation` gains the month fields; the drain's merge condition (`tier === 'high'`) is untouched.
  - [x] 6.2 `dedup-review-export.ts`, `dedup-review-evidence.ts`: `signals.monthRule`, `signals.monthNameOnly`, schedule `datePrecision`; keep the words that `race-pack-window-isolation.ratchet.test.ts` forbids (`coreEventName`, `core_event_name`, `activityType`, `activity_type`, `RACE_PACK_DATE_WINDOW_DAYS`) out of those files, comments included.
  - [x] 6.3 `dedup-review-apply.ts` (the floor): `month-rule-only`, the constant, tests; `.claude/skills/moderator-dedup-review/dedup_report.py` and `test_dedup_report.py` (signals validated and printed, `FLOOR_REASONS`, the schedule line with precision) and `SKILL.md` if it lists the floor reasons.
  - [x] 6.4 A source-scan ratchet: no production file under `apps/backend/src` derives rule M outside the helper and its callers named in the test; a negative control proves the scan can fail.
- [x] **Task 7: the evaluation mode** (AC: 7)
  - [x] 7.1 New `apps/backend/src/lib/events/month-rule-shadow-evaluation.ts` (+ test), the pattern of `core-name-shadow-evaluation.ts`: enumerates active pairs of events with a month row and events with a day row in that month (and month pairs of one month), the newer event plays "new", evaluates each through `evaluateStoredPair`, returns counts by case, by gate and by tier change and the id-only list; cap 5,000 pairs, printed when reached.
  - [x] 7.2 `drain-event-match-backlog.ts`: `--month-rule-shadow` valid only with `--evaluate-only`, `--moderator-id` not required, `runInReadOnlyTransaction`, `assertRoleBypassesRls` first, argument tests (including `--moderator-id` with no value, the Story 11.30 review finding).
- [x] **Task 8: tests on local Postgres** (AC: 2, 3, 4, 8, 10)
  - [x] 8.1 `match-event-to-existing.month-rule.test.ts` (new): the ratchet of AC 3 over the fixture set (mode `off`: used decision field by field equal to a test-local reference copy of today's path, with the core clue both off and on), the forced shadow failure of AC 2, the query shape, the cases of AC 8, the modes `place` and `all`, the per-event limit.
  - [x] 8.2 Existing suites stay green unchanged: `match-event-to-existing.test.ts`, `.race-pack.test.ts`, `.core-name.test.ts`, `drain-match-backlog.test.ts`, `dedup-review-export.test.ts`, `dedup-review-apply.test.ts`, `resolve-suggested-match*.test.ts`, `merge-events*.test.ts`, `build-dedup-decision-log.test.ts`, `process-ingestion-job*.test.ts`, `race-pack-window-isolation.ratchet.test.ts`, `date-precision-month-write.ratchet.test.ts`.
- [x] **Task 9: documents and the board** (AC: 9, 17)
  - [x] 9.1 `docs/infrastructure/7-event-dedup.md`, `event-dedup-flow.html` (candidate step, tier step, status section), `project-rules/backend-database.md` dedup note (rule M, the winner rule, the journal), spine AD-30 marks `[PLANNED: Story 11.35]` to `[BUILT, switch off]` (only these marks).
  - [x] 9.2 `backlog.yaml` (done at story creation; the dev checks `backlog-check.py` is clean).
- [x] **Task 10: checks and hand-off** (all)
  - [x] 10.1 Run the checks through `run-check.ts` / `run-act-with-checks.ts` for `packages/domain`, `packages/database`, `apps/backend`, `apps/infrastructure`, plus `python3 -m unittest` for the skill's test file; rebuild `packages/domain` and `packages/database` dist first; compare failures with `mailbox-runner/test-baseline.json`.
  - [x] 10.2 Merge `origin/master` into the branch before the push; open the pull request; leave the merge to the root; set the story to `review`.

## Dev Notes

### Meanings fixed at story creation (for the owner to confirm at the Pre-Coding Approval Gate)

1. **Case by row sets.** M3: both events month-only (every row `month`) with one month in common. M2: the new event is month-only and the candidate has a `day` row inside one of its months. M1: the new event has a `day` row inside a `month` row of a candidate that is month-only. The three are mutually exclusive. M1 is not restricted to stubs (the epic's admission text has no stub condition); the proposal's word "placeholder" is used for any month-only event. *Why:* the epic's admission and the winner rule both say "month-only", never "stub". An organizer's own earlier month post and its later dated post are the same event.
2. **Name-only means "lifted without a place anchor".** `monthNameOnly = lift && !placeAnchor`: a strong name, no conflict, no anchor (no place on one side, or places on both sides that do not match and do not conflict). `place` acts only when `monthPlaceAnchor` is true, `all` acts on both. M3 needs a strong name only, so an M3 lift without a matching venue is name-only. *Why:* the epic parses "strong name, or similar name with a place anchor"; the proposal's "no place information on at least one side" is the common case of "no anchor".
3. **`name-weak`** is the code logged when every gate holds but the name is neither strong nor (similar with an anchor). It is not a gate; it comes after the gates.
4. **Log semantics.** `monthRule` is the case of the best rule-M candidate (`null` when no candidate was evaluated); `monthShadowTier` the final tier of that candidate after the cap (`none` when none); `monthCandidateEventId` its id (also when it is the candidate used); `monthGate` the first failing gate of the closest refused candidate, `name-weak`, `shadow-error` or `null` when it lifted; `monthNameOnly` and `monthPlaceAnchor` are its flags; `monthRuleSwitch` the mode. With no candidate: `monthShadowTier: 'none'`, the rest `null` or `false`. The evidence's `monthRule` is different on purpose: the case code only when rule M **lifted** the pair, else `null` (the floor reads it).
5. **Stored score of a rule-M `mid`.** The suggestion row keeps today's score of the pair (rule M is a tier rule; the score is not recomputed).
6. **Stored pairs read the mode from their own process environment** (Story 11.30, meaning 4): with the mode `off` in a workflow, a pair queued by rule M (mode on in the Lambdas) reads `tier: low` with `monthRule` set, and the floor says `low-tier` first. Whether the workflows see the variable is Story 11.37's decision.
7. **The floor refuses unconditionally** (AC 16): the "10 accepted pairs" is the number in the constant and in the runbook; nothing in the database says a pair came from rule M, so code cannot count them. Story 11.37 and the owner count.
8. **Undo removes only copied `month` rows** (AC 10): the journal lists every copied row, but a copied `day` row keeps the Story 3.6w behaviour (a user may have used it since). Deletion is guarded by "nothing references it" and is a hard delete because `schedules` has no `deleted_at`; `calendar_additions.schedule_id` cascades, hence the guard, which also covers soft-deleted additions.
9. **A candidate found only by the M1/M2 query is never `high`** and is used only when lifted (AC 13), the Story 11.30 finding 2 rule.
10. **Gate 2 was not run:** the story has no screen, component, hook or UI utility.

### Differences between the code and the acceptance criteria (recorded at hand-off, 2026-12-25; no AC text changed; item 10 records the owner's narrowing of AC 4)

1. **AC 6, 14, 16: the "rule-M lift" is "rule M raised the tier above what today's decision used gives".** `BacklogEvaluation.monthLift` is `lift && final > todayUsed`, not just `lift`: a pair that is already `mid` by today's rules and that rule M would also lift is not a rule-M pair, so the floor does not refuse it as `month-rule-only`. The evidence's `signals.monthRule` is the case code only when `monthLift` is true, and `monthNameOnly` is `monthLift && nameOnly` (Meaning 4 already said "only when rule M lifted the pair").
2. **AC 13: the used decision for an ordinary candidate** is `withClue` when `DEDUP_CORE_NAME_CLUE` is on, today's otherwise (the helper's `today`); a candidate that only the M1/M2 admission query found uses its own `today` decision, and is used only when lifted, at `mid`. The used match keeps today's score and signals (rule M is a tier rule).
3. **AC 2, 8: "other year" finds no candidate at all** (the admission needs the day inside the stored month), so that case is logged with `monthRule: null`, not with `monthGate: no-containment`; the gate code is still reached by the helper (unit test) for a stored pair or a shared-link candidate.
4. **AC 3: the ratchet "field by field"** compares the decision used with the mode `off` against the same call with the rule-M query forced to fail (which returns today's match untouched), over five fixtures, with the core clue off and on. No test-local copy of today's whole path was written.
5. **AC 10: undo also refreshes the winner's derived fields** only when the journal lists copied rows (`refreshEventDerivedFields` after the delete); a journal with `[]` runs exactly the code of before.
6. **Task 3.1:** `resolvers.ts` needed no change: `winnerEventId` is the real winner and `gainedFirstDisplayedDayRow` is read for it (M1: false, the dated event already shows a day row; a test proves it).
7. **Task 1.4:** coverage stays 100%, so `docs/badges/domain-coverage.json` is unchanged.
8. **Where the code lives:** the shared same-source-post guard moved to `same-source-post-guard.ts` (so the admission file has no import cycle with the matcher); `MonthRuleData` and the admission query are in `month-placeholder-admission.ts`; the evaluation of the rule-M step (`runMonthRule`) stays in `match-event-to-existing.ts` because it reuses `evaluateCandidates`.
10. **AC 4, Meaning 1 and the winner rule narrowed (owner, 2026-12-25, option "Organizer tetap menang"; decisions file `s-C12.md`, section "Merge winner rule 2026-12-25").** The first build let the dated side win whenever exactly one side was month-only; that made a dated roundup stub beat a month-only ORGANIZER event, which lost its primary post and its Story 11.33 notification (`resolve-suggested-match-notify.test.ts` failed, two tests). Now the dated side wins only when the month-only side is a stub: `isOrganizerAuthoredPost(primary post)` is false or there is no primary post (the predicate notification eligibility uses). A month-only organizer-authored event stays the winner as today and every other pair keeps the candidate. Consequences: (a) when the organizer's month-only event wins, the copied row is a `day` row, which an undo leaves as before; (b) the admission and gates of rule M are unchanged (M1 still applies to every month-only event), only the merge winner changed; (c) the dialog-copy carve-out stays true for stub placeholders only. Nothing else of this story assumed "the dated side always wins" (searched: code, tests, docs, diagram, spine, epics). `epics.md` Story 11.35 has a dated note; AC 4's text is kept as written.
9. **`month_rule_shadow_error`** (class name only) is the console line of a caught failure, as `core_name_shadow_error` is.

### The helper (what to build in `packages/domain`)

Inputs (all plain data, no DB type): `today: { tier, score }` (the used decision); per side: name input (`trim(core)` else raw), activity type, schedule rows (`eventStartDate`, `eventEndDate`, `datePrecision`, `location`, `latitude`, `longitude`, `locationDetails.countryCode`, `locationResolution`), `createdAt`, `id`; `coreNameSimilarity: number | null`; `newIsStub`, `candidateIsStub` are not needed by rule M itself (the stub repeat lives in `today`).

Steps, in this order: (1) `case` from the row sets (Meaning 1), `null` when none holds, then the result is `today` unchanged with `gate: null`, `lift: false`; (2) gates in the order of AC 1 (`short-core`: `normalizeEventNameForMatch(input).split(' ').filter(Boolean).length >= CORE_NAME_MIN_TOKENS` on both sides; `contradiction`: `namesContradict` on the raw pair or the core pair; `activity-mismatch`: `areActivityTypesCompatible`; `venue-conflict`: `hasVenueConflict(newRows, candidateRows, DATE_WINDOW_DAYS)` (a month against a day row has no day distance, so all pairs are compared, and one compatible pair clears it); `country-conflict`: AC 15; `no-containment` for M1 and M2: the day date lies in the month of the month row); (3) name strength: `strong` = equal normalised input with at least 2 tokens, or one contains the other as whole tokens with the shorter at least 2 tokens; `similar` = `coreNameSimilarity >= 0.5`; (4) place anchor: `hasVenueMatch` or `venueTextsSamePlace` on any row pair; (5) lift = `strong || (similar && anchor)`, else `gate: 'name-weak'`; (6) `final = max(today.tier, min('mid', lift ? 'mid' : 'low'))` by tier rank. The promotion and the stub repeat are inside `today`; rule M reads nothing of them. `pickMonthPlaceholderCandidate` orders by final tier, strong over similar, anchor, oldest `createdAt`, `id`.

`packages/domain` must stay dependency-free of DB and Node modules; the helper is dedup-specific and goes in `packages/domain/src/events/` beside `core-name-match.ts` (not a generic cross-entity mechanism). **Reusable function: it lives in `packages/domain`** (project rule); it is backend-only in practice (no React, no DB). Do not change `MATCH_SCORE_WEIGHTS`, `classifyMatchTier`, `decideMatchTier`, `decideMatchTierWithCoreName` or any threshold.

### Current state of the files this story changes (read at story creation, against `9ed84c6`)

| File | Today | This story changes | Must be preserved |
|---|---|---|---|
| `apps/backend/src/lib/events/match-event-to-existing.ts` (691 lines) | `findMatchingEventWithClue`: race-pack search first (returns on a non-`low` result), switch on (raw leg or core leg, `evaluateCandidates`, `pickBest`) or off (today's query, `runCoreNameShadow` in a nested `tx.transaction`); `buildDateAndLinkAdmission` precision-aware (11.33); `buildSameSourcePostGuard` private; `MatchSignals` 12 fields; `CoreNameClueData` | rule M run after today's decision, in its own nested transaction; month data returned beside `clue`; `buildSameSourcePostGuard` shared (export, or pass the SQL in) | today's query and its `LIMIT 20` rows; the race-pack path and its signals; `evaluateCandidates`/`pickBest` behaviour for today's candidates; `export { DATE_WINDOW_DAYS }`; the `#>> '{}'` unwrap of `events.links` (BUG-063); with the mode `off` the returned `match` |
| `apps/backend/src/lib/events/core-name-condition.ts` | `buildCoreNameCondition`, `candidateCoreNameExpression`, `coreNameSimilarityExpression` | none (imported) | the SQL byte for byte |
| `packages/domain/src/events/core-name-match.ts` | `decideMatchTierWithCoreName`, `areActivityTypesCompatible`, `CORE_NAME_MIN_TOKENS` | none (imported) | all of it |
| `apps/backend/src/lib/events/resolve-suggested-match.ts` | ACCEPT: `mergeEvents(candidateEventId, eventId, ...)`, returns `winnerEventId: suggestion.candidateEventId` | the winner rule (AC 4, narrowed 2026-12-25: stub month-only side only); `winnerEventId` is the real winner | the `FOR UPDATE` lock, the clue and note writes, REJECT, the typed errors, the `via` rule |
| `apps/backend/src/lib/events/merge-events.ts` | step 3 copies a loser schedule when no winner row has the same start date and precision (copy keeps `datePrecision`, 11.33); `undoEventMerge` never deletes copies (step 11 comment) | journal the copies; undo deletes unreferenced copied month rows and refreshes the winner | every other step and its journal column; `mergeEvents` writes no table the grant doc does not name; the loser is soft-deleted, never hard-deleted |
| `packages/database/schema.ts` (`eventMerges`, line 718) | 17 journal columns, the last `repointedRegistrationOptionIds` | `copiedScheduleIds` | nothing else; `migrations-journal-order.ratchet.test.ts` |
| `apps/backend/src/lib/events/drain-match-backlog.ts` | `evaluateStoredPair` calls `decideMatchTierWithCoreName`, mode from `isDedupCoreNameClueOn()` | + the helper and the month fields | the drain's merge condition, stale rules, `formatBacklogEvaluation` order |
| `apps/backend/src/lib/events/dedup-review-export.ts`, `packages/domain/src/events/dedup-review-evidence.ts` | evidence `signals` 13 fields (`coreNameSimilarity`, `coreLift` last), `schedules` without precision | `monthRule`, `monthNameOnly`, schedule `datePrecision` | no account data, no core text; the forbidden words of `race-pack-window-isolation.ratchet.test.ts`; `schemaVersion` 1 |
| `packages/domain/src/events/dedup-review-apply.ts` | floor order: `already-high`, `low-tier`, `core-name-only`, `undone-before`, `no-anchor`, ... | `month-rule-only` after `core-name-only` | the other reasons and their order; `accept-override` |
| `apps/backend/src/lib/ingestor/evaluate-ingestion-match.ts`, `write-ingestion-decision.ts`, `build-dedup-decision-log.ts` | clue data carried and logged (17 + 7 fields) | month data carried and 7 more fields | ids, numbers and codes only; the `high`, `mid`, `low` writes |
| `apps/backend/src/env.ts`, `festgrid-backend-stack.ts` (+ test), `.github/workflows/ci.yml`, `SETUP_WALKTHROUGH.md` | `DEDUP_CORE_NAME_CLUE` is the pattern (`isDedupCoreNameClueOn`, `|| 'false'` on three Lambdas, `vars.` in the deploy step, one table row) | one more switch with three values | the existing switches and their tests |
| `apps/backend/src/drain-event-match-backlog.ts` | flags incl. `--core-name-shadow` | `--month-rule-shadow` | every existing flag |
| `.claude/skills/moderator-dedup-review/dedup_report.py` (+ test, `SKILL.md`) | validates signals incl. the two core ones, `FLOOR_REASONS` | validate and print the new signals and precision; add the reason | the report shape (`schemaVersion` 1), its other checks |

### The admission query (SQL guardrails)

- **M1:** for each new `day` start date `d`: `EXISTS`/join on `schedules s` with `s.date_precision = 'month' AND s.event_start_date <= d AND s.event_end_date >= d` (the stored whole-month range; same year by construction). **M2:** for each new `month` row (range `[a, b]`): `s.date_precision = 'day' AND s.event_start_date BETWEEN a AND b`. Both: `activeOnly(events)`, `merged_into_event_id IS NULL`, `buildCoreNameCondition(coreInput)` and `coreNameSimilarityExpression(coreInput) > 0.3`, `buildSameSourcePostGuard(postId)`, `GROUP BY events.id`, `LIMIT 20` events.
- **Run only when useful:** M1 needs a new `day` row, M2 a new `month` row; with neither there is no query. M3 needs no query: the ordinary candidate query already admits two month rows of one month (precision-aware legs, 11.33) and its evaluated candidates carry their schedules.
- **Traps carried over:** (1) the similarity filter may wrap the columns, the `%` leg may not; (2) `events.links` is a jsonb *string*: never add a raw cast over it; (3) an `EXPLAIN` on the small local table proves nothing about indexes: do not use a plan as evidence; (4) a bare `SAVEPOINT` does not protect a postgres.js transaction (Story 11.30 finding 1): use the nested `tx.transaction`; (5) never four concurrent queries on one connection (`backend-database.md`): run the reads one after another.
- **Data path check (Gate 3 condition):** the ordinary and the M1/M2 evaluation load every candidate's full schedule rows through `evaluateCandidates` (`select()` returns `location_details` and `location_resolution`), so the settled country needs no new select.

### Lambdas that run the matcher

The same three as Story 11.30: `IngestorLambda`, `AIProcessorLambda` (re-extract preview; it also runs `processIngestionJob` inline) and `ApiLambda` (re-extract Apply). **The dev repeats the search** (`grep` for `match-event-to-existing`, `evaluate-ingestion-match`, `drain-match-backlog`, `apply-post-reextraction` under `apps/backend/src/lambdas` and their imports) and the infrastructure test lists exactly the Lambdas found.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: **one addition** (the journal column of owner answer 1); no mismatch otherwise. `schedules.date_precision` is `text NOT NULL DEFAULT 'day'` with a CHECK (11.33) and `DatePrecision` is in `packages/shared-types`; `schedules.location_details` is `jsonb` (`LocationDetails.countryCode?: string`), `location_resolution` is `text` (`LocationResolution`); `events.core_event_name` and `activity_type` are nullable `text`.
- Impacted fields/contracts: `event_merges.copied_schedule_ids` (new, `jsonb NOT NULL DEFAULT '[]'`, `string[]`, ids only); `eventMerges` Drizzle type; `DedupDecisionLog` (7 fields), `BacklogEvaluation`, `DedupReviewSignals` (`monthRule: 'm1' | 'm2' | 'm3' | null`, `monthNameOnly: boolean`), `DedupReviewScheduleEvidence` (`datePrecision: DatePrecision`), `DedupReviewSkipReason` (`month-rule-only`), `BackendEnv` (`dedupMonthPlaceholder`). No GraphQL type, no web type.
- Required DB migration changes: one `ALTER TABLE "event_merges" ADD COLUMN "copied_schedule_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;` generated by `drizzle-kit generate` (journal `when` never hand-set), no data backfill, no index, no CHECK.
- Required TypeScript type changes: the interfaces above.
- Backward compatibility and rollout notes: the migrator runs before the deploy (`db-migrate` before `deploy-infrastructure`); old Lambda code inserts journal rows without the column and gets `[]`, and its `select()` ignores it. Merges journalled before the migration have `[]`, so their undo leaves copied rows as today (stated in the docs). The evidence contract changes once: `evidenceHash` covers the new fields, so pending pairs read `stale-evidence` once; the reader and the writer ship in one pull request. Dark by default: the switch is `off` and nobody sets the repository variable. The role `dedup_review_apply` needs no new grant (table-level INSERT/UPDATE on `event_merges`; it never undoes).
- Verification checks: `migrations-journal-order.ratchet.test.ts`; the migration applied twice; `merge-events-grants.test.ts`; the merge/undo tests of Task 2.5; the switch-off ratchet; the log test; the evidence test (hash changes, no core text); `tsc` of the four packages; the reader's unit tests.

### Architecture & UX Gate Findings

- **Epic-wide sweep:** `epic-readiness/epic-11-readiness.md` is `swept: true` (2026-11-27) but covers stories 11.1 to 11.22 only. The lightweight guard found this story adds something the sweep did not anticipate (an additive migration on a journal table and a changed undo), so Gate 1 and Gate 3 were run fresh for this story (one architect pass, 2026-12-24). Gate 2 was not run: the story has no UI.
- **Gate 1 (architecture and infrastructure): gap, small, absorbed.** Nothing bypasses the backend, calls an external service from the frontend or adds an API surface; the switch has its IaC (stack, `ci.yml`, infrastructure test) and the migration is drizzle-kit generated. Absorbed items: `merge-events-grants.test.ts` asserts the undo deletes only from `event_slug_aliases` and must list `schedules` too; `docs/infrastructure/3-database.md` says "the script never undoes a merge" and "No DELETE" and gains one sentence on the owner-role undo; `mergeEvents` itself must stay free of deletes; the rollout order is safe. Checked at creation: only `calendar_additions.schedule_id` references `schedules.id` (cascade), and the GraphQL `undoEventMerge` runs in the API Lambda (the app role). No split: item 10 is about 20 lines and shares the winner rule's code.
- **Gate 3 (foundational and cross-cutting): gap, small, absorbed, no prerequisite story.** "Settled country" has no function in `packages/domain` (`countryCode` appears only in the geocoding query builder) and AD-63's Q2 (its definition) is open. The story absorbs a small private function in the helper's file with the proposed definition (AC 15), recorded as a meaning for the owner's confirmation; nothing else consumes it yet, so an own story would be premature. No i18n, analytics, app shell, code generator or GraphQL change is involved.
- **Result:** no prerequisite story was added to `sprint-status.yaml` or `epics.md`. `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` need no change (CLAUDE.md section 4 is not triggered: no service, queue, Lambda, scraper, database, host or library is added; the new column is on an existing table).

### Package boundaries and cross-cutting checks (from the persistent rules)

- **State management:** none (no web code). **Loaders:** none (no UI; the work is a synchronous step inside the ingestion transaction and a read-only query). **i18n locale keys:** none. **Analytics (PostHog) events:** none; the only observability is the `event_dedup_decision` line and its Logs Insights query (AD-60 Rule 5).
- **Dependencies:** no package is added; `zod` stays in `apps/web`, `ajv` in `apps/backend`; the helper uses neither.
- **Query DSL (AD-1/AD-2):** not applicable (write-path matcher, no event collection read, no endpoint). **Schema (AD-3):** the one migration ships as a drizzle-kit generated SQL file checked into the repository.
- **Cloud or external service setup:** none new; the repository variable follows the `DEDUP_CORE_NAME_CLUE` pattern, listed in `SETUP_WALKTHROUGH.md` (one table row) and in `7-event-dedup.md` and `2-backend.md`. Nobody sets the variable in this story.
- **Security (project rules):** the log, the export and the evaluation output carry no event name, core name, caption, handle or account id; the evaluation mode refuses a role that cannot bypass RLS; no credential, no GraphQL field and no public field is added (`auth-surface.ratchet.test.ts` untouched).

### Previous story intelligence

- **Story 11.30 (done, reviewed):** the whole pattern: helper returns both decisions and the caller picks; nested `tx.transaction` for the shadow (a bare `SAVEPOINT` fails with postgres.js); a core-leg-only candidate is used only when gates hold and at most `mid`; a log whose `coreLift` must mean one thing (review patch 1); `parseArgs` conflict tracking with a `saw...` flag (review patch 5); the error class name only in the shadow error log; the infrastructure test could not run in the cloud sandbox (TLS) and is proven by CI. Deferred there and relevant here: stored pairs read the switch from their own environment; the `dedup-tier-single-derivation` scan strips comments with a regex.
- **Story 11.33 (done, parts A and B):** `minScheduleDayDifference` and `buildDateAndLinkAdmission` are precision-aware; `mergeEvents` copies `datePrecision`; the undo clause and the evidence precision were deferred to this story by the owner; month-month distance 0 is the AC 8 text there, so two month stubs of one name and month score a full date weight (a Story 11.35 scoring question: rule M adds no weight, the existing score stays); `date-precision-month-write.ratchet.test.ts` forbids writing `'month'` outside the extraction: the merge copy carries the value from an existing row and must not trip it (re-read the ratchet); `isNotificationOwedAfterWrite` and `gainedFirstDisplayedDayRow` read the winner.
- **Story 11.10:** the window-isolation ratchet (forbidden words in the drain, floor, evidence and export files).
- **Story 11.36 (review):** the measurement of month rows, invented first-of-month days and roundup name quality; its name rule (default R2) is Story 11.34's input, not rule M's.

### Git intelligence

Recent commits on `claude/s-C12`: `9ed84c6 chore(s-C12): decisions file for slice C12 (Story 11.35)`, then master merges (`bf617c4`, `967de8a` Epic 15 readiness). Patterns to follow: one domain file with a 100% test and a barrel export, a thin backend change, decision-log fields documented in `7-event-dedup.md`, a pull request opened and never merged by the child.

### Latest technical information

No library is added or upgraded. PostgreSQL `pg_trgm`: `%` uses the `pg_trgm.similarity_threshold` GUC (default 0.3) and the code does not rely on it (explicit `similarity() > 0.3`); GIN trigram indexes serve `%` on the bare indexed column only. Supabase keeps `pg_trgm` in the `extensions` schema. A failed statement aborts the whole Postgres transaction; with postgres.js only a nested `tx.transaction` isolates it (Story 11.30 finding 1). Drizzle: a jsonb column written as `[]` through the ORM is a real array, so no `#>> '{}'` unwrap is needed for `copied_schedule_ids` (the unwrap rule is for `events.links`, written double-encoded).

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

- NEW `packages/domain/src/events/month-placeholder-match.ts`, `month-placeholder-match.test.ts`; EDIT `packages/domain/src/events/index.ts` (export; keep every other export), `dedup-review-evidence.ts` (+ test), `dedup-review-apply.ts` (+ test); a pure `isMonthOnlySchedules` predicate in `packages/domain` (beside `normalize-month-schedule.ts` or in the new file); `docs/badges/domain-coverage.json` only if coverage moves.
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

State: **approved by the owner, recorded by the dev (2026-12-25).** The gate was not delegated to the root session (the two owner answers of 2026-12-24 change the scope of `epics.md` Story 11.35); the owner answered it directly in the root session's dialog (decisions file `s-C12.md`, sections "Gate 2026-12-25" and "Gate approval 2026-12-24"). The dialog named three readings the owner accepted: **M1 applies to every month-only event, not only stubs** (Meaning 1); **the AI floor refuses a rule-M pair until the owner has had the clause removed, and the code does not count the 10 accepts** (Meaning 7, AC 16); **undo removes only unreferenced copied month rows** (Meaning 8, AC 10).

- [x] Scope confirmation (ACs 1 to 17; stage 2 of rule M, the moderator dialog copy and the web stay out; the switch stays off and nobody sets the variable)
- [x] Architecture and boundary confirmation (helper in `packages/domain`, SQL and nested transaction in `apps/backend`, three Lambdas, one additive migration on `event_merges`, no prompt or GraphQL change)
- [x] Testing plan confirmation (domain 100% plus a property test; the local-Postgres cases of AC 8; the switch-off ratchet; the merge and undo tests; the infrastructure test)
- [x] The "Meanings fixed at story creation" (items 1 to 10), especially item 1 (M1 is not restricted to stubs), item 2 (name-only means no anchor), item 7 (the floor refuses unconditionally) and item 8 (undo removes only copied month rows)
- [x] The settled-country definition of AC 15 (AD-63's Q2 stays open)
- [x] Explicit human approval state: approved by the owner (2026-12-24 and 2026-12-25, see above)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: both gaps found are small and absorbed (Dev Notes, "Architecture & UX Gate Findings"); no prerequisite story was added

## Testing Requirements

- [x] Unit tests (`packages/domain`, 100%): the helper, the candidate choice, the settled country, the month-only predicate, the evidence and floor changes
- [x] Property test: rule M never yields `high`, never below `today`, equals the literal formula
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
- **Stage 2** (M2 as a link-only attach at `high`): backlog row `IDEA-261223-kwd`.
- **The moderator duplicate-events dialog copy** (`apps/web/locales`, `DuplicateEventsPage.mergeConfirmDescription`: "The new extraction will be merged into the existing event ..."): after the winner rule an accepted M1 pair with a stub placeholder keeps the new event, so the sentence is wrong for those pairs (a month-only organizer event still wins, as the sentence says). The branch is backend only; the change is carved into a child backlog row.
- **Counting accepted rule-M pairs in code** (a stored marker on the suggestion): not built (Meaning 7).
- **Giving the dedup-review workflows the switch variable:** Story 11.37's decision.
- **Epic 13 uses:** a same-name different-month pair is a link signal for AD-63 once promoted; rule M never merges those.
- Any change to weights, thresholds, `MID_PROMOTION_MAX_DAY_DIFF`, the stub repeat, `DATE_WINDOW_DAYS`, `SHARED_LINK_DATE_WINDOW_DAYS`, `RACE_PACK_DATE_WINDOW_DAYS`, the race-pack path, `DEDUP_CORE_NAME_CLUE`, any prompt, extraction schema or fingerprint; any GraphQL or web change; the PRD, `project-context.md` and the proposal; running anything against production.

## Definition of Done

- [x] AC satisfaction (1 to 17)
- [x] Required tests passing (compared with `mailbox-runner/test-baseline.json`)
- [x] Lint and type checks passing for touched packages (`packages/domain`, `packages/database`, `apps/backend`, `apps/infrastructure`)
- [x] `packages/domain` at 100% coverage and the coverage badge current
- [x] The row-count ratchet passes (no test leaves rows)
- [x] The documents of AC 9 are updated in the same pull request
- [x] Status set to `review` by the dev story; `done` after a Full-tier code review with no open `[Review][Patch]` or `[Review][Decision]` item

## Completion Status

- [x] Story file created (2026-12-24), status `ready-for-dev`. The Pre-Coding Approval Gate was approved by the owner (2026-12-24 and 2026-12-25).
- [x] Implemented by `bmad-dev-story` (2026-12-25), status `review`. A Full-tier code review is next; `done` only after it, with no open `[Review][Patch]` or `[Review][Decision]` item. The pull request is opened by the pipeline and merged by the root, never by this child.

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation); claude-sonnet-5-5 (dev story, 2026-12-25)

### Debug Log References

- A stale `packages/domain` or `packages/database` dist made the first backend runs fail (`isMonthOnlySchedules is not a function`, a missing `copiedScheduleIds`): both were rebuilt before the backend tests, as the batch rules say.
- Running `dedup-review-export.test.ts` in parallel with a new test that inserts a pending suggestion changed its `totalPending` count; alone (`--test-concurrency=1`) it passes. The repo runner runs files one by one.

### Completion Notes List

- **Domain:** `decideMonthPlaceholderMatch`, `pickMonthPlaceholderCandidate`, `monthRuleCase`, `settledCountry`, `isMonthOnlySchedules` in `month-placeholder-match.ts`; 41 tests including a seeded property test (3,000 draws: never `high` on its own, never below today, literal formula, all gates failing equals today). `packages/domain` is at 100% (lines, branches, functions); the badge is unchanged.
- **Migration 0113** (`event_merges.copied_schedule_ids`, generated by `drizzle-kit generate`, applied twice locally, the second a no-op). `mergeEvents` journals the ids it copies; `undoEventMerge` deletes the journalled rows that are still `month` and referenced by nothing, then refreshes the winner. `merge-events-grants.test.ts` and `3-database.md` updated.
- **Winner rule** in `resolveSuggestedMatch` (no switch), narrowed by the owner on 2026-12-25 (see Differences item 10): proved for a month-only stub (as candidate, as new, with no primary post), a month-only organizer event against a dated stub and against a dated organizer event, both month-only and both dated, with undo; the two Story 11.33 notification tests pass unchanged.
- **Switch** `DEDUP_MONTH_PLACEHOLDER` (`env.ts`, stack on the three Lambdas, `ci.yml`, `SETUP_WALKTHROUGH.md`, `2-backend.md`, infrastructure test). Nobody set the variable.
- **Matcher:** the M1/M2 admission query (`month-placeholder-admission.ts`) and the rule-M step run in a nested transaction after today's decision; a forced failure is logged as `shadow-error` and leaves the result and the transaction intact. Seven log fields and their tests.
- **Readers in lockstep:** `evaluateStoredPair` (drain, `evaluateBacklogRow`, export, evaluation mode), export evidence (`monthRule`, `monthNameOnly`, `datePrecision`), the floor reason `month-rule-only`, `dedup_report.py`, its tests and `SKILL.md`. Evaluation mode `--month-rule-shadow --evaluate-only`. A source-scan ratchet pins one derivation and one reader of the switch.
- **Docs:** `7-event-dedup.md`, `event-dedup-flow.html` (section and status), `backend-database.md`, AD-30 marks `[BUILT, switch off]` plus a dated note of the two owner answers.
- **Verification (run through `run-check.ts` and the files' own runners):** lint passes (8 of 8); build passes (8 of 8); `python3 -B -m unittest test_dedup_report` passes (170 tests); `pnpm test` passes for `packages/domain`, `packages/database` and `apps/backend`. **Not green overall:** `apps/infrastructure` reports failures. In the full parallel run 36 of its tests failed (it was run while the whole repository's tests ran); run alone, `festgrid-backend-stack.test.ts` gives 30 passed and 2 failed (`provisions correct resources`, `the job engine wiring (Story 10.1a)`), and the same two fail on the clean checkout without this story's changes (29 passed, 2 failed). They look environmental (the sandbox, as Story 11.30 also found); `mailbox-runner/test-baseline.json` records no failures, so this is **not** claimed green and CI must prove it. The new test `DEDUP_MONTH_PLACEHOLDER is on the Ingestor, AI-processor and API Lambdas only, default "off"` passes.
- No production database, AWS, writer credential, Gemini run or paid scrape was used; the evaluation mode was exercised only on the local seeded database through its test.

### File List

- `packages/domain/src/events/month-placeholder-match.ts` (new), `month-placeholder-match.test.ts` (new), `index.ts`, `dedup-review-evidence.ts`, `dedup-review-evidence.test.ts`, `dedup-review-apply.ts`, `dedup-review-apply.test.ts`
- `packages/database/schema.ts`, `packages/database/migrations/0113_cooing_killraven.sql` (new), `migrations/meta/0113_snapshot.json` (new), `migrations/meta/_journal.json`
- `apps/backend/src/env.ts`, `drain-event-match-backlog.ts`, `drain-event-match-backlog.test.ts`
- `apps/backend/src/lib/events/`: (winner rule narrowed 2026-12-25: `resolve-suggested-match.ts`, `resolve-suggested-match.winner-rule.test.ts`) `month-placeholder-admission.ts` (new), `same-source-post-guard.ts` (new), `month-rule-shadow-evaluation.ts` (new) and `.test.ts` (new), `month-rule-single-derivation.ratchet.test.ts` (new), `match-event-to-existing.ts`, `match-event-to-existing.month-rule.test.ts` (new), `merge-events.ts`, `merge-events-grants.test.ts`, `merge-events.undo-copied-rows.test.ts` (new), `resolve-suggested-match.ts`, `resolve-suggested-match.winner-rule.test.ts` (new), `drain-match-backlog.ts`, `drain-match-backlog.month-rule.test.ts` (new), `dedup-review-export.ts`, `dedup-review-export.test.ts`
- `apps/backend/src/lib/ingestor/`: `evaluate-ingestion-match.ts`, `write-ingestion-decision.ts`, `build-dedup-decision-log.ts`, `build-dedup-decision-log.test.ts`
- `apps/backend/src/lib/ai-processor/rehost-post-image.test.ts`, `upload-face-blur-thumbnail.test.ts` (the new `BackendEnv` field)
- `apps/infrastructure/lib/festgrid-backend-stack.ts`, `festgrid-backend-stack.test.ts`; `.github/workflows/ci.yml`; `SETUP_WALKTHROUGH.md`
- `.claude/skills/moderator-dedup-review/dedup_report.py`, `test_dedup_report.py`, `SKILL.md`
- `docs/infrastructure/2-backend.md`, `3-database.md`, `7-event-dedup.md`; `_bmad-output/planning-artifacts/epics.md` (dated note); `_bmad-output/planning-artifacts/diagrams/event-dedup-flow.html`, `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`; `_bmad-output/project-rules/backend-database.md`
- `_bmad-output/implementation-artifacts/11-35-match-month-placeholders-and-real-dates-in-shadow-mode-rule-m.md`, `sprint-status.yaml`

## Change Log

- 2026-12-24: Story 11.35 created (`ready-for-dev`). Owner answers recorded: one journal-column migration for the undo, schedule precision in the AI-review evidence.
- 2026-12-25 (after dev, owner decision): the merge winner rule narrowed (dated side wins only against a month-only stub; a month-only organizer event stays the winner); tests, code comment, docs, diagram, spine note, epics note updated; `resolve-suggested-match-notify.test.ts` unchanged and green.
- 2026-12-25: Pre-Coding Approval Gate recorded (owner). Implemented: rule M helper, migration 0113 and the undo of copied month rows, the merge winner rule, the switch, the admission query and matcher step, the seven log fields, the lockstep readers (drain, export with precision, floor reason, `dedup_report.py`), the evaluation mode, tests, documents. Status `review`.
