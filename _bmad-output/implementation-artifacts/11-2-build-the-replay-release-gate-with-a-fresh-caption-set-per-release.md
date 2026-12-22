---
baseline_commit: b29f308ba8e4281d6244a108fc0f30a9e2cd4619
---

# Story 11.2: Build the replay release gate with a fresh caption set per release

## Story Details

- Epic: 11
- Story ID: 11.2
- Status: review
- Process tier: Full
- Where: local (the live replay needs the owner's Gemini key; nothing in this story is run live until the owner says so)
- Slice: L2 (this story only; Story 12.2 moved to slice L2b on 2026-12-22 and is not touched here). Branch `claude/p-11-2`. The owner merges; no agent merges (a merge to master deploys production).

<!-- Backlog row: CC-261124-vjh (proposal, `promoted`; this story's key is appended to its `stories:`). Owner decisions of this batch: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-2.md` (read only). Design answers of 2026-12-22 are recorded under "Design Decisions". -->

## Story

As a developer,
I want a replay gate that runs a candidate extraction prompt or schema against the production one, interleaved, on real posts with images, and counts events, schedules, output-cap hits and composer precision,
so that no prompt or schema change ships when it loses events or schedules or lowers composer precision, and so that Story 11.27 (the taxonomy change) and every later prompt story get the new fingerprint, the gate reference string and the gate report in one run.

## Acceptance Criteria

*The gate's rule is AD-61 and the A4 pass criteria (owner, 2026-11-26). Every number a person must trust comes from a tool that has been tested offline with fictional data first.*

### The two arms

1. **Arm A, the production prompt as released, comes from the request-lock fixtures at a git ref, not from the working tree** (owner answer 2026-12-22). On the Story 11.27 branch the working-tree "production" variant already carries the new taxonomy (it is built from shared enums), so it cannot be the old arm. A new module `apps/backend/src/lib/ai-gateway/gate-baseline-variant.ts` builds an `ExtractionVariant` from `__fixtures__/extraction-request-lock/instruction-default.txt`, `instruction-L2.txt`, `response-schema.json` and `request-L1.json` (for `maxOutputTokens`), read with `git show <ref>:<path>` through `execFile` with an argument array (no shell). The ref is `--baseline-ref`, default `origin/master`. `buildSystemInstruction(context)` renders the fixture text for the post's publish date and event cap by replacing the two interpolated values only. Tests: rendering with each fixture's own context reproduces `instruction-default.txt` and `instruction-L2.txt` byte for byte; a fixture that holds a date or cap occurrence the renderer does not know about makes the builder throw (never a silent partial replacement); an unreadable ref names the ref and the file and nothing else.
2. **Arm A is proven to be the last passed gate's prompt before any call.** The system text rendered for publish date `2026-12-10` and 10 events, and the compact `JSON.stringify` of `response-schema.json`, are hashed with the ratchet's own `fingerprintOf` (`extraction-fingerprint-check.ts`, not a second hash) and compared with `EXTRACTION_FINGERPRINTS.main` read from `extraction-fingerprints.ts` at the same ref. A difference aborts the run before any call with both values printed. Arm A's validation schema is the working-tree `extractedEventSchema`; the report states that this schema is a superset of the old one when a candidate only adds enum values. Both arms use the one model string (`env.geminiModel`), which the recording and the report carry.
3. **Arm B, the candidate.** Default: the working-tree `PRODUCTION_EXTRACTION_VARIANT` (this is what Story 11.27 gates: its branch edits the production variant's inputs). Alternative: `--candidate-module <file>` exporting `variant: ExtractionVariant` (the case where a story builds a candidate beside the production file, Story 11.1 D1). The two arms must differ in `hashPrompt`; identical hashes refuse the run ("nothing to compare") unless `--allow-identical-arms` is given, which makes it an A/A control run for noise and is stated in the report.
4. **Pre-flight, no key needed, before any call.** For both arms `checkExtractionVariant` runs and a problem refuses the run; `measureExtractionVariantSize` is logged for arm B against arm A with the Story 11.1 line (`size not proven by a live call`; a larger schema is flagged, never refused, and a Gemini 400 in the live run counts as a gate failure, AC 12). **Enum and type parity** is added to `checkExtractionVariant` (the deferred half of `FIND-261130-24y`): an `enum` value or `type` declared at a path of the model-facing schema must be allowed at the same path of the validation schema (one direction, as the existing name parity); production passes, with negative controls (an enum value missing from the validator, a changed type). If production itself fails this check, the story stops and reports it (it must not edit a prompt or schema). The tool deep-copies each arm's response schema before every request, so a candidate cannot change the shared per-event schema object in place (the other half of that finding; the source file is not touched).
5. **Both arms see the same images, fetched and blurred once per post.** The post's request is built once through the production builder with exactly the options `recordLive` uses (every labelled slide, face blur on unless `BLUR_FACES_BEFORE_AI=false`, fail closed). Arm B's request is the same request with the three fields a variant decides (`systemInstruction`, `responseSchema`, `maxOutputTokens`) taken from `buildExtractionRequestParts`; the publish date and event cap in its context come from the builder's own derivation, never a second formula (if the builder does not expose them, build arm B through the builder too and prove the two `contents` are deep-equal; do not edit the builder's prompt code). A post whose images were not all sent makes no call for either arm and its cells are reported incomplete. A test compares the two arms' `contents`, `responseMimeType` and image parts field by field.

### The replay

6. **Interleaved, run-major, at least six runs.** The plan is: for run 1 to N, for each post, both arms, with the arm order rotated by `(run + post index)` so each arm goes first equally often. `--runs` defaults to 6 and a lower value is refused, except under `--rehearsal` (AC 18). Run-major order means that stopping at any point leaves balanced runs. A pure planner in `packages/domain` returns the plan and the request ceiling.
7. **The request budget is explicit.** Before any call the tool prints the ceiling (main calls, plus second calls, AC 9) and the number of requests already recorded; a live run needs `--max-requests` (no default) and stops before the call that would pass it. The recording counts requests per Pacific day (Gemini's quota day) so the owner can add other use. A spent daily quota stops the run and keeps the recording; `unavailable` cells are retried on `--resume`, never scored as zero events. The per-call pacing, the 429/503 retry and the daily-quota classification are the `recordLive` ones, shared by extracting that loop into one exported function that `recordLive` and the gate both use (`recordLive` behaviour and its tests unchanged).
8. **Outcomes.** A 429/503 retries as in `recordLive`. A `MAX_TOKENS` finish is an output-cap hit. An answer that does not parse or validate under its own arm's schema counts as a run that produced no events. A 400 on arm B after arm A answered the same post is recorded as `rejected` (a gate failure, AD-61), the run goes on; a 400 or 403 on arm A, or any such error before a first call has been answered (a bad key), aborts like `recordLive`, the partial recording kept and named.
9. **Second calls, run 1 only.** For the first-look answer of each arm of each post (run 1; owner answer 2026-12-22), when it holds at least one valid event, the production post-extraction call `runPostExtractionCall` runs on a deep copy of that arm's events with the caption as `sourceText`, the injected paced gateway call and no subscriber ids: arm S for one event, arm X then the tier call for several (two or three requests per arm per post). Their outcomes and results (`eventTiers`, `coreEventName`, `activityType`, part outcomes) are recorded. The second call and the tier call are not A/B arms: they run the production prompts on each arm's own main answer. **The tool never edits those prompts**; it prints the fingerprints of arms S, X and the tier call from `observeExtractionCalls` and, when any differs from `extraction-fingerprints.ts`, the verdict is "stop and ask" (this tool does not gate a change to the second call).
10. **The recording** is `gate-recording.json`, rewritten after every call (the `recordLive` rule), and holds per run: post id, arm, run index, request index, Pacific day, raw text, finish reason, outcome (`answered`, `unavailable`, `rejected`, `capped`, `invalid`), the second-call results of run 1, the two prompt hashes, the model, the freeze id (AC 11) and the memory samples (AC 20). `--resume` continues the same file and refuses when the freeze id, the model or a prompt hash differs from the recording's.

### Labels first, and a set that was never read

11. **A gate set folder lives outside the repository.** `<postId>/label.json` is the existing `LabelledPost` (`loadLabelledPosts`, `parseLabelledPost`, opaque ids), plus a new `<postId>/gate.json` validated at load: per labelled event, `highlight` (`none`, or `{ kinds: HighlightKind[], mustContain?: string[] }`: the card line's acceptable kinds and short fragments it must contain), `tiers` (labelled tier labels, optional) and `ticketPriceInImage` (`none`, `single-product` or the digits of a ticket price visible only on an image), plus an optional private `postUrl` that only the private detailed report prints. A malformed file is named, never quoted. The tool refuses a set folder, history file, recording or output folder inside the git checkout.
12. **`freeze` makes "labels written first" checkable.** It writes `frozen.json` (a freeze id that is the hash of every `label.json` and `gate.json`, per-post hashes, post count, the time) and refuses when a recording exists. `run` refuses without it and when any file's hash differs; `score` refuses when the recording's first answer is older than `frozenAt`. An edit after a recording exists needs a new set folder. Hashing (`node:crypto`) is in `apps/backend`; the domain functions take the hashes as strings.
13. **Fresh means never used by an earlier release.** A history file outside the repo (`--history`) holds, per earlier release, counts only plus hashes of `postId` + normalised caption. `freeze` and `run` refuse any post already in it (the message gives the count, not the posts). `release --record` appends this set and its result to the history, only on the owner's explicit flag after an accepted gate; a rehearsal never appends. The first release has no history and sets the baseline (AC 16).

### The A4 pass criteria

14. **Losing events or schedules (gated).** The reference is the label. A run loses when it has fewer events than the labelled count, or a matched event (the eval's `matchEvents`) has fewer schedules than the label; a run with no valid answer counts as lost; `unavailable` is excluded and makes the cell incomplete. Per post: arm B's lost runs must not exceed arm A's (slack `--per-post-slack`, default 0, the A4 wording; the POC's R4 used 1; a non-zero value is printed in the verdict). Pooled over the set the same inequality holds. Events more than labelled are reported, not gated.
15. **Output-cap hits and rejections (gated).** Arm B must have zero `MAX_TOKENS` finishes and zero `rejected` outcomes. Arm A's are reported.
16. **First-look composer precision (gated against the previous release).** For run 1 of each arm, the facts of every labelled event are derived through the production path with no database: `transformGeminiResponseToEventInfo` → `buildEventInsertValues` (domain) → `buildHighlightFacts` → `composeHighlightEntries`, with the stage switch set by `--stage-writes on|off` (default the env value, recorded). A shared helper replaces the copy of the row-building in `previewDerivedFields` (behaviour and its tests unchanged); the gate never copies it. Per labelled event: the card line is correct when its kind is in the label's `kinds` and it contains every `mustContain` fragment (normalised, case-insensitive); a shown card on a `none` label is wrong. **Precision** = correct shown cards ÷ shown cards; **recall** = labelled highlights produced correctly ÷ labelled highlights; a 95% Wilson interval for each. The criterion: arm B's precision is not below the previous release's recorded precision. The verdict states `pass` (not below), `below, within noise` (the previous value lies inside arm B's interval: the owner decides, A4 "read with the sampling noise of a 60-caption set") or `fail` (the interval's upper bound is below the previous value, or arm B shows no card at all while highlights are labelled; owner, 2026-12-22). A card shown on a model event that matches no labelled event counts as a shown, wrong card (owner, 2026-12-22); the lost-run rule stays by event count and matched schedules, a swapped event is report-only. With no earlier release in the history the figure is recorded as the new baseline and the criterion reads "baseline set". Arm A's figures on the same set are reported for context. Pure functions with 100% tests.
17. **The verdict** is one of `PASS`, `FAIL`, `OWNER DECISION`, `INCOMPLETE` (a cell has fewer answered runs than planned, or a post was not sent in full), `REHEARSAL` or `STOP AND ASK` (second-call fingerprint differs, arm A not the last gate, labels not frozen, a stale post). Exit codes: 0 `PASS`, 2 `FAIL`, 3 `OWNER DECISION`, 4 `INCOMPLETE`, 5 `STOP AND ASK`, 1 the tool could not run; `REHEARSAL` exits 0 and says "this is not a gate". A pass needs every gated criterion, a frozen and fresh set and at least six runs.
18. **`--rehearsal`** allows fewer runs and a set with fewer posts, stamps every output "REHEARSAL, not a gate", and can never produce release output (AC 19) or append to the history.

### What every release reports (not gated)

19. **The report and the release output.** `score` (offline, from a recording and the frozen set) prints and writes: (a) a **public report** (Markdown and JSON) with counts only: post numbers `#1..#n` (never ids, captions, URLs, account or event names), per-post lost-run counts for both arms, cap hits, rejections, outcomes, precision and recall with intervals, request counts per day, model, both prompt hashes, the size line; (b) a **private detailed report** in the output folder with post ids and, when `gate.json` carries one, the post URL beside its index; (c) the reported items: **(1)** image ticket prices missed (labels with digits not found in any schedule price of the arm's first-look answer; the line says two or more trigger `IDEA-261124-ofm`, one is reported and watched, a price label on one product is not a ticket price); **(2)** events with a missing or extra tier on multi-event posts against the `tiers` labels; **(3)** for what the merged prompts still expose (owner 2026-12-22): how many first-look events carry `coreEventName` and `activityType`, per arm, with a note that the POC figures (88% pairs, 29 of 30 repeats) need repeated second calls and a series labelling this tool does not run; **(4)** the memory pair (AC 20); and the variance of performers and prize kinds across the runs of the main call. `release` then prints, only for a `PASS` (or an `OWNER DECISION` the owner accepted with `--owner-accepted "<reason>"`), the two things Story 11.27 pastes: the new main fingerprint as `{ system: '…', schema: '…' }` and as `system+schema`, built from arm B with the ratchet's conventions (publish date `2026-12-10`, 10 events, compact schema JSON, `maxOutputTokens`, model), and a ready `EXTRACTION_FINGERPRINT_GATE_REFERENCE` line naming this story's gate, the date, the run counts and the verdict. It edits no repository file.
20. **Peak memory is recordable, not run here** (owner 2026-12-22; 12.2's pair belongs to slice L2b). `--memory-label <text>` samples process RSS every 20 ms (the technique of `measure-ai-processor-runtime.cjs`) and the JS heap around each post's request build and each call, and stores per post peaks plus Node version and platform in the recording; a `--no-model` run builds every post's request (fetch, blur, whatever the builder does under the environment's switches) for `--repeats` and records the peaks with no key and no Gemini call. A pure `comparePeakMemory(without, with, maxRatio = 1.10)` (domain) and a `memory-compare` command report the ratio of the two recordings' peaks and whether it is within the limit. No QR code, switch or decoder is added here.

### Safety and boundaries

21. **No production change.** No change to `production-extraction-variant.ts`, `post-extraction-prompts.ts`, `extraction-fingerprints.ts`, the request-lock fixtures, the ratchet, the lock test, a prompt text, a schema, an enum or `maxOutputTokens`. `git diff` against the baseline commit lists none of them. The single-place ratchet still passes: no new non-test file contains the extraction instruction's opening sentence or a definition of the extraction response schema.
22. **AD-32 and the public repo.** The library modules never reference `callGeminiGenerateContent` (ratchet Check C scans `apps/backend/src`); only the script under `apps/backend/scripts/` imports the gateway client and injects it. No database, AWS or writer credential; `prepareEvalEnv` placeholders only. The public report, the logs and every test fixture hold fictional data only; a test plants a canary string in a fixture caption, name, post id and URL and asserts it appears in no public output and no log line.
23. **Offline proof with a synthetic set** (`apps/backend/scripts/fixtures/extraction-replay-gate-synthetic/`, made-up captions, placeholder images, labels, `gate.json`, a recording of both arms). A domain test and a backend test run `freeze`, `score` and `release` over it and pin hand-calculated numbers: lost runs per post and arm, a cap hit, a rejection, precision and recall with their intervals, a `PASS` case, a `FAIL` per criterion, an `OWNER DECISION` case and an `INCOMPLETE` case.
24. **Docs say what is built** (same change): `docs/infrastructure/extraction-accuracy-eval.md` gains a section "The replay release gate" (commands, the set folder layout without any real name, freeze, history, verdicts, exit codes, the owner-run steps below); AD-61 in `festgrid-architecture-spine.md` (status line: the gate tool is built by Story 11.2; the "tool built before the next prompt change" sentence); the FR141 marker in the PRD; the "Planned changes in flight" bullet of `project-context.md`; `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` need no change (no service, queue, Lambda, scraper, database, host or library).

## Tasks / Subtasks

- [x] **Task 1: Pure gate logic in `packages/domain/src/extraction-eval/` (AC: 6, 12, 14, 15, 16, 17, 19, 20, 23)**
  - [x] 1.1 `gate-plan.ts`: `planGate` (run-major, rotated arm order, ceiling counts), tests (rotation fairness, resume offsets).
  - [x] 1.2 `gate-labels.ts`: types and `parseGateLabel` (names the file, never quotes), tests with malformed input.
  - [x] 1.3 `gate-fresh.ts`: the history shape, `findUsedPosts(hashes, history)`, `appendRelease`, the freeze check on hashes and times; tests.
  - [x] 1.4 `gate-score.ts`: lost-run rule per post and pooled, cap hits, rejections, incomplete cells, verdict function with every state and exit code; tests per criterion with hand-calculated numbers.
  - [x] 1.5 `gate-composer.ts`: `scoreComposerLines` (kinds, fragments, `none`), precision, recall, `wilsonInterval`, the three criterion states; tests including the boundary where the previous value sits on the interval edge.
  - [x] 1.6 `gate-report.ts`: the public and private report builders (counts only in the public one), `comparePeakMemory`; tests incl. the canary.
  - [x] 1.7 Export through `extraction-eval/index.ts`; `public-api.test.ts` and the 100% coverage gate pass; coverage badge regenerated only if the domain suite changes it.
- [x] **Task 2: Arm A from the lock fixtures and the arm checks (AC: 1, 2, 3, 4, 21)**
  - [x] 2.1 `gate-baseline-variant.ts` with the renderer and its two byte-for-byte tests; the `git show` reader with an injected `readFile(ref, path)` for tests (no git in unit tests).
  - [x] 2.2 Fingerprint proof of arm A against the recorded main fingerprint at the ref.
  - [x] 2.3 Enum and type parity in `extraction-variant-checks.ts` with negative controls; run it on production: if it fails, stop and report.
  - [x] 2.4 `--candidate-module` loader, identical-arms refusal and `--allow-identical-arms`.
- [x] **Task 3: The replay run (AC: 5, 6, 7, 8, 9, 10, 20, 22)**
  - [x] 3.1 Extract the paced, retried call out of `recordLive` into one exported function; `recordLive` and its tests unchanged and green.
  - [x] 3.2 `extraction-replay-gate-run.ts`: one build per post, arm B parts, the plan, the loop, outcomes (AC 8), the second calls on run 1 (AC 9), the recording and `--resume`, `--max-requests`, Pacific-day counts, memory sampling and `--no-model`. All tests use a stub `callGemini`; none makes a call.
  - [x] 3.3 The shared helper for the preview's stored-row building (AC 16) and `gate-highlight.ts` (facts to entries, no database).
- [x] **Task 4: The script and the commands (AC: 11, 12, 13, 17, 18, 19, 20)**
  - [x] 4.1 `scripts/run-extraction-replay-gate.ts` with `freeze`, `plan`, `run`, `score`, `release`, `memory-compare`; argument errors say what to pass; refuses paths inside the checkout; the only file that imports the gateway client.
  - [x] 4.2 The synthetic set and its recording; the offline end-to-end test over it (AC 23).
- [x] **Task 5: Ratchets and docs (AC: 21, 22, 24)**
  - [x] 5.1 Confirm the single-place ratchet, Check C, the lock test and the fingerprint ratchet pass untouched; add a test that the library modules do not name the gateway call.
  - [x] 5.2 Docs of AC 24.
- [x] **Task 6: Verify (AC: all)**
  - [x] 6.1 Rebuild `packages/domain` and `packages/database` dist, then run the checks through `run-check.ts` / `run-act-with-checks.ts` (never raw `pnpm`): domain tests with coverage, backend tests for `ai-gateway`, `ai-processor` and the new files, backend lint with `lint:invariants`, `tsc` for both.
  - [x] 6.2 `git diff` of the baseline commit lists no file of AC 21 and no `.graphql`, migration, UI or infrastructure file.
  - [x] 6.3 Dev Agent Record: the offline numbers, the list of files, and the owner-run live steps still to do (below).

## Dev Notes

### Architecture and technical constraints

- **AD-61 / FR141:** a prompt or schema change needs the gate; this story builds the tool and changes no prompt. If a prompt or schema change seems needed, **stop and ask the owner** (decisions file). Never edit a text or schema to make a hash fit.
- **Owner decisions of this batch (decisions file, read only):** no production database, no AWS, no writer credential; the repo is public, so no real caption, post URL or account or event name in a committed file, a PR text or a log; the Gemini key is the owner's (`EXTRACTION_EVAL_GEMINI_API_KEY`, in their shell) and **nothing runs live until the owner says so**; real gate posts and the labelled set stay outside the repo; Item (3) of the report is reduced to what the merged prompts still expose; item (4) is built to be recordable and **not run**; the tool prints what Story 11.27 needs (AC 19); never set a story to `done`; merge `origin/master` (never rebase) before every push; use `run-check.ts` / `run-act-with-checks.ts`.
- **Where code goes.** Pure logic and its types go in `packages/domain/src/extraction-eval/` (the folder the scorer already lives in, so the eval workflow's path filter covers it and no new package subpath is needed): no `ajv`, `fs`, `crypto`, `child_process` or React there, 100% unit coverage. Hashing, `git show`, files, Gemini calls, the builder and the script are in `apps/backend`. Nothing here goes in `apps/web` or `packages/ui`. `ajv` stays in `apps/backend`.
- **No state management, no loader, no i18n, no analytics, no UI.** Server state, URL state and client state: none. Loader category: none (no UI). No new cloud or external service, so no `SETUP_WALKTHROUGH.md` step and no `docs/infrastructure` diagram change.
- **The gateway call is injected** (AD-32). `extraction-eval-run.ts` already receives `callGemini` from the script; the new run module does the same and imports only the type. Check C of `no-vendor-call-bypasses-wrapper.ratchet.test.ts` scans `apps/backend/src` only, so the script may import `callGeminiGenerateContent` as `run-extraction-accuracy-eval.ts` does.
- **Gemini limits (project rules).** Pace calls (default 5 s; the system key returns 429 when called quickly), treat 503 as a transient retry, read a 429 body for per-minute versus per-day, never print the key. The POC gate budgeted about 230 requests for one day on 440; the planned ceiling here is printed first.
- **Row-count ratchet.** The new tests touch no table. They must still run under `run-tests-with-row-count-ratchet.ts` without leaving rows.
- **Time in tests.** The tool reads the clock for `frozenAt`, Pacific-day counts and the release date: pass a fixed `now` into the code under test.
- **Test style.** Backend `node:test` with `node:assert`, run through `tsx`; domain `tsx --test` with `c8` at 100%. Import paths end in `.js`. Fictional fixtures only (placeholder names such as "Event A"; no real captions, names, URLs or phone numbers anywhere in a committed file).

### Architecture & UX Gate Findings

- **Gate 1 and Gate 3: taken from `epic-readiness/epic-11-readiness.md`** (`swept: true`, 2026-11-27; not re-run by subagents, this session had no instruction to spawn one). The sweep names no prerequisite story for 11.2. Its **G1-3** (where peak memory is measured) is answered by the owner (2026-11-28, Q1): a pair on the developer machine, not on the dev stack; the pair itself belongs to Story 12.2's slice L2b, so this story only makes the tool able to record it (AC 20). Its **AC-6** correction is carried: build on `extraction-eval-run.ts`, the domain `extraction-eval` scorer and `gemini-schema-complexity.ts`, not a second harness; and the gate replays the post-extraction call (AC 9), as production prompts on each arm's own answer, since the merged prompts are frozen.
- **Gate 2 (UI complexity and reusability): not applicable.** No component, hook, route or visible string; `DESIGN.md`, `EVENT-CARD-DESIGN.md` and `EXPERIENCE.md` were not loaded.
- **Lightweight guard (no subagent).** Nothing in this scope was missed by the sweep: no new external service, queue, Lambda, table, column, secret or infrastructure dependency. The new things are local files outside the repo (the set folder, `frozen.json`, the history, the recording, the reports) and a `git show` subprocess started with `execFile` and an argument array. No fresh Gate 1 or Gate 3. **New prerequisite stories: none. No `sprint-status.yaml` entry and no `epics.md` section added.**

### Design Decisions

Answers marked (owner, 2026-12-22) were put to the owner while this story was created; the rest are consequences or assumptions listed for the Pre-Coding Approval Gate.

- **D1 (owner): arm A is the lock fixtures at a git ref.** Story 11.27's change lives in shared enums and definitions that the production prompt is built from, so both arms of a two-checkout or working-tree design would share the new text. The fixtures hold the byte-exact released prompt and schema and are the only copy of it besides the production module, so no third copy (and no hit on the single-place ratchet) is created. Rejected: a candidate module carrying a hand-copied old text; two checkouts in two processes (no interleaving, so model drift between runs is uncontrolled, which the rule forbids).
- **D2 (owner): the composer label is acceptable kinds plus optional must-contain fragments.** It scores a card that picked the right kind with the wrong fact as wrong, so precision is not read higher than the POC's 0.86 hand reading would give; it needs no person to read output after the freeze. Rejected: kinds only; the owner reading lines afterwards (breaks "labels first, output unread" mechanically).
- **D3 (owner): second calls replay on run 1 only.** The main call carries events and schedules on all runs; the second and tier calls run once per arm per post, on the answer the composer is judged on. Ceiling: 2 × runs + up to 4 requests per post (for example 60 posts and 6 runs: 720 main + up to 240 second = 960). Not chosen: every run (3 to 4 times the main-call count), and no replay (composer precision and tier errors would stay manual).
- **D4: the run is run-major** so a stop at any point leaves balanced runs; unavailable cells are resumed, never scored as zero.
- **D5: the verdict has a human band.** `OWNER DECISION` exists because A4 says to read composer precision with the sampling noise of a 60-caption set in mind. The Wilson interval is the noise measure (assumption; the owner confirms at the gate).
- **D6: `--per-post-slack` defaults to 0** (the A4 wording, accepted 2026-11-26). The 2026-12-07 POC gate used "no more than one more than the production arm" (R4); the owner confirms which at the gate. The value in force is printed in the verdict.
- **D7: the release step prints, it never edits.** The developer of Story 11.27 pastes the fingerprint and the reference line, so a failed or partial gate can never write a "last passed gate" record.
- **D8: invalid or truncated answers count as lost runs for the arm that produced them,** symmetric for both arms; only 429/503 and spent quota are "unavailable". Without this, a candidate that breaks its output would look better the worse it got.
- **D9: precision is judged on the first-look answer (run 1 of each arm).** Later runs feed variance reporting only.
- **D10: the frozen set cannot be edited after a recording exists** (a new set folder instead); before a recording, `freeze` can simply be run again.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch; no changes required.** No database column, enum, GraphQL type or shared TypeScript model changes. **Required DB migration changes: none** (no drizzle-kit file, no data migration, no backfill). New types are backend- or domain-internal: the gate label (`GateLabel`), the history file, `frozen.json`, the recording and the report shapes. The recording extends the shape of `RecordedOutputs` rather than changing it (the eval's own format is untouched). `HighlightKind`, `EventTier` and the extraction payload types are read, not changed. **Backward compatibility and rollout:** a local tool; nothing deploys differently; no Lambda imports it (Task 5.1 adds a search that proves it). **Verification:** the typechecks and the synthetic-set tests of AC 23.

### Current code state, what changes, and what must be preserved

Files read for this story (`b29f308`):

- `apps/backend/src/lib/ai-gateway/extraction-eval-run.ts` (**UPDATE**): `recordLive` builds one request per post, serves the post's images from a local server, checks `imagesSent !== images.length`, and calls the gateway `runs` times with pacing and growing retries on 429/503; `parseLikePipeline(text, schema)` caches validators per schema; `hashPrompt` masks the publish date. **Change:** the paced, retried call moves into one exported function used by both `recordLive` and the gate. **Preserve:** the AD-32 rule (client passed in), blur parity with production, the save-after-every-run rule, the unavailable rules, the exact log lines of a default run, every existing test untouched.
- `apps/backend/src/lib/ai-processor/extraction-variant-checks.ts` (**UPDATE**): name parity and glossary order, and the size report. **Change:** enum and type parity (AC 4). **Preserve:** the existing checks and messages.
- `apps/backend/src/lib/ai-processor/extraction-variant.ts`, `production-extraction-variant.ts`, `build-gemini-request.ts` (**read, not edited**): the variant type, `buildExtractionRequestParts`, the production prompt, the builder's image, blur and cap logic. The production schema's per-event object is one shared module constant (the deferred finding): the tool deep-copies.
- `apps/backend/src/lib/ai-processor/extraction-fingerprint-check.ts`, `extraction-fingerprints.ts`, `extraction-fingerprint.ratchet.test.ts` (**read, not edited**): `fingerprintOf`, `observeExtractionCalls` (the four calls' texts, schemas and caps), the recorded values and the gate reference string. The ratchet hashes the main call for publish date `2026-12-10` and 10 events with a compact schema; the second, tier and X calls use `JSON.stringify(schema, null, 1)` and placeholder names. The release output reuses these helpers.
- `apps/backend/src/lib/ai-processor/post-extraction-call.ts` and `post-extraction-prompts.ts` (**read, not edited**): `runPostExtractionCall(events, { callGemini, subscriberUserIds, sourceText, postId })` mutates the events it is given (so the gate passes copies), never throws, caps each request at 20 s, and returns part outcomes.
- `apps/backend/src/lib/ai-processor/build-reextraction-preview.ts` and `lib/events/event-derived-fields-input.ts` (**UPDATE, small**): `previewDerivedFields` builds the stored-shaped rows and facts for the composer; `buildHighlightFacts` and `composeHighlightEntries` (domain) give kind and text. **Change:** the row-building moves into a shared exported helper (in `event-derived-fields-input.ts`, which imports only domain code, so the gate does not load the database module). **Preserve:** the preview's output and tests.
- `packages/domain/src/extraction-eval/` (**UPDATE: new files and the barrel**): `types.ts` (`LabelledPost`, `RecordedRun`), `match-events.ts`, `score-run.ts`, `classify-run.ts`, `aggregate.ts`, `report.ts`, `parse-labels.ts`. The gate reuses `matchEvents` and `parseLabelledPost`.
- `.github/workflows/extraction-accuracy-eval.yml` (**not edited**): its `paths` already cover `packages/domain/src/extraction-eval/**`. The gate is local-only and is not a CI job.
- Request-lock fixtures `__fixtures__/extraction-request-lock/` (**read, never edited here**): `instruction-default.txt` (publish date `2026-08-10`, 10 events), `instruction-L2.txt` (`2027-01-05`, 3 events), `response-schema.json`, `request-L1.json` (cap 8192).

### Project Structure Notes

- New in `packages/domain/src/extraction-eval/`: `gate-plan.ts`, `gate-labels.ts`, `gate-fresh.ts`, `gate-score.ts`, `gate-composer.ts`, `gate-report.ts` and their tests.
- New in `apps/backend/src/lib/ai-gateway/`: `gate-baseline-variant.ts`, `extraction-replay-gate-run.ts`, `gate-highlight.ts`, `gate-files.ts` (freeze, history, set loading, hashing) and their tests. New in `apps/backend/scripts/`: `run-extraction-replay-gate.ts`, `fixtures/extraction-replay-gate-synthetic/`.
- Import paths end in `.js`. Relative imports inside `packages/domain` follow the existing extensionless or `.js` style of that folder.

### The live run (owner steps, not part of this story's code, nothing run here)

Recorded so Story 11.27 starts from them: (1) the owner prepares a fresh set of real posts with images and writes `label.json` and `gate.json` for every post **before** any model output is read (including the composer labels); real posts and labels stay outside the repository; (2) `freeze`; (3) a `--rehearsal` run on a few posts to check the plumbing and the request count; (4) `run --runs 6` (or more) with `--max-requests` sized from the printed ceiling, over one or more Pacific days with `--resume`; (5) `score`; (6) `release`, the owner's verdict, then `release --record` into the history. Posts discussed with the owner are shown as an index plus the post URL (CLAUDE.md section 5): the private detailed report prints that pair from `gate.json`.

### Hand-offs

- **Story 11.27 (first consumer):** needs `release` output, the public gate report and the second-call fingerprints unchanged. Its candidate is the working-tree production variant and its arm A is `origin/master`'s fixtures. It must record the new main fingerprint and gate reference in the same pull request (`extraction-fingerprints.ts`, the ratchet literal, the header comment of `production-extraction-variant.ts`, the lock fixtures).
- **Story 12.2 (second consumer, slice L2b):** the memory pair uses `--memory-label` and `memory-compare`; the QR decoder and its switch are 12.2's work. This story must not touch 12.2.
- **Deferred finding `FIND-261130-24y`** (parity beyond names; the shared per-event schema object): this story does the enum and type parity and the tool-level deep copy; the shared object in the production file stays as it is (changing it is a production-file edit and the owner has not asked for one).

### Previous story intelligence

- **11.1 (done):** the seam, the request lock, the single-place ratchet and the eval-workflow `paths` check. Its hand-off: two requests for one post differ only in the variant's three fields, `buildExtractionRequestParts` lets the gate reuse one fetch and blur, `parseLikePipeline(text, variant.validationSchema)` scores each arm, and the replay of the post-extraction call is the gate's decision (decided here, AC 9). Its review deferred the two findings above.
- **11.4 (done):** the gate was done by hand (POC scripts `ab-rc.ts`, `rc-formal-gate-analyze.mjs`, `rc-gate-plan.md`) and the result is frozen in the fingerprint ratchet; the gate here replaces that hand work. Its lessons: a hand-written replay hid cross-day model drift (run-major order and the recorded Pacific day make it visible), a post-count reference taken from the production arm hid a consistently short arm (the reference here is the label), the POC `--dry-run` flag once ran real calls (this tool's `plan` and `--no-model` have no key path, and the live run needs `--max-requests`), and a single-pass review missed serious defects in code that writes data (here the code writes only local files, but the three review layers still apply).
- **Recurring in this epic:** adding a field or rule to the one-call extraction once collapsed a multi-event flyer in 17 to 50% of runs while unit tests stayed green; the gate set must include multi-event posts.

### Git intelligence

- Branch `claude/p-11-2` at `b29f308b` (the decisions file) on `617cf42b` (master: slice L2 split, PR #379/#380). Recent work in the touched area: Story 11.4 (fingerprints and ratchet, `extraction-fingerprint-check.ts`), Story 11.1 (variant seam, `extraction-variant-checks.ts`), the eval harness and its blur parity (`0d4bece`), and Story 11.13 (`buildHighlightFacts`, `refreshEventDerivedFields`). Pattern to copy: small steps with the lock test, the fingerprint ratchet and the single-place ratchet green at every commit.

### Latest tech information

No library is added or upgraded (Ajv, `node:test`, `tsx`, `c8` untouched). The only external fact is Gemini's behaviour on schema size and quotas, known from this repository's own records (project rules: RPM versus RPD, the bare 400 for a too complex schema); nothing in this story can verify them offline, so the size line says "not proven by a live call".

### As built (dev, 2026-12-22): where the code settles what the ACs left open

Nothing below changes the meaning of an AC; each line is a choice inside one.

- **AC 1, 4 (arm A and its check).** The released text carries its glossary baked in, so `checkExtractionVariant` cannot read the glossary-before-date order from it. `buildBaselineVariant` therefore returns the `variant` the requests use (released glossary, whatever the working tree says) and a `checkView` that splices the context glossary into the located glossary block; the check runs on the view. Both fixture texts must agree once the two values are put back, or the builder throws.
- **AC 5 (one build per post).** The builder does not expose the publish date, the cap or the glossary, so the post is built once with arm A wrapped in a spy that captures the context the builder itself derives; arm B's three fields come from `buildExtractionRequestParts` with that captured context (never a second formula). The two `contents` are the same object; a test compares contents, mime type and image parts field by field. The requests of all posts are kept in memory for the run (placeholder-size sets; a 60-post set with several slides each is some hundreds of MB).
- **AC 7 (shared call).** `createPacedCaller` in `extraction-eval-run.ts` is the one paced, retried call; `recordLive` uses it with the same log lines. The two `recordLive` tests that compare with the golden fixtures fail on this Windows checkout (CRLF in the fixtures) with and without this change; they pass with LF fixtures and in CI.
- **AC 8 (400 on arm B).** When arm B goes first and answers 400 before arm A has answered the post, the decision is deferred to arm A's call in the same step; if arm A answers, arm B is `rejected`, otherwise the run aborts.
- **AC 9 (second call).** Per arm, at most 2 requests (arm X then the tier call), so the printed ceiling adds 4 per post. The run passes a 10-minute timeout to `runPostExtractionCall` (its 20 s default would cut a retry that the injected paced call is still making) and passes no post id, so its log line names none.
- **AC 11 (outside the checkout).** The tool refuses a set, history, recording or output path inside this repository's tree or inside any checkout or worktree of the same repository (`git rev-parse --git-common-dir`). Note for the owner: the gitignored `private/` folders are inside the checkout, so a real set must live elsewhere.
- **AC 13 (history).** A release entry also stores its `freezeId`, so scoring the same set again after `release --record` is not read as "a post an earlier release used". `freeze` and `run` skip releases with the set's own freeze id.
- **AC 14 (pooled).** The pooled inequality is B <= A with no slack; `--per-post-slack` applies per post only.
- **AC 16 (stage switch).** `--stage-writes on|off` is read at `run` (default the env value) and recorded; `score` uses the recorded value.
- **AC 17 (STOP AND ASK).** Arm A not matching the last gate stops `plan` and `run` before any call (exit 5). At `score`, an unfrozen set, a set changed after the freeze or a stale post gives the `STOP AND ASK` verdict; a recording older than `frozenAt`, or made against another freeze id, is refused (exit 1).
- **AC 19, 2 (report).** The public report says arm A is validated with the working-tree schema, a superset of the released one when a candidate only adds enum values. `score` also takes `--memory-without` and `--memory-with` (two recordings) to put item (4) into the report.
- **Enum and type parity (AC 4).** Production passes it; no prompt or schema was edited. The size line says "vs arm A" in the gate (the Story 11.1 formatter says "vs production").
- **Windows note.** Tests that read the lock fixtures normalise CRLF to LF (`git show` returns LF). The backend suite needs the local Postgres; with the service stopped and no admin rights, a throwaway cluster on port 5432 (trust auth, scratchpad data folder) was migrated and seeded for the check run.

### References

- `_bmad-output/planning-artifacts/epics.md`: Story 11.2 (line ~6504), Story 11.27, Story 12.2.
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`: AD-61 (line ~4127), AD-44 Rule 4 (glossary order), AD-32, AD-30 Rule 5.
- `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md`: G1-3, "AC-6, 11.1 and 11.2", owner answers Q1.
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-21-activity-type-and-parenting-nature-categories.md`: sections 4 (Story 11.27 ACs 12 to 14) and 5.
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-11-24-registration-extraction.md`: A4 (release gate pass criteria), the 0.86 composer figure.
- `_bmad-output/implementation-artifacts/11-1-add-a-prompt-seam-to-the-extraction-request-builder.md`, `11-4-port-the-frozen-extraction-prompts-to-production-with-the-fingerprint-ratchet.md`.
- `docs/infrastructure/extraction-accuracy-eval.md`; `_bmad-output/poc/registration-extraction/rc-gate-plan.md` and `rc-formal-gate-analyze.mjs` (the hand gate, for the rules only; the POC folder holds real data and is not copied from).
- `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-2.md` (the owner's decisions, read only).

## Global Rules References

- [x] `_bmad-output/project-context.md` (core; the "Planned changes in flight: Epic 11 and Epic 12" block applied) and the area files `project-rules/backend-database.md`, `security.md`, `testing.md`
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] Architecture spine (`festgrid-architecture-spine.md`: AD-61, AD-44 Rule 4, AD-32, AD-30)
- [x] Infrastructure docs: `docs/infrastructure/index.md` and `extraction-accuracy-eval.md` read; `architecture-diagram.md` and `high-level-overview.md` need no update (no service, queue, Lambda, scraper, database, host or major library change)
- [x] PRD (FR141 marker only; the criteria are A4 in the change proposal)

## Implementation Plan (Rule-Compliant)

- **File Change Plan**
  - New (domain): `packages/domain/src/extraction-eval/gate-plan.ts`, `gate-labels.ts`, `gate-fresh.ts`, `gate-score.ts`, `gate-composer.ts`, `gate-report.ts` and their `*.test.ts`; barrel `index.ts` (changed).
  - New (backend): `apps/backend/src/lib/ai-gateway/gate-baseline-variant.ts`, `extraction-replay-gate-run.ts`, `gate-highlight.ts`, `gate-files.ts` and tests; `apps/backend/scripts/run-extraction-replay-gate.ts`; `apps/backend/scripts/fixtures/extraction-replay-gate-synthetic/`.
  - Changed (backend): `lib/ai-gateway/extraction-eval-run.ts` (shared paced call, tests unchanged), `lib/ai-processor/extraction-variant-checks.ts` (+ its test), `lib/events/event-derived-fields-input.ts` and `lib/ai-processor/build-reextraction-preview.ts` (shared row helper).
  - Docs: `docs/infrastructure/extraction-accuracy-eval.md`, `festgrid-architecture-spine.md` (AD-61), `prd.md` (FR141 marker), `_bmad-output/project-context.md` (one bullet).
  - Tracking: `sprint-status.yaml` (this key to `ready-for-dev` by the tool), `backlog.yaml` (append this key to `CC-261124-vjh` `stories:`).
  - **Not touched:** `production-extraction-variant.ts`, `post-extraction-prompts.ts`, `post-extraction-call.ts`, `extraction-fingerprints.ts`, `extraction-fingerprint-check.ts`, the ratchet and lock tests and their fixtures, `build-gemini-request.ts`, `process-ai-job.ts`, `gemini-client.ts`, any `.graphql`, resolver, migration, UI or infrastructure file, the eval workflow, Story 12.2's files.
- **Rule Mapping**
  - Gate rule, A4, six or more interleaved runs, labels first, zero cap hits, 400 as failure → AD-61, epics 11.2; AC 6 to 17.
  - Arm A from the released fixtures, proven by fingerprint → AD-61 fingerprint rule, Story 11.4 ratchet; AC 1, 2.
  - Same images for both arms → Story 11.1 hand-off; AC 5.
  - Build on the existing harness, no second one → readiness AC-6; Task 3.1.
  - Pure logic in `packages/domain` at 100%, I/O in `apps/backend`, `ajv` only in the backend → project-context Code Organization, package dependency rules; Project Structure Notes.
  - Gateway call injected → AD-32, Check C; AC 22.
  - Public repo, owner's decisions, no live call → decisions file; AC 11, 13, 19, 22, 23.
  - No production prompt, schema or fingerprint change → decisions file, AD-61; AC 21.
  - Test clocks fixed → testing rules, Time in Tests.
- **Verification Plan**
  - Unit: every domain function at 100%; the baseline renderer round trip; the plan; the verdict for each criterion; freeze and freshness; the composer scoring; memory comparison.
  - Integration (no network): the run loop with a stub `callGemini` over the synthetic set (interleaving order, shared contents, outcomes, second calls on run 1 only, resume, budget stop, 400 handling, memory samples, `--no-model`); `freeze`, `score` and `release` end to end with pinned hand-calculated numbers; the canary test.
  - Static: backend `tsc`, `lint:invariants`, domain coverage gate; the single-place ratchet, Check C, the lock and fingerprint ratchets unchanged and green.
  - Evidence in the Dev Agent Record: the offline numbers and the file list. **No live call is made in this story.**

## Pre-Coding Approval Gate

**Not delegated: the owner answers this gate themselves, one question at a time, each with its own table or context** (decisions file). **Approved by the owner on 2026-12-22** (recorded in `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-2.md`, section "Gate approval 2026-12-22"); the dev agent started after that record.

- [x] Scope confirmation (the 24 acceptance criteria; the second call replays on run 1 only; the gate's tool changes no production prompt, schema, fingerprint or lock fixture; Items (3) and (4) of the report as scoped in AC 19 and 20)
- [x] Architecture and boundary confirmation (domain for pure logic, backend for I/O, library never names the gateway call, only the script injects it, no Lambda imports any of it)
- [x] Testing plan confirmation (the synthetic set, hand-calculated pins, the canary test, no live call)
- [x] Assumptions to confirm, each as its own question: **(a)** per-post slack 0 (A4 wording) versus 1 (the POC's R4) (D6); **(b)** the `OWNER DECISION` band from a 95% Wilson interval, and the exit codes of AC 17 (D5); **(c)** invalid or truncated answers count as lost runs (D8); **(d)** the `--rehearsal` flag and its limits (AC 18); **(e)** the history file as the "never used" record, appended only by `release --record` (AC 13); **(f)** `FIND-261130-24y` is covered in part (AC 4) and not promoted off the board by this story
- [x] Explicit human approval state: **APPROVED (owner, 2026-12-22)**
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted (Gate 1 and 3: epic-11 sweep, no 11.2 prerequisite, G1-3 answered 2026-11-28; Gate 2: not applicable, no UI)

## Testing Requirements

- [x] Unit tests (domain, 100%): plan, labels parser, freshness and freeze checks, lost-run and cap-hit rules, verdict states and exit codes, composer precision, recall and Wilson interval, report builders, memory comparison.
- [x] Unit and integration tests (backend, stub `callGemini`, no network): baseline renderer byte round trip, fingerprint proof of arm A, enum and type parity with negative controls, arm B parts and shared `contents`, run loop behaviours of AC 6 to 10, the shared paced call (`recordLive` tests untouched), the highlight derivation without a database, the script's argument errors and path refusals.
- [x] Offline end to end over the synthetic set with pinned hand-calculated numbers (AC 23); the canary test (AC 22).
- [x] Ratchets stay green untouched: single-place, Check C, request lock, fingerprints, `public-api`.
- [x] Component, accessibility and E2E tests: none (no UI).

## Deliverables Checklist

- [x] Domain gate modules with 100% tests, exported through the barrel
- [x] Arm A from fixtures at a ref, proven by fingerprint; candidate module option; identical-arms rule
- [x] Enum and type parity in `checkExtractionVariant`
- [x] The replay run, recording, resume, budget stop, outcomes, second calls on run 1, memory recording
- [x] The script with `freeze`, `plan`, `run`, `score`, `release`, `memory-compare`
- [x] Synthetic set and the offline end-to-end tests
- [x] Public and private reports; the fingerprint and gate-reference output
- [x] Docs of AC 24
- [x] Dev Agent Record filled in (offline numbers, file list, owner-run steps)

## Out of Scope

- Any change to the production variant, the post-extraction prompts, the fingerprints, the request-lock fixtures or the ratchets (Stories 11.27 and later do that through this gate).
- Stories 11.27, 11.28, 11.29 and 12.2 (QR decoding, its switch and the memory pair itself).
- A live run, a real post, a real label or any real figure in the repo; real labelled sets and the gate history stay outside the repository.
- Replaying the second-call and tier prompts as candidate A/B arms (they are frozen; a story that changes them needs its own seam and asks the owner first).
- Repeated second calls and a series labelling (the POC's 88% and 29-of-30 figures).
- A CI job or workflow for the gate (it is local; the existing eval workflow is untouched).
- A named variant registry, a size ceiling in any form, a change to the eval's recording format or scorer.
- Any migration, GraphQL, UI or infrastructure change.

## Definition of Done

- [x] All acceptance criteria satisfied
- [x] Required tests passing (domain at 100%, backend tests of the touched areas, the unchanged ratchets), run through the repo's check tooling
- [x] Lint (including `lint:invariants`) and type checks passing for `apps/backend` and `packages/domain`
- [x] No production prompt, schema, fingerprint or lock fixture change (`git diff` against the baseline commit)
- [x] Docs of AC 24 updated in the same change
- [x] Committed on `claude/p-11-2` with `origin/master` merged in before every push; never merged by an agent; story status moves only by the workflow tools, never to `done`

## Completion Status

- [x] Story file created, status `ready-for-dev` (2026-12-22); Pre-Coding Approval Gate approved by the owner (2026-12-22)
- [x] Implemented, tested offline, status `review` (2026-12-22); no live call was made; the owner-run steps below remain (live replay, real set)

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation); claude-sonnet-5-5 (development)

### Debug Log References

- The first full test run (`pnpm test`) stopped at the first failing package; the second timed out at the 1200 s default after bundling the infrastructure stack. The third, `pnpm test -- --continue` with `--timeout-ms 3300000` and the recorded baseline, finished in 2307 s.
- 51 failures against the baseline, none in a file of this story: CI-wiring tests of `apps/infrastructure`, four tests of `apps/web` (locale, `NODE_OPTIONS` quoting, a merge-commit check, a pagination test), and 38 tests of `apps/backend` that read workflow files, the lock fixtures, KMS and source text (CRLF checkout, Windows). The clean review worktree (master code, none of this change) fails the same KMS and `recordLive` golden tests (2 and 2). With LF fixtures the `recordLive` file passes 21 of 21.
- `git diff` against the baseline commit lists none of the files of AC 21 (production variant, post-extraction prompts, fingerprints, lock fixtures, ratchets, builder), no `.graphql`, migration, UI or infrastructure file.

### Implementation Plan

Followed the story's order: Task 1 pure logic in `packages/domain/src/extraction-eval/gate-*.ts` (100% covered), Task 2 arm A from the fixtures plus enum and type parity, Task 3 the replay loop with a stub gateway and the shared highlight helper, Task 4 the commands, the script and the synthetic set, Task 5 the ratchet checks and the docs, Task 6 the verification below.

### Completion Notes List

- Built the replay release gate: `freeze`, `plan`, `run`, `score`, `release`, `memory-compare` (`apps/backend/scripts/run-extraction-replay-gate.ts`, the only file importing the gateway client). **No live call was made**; nothing was run with a key.
- Offline numbers (synthetic set, hand-calculated, pinned in `extraction-replay-gate-commands.test.ts`; the cell table is in the set's README): lost runs per post, arm A then B: 0/1, 1/2, 1/0 (pooled 2 and 3), one cap hit and one rejection on arm B, one invalid answer on arm A, verdict `FAIL` (exit 2); composer arm A 3 shown 3 correct (100%), arm B 4 shown 2 correct (50%, interval 15.0% to 85.0%, recall 2 of 3); against a previous release: 0.4 pass, 0.8 `OWNER DECISION` (3), 0.86 `FAIL`; the clean recording is a `PASS` with the composer as baseline; a missing cell gives `INCOMPLETE` (4); a rehearsal gives `REHEARSAL` (0); a changed label, a stale post or a second-call fingerprint difference gives `STOP AND ASK` (5). `release` over the clean recording prints the recorded main fingerprint `85f1129049f7bb5d+7df66da1030dea3f` for arm B = production (the ratchet's conventions hold).
- Tests: domain `gate-*.test.ts` 51 tests, the whole domain suite 2621 passed at 100% lines, statements, functions and branches (badge current); backend: 109 passed over the new and touched files (`gate-baseline-variant`, `gate-arms`, `gate-highlight`, `gate-library-no-gateway`, `extraction-replay-gate-run`, `extraction-replay-gate-commands`, `extraction-eval-run.paced-caller`, `extraction-variant-checks` with the new negative controls, `event-derived-fields-input.extraction-rows`, the preview's derived-fields tests, the fingerprint and single-place ratchets). The Check C ratchet and the lock test are untouched.
- Verification Plan commands, run through `run-check.ts`: `--kind lint` passed (8 of 8 tasks, `lint:invariants` included), `--kind build` passed (8 of 8), `--kind test` unfiltered finished with the 51 environment failures above and no failure in this story's files (see the Debug Log); backend `tsc` is part of the build. Production parity (enum and type) passes with no problems.
- Docs: `docs/infrastructure/extraction-accuracy-eval.md` (section "The replay release gate" and the code map), AD-61 in the architecture spine, the FR141 marker in the PRD and the bullet of `project-context.md`. `architecture-diagram.md` and `high-level-overview.md` need no change.
- **Owner-run live steps still to do** (listed in "The live run" above and in the docs): write a fresh real set and its `gate.json` outside the repo, `freeze`, a `--rehearsal` run, `run --runs 6` with `--max-requests` from the printed ceiling, `score`, `release`. Open for the owner: slack 0 against 1 (D6) and the Wilson noise band (D5) were approved with the gate and are the defaults.
- The status `done` is not set; the owner decides.

### File List

New (domain): `packages/domain/src/extraction-eval/gate-types.ts`, `gate-plan.ts`, `gate-labels.ts`, `gate-fresh.ts`, `gate-score.ts`, `gate-composer.ts`, `gate-items.ts`, `gate-memory.ts`, `gate-report.ts` and the nine matching `*.test.ts`.
New (backend): `apps/backend/src/lib/ai-gateway/gate-baseline-variant.ts`, `gate-arms.ts`, `gate-files.ts`, `gate-highlight.ts`, `extraction-replay-gate-run.ts`, `extraction-replay-gate-score.ts`, `extraction-replay-gate-commands.ts`, their tests (`gate-baseline-variant.test.ts`, `gate-arms.test.ts`, `gate-highlight.test.ts`, `gate-library-no-gateway.test.ts`, `extraction-replay-gate-run.test.ts`, `extraction-replay-gate-commands.test.ts`), `extraction-eval-run.paced-caller.test.ts`, `apps/backend/src/lib/events/event-derived-fields-input.extraction-rows.test.ts`, `apps/backend/scripts/run-extraction-replay-gate.ts`, `apps/backend/scripts/fixtures/extraction-replay-gate-synthetic/` (README, three posts with `label.json`, `gate.json` and placeholder images, `recording-mixed.json`, `recording-clean.json`).
Changed: `packages/domain/src/extraction-eval/index.ts`, `apps/backend/src/lib/ai-gateway/extraction-eval-run.ts` (`createPacedCaller`; `recordLive` uses it), `apps/backend/src/lib/ai-processor/extraction-variant-checks.ts` and its test (enum and type parity), `apps/backend/src/lib/events/event-derived-fields-input.ts` (`buildStoredRowsForExtraction`), `apps/backend/src/lib/ai-processor/build-reextraction-preview.ts` (uses it), `docs/infrastructure/extraction-accuracy-eval.md`, `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`, `_bmad-output/project-context.md`, this story file, `_bmad-output/implementation-artifacts/sprint-status.yaml`.

### Change Log

- 2026-12-22: story created (`bmad-create-story`), design answers of the owner recorded under "Design Decisions".
- 2026-12-22: implemented (`bmad-dev-story`): domain gate logic, arm A from the lock fixtures, enum and type parity, the replay loop, the commands and script, the synthetic set, the docs; status `review`. No live call.

### Review Findings

Code review 2026-12-22 (`bmad-code-review`, range `45f51459..9979f1e0`, Blind Hunter, Edge Case Hunter, Acceptance Auditor). All 24 ACs met or partly met; no scope breach (production prompt, fingerprints, lock fixtures and Story 12.2 untouched, no live call). Findings below; paths are in `apps/backend/src/lib/ai-gateway/` unless noted.

- [x] [Review][Decision] Re-freeze can bypass "labels before output" — `freeze` only looks for a recording in the current `--out`; a recording made under another `--out` is not seen, so `frozen.json` can be rewritten after output was read. Options: refuse to re-freeze when `frozen.json` exists unless a new `--refreeze` flag is given (recommended), or record the recording paths in `frozen.json`. [extraction-replay-gate-commands.ts:235]
- [x] [Review][Decision] Composer and lost-run criteria are lenient — (a) arm B showing zero cards gives interval [0,1], so the state is OWNER DECISION, not FAIL (pinned by a test, deliberate); (b) precision counts only cards of model events matched to a labelled event, so a hallucinated extra card is not counted; (c) a run is "lost" by event count and matched schedules only, so E1 plus a wrong E3 against labels E1, E2 is not lost. Keep as designed, or tighten? [gate-composer.ts:78-82, gate-score.ts lostEventsOrSchedules, extraction-replay-gate-score.ts]
- [x] [Review][Patch] `score` and `release` do not check that the rebuilt arm A and arm B equal the recorded ones (id, prompt hash, `maxOutputTokens`): a candidate edited after the run, or `--candidate-module` omitted, re-validates answers with another validator and prints a main fingerprint for a prompt that was never replayed. Refuse on mismatch. [extraction-replay-gate-commands.ts:339-340,383-389]
- [x] [Review][Patch] `hashPrompt` ignores `maxOutputTokens` and the validator, so a candidate differing only there looks identical (refused as "nothing to compare", or mixed on `--resume`). Compare `maxOutputTokens` beside the hash in preflight, resume and score. [extraction-replay-gate-run.ts:324, gate-arms.ts:47]
- [x] [Review][Patch] `release` and `--record` accept identical arms (A/A control with `--allow-identical-arms`, no `--rehearsal`) and print a PASS gate reference; refuse, and treat identical arms as a rehearsal. [extraction-replay-gate-commands.ts:349,373-406]
- [x] [Review][Patch] A run-0 `answered` cell with no `secondCall` (crash between the two upserts) is never repeated on `--resume`, and `score` does not flag it, so tiers, names and composer lines silently come from the main answer. Repeat when `secondCall === undefined || incomplete`; return INCOMPLETE from `score` when any answered run-0 cell lacks a complete second call. [extraction-replay-gate-run.ts:267,405-417, extraction-replay-gate-score.ts]
- [x] [Review][Patch] A 400 on arm B is `rejected` as soon as arm A answered that post in ANY run (`answeredA` is per post), and any 400 counts. Require arm A to have answered the same run and post. [extraction-replay-gate-run.ts:271,375,409]
- [x] [Review][Patch] `--resume` does not check `--runs`, `--rehearsal`, arm ids or `--stage-writes` against the recording (extra billed cells that are never scored, or a mixed stage-writes setting). Require equality or refuse. [extraction-replay-gate-commands.ts:283-286, extraction-replay-gate-run.ts:262]
- [x] [Review][Patch] Key fallback: the script reads `EXTRACTION_EVAL_GEMINI_API_KEY || SYSTEM_GEMINI_API_KEY`; the owner's decision names only the first, and the system key is the shared ~200 RPD one. Remove the fallback so the "no key" refusal fires. [apps/backend/scripts/run-extraction-replay-gate.ts:32]
- [x] [Review][Patch] No circuit breaker: sustained 429/503 records `unavailable` for every cell and burns the whole `--max-requests`. Stop the session (INCOMPLETE) after 5 consecutive unavailable results. [extraction-replay-gate-run.ts:396-405]
- [x] [Review][Patch] `release --record` appends the same release twice (same `releaseId`) and the missing `--history` refusal comes after the paste lines are printed; check first, make the append idempotent. [extraction-replay-gate-commands.ts:395-406]
- [x] [Review][Patch] Whitespace parses as 0 (`--interval-ms " "`, `EXTRACTION_EVAL_MIN_INTERVAL_MS=" "`), switching pacing off; reject blank strings. [extraction-replay-gate-commands.ts:76-80]
- [x] [Review][Patch] Post ids reach the log through refusal messages (`${file}: missing ...`, label `source` path, `refused: <message>`); the docs promise counts and post numbers only. Mask folder names (post numbers) and extend the canary test to the refusal and abort paths. [gate-files.ts, gate-labels.ts, extraction-replay-gate-commands.ts]
- [x] [Review][Patch] Checkout guard is lexical (`resolve`, no `realpath`; git failure counts as "outside"): a junction into the checkout passes. `realpath` the nearest existing parent; treat a git failure on an existing folder as unknown, not outside. [gate-files.ts:51-57]
- [x] [Review][Patch] `comparePeakMemory` pairs posts by array index and mixes `live` with `no-model` recordings; pair by post id and refuse mixed modes. A `--no-model` run without `--memory-label` writes an empty recording and a gate-recording file name that a later live run or `score` trips over; use a separate file name and refuse the empty case. [gate-memory.ts, extraction-replay-gate-commands.ts, extraction-replay-gate-run.ts:231-238]
- [x] [Review][Patch] `release` gate reference string is hard-coded text (`second call v4 arms S and X, tier call v3 ...`); derive it from `extraction-fingerprints.ts` or assert equality. [extraction-replay-gate-commands.ts:389]
- [x] [Review][Patch] Weak tests: a meaningless `!existsSync(join(tmpdir(),'never-created'))` assertion, a real-timer sampler test, and `gate-library-no-gateway.test.ts` matching only `./gemini-client.js`. [extraction-replay-gate-run.test.ts, gate-library-no-gateway.test.ts]
- [x] [Review][Defer] Freshness is keyed on post id plus normalised caption, so the same real post under another folder name counts as fresh [gate-fresh.ts] — deferred: the owner's labelled set is the only source; revisit when a second set exists.
- [x] [Review][Defer] A crash between a paced response and `upsert` loses that request from `recording.requests` [extraction-replay-gate-run.ts:254-279] — deferred: under-count of one request per crash, the owner's own quota page is the truth.
- [x] [Review][Defer] Second-call hard errors may be recorded as `failed` parts without a log line (`runPostExtractionCall` behaviour not verified) [extraction-replay-gate-run.ts:2056] — deferred: needs a look at the production call before judging.
- [x] [Review][Defer] Memory sampler cannot see peaks inside synchronous work and RSS is monotone per process [gate-memory.ts] — deferred: item (4) is recordable only here; Story 12.2 owns the measurement.

Owner answers 2026-12-22: re-freeze: refuse unless `--refreeze`; composer strictness: tighten (a) zero shown cards fails and (b) unmatched model events with cards count as shown and wrong, keep (c) the lost-run rule; patches: apply every patch. All applied the same day, offline tests only: domain 100% coverage run green, backend gate test files, build and lint of `backend` green. Not covered by a dedicated test: the (b) extra-card tally in `extraction-replay-gate-score.ts` (it is exercised by the existing score tests, whose pinned numbers did not move).

Dismissed as noise: 4 (arm A validated with the working-tree validator, documented in the report; the two-arm contents sharing one object, noted in "As built"; same-folder duplicate post ids, not reachable; rule and privacy checks that found nothing).
