# Slice review 1 of C10 (Story 11.30)

Range: `git diff origin/master...HEAD` (44 files, +2186/-133). Layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor (separate subagents). Nothing was run; tests and CI are unverified by this review.

Rules read: this session: `_bmad-output/project-context.md`, `project-rules/backend-database.md`, `security.md`, `testing.md`. Blind Hunter: all four. Edge Case Hunter: all four. Acceptance Auditor: all four.
Owner decisions applied from `mailbox/context/C10_review1.md`: D1, Q-a (numbers only in the export), Q-f, Q-d (stage 2 not built). No open question needed the owner.

Per-story review already closed (not repeated): several review findings and the six deferred items in the story file.

## Patches

1. `apps/backend/src/lib/events/match-event-to-existing.ts:555-556` (`buildCoreNameRowsQuery`, switch on): the candidate limit can push out today's best candidate, so the decision with the switch on can be worse than today's (AC 1, 4). Fix the query so today's candidates stay within the limit, add a test with more than 20 candidates, and let the evaluation mode (`core-name-shadow-evaluation.ts:55-72`) model the same limit so the shadow logs match.
2. `packages/domain/src/events/core-name-match.ts:112`, `match-event-to-existing.ts:398,412-430`: with the switch on, a candidate whose decision does not change can still get a different stored score (`event_match_candidates.score`, `write-ingestion-decision.ts`) and `shadowCandidateEventId`, against AC 1 and 13. Keep today's value unless the decision changes, and add a test.
3. `match-event-to-existing.ts:630-633` (`runCoreNameShadow` catch): on a shadow failure the log line reports no shadow match while a match was used, which skews Story 11.31 counts. Build the failure value from `usedMatch` plus `coreGate: 'shadow-error'`.
4. `match-event-to-existing.ts:421-440` (`toMatchResult`): some `signals` fields come from today's decision even when the with-clue path changed it, so the decision line contradicts itself. Report them consistently (or log the change).
5. Stale `coreLift` wording after the per-story patch: `match-event-to-existing.ts:109`, the field comment in `build-dedup-decision-log.ts`, and `docs/infrastructure/7-event-dedup.md:83`. Update the three texts to match the code.
6. `docs/infrastructure/7-event-dedup.md:263` (attended-loop paragraph): the list of floor refusals that offer Reject and Skip lacks `core-name-only`; `SKILL.md` and line 220 have it. AC 14 says the runbook list gets it. Add it.
7. `_bmad-output/project-rules/backend-database.md` (dedup bullet): two sentences disagree on which function ingestion and the drain call. Reword to one statement.
8. `match-event-to-existing.core-name.test.ts` ("indirect case", end of file) and `core-name-match.test.ts` ("indirect case"): the fixtures do not build the case AC 5 describes, and one assertion passes when `off.match` is null. Build a fixture that matches AC 5 and assert both the switch-off and switch-on results.
9. `match-event-to-existing.core-name.test.ts` ("the with-clue query keeps bare indexed columns..."): the assertions do not prove AC 4 (the regexes accept a wrapped column), and several lines are filler. Assert on each query leg separately and remove the filler.
10. `match-event-to-existing.core-name.test.ts` ("switch off ... field by field", the AC 2 ratchet): the test-local reference query covers too little and most fixtures return `null` on both sides. Add fixtures with non-null expected matches for each admission path and a displaced candidate (more than 20).
11. `core-name-match.test.ts` property test: the reference is a line-for-line copy of the implementation, so it cannot catch a wrong implementation. Write the reference from AC 1 independently or drop the claim "proven, not assumed" from the story. The three bound checks stay.

## Decisions needed

None.

## Deferred

Written to `deferred-work.md` ("Deferred from: slice review 1 of C10 (Story 11.30) (2026-12-24)") and registered as backlog row `FIND-261224-nqz`.

- `match-event-to-existing.ts:610-635` (`runCoreNameShadow`, `evaluateCandidates`): with the switch off (the default, every ingest) each ingest runs extra shadow queries on the Ingestor, the AI-processor preview and the API Apply. "Off equals today" covers the decision, not latency, Lambda timeouts or the pool. Bound the shadow work or batch the loads before the shadow period runs at volume; the bound needs an owner-visible choice.
- `core-name-match.ts:70-71` (`coreTokenCount`): names in scripts without spaces may never match through this path. Measure in the 11.31 sample.
- `dedup-review-evidence.ts:88`, `dedup-review-export.ts:207`: `coreNameSimilarity` is a float in `evidenceHash`; a backfill or re-extract that changes `core_event_name` between export and apply makes a pair `stale-evidence` (self-healing). Decide with Story 11.31.
- `core-name-shadow-evaluation.ts:27,55-100`: constants and logic repeated from `match-event-to-existing.ts` and `evaluateBacklogRow`. One derivation, one constant.
- `core-name-shadow-evaluation.test.ts`: `listPairs` orders by `created_at` ascending with `LIMIT 5001`; on a database with more than 5000 older pairs the test's rows fall off the cap. Add a `statement_timeout` before the first owner run.
- `match-event-to-existing.ts:630-633`: the shadow error goes to `console.error('core_name_shadow_error', name)`, not the `event_dedup_decision` line, and a class name such as `PostgresError` does not separate failures; a SQLSTATE code would (a code, AD-60 safe). Document the line in `7-event-dedup.md`.
- `.claude/skills/moderator-dedup-review/dedup_report.py:442-445` (`validate_signals`): `coreNameSimilarity` checked with `is_number` only (no 0..1 range, no finiteness; a bool may pass), while the backend test asserts the range.
- `apps/backend/src/env.ts` (`BackendEnv.dedupCoreNameClue`): never read in production (only `isDedupCoreNameClueOn()`); dead surface plus two test fixtures edited for it.
- `docs/infrastructure/7-event-dedup.md` (Logs Insights query): syntax not verified; AC 11 needs a working query. Run it once on the dev log group.
- AC 9 evidence is CI-only: the infrastructure test never ran in the sandbox (TLS) and builds the `dev` stage only; `ci.yml:558` passes the variable on the prod deploy only. The CI run on the pull request is the proof; the owner reads it before merging.

## Dismissed

- Blind Hunter 12, Acceptance Auditor 11 (story `Status: done`, Definition of Done boxes unticked, Pre-Coding Approval Gate "pending", Dev Agent Record file list omits `backlog.yaml`, `deferred-work.md`, `s-C10.md`, the ledger): `done` after a clean review is the owner's rule of 2026-12-24 (decisions file); the gate and file-list wording are pipeline artefacts, not code. Note: this review has patches, so the status must not stay `done` until they are closed; the pipeline sets it.
- Blind Hunter 13 (floor refusal order and override offer): documented in the story's dev notes and an already deferred item (switch read from the script's environment).
- Edge Case Hunter 7 (evaluation mode lacks one admission path): no decision changes; the limit part is in Patch 1.
- Acceptance Auditor 7 (spine AD-30 lead-in rewritten, not only the mark): a mark `[BUILT, switch off]` with a lead-in that still said "NOT YET BUILT" would contradict itself; the leftover name `buildRacePackNameCondition` is already deferred.
- Acceptance Auditor wiring note (scraper, webhook and apify-webhook Lambdas reach the matcher by static import only through dynamic, local-dev-flag paths): prod never takes them; the three Lambdas are right. No change.
- Acceptance Auditor 2 (core-leg row limit gives no today-vs-clue comparison for a displaced candidate): covered by Patch 1.
- Blind Hunter 9 (SQL `btrim` vs JS trim): already deferred by per-story review.

Result: patches
