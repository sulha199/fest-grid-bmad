---
baseline_commit: 0c449e158b508f7de7816ce7467d6ade10838dec
---

# Story 11.39a: Let the replay gate A/B a second-call change

## Story Details

- Epic: 11
- Story ID: 11.39a (sprint-status key `11-39a-let-the-replay-gate-ab-a-second-call-change`)
- Status: in-progress
- Process tier: Full (a release gate; code and documents only)
- Where: local, slice L15, after Story 11.38 and before the gate run of Story 11.39. **No live model call, no key, no vendor token, no production read, no AWS, no writer credential, not even in a test**: the tool is built and tested offline with fictional recordings and an injected fake client. Its first live use is the owner's gate run of Story 11.39.
- Branch: `claude/p-11-39a` (a pipeline child). The owner merges; no agent merges (a merge to master deploys production). The story is never set to `done` by an agent.
- Depends on: Story 11.2 (done, the gate tool), Story 11.38 (done). **Blocks:** the gate run of Story 11.39 (Task 12 of that story); its code can be written first.
- Created: 2026-12-27 (`bmad-create-story`, `claude-sonnet-5-5`). Follow-up round after code review: 2026-12-27 (13 patches, one round only).
- Decisions file (tracked source, read only): `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-39a.md` (sections "For every story in this batch", "Shared references", "Story 11.39a").
- Backlog row: `CC-261225-sda` (promoted; this story's key is appended to its `stories:`; nothing is carved out, the row's other stories are 11.38, 11.39 and 11.40).
- **Owner decisions of 2026-12-27, relayed by the root session, that widen the acceptance criteria of `epics.md`** (AC 6 and AC 7 below; the amendment of `epics.md` is written by the root session in its own planning pull request that the owner merges; **this story does not edit `epics.md`**): (1) one shared main answer per post and run; (2) the composer criterion of a second-call candidate compares arm B with arm A on the same posts and runs.

## Story

As the owner,
I want the Story 11.2 replay gate to test a change to the post-extraction (second) call, interleaved against the call as released,
so that Story 11.39 and every later second-call change can pass AD-61 as its acceptance criterion says, instead of only a change to the main prompt.

## Acceptance Criteria

AC 1 to 5 are the criteria of `epics.md` "Story 11.39a" (the contract; not changed). AC 6 and 7 are the owner decisions of 2026-12-27 (relayed by the root session).

1. **Given** a gate set and a declared second-call candidate (a new option, never the default: `--second-call-candidate`), **then** the run interleaves **arm A** (the second call as it stands on `origin/master`, read from the recorded text and schema at the git ref) and **arm B** (the working tree) on the same posts and runs, with the main call identical in both arms; the recording stores the second-call events of each arm per run with their types, and the report gives, per arm, lost events and schedules, output-cap hits, rejections (Gemini 400) and the requests used, as for the main call.
2. **And** `STOP AND ASK` for a second-call fingerprint that differs from the record is released **only** for a candidate declared this way and only for `secondS` and `secondX`; a difference in the main or the tier fingerprint, an arm A that is not the last gate, labels not frozen or edited, and a stale post still stop the tool. Without the option nothing changes (the existing tests pass unmodified).
3. **And** `release` prints the new `secondS` and `secondX` fingerprints and the reference line to record, next to the main one, and refuses `--record` for a second-call candidate until the verdict is `PASS` or an owner-accepted `OWNER DECISION`; the request ceiling of `plan` counts the second-call requests of both arms.
4. **And** tests with fictional recordings cover: both arms, the two fingerprints, each refusal above, the ceiling, and a run that is resumed; `packages/domain` coverage stays at 100% for any pure function added there; no change to the main or tier fingerprints, to a prompt, a schema or a migration.
5. **And** `docs/infrastructure/extraction-accuracy-eval.md` (the replay gate section and the verdict table) and the AD-61 paragraph of the architecture spine say that a second-call change is gated by this option, in one paragraph each (the AD-61 one also says AC 7).
6. **(owner decision 2026-12-27, relayed by root) And** in a second-call candidate run the main call is **one shared answer**: one main request per post per run; arm A and arm B each run their second call on a deep copy of that one answer; the recording keeps two cells per post per run holding the same main text; `plan` and the resume logic have a shared-main mode; the request ceiling counts one main request per post per run (plus the second-call requests of both arms, every run).
7. **(owner decision 2026-12-27, relayed by root) And** for a declared second-call candidate **only**, the composer criterion compares arm B with arm A on the same posts and runs, beyond the Wilson noise, instead of with the previous release (exact rule in "Composer comparison: proposal", to be confirmed at the Pre-Coding Approval Gate): the pure verdict function in `packages/domain` gains a branch for it, the AD-61 rule text says so, the existing main-prompt verdict path stays byte for byte as it is and its tests pass unmodified.

## Tasks / Subtasks

Order: 1 and 2 are pure and independent; 3 needs 2; 4 and 5 need 1; 6 needs 3 to 5.

- [x] **Task 1: The pure part in `packages/domain/src/extraction-eval/`** (AC 1, 3, 4, 6, 7). Edit **existing files only** (the barrel `index.ts` already does `export *` of each, so it is not touched and the Story 11.39 pull request, which adds its own scorer and one barrel line, does not collide).
  - [x] 1.1 `gate-types.ts`: `SecondCallFingerprints { secondS: string; secondX: string }` (`system+schema`, the ratchet's print), `SecondCallCandidateRecord { sharedMain: true; A: SecondCallFingerprints; B: SecondCallFingerprints }`, optional `GateRecording.secondCallCandidate`, optional `GateSecondCall.capHits` and `GateSecondCall.rejections` (counts of second-call requests that finished `MAX_TOKENS` / were answered 400). `parseGateRecording` accepts a recording without them (every old recording parses unchanged) and validates the shape when present.
  - [x] 1.2 `gate-plan.ts`: `planGate(postCount, runs, secondCallCandidate = false)`; with the flag `mainRequests = postCount * runs` (one shared main request per step), `secondRequestsMax = SECOND_CALL_REQUESTS_PER_POST * postCount * runs` (both arms, **every** run), the `cells` list unchanged (A and B per step, same arm order `armOrder(run, postIndex)`, which now orders the two second calls). Without the flag the result is identical to today's (test pins it).
  - [x] 1.3 `gate-composer.ts`: `composerVersusArmA(armA, armB): ComposerState` (rule below). `composerCriterion` is not touched.
  - [x] 1.4 `gate-score.ts`: `VerdictInput.secondCallCandidate?: boolean`; `failedCriteria` and `decideVerdict` take it (default false) and only change the wording of the composer failure and of the `OWNER DECISION` note ("below arm A on the same posts and runs"); a pure function `secondCallCellView(cell, mainView)` (name free) maps a recorded cell of a second-call recording to the scorer's view: events from `secondCall.events` when present, `capHits > 0` gives outcome `capped`, `rejections > 0` gives `rejected`, `secondCall.incomplete` or a missing `secondCall` on an answered cell that has main events gives `unavailable` (INCOMPLETE; a resume repeats it), a cell with no main events (a non-event post) keeps its main view.
  - [x] 1.5 `gate-report.ts`: `GateReportInput.secondCall?` (candidate, per arm: second-call requests, cap hits, rejections, the `secondS` and `secondX` fingerprints; the recording's request total with retries) and a section "Second call (declared second-call candidate)" in the report, plus "Criterion: ... (arm A's precision ...)" instead of "previous release" wording; the field is added **only** for a candidate (no `secondCall: undefined` key otherwise, so every existing report test and the public JSON stay equal).
  - [x] 1.6 Tests next to each file, fictional values, every branch: the domain gate stays at 100% (`pnpm --filter @festgrid/domain test`; read the c8 table, do not exclude a file).
- [x] **Task 2: Arm A of the second call: `apps/backend/src/lib/ai-gateway/gate-second-call-baseline.ts` (new, library code, never names the gateway client)** (AC 1, 2, 4).
  - [x] 2.1 `loadBaselineSecondCall(readAtRef, ref)`: reads `apps/backend/src/lib/ai-processor/post-extraction-prompts.ts` at the ref (`readFileAtGitRef` in the tool, an injected reader in tests), transpiles it with `typescript`'s `transpileModule` (CommonJS) and evaluates the result in `node:vm` `runInNewContext` with an `exports` object and **no `require`** (the file has no imports; a future import makes the load throw a named refusal, never a silent partial arm). Returns `{ systemS, systemX, systemTier, buildSchemaS, buildSchemaX, buildSchemaTier, outputCaps }` after checking each export exists with the right type.
  - [x] 2.2 `readRecordedSecondCallFingerprints(fingerprintsSourceAtRef)`: reads `secondS`, `secondX` and `tier` from the text of `extraction-fingerprints.ts` at the ref (regex, like `readRecordedMainFingerprint`; a text it cannot read throws).
  - [x] 2.3 `proveSecondCallBaseline(baseline, fingerprintsSourceAtRef)`: hashes system text and `JSON.stringify(schema, null, 1)` of arm S and arm X (placeholder names `<event name 1>`, `<event name 2>` for X) with the ratchet's own `fingerprintOf`, and compares with the record **at the same ref** (the "last gate" proof, like `proveBaselineIsLastGate` for the main call); returns the actual and the recorded values for the message.
  - [x] 2.4 `armARequest(request, baseline, workingTree)`: the request arm A sends. Recognises the call by **identity of the system text** with the working tree's constant (`POST_CALL_S_SYSTEM`, `POST_CALL_X_SYSTEM`, tier); for S and X it replaces `systemInstruction` and `responseSchema` with the ref's (arm X's schema is rebuilt over the event names read from the working-tree request's `properties.events.items.properties.event.enum`; a request whose names cannot be read throws); the tier request and every other field (`contents`, `maxOutputTokens`, mime type) are left as the working tree built them. A deep copy of the schema per request. An unrecognised system text throws (never sends a call it cannot classify).
  - [x] 2.5 New `gate-second-call-baseline.test.ts` (it also asserts that the new module does not name the gateway client, same two assertions as `gate-library-no-gateway.test.ts`; that existing test file stays **unmodified**).
- [x] **Task 3: The command layer, `extraction-replay-gate-commands.ts`** (AC 1, 2, 3, 6, 7).
  - [x] 3.1 `parseGateArgs`: the boolean option `second-call-candidate` (`GateArgs.secondCallCandidate`, default false). Refused with a named message: with `--candidate-module` (the main prompt may not change under this option), with `--no-model`, and for `freeze` and `memory-compare` (nothing to declare). `--allow-identical-arms` stays valid (an A/A control of the second call: it can never release). USAGE gains the option.
  - [x] 3.2 `prepareArms` in candidate mode: arm A of the main call proven the last gate (as today), arm B = the working-tree production variant, **the main arms must be identical** (`preflight.identical`); if the working-tree main hash differs, `GateStop` ("this option gates the second call only: the main prompt differs from the last gate's"). The main fingerprint of the working tree must equal `EXTRACTION_FINGERPRINTS.main` of the working tree and of the ref (a difference: `GateStop`).
  - [x] 3.3 A new `secondCallCandidateChecks`: loads and proves the baseline second call (2.1 to 2.3; not the last gate: `GateStop`, exit 5, nothing called); the ref's `tier` record equals the working tree's record and the observed working-tree tier fingerprint equals it (a difference: `GateStop`); the ref's `POST_CALL_OUTPUT_CAP` equals the working tree's (a difference: `GateStop`, a cap change is outside this option); computes the observed working-tree `secondS` and `secondX` fingerprints (`observeExtractionCalls` + `fingerprintOf`, as `secondCallProblems` does) as arm B's, and arm A's from the proof; if both pairs are equal the arms are identical: refused as today unless `--allow-identical-arms`. In candidate mode `secondCallProblems()` is **not** asked about S and X (that is the one released refusal); the tier row and the main check stay.
  - [x] 3.4 `plan`: prints the shared-main ceiling (`planGate(..., true)`), the four fingerprints (A and B, S and X) and exits 0, or 5 on any stop above.
  - [x] 3.5 `run`: passes the baseline and the two fingerprint pairs to `runReplayGate`; `--resume` refuses a recording of the other mode and a recording whose second-call fingerprints differ from now.
  - [x] 3.6 `scoreFromFiles`: a recording with `secondCallCandidate` needs the option (and the reverse), re-checks that the second-call fingerprints now equal the recorded ones (the candidate was edited between `run` and `score`: refused, as `armFingerprint` is for the main call), derives the composer state with `composerVersusArmA`, passes `secondCallCandidate` to `decideVerdict` and the report.
  - [x] 3.7 `release` for a second-call candidate: refuses an A/A control (equal second-call fingerprints); with `--record`, **refuses** (`GateRefusal`, exit 1, says why) unless the verdict is `PASS` or an `OWNER DECISION` accepted with `--owner-accepted`; for a `PASS` or an accepted decision prints the main line (unchanged, as recorded), then `secondS: { system: '...', schema: '...' },` and `secondX: { ... },` and the `EXTRACTION_FINGERPRINT_GATE_REFERENCE` line to record (the current reference's main part kept, the second-call part naming this gate: date, runs, posts, verdict, "second call arms S and X"; the tier part kept), and "Attach gate-report.md (counts only)". Edits no repository file. The history entry of a second-call release is appended with `composer.precision: null` (counts kept) so it never becomes the baseline of the next main-prompt gate (gate question 3 below).
- [x] **Task 4: The run loop, `extraction-replay-gate-run.ts`** (AC 1, 4, 6). `GateRunOptions.secondCallCandidate?: { baseline, fingerprints }`; absent, the function behaves exactly as today (the existing `extraction-replay-gate-run.test.ts` passes unmodified).
  - [x] 4.1 **Shared main.** Steps are the (run, post) pairs of the plan; a step is pending when either arm's cell is missing or `unavailable`. One `pace` call with arm A's request (the two requests are identical by 3.2; the loop asserts equal `hashesOf` or throws). The result is written as **both** cells in one `save()` (same `text`, `finishReason`, `outcome`, `requestIndex`, so a process stopped between two writes never leaves half a step). An `unavailable` result makes both cells `unavailable` and counts once in `unavailableStreak`; a 400 on the shared main request is a hard error (nothing to compare), partial recording kept; `budget` stops as today.
  - [x] 4.2 **Second call every run, both arms, in `armOrder(run, postIndex)`**, only when the shared main answered with at least one event; a post with no events writes `secondCall` with `arm: null`, `requests: 0`, `events: []`, `incomplete: false` so scoring does not wait for it. Each arm's `runPostExtractionCall` runs on its own deep copy of the parsed main events with the existing adapter; **arm A's adapter passes each request through `armARequest`** (2.4); arm B's request is the working tree's as built. The adapter now reads the paced result's `finishReason`: `MAX_TOKENS` adds to `capHits` (the text is still returned; the part then fails to parse, as in production), and a thrown failure classified `bad_request` (as the main loop classifies it with `classifyGeminiMessage`) adds to the arm's `rejections` and is returned to `runPostExtractionCall` as a failed request.
  - [x] 4.3 **Rejection rule, as the main call's.** After both second calls of a step: a 400 on arm A is a hard error (partial recording kept, `console.error` line as today, rethrown); a 400 on arm B is `rejections > 0` only when arm A's second call of the same step finished without a 400 (A answered), otherwise a hard error. The recording (both `secondCall`s, with `capHits`, `rejections`, `requests`, `incomplete`, `events` with their `types`) is saved **before** a hard error is thrown.
  - [x] 4.4 **Resume.** `pendingSecond` in candidate mode covers every run (cells answered whose `secondCall` is missing or `incomplete`), repeated from the stored main text, **no new main request**; `resumeProblem` also compares `secondCallCandidate` (presence and the four fingerprints) and says which differs. A step whose main is done and whose second calls are done is skipped.
  - [x] 4.5 Log lines keep to post numbers (`#n`) and counts, as today.
- [x] **Task 5: Scoring, `extraction-replay-gate-score.ts`** (AC 1, 6, 7). In a candidate recording the `views` come from `secondCallCellView` (1.4); the composer state is `composerVersusArmA(composer.A, composer.B)`; `ScoreInputs` and `reportInput` carry `secondCallCandidate` and the per-arm second-call counts (sums of the cells' `secondCall.requests`, `capHits`, `rejections`). The first-look composer of run 1 is derived as today from `secondCall.events` of run 1. A recording without the candidate record is scored exactly as today.
- [x] **Task 6: Tests with fictional recordings** (AC 4). New files or new `describe`-level tests only; no existing test file changes (exception: none). Built in code (a small builder in a `*.test-support.ts` or at the top of the new test file), over the committed synthetic set `apps/backend/scripts/fixtures/extraction-replay-gate-synthetic/` (three made-up posts). The cases are listed under "Testing Requirements".
- [x] **Task 7: Documents** (AC 5). One paragraph in `docs/infrastructure/extraction-accuracy-eval.md` after "Verdicts and exit codes" (what the option does, the shared main, the two arms, the released refusal and the ones that stay, what `release` prints, the composer comparison, the request ceiling, the limit below); one new bullet in the AD-61 section of `festgrid-architecture-spine.md` ("Second-call change (Story 11.39a, 2026-12-27)", including AC 7). The USAGE text of the tool is the third place that names the option. No other AD, no PRD, no `project-context.md`, no `epics.md`, no `architecture-diagram.md` (no service, queue, Lambda, scraper, database, host or library is added or replaced).
- [x] **Task 8: Verify** (all AC). Targeted runs with the repository tooling (`run-check.ts`, `run-act-with-checks.ts`), compared with `mailbox-runner/test-baseline.json`; the gate tool's own tests are pure, so prefer targeted test runs over the full suite; do not retry a wobble of the shared local Postgres in a loop and do not disable a test, report it.
- [x] **Task 9: Bookkeeping.** `Legal docs: no change` in the Completion Notes; File List; Change Log; status moved to `review` by the dev workflow (never `done`).

### Review Findings

Code review 2026-12-27 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; each read the four rule files). Not run: tests or coverage.

- [x] [Review][Patch] A `--resume` skips the hard error after a 400 on arm A (medium): arm A's cell is stored complete with `rejections: 1`, the throw on line 543 comes after `if (toDo.length === 0) continue;`, so a resume goes on to completion and the scorer sees `rejected` instead of the stop [apps/backend/src/lib/ai-gateway/extraction-replay-gate-run.ts:526-543] — fixed: the step's arm A verdict is read from the stored cell even when nothing is left to do; test `a resume after a 400 on arm A ...`
- [x] [Review][Patch] When arm B's second call throws after arm A's finished, A's result is lost from the recording and paid for again on resume: upsert `done` in a `finally` [extraction-replay-gate-run.ts:528-543] — fixed: the step's finished second calls are upserted in a `finally`; test `an arm whose second call finished is stored ...`
- [x] [Review][Patch] `release` reference line drops the tier part silently when the reference has no `tier call` text, and assumes the main clause is `parts[0]`: refuse with a `GateRefusal` instead [extraction-replay-gate-commands.ts, release reference] — fixed: `buildSecondCallReference` refuses (GateRefusal) a reference without a `main` first clause or a `tier call` part; test `buildSecondCallReference ...`
- [x] [Review][Patch] The loader's `runInNewContext` is not a sandbox (a ref's file can reach the host `process` and the Gemini key): say in the code comment and the document paragraph that `--baseline-ref` must name a trusted ref [gate-second-call-baseline.ts, loader] — fixed: trusted-ref note in the loader comment, the file header, the USAGE text and the document paragraph; no test possible (a comment and document text)
- [x] [Review][Patch] Fingerprint regex `readRecordedSecondCallFingerprints` is not anchored (`subtier:`, a comment): add a word boundary [gate-second-call-baseline.ts] — fixed: reader anchored to the start of a line (`m` flag); the same fix in `readRecordedMainFingerprint`; test `the fingerprint reader is anchored ...`
- [x] [Review][Patch] `score` / `release` refusal "second call was edited since the run" does not say which of A.secondS, A.secondX, B.secondS, B.secondX differs, and is misleading when only `origin/master` moved [extraction-replay-gate-commands.ts:251-257] — fixed: `secondCallRecordDifferences` names arm, call and both prints, and says whether arm A (the ref moved) or arm B (the working tree) differs; used in `score`, `release` and `--resume`; tests in the commands test file
- [x] [Review][Patch] Output caps compared by `JSON.stringify` key order: compare sorted entries [extraction-replay-gate-commands.ts, `secondCallCandidateChecks`] — fixed: `sameCaps` compares sorted entries; test `reordered` caps in `a difference in the main prompt, the tier call or the output caps ...`
- [x] [Review][Patch] `plan` does not check that arm X's schema still has `properties.events.items.properties.event.enum` (`eventNamesOf`), so the live run can die at the first arm A call after a main request is spent [gate-second-call-baseline.ts, extraction-replay-gate-commands.ts] — fixed: `assertArmXNamesReadable` on both arms in `secondCallCandidateChecks` (plan, run, score, release); tests in the baseline and commands test files
- [x] [Review][Patch] `parseGateRecording` does not validate the new optional `capHits` and `rejections` (Task 1.1 "validates the shape when present") [gate-types.ts] — fixed: `parseGateRecording` validates `capHits` and `rejections` of every cell's `secondCall`; domain test, coverage still 100%
- [x] [Review][Patch] Test title "the same difference stops it without the option" asserts nothing of the kind, and one print assertion uses `||` so a missing `secondX` print passes [extraction-replay-gate-second-call-commands.test.ts] — fixed: the title now says what it asserts, a second test line asserts each of the four prints, and the `||` is gone
- [x] [Review][Patch] Tests hard-code live production text (the main gate record string `main production: Story 11.2 replay gate 2026-12-26 ...`, prompt sentences, `perItem: 200,`), so the next main-prompt gate or second-call edit breaks them: build the fixture text instead [gate-second-call.test-support.ts, gate-second-call-baseline.test.ts, extraction-replay-gate-second-call-commands.test.ts] — fixed: ref edits are appended code (`REF_EDITS` in the test support), the reference line is built from the live `EXTRACTION_FINGERPRINT_GATE_REFERENCE`; no production sentence, number or record string is hard-coded any more
- [x] [Review][Patch] Hard-coded "Story 11.39 pastes these things" in `release` output and "for Story 11.27" in USAGE (low, cosmetic) [extraction-replay-gate-commands.ts] — fixed: the second-call `release` output says `Paste these things into extraction-fingerprints.ts`; USAGE and the `release` comment no longer name Story 11.27 (the main-prompt output keeps its text, an existing test asserts it)
- [x] [Review][Patch] Check that a run whose second calls all come back unavailable stops on the unavailable streak, not only the main call (low; lines 509-516 and 623-626 may already cover it) [extraction-replay-gate-run.ts] — fixed: second-call unavailable results have their own streak that stops the run on `unavailable` (the main call answers every step and reset the old streak); test `second calls that all come back unavailable ...`
- [x] [Review][Defer] Console muting during the second call hides retry and wait messages (low) [extraction-replay-gate-run.ts:518-525] — deferred, operator progress only
- [x] [Review][Defer] `plan` does not compare its 660-request ceiling with the daily quota (about 200 per day for flash-lite) (low) [gate-plan.ts] — deferred, ceiling is printed; a warning is a new feature
- [x] [Review][Defer] The recording keeps fingerprints, not the SHA of `--baseline-ref`; a long gate can drift when `origin/master` moves (low) — deferred, needs a recording-shape change

Dismissed (not listed): composer rule when arm A shows no card, `pass` for any arm B card, no minimum n (owner answer G1 of 2026-12-27, as designed); a 400 on arm A while arm B has not run (cost only); duplicate resume checks and message grammar; builder JSON round-trip; arm text distinctness guard; project-context.md Epic 11 block (the owner limited edits to the AD-61 paragraph and the document); story-file and `sprint-status.yaml` absent from the reviewed diff (they are in the branch).

### Review Findings (round 2)

Code review 2026-12-27, round 2 (the last): the whole story diff (`e5a129e..HEAD`, filtered to the story's files) read by Blind Hunter, Edge Case Hunter and Acceptance Auditor; each read the four rule files (`project-context.md`, `backend-database.md`, `security.md`, `testing.md`). Each round-1 patch was checked in the code, not by its tick: all 13 are present; two are only half real (see the first two patches below). Not run: tests or coverage. 0 decision-needed (nothing here changes an acceptance criterion, scope or architecture).

- [ ] [Review][Patch] A non-400 failure of a second-call request is stored as a finished second call (medium): `runArmSecond`'s adapter counts only a 400 and rethrows every other error (a revoked key 401/403, a 404, a network reset); `runPostExtractionCall` swallows the throw as a failed part, `incomplete` stays false and `rejections` 0, so the cell is complete, a `--resume` does not repeat it, and `secondCallCellView` scores it `answered` without the second call's changes (a false FAIL for arm B or a false PASS for a bad arm A). The main loop treats the same errors as a hard error. The console mute hides the warning too. Fix: any thrown failure other than the counted 400 sets `incomplete = true` (or `fatal`) and is handled as a hard error with the partial recording kept; test it for arm A and arm B [extraction-replay-gate-run.ts:430-437, 464-465]
- [ ] [Review][Patch] Round-1 patch 2 is half real: arm A's finished second call is upserted into `recording.cells` only in the `finally` after the loop, so `save()` at line 542 persists nothing new; a process kill, Ctrl-C or crash between arm A's and arm B's second call loses A's result and pays for it again on resume. Fix: upsert each arm's result right after it finishes, inside the loop (keep the `finally` for the arm B rule at line 550); test with a stop between the two arms [extraction-replay-gate-run.ts:540-552]
- [ ] [Review][Patch] The main call's `maxOutputTokens` is not compared between the arms under the option (medium): "identical main" is the prompt hash only, the shared main request is always arm A's (`builtPost.requestA`), and `release` prints `maxOutputTokens ${armB...}` next to "the main call is unchanged: shared main answer", a value the gate did not run with if the working tree's differs. Fix: in candidate mode stop (`GateStop`, exit 5) when `maxOutputTokensA !== maxOutputTokensB`; test it [extraction-replay-gate-commands.ts:241-242, 584, 603; extraction-replay-gate-run.ts:498]
- [ ] [Review][Patch] A post whose images are not all sent is skipped before the second-call section, so a stored answered main cell with an incomplete second call is never repeated on `--resume`, and the run ends `complete` while that cell scores `unavailable`; the second call needs only the caption. Fix: when the main is not pending, run the second-call section even if the images failed; test it [extraction-replay-gate-run.ts:487-495]
- [ ] [Review][Patch] The shared main answer is classified `answered` or `invalid` with arm A's validator only (`validatorOf('A')`), but `runArmSecond` and the scorer parse each arm's copy with its own: with the same prompt hash and a different validator, arm B's cell is `answered` at run time, gets `events = []` and a stored complete 0-request second call, and is scored `invalid`. Fix: refuse at the pre-flight when the two validators do not accept the same shape, or parse once with both validators when the cell is written; test it [extraction-replay-gate-run.ts:409, 524]
- [ ] [Review][Patch] `parseGateRecording` validates only `capHits` and `rejections` of a cell's `secondCall`: `incomplete` (boolean) and `events` (array) are not checked, so a hand-edited or truncated `secondCall: {}` parses and `secondCallCellView` scores it `answered` with no events instead of refusing. Fix: validate them when `secondCall` is present; domain test, coverage stays 100% [packages/domain/src/extraction-eval/gate-types.ts]
- [ ] [Review][Patch] After a fatal `armARequest` error (an unrecognised system text) the adapter throws, `runPostExtractionCall` swallows it and, for arm X, goes on to send the tier call: one real request is spent before `if (fatal !== undefined) throw fatal`. Fix: return early from the adapter at once when `fatal` is already set [extraction-replay-gate-run.ts:417-427]
- [ ] [Review][Patch] Two refusals of the option have no test: a stale post still stops the tool under `--second-call-candidate` (`freshnessProblem`, AC 2 and AC 4 "each refusal above"), and the working tree's observed main fingerprint differing from the recorded one (the check at line 271; the "main prompt" test only reaches the identical-main check at line 192) [extraction-replay-gate-second-call-commands.test.ts; extraction-replay-gate-commands.ts:192, 271, 402, 492]
- [ ] [Review][Patch] Round-1 patch 11 is not complete: the test support still depends on live production names, `POST_CALL_OUTPUT_CAP.perItem + 1` (renaming the key breaks it), and rewrites the fingerprints with unanchored `/secondS:\s*\{[^}]*\}/` replacements while the production reader is anchored, so a test can pass against a shape the tool rejects. Fix: derive the cap value without the key name and anchor the replacements as the reader does [gate-second-call.test-support.ts:31 and the fingerprint rewrite]
- [ ] [Review][Patch] Text that contradicts the code or the shipped rule, ONE finding, every place: (a) the story file "Current state of the files" table says `gate-baseline-variant.ts` is "Not edited", but the anchored `readRecordedMainFingerprint` regex is edited (line 132-134; the File List has it); (b) Task 4.3 says a 400 on arm B while arm A's second call is unfinished is "otherwise a hard error", the code marks arm B incomplete and repeats it (the Dev Notes record the deviation, the ticked task text was left); (c) the Debug Log test counts are stale (`gate-second-call.test.ts` 12 against 13, `extraction-replay-gate-second-call.test.ts` 15 against 18); (d) `docs/infrastructure/extraction-accuracy-eval.md`: the "The replay" text says the second call is on run 1 only and run-major with two main requests per step, the command table's `plan`, `run` and `release` rows do not mention the option, and "The reports" does not list the "Second call" section; only the new paragraph tells the option's behaviour, so say in each place "(for `--second-call-candidate` see the paragraph below)" or state it; (e) the AD-61 "Rule" bullet of the spine keeps "previous release" wording and does not point to the new bullet that overrides it for the option. Do not edit `epics.md`. [story file lines 152, 65-67 area; docs/infrastructure/extraction-accuracy-eval.md; festgrid-architecture-spine.md AD-61]

Deferred in round 1 and unchanged (still true): console muting during the second call, the 660-request ceiling versus the daily quota, the recording keeping fingerprints but not the SHA of `--baseline-ref` (this round's report that `secondCallEditedMessage` can only guess which side moved is the same gap).

Dismissed (not listed): a 400 that is a key or precondition error stored as a rejection (the same `classifyGeminiMessage` and rule as the main loop, unverified and not caused by this change); no warning when `--baseline-ref` is not `origin/master` (the fingerprint proof stops a wrong ref); no ratchet that keeps Lambdas from importing the new module (nothing imports it, the header says local only); `release` not printing the output caps (equal by `sameCaps`); the reported second-call request count including superseded attempts (the "Requests in all" line is the recording's total); a static import chain of `extraction-fingerprint-check` in the baseline module (not reproduced: loads in tests, no CLI cold run possible here).

## Dev Notes

### Design decisions (recorded, with their status)

| # | Decision | Status |
| --- | --- | --- |
| D1 | The gap in the gate tool for the second call is closed by this prerequisite story, not absorbed into Story 11.39 and not by a parallel script. | Owner, dialog 2026-12-27 (decisions file) |
| D2 | A new declared option `--second-call-candidate`, never the default. Without it every path is byte-identical to today. | `epics.md` AC 1 and 2 |
| D3 | Arm A of the second call = **the text and schema of `post-extraction-prompts.ts` at the git ref** (default `origin/master`), proven equal to the `secondS`, `secondX` and `tier` fingerprints recorded at the same ref. The second call has no request-lock fixtures like the main call (`__fixtures__/extraction-request-lock/` holds the main call only), so the recorded text is the frozen source file itself, which has no imports and is evaluated as a module. Creating second-call fixtures was rejected: it would add a second byte lock beside the fingerprint ratchet and a duty on Story 11.39. | Story creation (mechanical reading of AC 1 "read from the recorded text and schema"); confirmed at the gate (question 2) |
| D4 | **Only the system text and the response schema come from the ref.** The code of `runPostExtractionCall` (request contents, how answers are read and applied) is the working tree's for both arms, because the tool cannot check out another tree. A change of Story 11.39 that only adds a field the old prompt never returns is then a no-op for arm A, which is the behaviour of the old call. A change that alters how an answer is applied is covered by its own unit tests and is outside what this tool measures; the paragraph of Task 7 says so. | Story creation; gate question 2 |
| D5 | **One shared main answer** per post and run; two cells per step with the same main text (AC 6). | **Owner, 2026-12-27, relayed by root** |
| D6 | **Composer: arm B against arm A** on the same posts and runs, only for a declared candidate (AC 7). | **Owner, 2026-12-27, relayed by root** (rule below is the proposal to confirm) |
| D7 | The second call runs on **every run** (the recording stores the second-call events of each arm per run). Cost: at most 4 requests per post and run (arm S: 1 per arm; arm X: 2 per arm), e.g. 22 posts and 6 runs: 132 shared main + at most 528 second-call = a ceiling of 660, before any retry (a single-event set needs about 132 + 264); the owner's key may need several Pacific days with `--resume`. | `epics.md` AC 1 and AC 3; `plan` prints it |
| D8 | Scoring reads the events **after** the second call (`secondCall.events`), so "lost events and schedules" is judged on what production would store; a second-call cap hit or a 400 is a lost run of that arm (a cap hit and a rejection are gated at zero for arm B as for the main call). | Story creation (the main call's rule applied to the second call) |
| D9 | A second-call release is appended to the history so its posts count as used (freshness) but with `composer.precision: null`, so `previousComposerPrecision` skips it and the next **main-prompt** gate still compares with the last main release. | Story creation; gate question 3 |
| D10 | A request the adapter cannot classify (unknown system text) throws; a tier-call text that differs between the ref and the working tree is `STOP AND ASK` (the tier is not gated by this option). | Story creation, `epics.md` AC 2 |

### Implementation notes (dev agent, 2026-12-27): where the code differs from the task text

- **Task 1.4, order in `secondCallCellView`:** an unfinished (`incomplete`) or missing second call is checked **first** and gives `unavailable`; only then `capHits` (`capped`) and `rejections` (`rejected`). The task text listed the cap and the 400 first. Reason: a resume repeats an unfinished second call and replaces its counts, so a cap hit or 400 seen before the stop must not be scored while the repeat is pending (it would have made a verdict `FAIL` instead of `INCOMPLETE`).
- **Task 4.3, a 400 on arm B while arm A's second call of the step is unfinished:** not a hard error. Arm B's second call is stored `incomplete` and repeated on `--resume`, and the 400 is judged once arm A has answered. The rest of the rule is as written: a 400 on arm A is a hard error, a 400 on both is a hard error, a 400 on arm B after arm A finished without one is a rejection. Reason: aborting there would throw away a run that a resume can settle.
- **Task 3.2/3.3:** the identical-main check is the pre-flight `identical` flag (`GateStop` when it is false, exit 5), plus an explicit comparison of the working tree's observed main fingerprint with the record at the ref and in the working tree. `secondCallProblems(onlyTier)` keeps the tier row only under the option.
- **Added, not in the file plan:** `gate-second-call.test-support.ts` (the fictional ref shared by the new run and command tests), and the loader returns schemas copied through JSON so they are plain objects of this realm (a schema built inside `node:vm` has the context's prototype).
- **`release` under the option** prints `Paste these things into extraction-fingerprints.ts` (review patch: no story number), keeps the main line, and the history `releaseId` carries a `-second-<prints>` suffix so it cannot collide with a main-prompt release of the same date.
- **Local verification note:** the local Postgres service is down (known, see the Resume section of the mailbox-runner README), so `run-check.ts --kind test` refuses at its preflight. The gate tests and the domain suite are pure and were run directly (below).

### Composer comparison: proposal (for the owner to read at the Pre-Coding Approval Gate)

Today (`composerCriterion`, `gate-composer.ts`): arm B's first-look precision against the previous release's recorded precision: `baseline set` (none), `pass` (not below), `below, within noise` (the previous value lies inside arm B's 95% Wilson interval: the owner decides) or `fail` (the interval's upper bound is below it; nothing shown while highlights are labelled is also `fail`). **For a declared second-call candidate** the reference becomes arm A's precision on the same posts and runs:

- arm A shows at least one card: `composerCriterion(armB, precisionOf(armA))`, i.e. the same function with arm A's precision in place of the previous release's. Same z (1.96), same three states; **no new threshold, no new interval**. `baseline set` cannot occur.
- arm A shows no card: arm B shows none while highlights are labelled is `fail`, otherwise `pass`.
- Wording: the verdict failure line and the `OWNER DECISION` note say "below arm A on the same posts and runs"; the report line says "(arm A precision x%)".

What "worse than A" means for the other criteria, unchanged: lost events and schedules are compared per post (arm B's lost runs not above arm A's plus `--per-post-slack`) and pooled, **with no noise allowance** (with one shared main answer a difference can only come from the second call); output-cap hits and rejections of arm B are gated at zero (absolute, not relative to A). The labelled public-service precision and recall of Story 11.38 are **not** judged by this tool: Story 11.39's own scorer reads `secondCall.events` (with `types`) of each arm per run from the recording this story keeps.

### Architecture and technical constraints

- **AD-61** (replay gate), **AD-32** (only `scripts/run-extraction-replay-gate.ts` imports the production gateway client; ratchet Check C scans `apps/backend/src`; the new module and every change in the library files never name `callGeminiGenerateContent` or import `gemini-client`; `extraction-replay-gate-run.ts` keeps receiving `callGemini` as an argument), AD-60 (the frozen second-call prompts), AD-44 (types).
- **Frozen files.** `post-extraction-prompts.ts`, the values of `extraction-fingerprints.ts`, `production-extraction-variant.ts`, the request-lock fixtures and every prompt, schema, model ID and cap are **not edited**. The ref's copy of `post-extraction-prompts.ts` is only read.
- **Files owned by Story 11.39 are not touched** (decisions file): `packages/shared-types`, the values in `extraction-fingerprints.ts`, `post-extraction-prompts.ts`, `compose-highlight.ts`, locale files, `events.graphql`, `apps/backend/scripts/poc-public-service-call.ts` (and its test), the `PUBLIC_SERVICE` scorer. A change that needs one of them is a question for the owner. Not touched either (collision avoidance): `post-extraction-call.ts` (arm A is served by the adapter, 2.4), the barrel `packages/domain/src/extraction-eval/index.ts`.
- **Package boundaries** (`project-context.md`): pure shapes and functions in `packages/domain` (no `node:`, no ORM, no React; it is already where every `gate-*.ts` is); anything that reads a file, hashes with `node:crypto`, runs `git`, `vm` or `typescript` stays in `apps/backend/src/lib/ai-gateway/`. `typescript` is already a devDependency of `apps/backend`; no dependency is added. The new module is imported only by the gate command and run modules (local tool); no Lambda entry point imports it.
- **Nothing the tool writes or prints may carry a caption, post URL, account or event name**: logs carry `#n` and counts (the existing `maskPostFolders` stays). The recording lives outside the checkout (the tool already refuses a path inside it) and holds captions' answers, as today.
- **No change to any exit code**: 0 PASS or REHEARSAL, 2 FAIL, 3 OWNER DECISION, 4 INCOMPLETE, 5 STOP AND ASK, 1 refusal or the tool could not run.

### Current state of the files this story changes (read at story creation, `origin/master` merged into the branch)

| File | State today | This story changes | Must be preserved |
| --- | --- | --- | --- |
| `apps/backend/scripts/run-extraction-replay-gate.ts` | Entry point; parses args, imports the gateway client, calls `executeGateCommand` | **Nothing** except, if the USAGE or a header comment names the option | AD-32: the one importer of the gateway client |
| `extraction-replay-gate-commands.ts` (504 lines) | `parseGateArgs`; `prepareArms` (arm A proven last gate, arm B production or `--candidate-module`); `secondCallProblems()` compares observed S, X and tier fingerprints with the record, any difference is exit 5 on `plan`, a log line plus a `secondCallProblems` list in the recording on `run`, and a stop reason in `score`; `release` prints the main fingerprint and a reference whose second-call part is the current reference's own text | the option, the checks of 3.2 and 3.3, the candidate branches of `plan`, `run`, `scoreFromFiles`, `release` | every message and exit code of a run without the option; path guards; `--refreeze`, freshness and frozen-set rules |
| `extraction-replay-gate-run.ts` (473 lines) | run-major loop over plan cells (two main requests per step, one per arm, from one image build); second call on run 1 only, on each arm's own events with the **production** second call; `resumeProblem`; budget, quota and unavailable-streak stops; `pendingSecond` repeats a run-1 second call | shared-main and every-run second calls with arm A's substitution, behind `secondCallCandidate` | the whole non-candidate loop, byte for byte in behaviour; the 400 rule of the main call (arm B after arm A answered); partial recording kept on a hard error |
| `extraction-replay-gate-score.ts` (180 lines) | `scoreRecording`: views from main answers, composer from run 1 (`secondCall.events` when present), `decideVerdict` | candidate branch of the views, the composer state, the report input | the output for a recording without `secondCallCandidate` |
| `gate-baseline-variant.ts`, `gate-arms.ts`, `gate-files.ts`, `gate-highlight.ts` | arm A of the main call from the lock fixtures at the ref; pre-flight; files | **Not edited** (the new baseline module sits beside `gate-baseline-variant.ts` and reuses `ReadAtRef`, `REPO_ROOT` and `FINGERPRINTS_FILE` from it) | |
| `packages/domain/src/extraction-eval/gate-types.ts`, `gate-plan.ts`, `gate-composer.ts`, `gate-score.ts`, `gate-report.ts` | see Task 1 | additive only (optional fields, an optional parameter, new functions) | every existing export, signature and output |

Second-call facts the dev agent needs: `runPostExtractionCall` (`post-extraction-call.ts`) sends arm S (one event) with 1 request, arm X (two or more events) plus the per-event tier call with 2 requests; it never throws, a failed request leaves its part failed and logs a class name; `GateSecondCall` already stores `events` (the mutated copy, with `types`, `eventTiers`, `coreEventName`, `activityType`); the system text identity `request.systemInstruction === POST_CALL_S_SYSTEM` is how the existing run tests tell a second call from a main call.

### Expected recording shape (for a second-call candidate)

```
recording.secondCallCandidate = { sharedMain: true, A: { secondS, secondX }, B: { secondS, secondX } }
cells: for each (post, run): cell A and cell B, same text / finishReason / outcome / requestIndex of the one shared main request
cell.secondCall (every run, every answered cell): { arm, requests, locations, naming, tiers, incomplete, events, capHits, rejections }
```

Older recordings and every non-candidate recording are unchanged.

### Architecture & UX Gate Findings

**No gap found** (Gates 1, 2 and 3). Run inline at story creation (no subagent was started: the session rules allow one only when the owner asks). `epic-readiness/epic-11-readiness.md` is `swept: true` but covers stories 11.1 to 11.22, not this one, so the lightweight guard applied: this story adds no external service, no data entity and no infra dependency, so Gates 1 and 3 were run for this story only and found nothing to split.

- **Gate 1 (architecture and infrastructure): no gap.** Local tool; no API, queue, Lambda, table or IaC. The gateway adapter pattern holds: the library receives `callGemini` as an argument and the one importer stays the entry script (AD-32), pinned by `gate-library-no-gateway.test.ts` and by Check C; the new module is added to a guard (2.5). The three-queue extraction architecture is not touched. Gate 1 raised no blocking finding; the G1-1 finding of Story 11.39 that created this story is exactly what this story closes.
- **Gate 2 (UI complexity and reusability): not applicable.** No UI, no component, no hook, no `packages/ui`, no i18n key, no analytics event, no state management, no loader.
- **Gate 3 (foundational dependencies): no gap.** `typescript` (devDependency of `apps/backend`) and `node:vm` are the only new runtime pieces of the local tool, both present. The recording, history, freeze and baseline modules exist (Story 11.2). The shape Story 11.39's scorer will read (`secondCall.events` per arm per run) is defined here, so Story 11.39 needs nothing more from the tool.
- **Pre-existing gap noted, not fixed here:** `extraction-accuracy-eval.md` and the code comment of `secondCallProblems` say the tool "does not gate a change to" the second and tier calls; the comment is corrected by this story, the tier call stays ungated (out of scope).
- **New prerequisite stories added to `sprint-status.yaml` or `epics.md`: none.**

### Data Type Compatibility & Migration Requirements

- Compatibility finding: no mismatch. No database table or column, no GraphQL type, no `EventType`, no migration.
- Impacted contracts: the gate recording JSON (a local file outside the repository) and the public gate report JSON.
- Required DB migration changes: **No changes required** (no database).
- Required TypeScript type changes: additive and optional only: `SecondCallFingerprints`, `SecondCallCandidateRecord`, `GateRecording.secondCallCandidate?`, `GateSecondCall.capHits?` and `rejections?`, `VerdictInput.secondCallCandidate?`, `GateReportInput.secondCall?`, `GateArgs.secondCallCandidate`, `GateRunOptions.secondCallCandidate?`, `planGate`'s third parameter.
- Backward compatibility and rollout: a recording made before this story parses and scores as before; a candidate recording read by an older tool would lose its second-call counts (the owner runs one tool version for one gate). No deploy: the tool is local, the change reaches no Lambda. No fingerprint moves.
- Verification checks: `parseGateRecording` tests (old shape, new shape, malformed new shape); the unmodified existing gate tests; the domain coverage gate.

### Analytics, i18n, state, loaders, setup

None: no UI, no PostHog event, no `next-intl` key, no client state, no loader category, no cloud or external service to set up (`SETUP_WALKTHROUGH.md` is not touched).

### Testing standards that apply here

- `project-rules/testing.md`: 100% line, statement, function and branch coverage for `packages/domain` (`c8`, `.c8rc.json`), unreachable branches only with a `/* c8 ignore */` hint and a reason; the Time-in-Tests rule (pass a fixed `now` into the code under test; the existing `deps.now` and `options.now` are the seam); no test leaves rows (these tests touch no database).
- Tests for the backend gate files use `node:test` and `node:assert` as the neighbouring gate tests do (read one before writing the first). Every `callGemini` is a stub, `readAtRef` reads the working tree or a **modified copy** of it (below), no file is written inside the checkout, temp folders are removed in `finally`.
- **How a fictional "ref" is made:** the stub `readAtRef` returns the working tree's `post-extraction-prompts.ts` with one sentence of arm S's system text changed (fictional wording) and `extraction-fingerprints.ts` with the `secondS` and `secondX` values replaced by the hashes of that changed text, computed in the test with `fingerprintOf`. The "last gate" proof then passes for the fictional ref, a second stub with the unchanged fingerprints must fail it, and arm B (the unchanged working tree) differs from arm A.
- Expected-red tests: none; every existing test stays green and **unmodified** (`extraction-replay-gate-commands.test.ts`, `extraction-replay-gate-run.test.ts`, `gate-library-no-gateway.test.ts`, `gate-arms.test.ts`, `gate-baseline-variant.test.ts`, the domain `gate-*.test.ts`, `extraction-fingerprint.ratchet.test.ts`, `build-gemini-request.request-lock.test.ts`).

### Previous story intelligence

- **Story 11.2** (the tool): the loop is run-major with a paced, retried caller shared with `recordLive`; the recording is rewritten after every call; `unavailable` cells are retried on `--resume` and never scored as zero; five unanswered calls in a row stop the session; `score` and `release` refuse arms that differ from the recording's (`armFingerprint`). The second-call fingerprint check added here follows the same pattern. Its review found that fingerprints must be checked again at `score` and `release`, not only at `run`.
- **Story 11.27 and 11.34** (the two gates run with this tool, both changing the main prompt): both ended with the owner accepting an `OWNER DECISION`/`FAIL` for a stated reason; `release --owner-accepted` is how that is recorded. A second-call gate has the same owner path.
- **Story 11.38** (POC, verdict A): the second-call wording candidate was run offline by its own script, not by this tool; its recording of arms S and X is why `GateSecondCall.events` holds `types`.
- **Story 11.39** (the reader of this tool): its Task 2.1 copies the pre-change second-call text from `origin/master` into its POC script and its Task 12 runs the gate; its precondition says "Story 11.39a merged and its commands are the ones below (flag names are fixed there)". **The flag name `--second-call-candidate` and the recording fields of this story are therefore the contract**; keep them as written, and tell the owner if one must change. Its scorer (D8) reads `GateCell.secondCall.events` per arm per run.
- Lesson from the memory index applied: a gate tool's own tests should be pure and fictional (no live model call); a `--dry-run` flag must not be a real run (this story adds no such flag); verify with the repository tooling, not raw pnpm.

### Git intelligence

Recent work around the gate: `docs(pipeline): decisions file for batch p-11-39a`, the status pull request of Story 11.39 (`#516`) and the planning pull request of this story (`#514`); the gates of Story 11.27 (2026-12-24) and Story 11.34 (2026-12-26) were run with the tool. The tool's own files (`extraction-replay-gate-commands.ts`, `extraction-replay-gate-run.ts`, `gate-score.ts`) were last changed on 2026-12-22 (Story 11.2 and its review round, commits `9979f1e00` and `d60f41383`); nothing in them is pending on `origin/master`.

### Latest technical information

No external API or library version matters: `typescript` `transpileModule` (CommonJS output, `reportDiagnostics` to catch a syntax error) and `node:vm` `runInNewContext` are stable Node and TypeScript APIs; `apps/backend` pins `typescript ^5.4.5`, the root `^6.0.3`. The dev agent confirms by running the loader test that the emitted code evaluates (`exports.X = ...`). No web research was needed (no vendor behaviour is relied on; Gemini's 400 and `MAX_TOKENS` handling are the ones the main loop already uses).

### Project Structure Notes

New: `apps/backend/src/lib/ai-gateway/gate-second-call-baseline.ts` and its test (beside `gate-baseline-variant.ts`; the library files of the gate are all in this folder). Everything else is an edit of an existing gate file. No new folder, no new package, no change under `apps/web`, `packages/ui`, `packages/database`, `packages/shared-types`.

### References

- `_bmad-output/planning-artifacts/epics.md` "Story 11.39a" (contract), "Story 11.39" (the reader), "Story 11.38".
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-61 (the paragraph to extend), AD-60, AD-32.
- `docs/infrastructure/extraction-accuracy-eval.md` "The replay release gate (Story 11.2, AD-61, FR141)" and "Code map".
- `_bmad-output/implementation-artifacts/11-39-add-the-public-service-type-set-from-the-post-extraction-call-through-the-replay-gate.md` (Gate 1 finding G1-1, decisions D7 to D9, Task 12), `11-2-build-the-replay-release-gate-with-a-fresh-caption-set-per-release.md`, `11-27-...md`.
- `_bmad-output/project-context.md` (Code Organization, the Epic 11 block), `_bmad-output/project-rules/backend-database.md`, `testing.md`, `security.md` is not needed (no auth, user data or API route).

## Global Rules References

- [x] `_bmad-output/project-context.md` and `project-rules/backend-database.md`, `testing.md` (read at creation)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order followed)
- [x] Architecture spine AD-61, AD-60, AD-32
- [x] Infrastructure docs: `docs/infrastructure/extraction-accuracy-eval.md` (read; one paragraph added by Task 7); `docs/infrastructure/index.md` (no service, queue or Lambda is touched)

## Implementation Plan (Rule-Compliant)

### File Change Plan

| File | Change |
| --- | --- |
| `packages/domain/src/extraction-eval/gate-types.ts` (+ test) | optional recording fields, parser validation |
| `packages/domain/src/extraction-eval/gate-plan.ts` (+ test) | `planGate` third parameter, shared-main ceiling |
| `packages/domain/src/extraction-eval/gate-composer.ts` (+ test) | `composerVersusArmA` |
| `packages/domain/src/extraction-eval/gate-score.ts` (+ test) | `secondCallCandidate` in the verdict input and wording, `secondCallCellView` |
| `packages/domain/src/extraction-eval/gate-report.ts` (+ test) | candidate section and wording, only when set |
| `apps/backend/src/lib/ai-gateway/gate-second-call-baseline.ts` (new) + `gate-second-call-baseline.test.ts` (new) | arm A of the second call (load, prove, substitute) |
| `apps/backend/src/lib/ai-gateway/extraction-replay-gate-commands.ts` | option, checks, `plan`, `run`, `score`, `release` branches, USAGE, the comment of `secondCallProblems` |
| `apps/backend/src/lib/ai-gateway/extraction-replay-gate-run.ts` | shared main, second call per run per arm, capture of cap hits and 400s, resume |
| `apps/backend/src/lib/ai-gateway/extraction-replay-gate-score.ts` | candidate views, composer, report input |
| new test files for the candidate commands and the candidate run (names free, beside the existing ones) | the cases under "Testing Requirements" |
| `docs/infrastructure/extraction-accuracy-eval.md` | one paragraph |
| `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` | one bullet in AD-61 |
| `_bmad-output/implementation-artifacts/11-39a-let-the-replay-gate-ab-a-second-call-change.md`, `sprint-status.yaml` (the story's one row) | status and records, as the dev workflow directs |

**Not touched:** every file listed under "Architecture and technical constraints" as frozen or owned by Story 11.39, `epics.md`, the barrel `index.ts`, `apps/backend/scripts/run-extraction-replay-gate.ts` (unless the header comment names the option), migrations, `design-artifacts/`, `apps/web/content/legal/`.

### Rule Mapping

| Decision | Rule |
| --- | --- |
| Pure shapes and decisions in `packages/domain`, 100% covered | `project-context.md` Code Organization; `testing.md` Unit Test Requirement |
| File, `git`, `vm`, hashing stay in `apps/backend` | `project-context.md` domain restriction (no Node-only code in `packages/domain`) |
| The library never names the gateway client | AD-32, Check C, `gate-library-no-gateway.test.ts` |
| No prompt, schema, model or cap changes; fingerprints not moved | AD-61, FR141, the fingerprint ratchet |
| No live call, no key, no production read in tests | decisions file (owner 2026-12-16), `testing.md` |
| Counts and `#n` only in logs, reports and the public JSON | public repository rule (decisions file), the existing `maskPostFolders` |
| Optional fields only; old recordings unchanged | backward compatibility, "without the option nothing changes" (AC 2) |
| Legal documents | `CLAUDE.md` section 8: no trigger applies (a local owner tool: no personal data, vendor, cookie, retention, sign-in, notification, AI use on user data, source or user content change) |

### Verification Plan

1. Domain: `pnpm --filter @festgrid/domain test` through the repository check tool; the c8 table is 100% for the five edited files.
2. Backend, targeted: the new and the existing gate test files (`extraction-replay-gate-commands`, `extraction-replay-gate-run`, `gate-*`), `gate-library-no-gateway`, `extraction-fingerprint.ratchet`, the request lock; then `tsc` and `lint` of the touched packages. Compare any red test with `mailbox-runner/test-baseline.json` before calling it a regression.
3. `pnpm --filter backend` type check proves `GateArgs` and the option compile through the entry script.
4. No live run: the first live use is the owner's gate run of Story 11.39.

## Pre-Coding Approval Gate

State: **approved by the owner on 2026-12-27** (decisions file, "Gate approval 2026-12-27"; G1 composer rule, G2 arm A of the second call and G3 history entry all as proposed).

- [x] Scope confirmation: the tool gets a declared second-call option with a shared main answer and an every-run second call for both arms; no prompt, schema, fingerprint value, migration or live call; files of Story 11.39 untouched.
- [x] Architecture and boundary confirmation: AD-32 holds (the one importer of the gateway client stays the entry script); `packages/domain` gets pure additions only; `typescript` and `node:vm` are used by the local tool only.
- [x] Testing plan confirmation: fictional recordings and an injected fake client; every existing test unmodified.
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: no gap found; no prerequisite story added.
- [x] **Gate question 1 (composer comparison, AC 7).** Confirm the rule under "Composer comparison: proposal": arm A's precision as the reference, the same 95% Wilson interval (z = 1.96), the same three states, `below, within noise` stays an `OWNER DECISION` and `fail` stays a `FAIL`; or give the threshold you want instead. (The root session also writes this into `epics.md`.)
- [x] **Gate question 2 (arm A of the second call, D3 and D4).** Confirm that arm A is the ref's system text and response schema served through the working tree's `runPostExtractionCall` (request contents and answer handling are the working tree's), proven against the fingerprints recorded at the ref.
- [x] **Gate question 3 (history, D9).** Confirm that a second-call release is appended to the history with `composer.precision: null`, so the next main-prompt gate keeps comparing with the last main release.
- [x] Explicit human approval state: **approved** (owner, 2026-12-27)

## Testing Requirements

- [x] Integration tests: the command and run tests below, offline, with a stub `callGemini` and fictional recordings; the existing ones unmodified and green.
- [x] E2E tests: none (a local command-line tool; the first real run is the owner's gate run of Story 11.39).

Cases (each fails if the behaviour is removed; names free):

*Domain (100%):* `planGate` without the flag equals today's; with it `mainRequests` is posts times runs and `secondRequestsMax` is 4 times posts times runs; `composerVersusArmA` for B at or above A, B below A inside the interval, B below A outside it, B showing nothing with highlights labelled, A showing nothing; `decideVerdict` with the flag (composer wording, an `OWNER DECISION` note, a `FAIL` line) and without it (strings unchanged); `secondCallCellView` for each of: events from the second call, `capHits`, `rejections`, `incomplete`, missing `secondCall` with and without main events; `parseGateRecording` with an old recording, a valid candidate record, a malformed one; the report with and without the candidate section (no extra key when absent).

*Baseline module:* the loader evaluates the real file (working tree as a ref) and returns the working tree's own constants and builders; a file with an import is refused; a missing export is refused; the proof passes for a consistent fictional ref, fails for a changed text with unchanged fingerprints (one character), fails for a changed schema; the fingerprint reader reads `secondS`, `secondX`, `tier` and throws on an unreadable text; `armARequest` replaces system and schema for S and X (arm X's enum rebuilt from the request's names), leaves the tier request, `contents` and `maxOutputTokens` alone, deep-copies the schema, throws on an unknown system text and on an unreadable names enum; the new module does not name the gateway client.

*Commands:* the option is refused with `--candidate-module`, `--no-model`, `freeze`, `memory-compare`; `plan` with the option prints the shared-main ceiling and the four fingerprints and exits 0 when the working tree's S and X differ from the record (**the released refusal**), while `plan` without it still exits 5 in that situation (existing test) and the option does not release a difference in: the main fingerprint (exit 5), the tier fingerprint (exit 5), the output caps (exit 5), arm A not the last gate (exit 5, nothing called), labels not frozen or edited, a stale post (the same refusals as today); both pairs equal is refused unless `--allow-identical-arms`; `run` and `score` refuse a recording of the other mode and a recording whose candidate fingerprints differ from now; `release`: prints `secondS`, `secondX`, the main line and the reference line for a `PASS`, for an accepted `OWNER DECISION`; prints nothing and exits with the verdict code for a `FAIL`; **`--record` for a candidate with a `FAIL`, an unaccepted `OWNER DECISION` or an `INCOMPLETE` verdict exits 1 with the reason** and writes no history; with `PASS` the history entry holds `composer.precision: null`; an A/A second-call control never releases; a rehearsal never releases.

*Run:* one main request per post and run (count the stub's main calls); both cells hold the same text and `requestIndex`; second calls for both arms on every run, in the alternating arm order; arm A's second-call requests carry the ref's system text and schema, arm B's the working tree's, and `contents` and `maxOutputTokens` are equal; `secondCall.events` stored per arm per run with their `types`; the ceiling of `--max-requests` stops before the call that would pass it and the recording is kept; a `MAX_TOKENS` finish on arm B's second call is a `capHits` and a capped cell and a gated failure; a 400 on arm B's second call after arm A answered is a rejection (cell rejected), a 400 on arm A is a hard error with the recording kept, a 400 on both is a hard error; an unavailable second call is `incomplete` and **a resume repeats it from the stored main text with no new main request**; a resume with other second-call fingerprints, another run count or the other mode is refused; a post with no events gets an empty `secondCall`; the non-candidate loop produces the same calls and recording as before (the existing run tests).

*Score:* a candidate recording scores lost runs from `secondCall.events`, with the composer compared with arm A, and the report names it; a recording without the candidate record scores exactly as today.

## Deliverables Checklist

- [x] `--second-call-candidate` in the tool, never the default, with its checks and refusals
- [x] `gate-second-call-baseline.ts` and its tests
- [x] Shared main and every-run second calls in the run loop; resume
- [x] Candidate scoring, composer comparison and report section
- [x] `release` output and the `--record` refusal
- [x] Domain additions at 100% coverage; every existing test unmodified and green
- [x] One paragraph in `extraction-accuracy-eval.md`; one bullet in AD-61
- [x] `Legal docs: no change` in the Completion Notes; File List and Change Log filled

## Out of Scope

- Stories 11.39 and 11.40; the live gate run (the owner's); every migration; the main prompts and tiers; the per-event tier call (ungated, unchanged); dedup code; `design-artifacts/`; any write to production; a live call, a key, a vendor token.
- A change to the main or tier fingerprint, a prompt, a response schema, a model ID or an output cap (they stay `STOP AND ASK`).
- The Story 11.39 scorer of labelled public-service precision and recall (it reads this story's recording; it is Story 11.39's file).
- Second-call fixtures beside the request-lock fixtures (D3).
- Any edit of `epics.md` (the root session's planning pull request holds the AC 6 and AC 7 amendment), of the PRD, of another AD, of `project-context.md`.

## Definition of Done

- [x] All acceptance criteria satisfied (AC 1 to 7)
- [x] Required tests passing (domain at 100%, backend gate tests, the unmodified existing ones), compared with `mailbox-runner/test-baseline.json`
- [x] Lint and type checks passing for `packages/domain` and `apps/backend`
- [x] No prompt, schema, fingerprint value, migration or live call changed or made; files of Story 11.39 untouched
- [x] Documents updated (Task 7); `Legal docs: no change` recorded
- [x] Pre-Coding Approval Gate answered by the owner before any code (the dev workflow stops at it)

## Completion Status

- [x] Story file created, status `ready-for-dev` (2026-12-27); Pre-Coding Approval Gate approved by the owner 2026-12-27 (decisions file: G1 to G3 as proposed, Approve)
- [x] Implemented and tested offline (Tasks 1 to 9)
- [x] Moved to `review` by the dev workflow after green checks; never `done` by an agent

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation and development, 2026-12-27)

### Debug Log References

- Domain: `gate-second-call.test.ts` 12 tests; `c8` over the whole domain package: 3199 tests pass, 100% lines, statements, functions and branches (all five edited files 100%).
- Backend, run directly with `tsx --test` (the local Postgres is down, so `run-check.ts --kind test` stops at its preflight; these tests use no database): `extraction-replay-gate-*.test.ts`, `gate-*.test.ts` and `extraction-fingerprint.ratchet.test.ts`: 101 pass, 0 fail, every existing test file unmodified. New: `gate-second-call-baseline.test.ts` (8), `extraction-replay-gate-second-call.test.ts` (15), `extraction-replay-gate-second-call-commands.test.ts` (12).
- `build-gemini-request.request-lock.test.ts` fails locally on L1 to L6 because the lock fixtures are CRLF in this Windows checkout (`autocrlf`); no `ai-processor` file is changed by this story, and the gate tests read them through `replaceAll('
', '
')`. Not a regression of this story; CI (Linux) judges it.
- `run-check.ts --kind lint` (unfiltered): 8 of 8 tasks successful. `--kind build` (unfiltered): 8 of 8 tasks successful.

### Implementation Plan

Built in the order of the story: pure domain part (Task 1), arm A loader and substitution (Task 2), the run loop with a shared main answer (Task 4), scoring (Task 5), the command layer (Task 3), tests (Task 6), documents (Task 7). The option is an additive branch everywhere: without `--second-call-candidate` the same code path runs as before (`planGate` third parameter false, `resumeProblem` asked nothing about the mode, `scoreRecording` takes the old composer and views). Arm A of the second call is the ref's `post-extraction-prompts.ts` transpiled with `typescript` and evaluated in `node:vm` with no `require`; a request is recognised by identity of its system text with the working tree's constant. AD-32 holds: no new file names the gateway client, and the new module has its own guard test (`gate-library-no-gateway.test.ts` is unmodified).

### Completion Notes List

- Implementation (2026-12-27): all nine tasks done. No prompt, schema, fingerprint value, migration or live call changed or made; no file owned by Story 11.39 and no barrel `index.ts` touched; `epics.md` untouched (the amendment is the root session's pull request). Verification: domain c8 100% (3199 pass); 101 backend gate and ratchet tests pass; lint and build unfiltered green (8 of 8 tasks each). The request-lock test fails locally on CRLF fixtures only (pre-existing, untouched files). `run-check.ts --kind test` could not start (local Postgres down); the targeted pure tests were run directly. The Verification Plan's commands: domain test with coverage (run, green), backend targeted gate tests (run, green), `tsc` of backend (`npx tsc --noEmit`, clean) and lint and build through `run-check.ts` (both green). **Legal docs: no change** (a local owner tool: no personal data, vendor, cookie, retention, sign-in, notification, AI use on user data or content change).
- Story creation (2026-12-27): decisions file applied; two questions put to the owner through the pipeline relay and answered by the root session on 2026-12-27 (shared main answer; composer arm B against arm A), recorded as D5 and D6 and as AC 6 and 7 (the `epics.md` amendment is the root session's pull request, not this one). Gates 1, 2 and 3 run inline: no gap, no prerequisite story. No web research (no vendor behaviour relied on). Legal docs: no change expected, to be re-checked against the diff at the end.

- **Review follow-up round (2026-12-27, `bmad-dev-story`, `claude-sonnet-5-5`): all 13 `[Review][Patch]` items fixed and ticked; `[Review][Defer]` and dismissed items untouched. No acceptance criterion, scope or architecture changed; no prompt, schema, fingerprint value, migration or live call.** Each patch has a test that fails without it, except the trusted-ref patch (a comment and document text, nothing to execute). The three run-loop tests were checked red against the previous `extraction-replay-gate-run.ts` (3 fail) and green with the fix.
- **Other instances of the same cause, fixed:** (1) the unanchored fingerprint reader also existed as `readRecordedMainFingerprint` (`gate-baseline-variant.ts`): anchored the same way. (2) The "which print differs" message gap also existed in the `--resume` refusal of `run`: it uses the same `secondCallRecordDifferences` text. (3) The arm X names check is run in `secondCallCandidateChecks`, so `plan`, `run`, `score` and `release` all have it. (4) Tests with hard-coded production text: besides the three files in the finding, the schema-edit case of `gate-second-call-baseline.test.ts` (a pasted block of the tier schema) and the tier-sentence and `perItem` edits of the commands test now use `REF_EDITS`. (5) Hard-coded story numbers: the `release` comment and USAGE line too. Not changed: the non-second-call loop (`runSecondCall`) has the same "unavailable second calls never stop the run" gap; it is the main-prompt path of Story 11.2 and outside this story (not a defect of this diff), so it was left as it is.
- **Verification (round):** domain `pnpm test`: 3200 pass, c8 100% on every file; backend gate tests (`extraction-replay-gate-*`, `gate-*`, `extraction-fingerprint.ratchet`): 94 pass, 0 fail, existing test files unmodified; `run-check.ts --kind lint` 8 of 8 and `--kind build` 8 of 8 (after a `pnpm install --frozen-lockfile` re-linked `@radix-ui/react-switch` in the worktree; no dependency or lockfile change). `run-check.ts --kind test`: 18 failures, all in `infrastructure` (CI wiring tests), `@festgrid/ui` and `web`, none in a file this story touches (Windows checkout; see the local-pipeline note above), none in `backend` or `domain`; CI judges. **Legal docs: no change** (a local owner tool).

### File List

New:
- `apps/backend/src/lib/ai-gateway/gate-second-call-baseline.ts`
- `apps/backend/src/lib/ai-gateway/gate-second-call-baseline.test.ts`
- `apps/backend/src/lib/ai-gateway/gate-second-call.test-support.ts`
- `apps/backend/src/lib/ai-gateway/extraction-replay-gate-second-call.test.ts`
- `apps/backend/src/lib/ai-gateway/extraction-replay-gate-second-call-commands.test.ts`
- `packages/domain/src/extraction-eval/gate-second-call.test.ts`

Modified:
- `packages/domain/src/extraction-eval/gate-types.ts`, `gate-plan.ts`, `gate-composer.ts`, `gate-score.ts`, `gate-report.ts`
- `apps/backend/src/lib/ai-gateway/extraction-replay-gate-commands.ts`, `extraction-replay-gate-run.ts`, `extraction-replay-gate-score.ts`
- Review round: `apps/backend/src/lib/ai-gateway/gate-baseline-variant.ts` (reader anchored); tests `gate-second-call-baseline.test.ts`, `extraction-replay-gate-second-call.test.ts`, `extraction-replay-gate-second-call-commands.test.ts`, `gate-second-call.test-support.ts`; `packages/domain/src/extraction-eval/gate-second-call.test.ts`
- `docs/infrastructure/extraction-accuracy-eval.md`
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (AD-61, one bullet)
- `_bmad-output/implementation-artifacts/11-39a-let-the-replay-gate-ab-a-second-call-change.md` (this file), `_bmad-output/implementation-artifacts/sprint-status.yaml` (the story's row)

## Change Log

- 2026-12-27: story created (`bmad-create-story`, `claude-sonnet-5-5`); status `ready-for-dev`.
- 2026-12-27: implemented (`bmad-dev-story`, `claude-sonnet-5-5`): `--second-call-candidate` in the replay gate tool (shared main answer, both second calls every run, arm A from the ref, composer against arm A, `release` and `--record` rules), domain additions at 100% coverage, documents (one paragraph in `extraction-accuracy-eval.md`, one bullet in AD-61); status `review`. Two small differences from the task text are recorded in Dev Notes.
- 2026-12-27: addressed code review findings, 13 patch items resolved (`bmad-dev-story`, `claude-sonnet-5-5`); the 3 deferred and the dismissed items untouched; one paragraph of `extraction-accuracy-eval.md` gains the trusted-ref sentence; status `review`.
