---
baseline_commit: b0efc8da97d21399846c42dff2d40338deb21e16
---

# Story 11.39: Add the Public Service type, set from the post-extraction call, through the replay gate

## Story Details

- Epic: 11
- Story ID: 11.39 (sprint-status key `11-39-add-the-public-service-type-set-from-the-post-extraction-call-through-the-replay-gate`)
- Status: done (owner, 2026-12-29; phase 1, the code and its tests, 2026-12-27; phase 2, the owner's gate, run 2026-12-29: PASS, fingerprints recorded; the recall limit of AC 13 waived by the owner, see the Gate run record)
- Process tier: Full (GraphQL schema change; post-extraction prompt and schema change)
- Where: local (the replay gate runs real posts with images on the owner's key; the dev agent never makes a live call, never connects to production and never asks for a key)
- Slice: L15, stage 2, **phase 1: the code, its tests and the story record**. The replay gate is **phase 2 and belongs to the owner**. Branch `claude/p-11-39`. The owner merges; no agent merges (a merge to master deploys production).
- Depends on: Story 11.38 (done, verdict A); Story 11.2 (done). **Depends on: Story 11.39a (gate run only)**: the replay gate tool cannot A/B a second-call change today (see "Architecture & UX Gate Findings", G1-1); the prerequisite story is added to `epics.md`, `sprint-status.yaml` and the slice file by the root session in a separate planning pull request (owner answer, 2026-12-27). **This story does not create Story 11.39a and does not edit `epics.md` or the slice file.** Everything in this story except Task 12 (the gate run and its record) can be built without it.
- Status policy (owner decision relayed by the root session, 2026-12-27): status after dev is `in-progress`, status after review is `in-progress`. The story moves to `review` only after the owner's gate has passed and the second-call fingerprints are recorded (precedent: Story 11.27). It is never set to `done` by an agent.
- Created: 2026-12-27 (`bmad-create-story`, `claude-sonnet-5-5`).
- Decisions file (tracked source, read only): `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-39.md` (sections "For every story in this batch", "Shared references", "Story 11.39").
- Backlog row: `CC-261225-sda` (proposal, `promoted`; this story's key is appended to its `stories:`). Source proposal: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-25-public-service-event-type.md`.

<!-- Owner decisions that bind this story: only the PUBLIC_SERVICE type (no Youth & Student category); displayed mixed with other events; a vehicle-tax discount may be PROMOTION and PUBLIC_SERVICE together (the type is added, none removed); the POC came first (Story 11.38, verdict A), now the build; the PUBLIC_SERVICE backfill is group G4 of Story 11.29, not this story; the enum name is PUBLIC_SERVICE (EN "Public Service", ID "Layanan Publik"), not ANNOUNCEMENT; the main prompt does NOT change; the second-call fingerprints change only after the owner's gate (phase 2). -->

## Story

As a visitor,
I want notices of public services typed as `PUBLIC_SERVICE`, together with their other types,
so that I can tell a notice from an event and filter on it.

## Acceptance Criteria

The acceptance criteria of `epics.md` "Story 11.39" are the contract and are **not changed**; AC 1 to 8 and 13 below are them (split and numbered), AC 9 to 12 and 14 to 15 are what the decisions file and the owner's answers of 2026-12-27 add.

**(The type)**

1. `EventType` (`packages/shared-types/src/index.ts`) gains `PUBLIC_SERVICE` immediately before `OTHER` (`Object.values(EventType)` is exactly 14 values) and `CODE_DERIVED_EVENT_TYPES` becomes `[EventType.ACTIVITY, EventType.PUBLIC_SERVICE]`, so the main prompt and schema do not offer it. **The main fingerprint and the tier fingerprint do not move**: the ratchet's main and tier assertions pass unmodified, and `git diff` shows no change under `apps/backend/src/lib/ai-processor/__fixtures__/extraction-request-lock/`. If either fingerprint moves, stop and ask. [AD-44 Rule 11]

**(The second call)**

2. `post-extraction-prompts.ts` carries **wording A of Story 11.38, ported exactly, not improved**: arm S says "six independent parts", gains the part `PART "public service" - publicService:` and says "The six parts do not depend on each other:"; arm X gains the per-event sentence before "The two parts do not depend on each other"; both response schemas gain `publicService: { type: 'BOOLEAN' }`, **required** (added last in `properties` and last in `required`, arm S at the top level, arm X inside each event item). The tier call (`POST_CALL_TIER_SYSTEM`, `buildPostCallSchemaTier`) and every output cap are untouched. The proof is a test (AC 9): the new `POST_CALL_S_SYSTEM`, `POST_CALL_X_SYSTEM` and both schemas equal, byte for byte, what the POC's `wordingFor('A', ...)` builds over the frozen pre-change text.
3. `packages/domain` gains a pure function `applyPublicServiceToTypes(types, publicService)`: when `publicService === true` it returns the types plus `PUBLIC_SERVICE` (once, at the end, no duplicate) and **removes no type**; for `false`, `null`, `undefined` or any non-boolean it returns a copy of the types unchanged; it never mutates its input. A reader `normalizePublicService(value)` in `extraction-facts.ts` returns `true` or `false` only for a JSON boolean and `null` for anything else (the string `"true"` is not `true`). Both are exported through the barrel; `packages/domain` stays at **100%** lines, statements, functions and branches.
4. `post-extraction-call.ts` applies it: arm S reads `answer.publicService`, arm X reads `publicService` of each event's row, and the event's `types` becomes `applyPublicServiceToTypes(types, value)`. The field is **independent of the naming part**: a missing or malformed `publicService` leaves the types as they are and does not change the `naming` outcome (the outcome still counts only the four naming fields); a failed or timed-out call leaves the types. The field is a **matching input and is never exposed and never stored**: no column, no payload field (`GeminiEventPayload` and `scrub-event-payload.ts` are unchanged), no GraphQL field; the outcome of the field is the type in `events.types`. `event-matching-inputs-not-exposed.ratchet.test.ts` lists `publicService` (regex and a negative control, like the five names there). [AD-60 Rule 5]

**(The register)**

5. `apps/backend/src/schema/events.graphql` gains `PUBLIC_SERVICE` in `EventType`, before `OTHER`; `pnpm codegen` in `apps/backend`, then in `apps/web` (that order), regenerates and commits `apps/backend/src/generated/resolvers-types.ts` and `apps/web/src/generated/graphql.ts`; `schema-consistency.test.ts` and `codegen-consistency.test.ts` pass **unmodified**; `extraction.graphql` and `corrections.graphql` change only if they list the members themselves. `apps/web/locales/en.json` and `id.json` gain `EventType.PUBLIC_SERVICE` ("Public Service" / "Layanan Publik") before `OTHER`; `locales.test.ts` passes unmodified. **No migration:** `events.types` is `text[]`; `eventTypeEnum` in `packages/database/schema.ts` is not edited (an edit would make `drizzle-kit generate` emit an `ALTER TYPE ... ADD VALUE`); no file under `packages/database/` changes. [AD-44 Rule 6]
6. **Readers of the type.** `compose-highlight.ts` gains the `TYPE_RULES.PUBLIC_SERVICE` row (ladder `free`, `inclusions`, the epic's planned ladder; the other fields are in Dev Notes "Design decisions", to be confirmed at the Pre-Coding gate) and `TYPE_PRECEDENCE` gains `PUBLIC_SERVICE` immediately before `OTHER` (it changes the output of no event that carries any other real type); a test pins the output of **every existing type** as unchanged on the existing fixtures, and new tests (fictional fixtures) cover a `PUBLIC_SERVICE` event with an inclusion, a free one, one typed `PROMOTION` and `PUBLIC_SERVICE` (the promotion row wins) and one typed `OTHER` and `PUBLIC_SERVICE` (the new row wins). `HIGHLIGHT_RULES_VERSION` stays 1. `compute-display-flags.ts` is **unchanged** and a test pins that a `PUBLIC_SERVICE` event follows the default rule. The list query, the display flags and the discovery ranking do not special-case the type: a source-scan test (negative control included) fails when the token `PUBLIC_SERVICE` appears in the non-test sources of `compute-display-flags.ts`, `buildEventsQueryCondition.ts`, `packages/domain/src/discovery/` and `apps/backend/src/lib/discovery/`. [AD-59, AD-58]
7. **The holds (deploy order).** `HELD_INPUT_ENUM_VALUES` becomes `[EventType.PUBLIC_SERVICE]` (it is empty today, Story 11.28) and `AI_FILTER_HELD_ENUM_VALUES` gains `EventType.PUBLIC_SERVICE`; every offering list reads them through the existing `withoutHeldInputValues` and `withoutAIFilterHeldValues` (no list is edited unless the search finds one that bypasses them); the source-scan ratchet `held-input-enum-values.ratchet.test.ts` passes unmodified apart from what it needs for the new value. Component tests: the home, feed, favorites and account type lists do not offer `PUBLIC_SERVICE`; the correction dialog does not offer it either, **except** when the edited event already carries it (the `keep` argument, Story 11.27 item e). Labels and display are not held (`buildEnumLabels(Object.values(EventType), t)` stays), the display is **mixed** and the list query is unchanged. The AI-filter prompt does not offer the value and its transform drops it with a caveat (a test beside the `ACTIVITY` one); `build-filter-extraction-request.test.ts` passes with its ceiling of 345 unchanged and its pinned enum count unchanged (the story records the measured count). Story 11.40 lifts the web hold after this pull request's deploy.
8. **The golden corpus gains a type axis and fictional fixtures.** `EventCategoryGoldenFixture` gains two optional fields, `expectedTypes` and `mustNotIncludeTypes` (arrays of `EventType`), and the corpus gains four fictional fixtures: a SIM-service notice (`expectedTypes: [PUBLIC_SERVICE]`), a road closure (`[PUBLIC_SERVICE]`), a vehicle-tax discount (`[PROMOTION, PUBLIC_SERVICE]`), and a town hall (`expectedTypes: [CIVIC]`, `mustNotIncludeTypes: [PUBLIC_SERVICE]`). The opt-in live test (`RUN_LIVE_GEMINI_TESTS=true`, owner-run, never a CI gate, AD-44 Rule 10) runs the post-extraction call over the parsed events of a fixture that has a type axis and asserts the types; an offline structure test checks every `expectedTypes` entry is an `EventType` member, ids are unique and the four new fixtures are present. Categories of the new fixtures may be empty arrays when the caption does not decide them (rationale says so).

**(The tools around the gate)**

9. **The POC script of Story 11.38 keeps working** (owner answer, 2026-12-27): `apps/backend/scripts/poc-public-service-call.ts` and its test stop importing the production second-call text and schema builders and use a **frozen snapshot of the pre-11.39 text and schemas** (a constant inside the script, with a hash test), so arm P stays the old production wording and arms A and B stay repeatable. Tests pin: the snapshot's fingerprints equal the recorded pre-11.39 values (`3bd6da4070ff18cb+159dd9255bc2d937` for arm S, `fcab594fe65d8479+198d082ed20a5fa7` for arm X, hashed as the ratchet hashes them); the three wording hashes of Story 11.38's record are reproduced (P `001c8b15...`, A `354985b3...`, B `2e28269f...`, the full values are in that story's "Production run record"); and the **new production text and schemas of AC 2 equal arm A built over the snapshot**. **Only these two POC files change.** `postCallMaxOutputTokens` (unchanged) may stay imported from production.
10. **The gate figure has a tool** (owner answer, 2026-12-27): a pure scorer in `packages/domain/src/extraction-eval/` (new file beside the gate modules; the only existing file touched there is the barrel, one export line; 100% unit tested, hand-calculated expected numbers on a fictional recording) and a read-only script `apps/backend/scripts/score-public-service-from-gate-recording.ts` (thin; the command and argument parsing in `apps/backend/src/lib/ai-gateway/`, like `taxonomy-gate-recording-command.ts`). It reads `gate-recording.json` and a **private** `public-service-labels.json` the OWNER writes in the set folder (per post id: `label` = `PUBLIC_SERVICE`, `NOT` or `UNSURE`; `group` = `control` or `candidate`; `set` = `old` or `fresh`), counts a post as flagged in a run when any event of that run's second-call events carries `PUBLIC_SERVICE` in `types`, and prints **counts only** with the gate's own `#n` post numbering: per arm and per set (old, fresh, both), recall on the labelled positives, false positives on the controls and on the hard negatives (`NOT` in the candidate group), UNSURE counted apart, both per post by majority of answered runs (the rule that is gated, see Dev Notes assumption A-3) and per run cell (reported), and the posts flagged in any run (reported). It reports the minimums of Story 11.38 (10 positives, 10 controls, 5 hard negatives) as `INSUFFICIENT LABELS` when they are not met. **Arm A of the recording must show zero `PUBLIC_SERVICE`** (the old second call cannot return it and the main call does not offer it): a non-zero count is printed as an alarm line (it would mean the main prompt offers the type). It refuses a recording or labels path inside the checkout (reuse `refuseInsideCheckout` from `gate-files.ts`), refuses a repeated flag, names no post, URL, caption or event name, writes no file in the repository and is never a CI step. The Story 11.2 gate tool and its modules are **not edited**. `gate-library-no-gateway.test.ts` and the single-place ratchets stay green.

**(Documents)**

11. The `[PLANNED: Story 11.39 ...]` marks drop in the three places that carry them and say what is built: the PRD `EventType` block (`prd.md`, the `PUBLIC_SERVICE` line near 576; keep the pointer comment), AD-44 Rule 11 of the architecture spine (the paragraph "Added 2026-12-25 `[PLANNED: Story 11.39 ...]`" becomes `[BUILT: Story 11.39]`, and says that the second-call fingerprints are recorded after the gate), and `_bmad-output/project-rules/backend-database.md` "Event categories" note (the `[PLANNED: Story 11.39, ...]` sentence). One sentence in the PRD section that describes the second call's matching inputs (or the nearest sentence that names them) adds `publicService` (AD-60: never exposed). The AD-61 sentence and the `project-context.md` "Planned changes in flight" sentence ("Story 11.39 changed the second call through the gate", with the new fingerprints) are written **only after the gate passes** (Task 12).

**(The gate, phase 2: owner-run)**

12. **Expected-red tests in phase 1.** The second-call fingerprints (`secondS`, `secondX`), `EXTRACTION_FINGERPRINT_GATE_REFERENCE`, the literals of `extraction-fingerprint.ratchet.test.ts` and any request-lock fixture of the second call are **not typed, not recorded and not edited** in this phase: no locally computed value, no edit of a text or schema to fit a hash, no weakened or skipped test (owner rule, 2026-12-27; AD-61: "never edit a prompt or a schema to make a hash fit"). The tests that compare the working tree with the recorded second-call fingerprints are therefore **expected red** until phase 2. The story lists them by exact name (Dev Notes "Expected-red tests"), says why they are red, and that the owner's gate output (`release --record`, as Story 11.39a defines it) turns them green. A test that is red for any other reason is fixed. The pipeline owner supplies a scratch baseline listing the expected-red tests; `mailbox-runner/test-baseline.json` is **not edited**.
13. **(The gate)** The candidate passes the Story 11.2 replay gate (AD-61) on the second call: interleaved A/B against production, six or more runs, the labelled set of Story 11.38 plus a fresh never-read set with labels written first (by the owner), including multi-event posts. **Gated:** no lost events or schedules, zero output-cap hits, no Gemini 400, and the labelled public-service posts and controls answer as in Story 11.38 (recall at least 80% of the labelled positives, false positives at most 10% of the controls and at most 20% of the hard negatives, by AC 10's reading). **Only after a `PASS`** (or an `OWNER DECISION` the owner accepts with `--owner-accepted "<reason>"`), in the same pull request with the public gate report attached: `EXTRACTION_FINGERPRINTS.secondS` and `.secondX`, `EXTRACTION_FINGERPRINT_GATE_REFERENCE` and the literals of the ratchet (the second-call lines) are pasted **from the `release` output, never computed and typed by hand**; any request-lock fixture of the second call moves with them (none exists today: the lock covers the main call only). The main and tier fingerprints must not move (if one moves, stop and ask). If the candidate fails the gate the story stops and asks the owner (the margin of Story 11.38 is one post); no text or schema is edited to make a hash fit.

**(Always)**

14. `pnpm --filter web build` passes (shared-types is consumed raw by Next; relative imports stay extensionless, ratchet Check E). No `docs/infrastructure` or architecture-diagram change (CLAUDE.md §4 is not triggered: no service, queue, Lambda, scraper, database, hosting provider or major library is added, removed or replaced). **Legal docs: no change** is expected (CLAUDE.md §8: no new personal data, vendor, cookie, retention, sign-in or notification; the existing AI call on posts gains a field); the dev agent re-checks the diff against the trigger list before finishing and records the result.
15. **Out-of-scope files stay untouched** (`git diff --stat` against the baseline is reviewed against the File Change Plan): the main and tier prompts and fingerprints, every migration and `packages/database/`, dedup code, `design-artifacts/`, `epics.md`, `sprint-status.yaml` (except the one status line by the workflow tool), the slice file, the Story 11.2 gate tool and its modules, `mailbox-runner/test-baseline.json`, Story 11.40's work (offering the value in the web), Story 11.29's work (the backfill, group G4), Stories 11.31, 11.34, 11.37, 11.39a, and every write to production.

## Tasks / Subtasks

- [x] Task 1: The type and the code-derived rule (AC: 1, 5)
  - [x] 1.1 `packages/shared-types/src/index.ts`: `PUBLIC_SERVICE` before `OTHER` in `EventType` (with a one-line comment like `ACTIVITY`'s); `CODE_DERIVED_EVENT_TYPES` gains it; extensionless imports only.
  - [x] 1.2 Confirm by the ratchet's main and tier assertions and `git diff` on the request-lock folder that the main and tier fingerprints did not move. Before relying on that, run the main and tier assertions once on the unchanged tree to see them green.
- [x] Task 2: The second-call text and schemas (AC: 2, 9)
  - [x] 2.1 **First** copy the pre-change `POST_CALL_S_SYSTEM`, `POST_CALL_X_SYSTEM`, `buildPostCallSchemaS` and `buildPostCallSchemaX` from `git show origin/master:apps/backend/src/lib/ai-processor/post-extraction-prompts.ts` into the POC script's frozen snapshot (Task 7), then edit the production file. Port wording A **from the POC's `NOTICE`, `NOT_NOTICE` and the substitutions** (`apps/backend/scripts/poc-public-service-call.ts`, `wordingFor('A', ...)`); do not retype or reword the sentences: the equality test of AC 9 is the oracle.
  - [x] 2.2 Update the file header comment of `post-extraction-prompts.ts` (it says "NEVER edit"; add that Story 11.39 added `publicService` through the gate and that the fingerprints record only after the gate) and add `publicService` to the matching-inputs sentence. A comment does not move a fingerprint (the ratchet hashes the text and schema, not the source).
  - [x] 2.3 `frozen-schema-enums.test.ts`: update only what pins the second-call schemas' property or `required` lists; each change is intentional and recorded (an enum list does not change: the new field is a boolean).
- [x] Task 3: The pure function and the reader (AC: 3)
  - [x] 3.1 `packages/domain/src/events/apply-public-service-to-types.ts` and its test (true, false, null, undefined, non-boolean, already present, `OTHER` kept, input not mutated); `normalizePublicService` in `extraction-facts.ts` and `extraction-facts.test.ts`; barrel exports; `public-api.test.ts` stays green; 100% coverage.
- [x] Task 4: The call (AC: 4)
  - [x] 4.1 `post-extraction-call.ts`: apply for arm S and each arm X row, independent of `setNaming`'s outcome; header comment names the new field; no log field added (the line stays counts only).
  - [x] 4.2 `post-extraction-call.test.ts`: arm S true, arm X per event (one true, one false), missing field, non-boolean field, failed call, the `naming` outcome unchanged by the field, the types of an event already `PROMOTION` keep it, `OTHER` kept. `extraction-fingerprint-check.ts` is not edited (its stub answer carries no `publicService`; the reader is tolerant).
  - [x] 4.3 `event-matching-inputs-not-exposed.ratchet.test.ts`: add `publicService` to the regex and to the negative-control loop; confirm no web, UI or `.graphql` source names it.
  - [x] 4.4 Confirm by reading, and record in the Dev Agent Record, that the three callers (`processAiJob`, `processExtractionStep`, `generateReextractionPreview`) and the local re-read (`layer2/read-post.ts`) need no code change (they call `runPostExtractionCall`); that the correction job does not run the second call; and that the tier merge (after the call, `applyTierMerge`) keeps the base member's `types` (see Dev Notes, observation O-1; no change here).
- [x] Task 5: The register (AC: 5)
  - [x] 5.1 `events.graphql`, then `pnpm codegen` in `apps/backend`, then in `apps/web`; commit both generated files; confirm `apps/web/fix-codegen.js` still runs clean.
  - [x] 5.2 `en.json` and `id.json`; run `locales.test.ts`, `schema-consistency.test.ts`, `codegen-consistency.test.ts` unmodified; `seed.test.ts` and `seed-volume.test.ts` unmodified.
  - [x] 5.3 `pnpm --filter @festgrid/database run generate` reports "No schema changes" (commit nothing it emits).
- [x] Task 6: Readers of the type (AC: 6)
  - [x] 6.1 `compose-highlight.ts` row and precedence; `compose-highlight.test.ts` (every existing type pinned, four new cases); 100% coverage.
  - [x] 6.2 `compute-display-flags.test.ts`: the pin; the source-scan test of "no special-casing" with its negative control (a new test file, name is the dev agent's call; domain or backend, whichever can read the listed files: the backend test folder reads `packages/domain` through `source-scan.ts`).
- [x] Task 7: The POC script keeps working (AC: 9)
  - [x] 7.1 Frozen snapshot inside `poc-public-service-call.ts` (text and schema builders, a comment saying why), the script's builders read it; `poc-public-service-call.test.ts` updated and the three new pins added (snapshot fingerprints, the three recorded wording hashes, new production equals arm A). Nothing else in either file changes.
- [x] Task 8: The holds (AC: 7)
  - [x] 8.1 `HELD_INPUT_ENUM_VALUES` and `AI_FILTER_HELD_ENUM_VALUES` in shared-types; update their comments (Story 11.39 puts the web hold back for this one value; Story 11.40 lifts it); search again for `Object.values(EventType)` in `apps/web/src` and `packages/ui/src` and handle any list that bypasses `withoutHeldInputValues`.
  - [x] 8.2 Tests: `held-input-enum-values.ratchet.test.ts` (passes with the non-empty constant; negative controls stay), `home-content.test.tsx`, `feed-content.test.tsx` (and the favorites and account lists if they have tests; add if not, minimal), `correction-dialog.held-input.test.tsx` (absent unless the event carries it), `transform-gemini-response-to-event-filter.test.ts` (dropped with a caveat), `build-filter-extraction-request.test.ts` (ceiling and count unchanged, recorded).
  - [x] 8.3 `pnpm --filter web build`.
- [x] Task 9: The golden corpus (AC: 8)
  - [x] 9.1 Type axis on the fixture shape, four fictional fixtures, offline structure test, the live test's second-call step (opt-in, not run by the dev agent), header comments.
- [x] Task 10: The gate figure (AC: 10)
  - [x] 10.1 Read `taxonomy-recording-score.ts`, `taxonomy-gate-recording-command.ts`, `score-taxonomy-from-gate-recording.ts` and their tests first: they are the pattern. Pure scorer + barrel line + tests (fictional recording with hand-calculated numbers, every branch, 100% coverage).
  - [x] 10.2 The command module and the script, argument errors, path refusals, counts-only output; tests on a fictional recording written to a temp folder outside the checkout. Check the recording's shape: the second-call events are `GateCell.secondCall.events` (`packages/domain/src/extraction-eval/gate-types.ts`); Story 11.39a may change the recording, so Task 12.0 re-checks the scorer against the merged shape.
- [x] Task 11: Documents (AC: 11)
  - [x] 11.1 PRD mark and sentence, AD-44 Rule 11, `backend-database.md` note (not the AD-61 and `project-context.md` sentences: Task 12).
- [x] Task 12: Gate run and record (AC: 12, 13), **owner-run; the dev agent waits and leaves these boxes unticked**
  - [x] 12.0 Story 11.39a merged (pull request 533); `origin/master` merged into this branch (merge 6641c2007); the scorer re-checked against the merged recording shape (2026-12-27: see Completion Notes; one change: it now refuses a recording made without `--second-call-candidate`); the expected-red list is R1 to R8; the Owner steps use the real commands of the merged tool. The draft pull request lists R1 to R8 when it is opened (not opened by this session).
  - [x] 12.1 The owner runs "Owner steps (gate)" below.
  - [x] 12.2 After a `PASS`: paste the `release` output into `extraction-fingerprints.ts` and the ratchet literals; attach `gate-report.md` (never `gate-report-private.md`, never the set folder); write the AD-61 sentence and the `project-context.md` sentence; the expected-red tests turn green.
  - [x] 12.3 Full checks through the repo tooling; mark the pull request ready; status `review` (never `done`).
- [x] Task 13: Verification (AC: all)
  - [x] 13.1 (partly done, see Completion Notes: lint and build full and green; domain, ui and web run through their own commands; the backend suite was run later against the `DATABASE_URL` database, see the entry "Backend suite run"; the `run-check.ts` baseline compare was not possible, its preflight expects port 5432) `run-check.ts` / `run-act-with-checks.ts` for lint (including `lint:invariants`), build and tests of `packages/shared-types`, `packages/domain`, `apps/backend`, `apps/web`, `packages/ui`; rebuild `packages/domain` and `packages/database` dist before backend tests; compare with the scratch baseline the pipeline owner supplies (the expected-red tests of AC 12) and with the two known local-only backend failures. Full suite, lint, build and E2E green in CI on the branch (2026-12-29).
  - [x] 13.2 `git diff --stat` against `baseline_commit` reviewed against AC 15 and the File Change Plan.

### Owner steps (gate)

Phase 2. Nothing here is run by the dev agent or a pipeline session (no live call, no key, no production). The set folder, the labels and every post stay outside the repository; this section holds no real data.

**0. Precondition.** Story 11.39a is merged (pull request 533), this branch has `origin/master` merged, and the working tree's second call is wording A. The draft pull request is green except the eight expected-red tests R1 to R8 ("Expected-red tests"). The gate tool is `pnpm --filter backend exec tsx scripts/run-extraction-replay-gate.ts <command> --set <set folder>` (docs: `docs/infrastructure/extraction-accuracy-eval.md`, "Gating a change to the second call"). **Every command from `plan` to `release` carries `--second-call-candidate`; `freeze` does not** (the tool refuses it there). With the option, arm A is the second call at `--baseline-ref` (default `origin/master`, a trusted ref) and arm B is the working tree; both arms share one main answer per post and run and each runs its own second call in every run.

1. **Write the set and the labels first (owner).** One set folder outside the checkout holding two groups of posts, each tagged in `public-service-labels.json`: the **old** group, the labelled posts of Story 11.38 (their labels hash is in that story's record), and a **fresh** group, never read by any model, whose labels the **OWNER writes before any model output is read**. The fresh group needs labelled public-service notices, controls (events people attend, plain promotions, official events people attend such as a town hall) and hard negatives (promotions that only mention a government body or an operator), **including multi-event posts**. Aim for at least the minimums of Story 11.38 across the two groups together (10 positives, 10 controls, 5 hard negatives), or the score says `INSUFFICIENT LABELS`. Each post also needs the gate's own `label.json` and `gate.json`, and `public-service-labels.json` sits in the same set folder beside `frozen.json` (per post id: `label` = `PUBLIC_SERVICE`, `NOT` or `UNSURE`; `group` = `control` or `candidate`; `set` = `old` or `fresh`). The tool refuses a path inside the checkout.
2. `freeze --set <set>` (no option; the history file decides freshness), then `plan --set <set> --second-call-candidate`: no key, no call; it proves arm A is the last gate's main prompt and the second call at the ref equal to the recorded `secondS`, `secondX` and `tier`, prints the four second-call fingerprints, and prints the request ceiling (one main request per post and run plus up to four second-call requests per post and run, both arms). **Compute `N` for `--max-requests` from that ceiling** (the free Gemini tier allows about 200 requests a day and 15 a minute: a run over several Pacific days continues with `--resume`).
3. A `--rehearsal` run on a few posts first: `run --set <set> --second-call-candidate --rehearsal --max-requests N` (a rehearsal is not a gate).
4. `run --set <set> --second-call-candidate --runs 6 --max-requests N` (six or more runs, the key `EXTRACTION_EVAL_GEMINI_API_KEY` in your own shell), `--resume` on the following days (same option, same `--baseline-ref`).
5. `score --set <set> --second-call-candidate`, then `pnpm --filter backend exec tsx scripts/score-public-service-from-gate-recording.ts --recording <set-or-out>/gate-recording.json --labels <set>/public-service-labels.json` (AC 10; it refuses a recording made without the option, because only that recording holds the second call of every run and of both arms).
6. **Pass criteria (AC 13):** the gate's `score` verdict `PASS` (no lost events or schedules on the events after the second call, zero output-cap hits and zero Gemini 400 on arm B, composer precision not below arm A's) **and** the figures of the second script: recall at least 80% of the labelled positives, false positives at most 10% of the controls and at most 20% of the hard negatives (per post, by strict majority of the answered runs: six runs, at least four), with the alarm line absent (arm A shows no `PUBLIC_SERVICE`) and no `INSUFFICIENT LABELS`. The margin of Story 11.38 was one post (9 of 11): read the per-set figures (old and fresh) before deciding. A `FAIL` stops the story and goes back to you; the text and schema are never edited to make a hash fit.
7. `release --set <set> --second-call-candidate` prints the unchanged main line, the new `secondS` and `secondX` and the reference line; `release --set <set> --second-call-candidate --record --history <file>` (a path outside the checkout) appends to the history, and is refused unless the verdict is `PASS` or an `OWNER DECISION` accepted with `--owner-accepted "<reason>"`.
8. **What is recorded in the story's "Gate run record" (counts, hashes and cost only; no post, URL, caption, name or id):** set sizes (positives, controls, hard negatives, UNSURE; old and fresh), the number of runs, requests per Pacific day, the verdict, the two figures of step 6 per arm and per set, the labels file's sha256 (written before any model output was read), the arm A and arm B hashes, the new `secondS` and `secondX` fingerprints, the report file's sha256, the cost.
9. **After a `PASS` only,** the new `secondS` and `secondX` are recorded in `extraction-fingerprints.ts`, together with `EXTRACTION_FINGERPRINT_GATE_REFERENCE`, the two second-call literals of `extraction-fingerprint.ratchet.test.ts` and any request-lock fixture of the second call, **from the `release` output, never computed and typed by hand**, in the same pull request, with `gate-report.md` attached. The main and tier fingerprints must not move. Then the expected-red tests turn green.
    **Reading the figures of step 5 (review 2026-12-28):** a post counts as FLAGGED in a run when ANY event of that run's second call carries the type, so a multi-event hard negative or control is flagged by one event and a multi-event positive is detected by one event (labels are per post, the product acts per event). A run whose main answer found no event (no second call made) is a usable run that does not flag. A labelled post with fewer usable runs than a strict majority of the planned runs (six planned: fewer than four; no run at all included) may still change its reading: a limit that holds whichever way such posts end keeps its verdict and names them, otherwise the line reads `INSUFFICIENT (n post(s) ...)`, which is not a pass; posts with fewer usable runs than planned are listed per arm. While the labels do not reach the minimums, every limit line reads `no verdict (labels insufficient)`. (Second review 2026-12-28, owner answers.) A recording that repeats a cell (same post, arm and run) is refused.
10. The golden-corpus live run (AC 8; `RUN_LIVE_GEMINI_TESTS=true`, your key) is yours and is reported in the Gate run record; it never gates CI.

### Review Findings

Code review 2026-12-28 (`bmad-code-review`, Blind Hunter, Edge Case Hunter, Acceptance Auditor; Full process tier, phase 1).

- [x] [Review][Patch] (decided by the owner 2026-12-28: report and block the verdict; keep the A-3 majority rule, print the posts with fewer answered runs than planned, and read the limits as INSUFFICIENT while any labelled post has no answered run) Scorer: what a post with too few answered runs means for the gated figure — `scorePublicService` takes the strict majority over the answered runs only, with no minimum: one answered run of six that flags makes the post "majority flagged" (1*2 > 1). A post with no answered run stays in the denominator as "not flagged" (a control that never answered counts as a clean pass, a positive as a miss) and `publicServiceLimits` is still green; only a printed list shows it. Options: (a) keep the owner's A-3 rule as is and print a line "posts with fewer than N answered runs", (b) such a post counts in no limit and the limit reads `INSUFFICIENT`, (c) it counts against the limit (a miss for a positive, a flag for a control). Medium. [packages/domain/src/extraction-eval/public-service-recording-score.ts:173-179, 209-217]
- [x] [Review][Dismissed] (accepted by the owner 2026-12-28, exception stays) `FROZEN_COPY_EXCEPTIONS` in `extraction-prompt-single-place.ratchet.test.ts` loosens the "one copy of the second-call text" ratchet for the POC script by path. The owner's relayed answer allowed touching only the two POC files; this ratchet is a third file. Needs the owner's yes (or another way to keep the frozen copy from tripping the ratchet). Low. [apps/backend/src/lib/ai-processor/extraction-prompt-single-place.ratchet.test.ts]
- [x] [Review][Patch] Duplicate cells (same post, arm and run index) are counted twice and inflate `runs` and `flaggedRuns`; the scorer should refuse such a recording (message with no id), with a test. Medium. [packages/domain/src/extraction-eval/public-service-recording-score.ts:143-155]
- [x] [Review][Patch] The "Owner steps (gate)" section does not say that a post counts as flagged in a run when ANY event of its second call carries the type (a multi-event hard negative is flagged by one event; a multi-event positive is detected by one). Say so, so the owner reads the figure correctly. Low. [story file, Owner steps (gate)]
- [x] [Review][Patch] Stale "R1 to R4" in the Verification Plan ("Expected red (AC 12)"), the Pre-Coding gate "Testing plan confirmation" line, the Testing Requirements "Expected red, listed and explained" tick and the phase 1 Change Log line; the list in force is R1 to R8. Correct the wording (the approval text stays as the owner gave it; note that R5 to R8 came with Story 11.39a). Medium. [story file, lines 321, 330, 342, 449]
- [x] [Review][Patch] The R4 "Test name" cell carries the extra text "(measured: no other test in that file)"; the cell must be the exact test name only (move the note to the reason column). Low. [story file, Expected-red tests]
- [x] [Review][Patch] The Testing Requirements "Backend tests" box is ticked `[x]` while the Completion Notes admit 14 failing top-level tests not re-run on `origin/master` and `run-check.ts` never ran; untick it or mark it partial (as Task 13.1 is), CI being the judge. Medium. [story file, Testing Requirements]
- [x] [Review][Patch] Stale comment above `HELD_INPUT_ENUM_VALUES` ("the hold is LIFTED, so the constant is EMPTY") sits directly over the now non-empty constant; reword it as history. Low. [packages/shared-types/src/index.ts:75-80]
- [x] [Review][Patch] The header of `post-extraction-call.ts` still says the prompts are FROZEN without saying Story 11.39 changed them pending the gate. Comment only. Low. [apps/backend/src/lib/ai-processor/post-extraction-call.ts]

Dismissed as noise or handled elsewhere (10): an unknown arm value (the recording parser restricts it), label order and duplicate JSON keys (ids are not integer-like; no gate effect), the invalid entry kept before the throw (no caller reuses it), `PUBLIC_SERVICE` ranking after other co-types in the highlight (owner decision A-1), `naming = 'failed'` while `publicService` changed the types (intended and commented), the exact-string `includes` check (types are validated upstream), a labels path that is a directory (EISDIR, local tool), the old-set empty-control limit (reported split only), the unreconciled prompt clauses (the gate measures the wording; port exactly), the missing account-list component test (recorded in the Completion Notes, covered by the source-scan ratchet).

Process note, not a finding: `claude/p-11-39` is behind `origin/master` (29 commits at review time); merge `origin/master` before the next push or pull request.

## Dev Notes

### Design decisions (recorded, with their status)

| # | Decision | Status |
| --- | --- | --- |
| D1 | Type only (no `Youth & Student`), shown mixed, a tax discount may be `PROMOTION` and `PUBLIC_SERVICE` together | Owner, 2026-12-25 (proposal section 6) |
| D2 | Required boolean `publicService` on arms S and X, wording A of Story 11.38, ported exactly; the margin is one post, so the gate is the real test | Owner, 2026-12-26 (Story 11.38 verdict A), relayed 2026-12-27 |
| D3 | Name `PUBLIC_SERVICE` (EN "Public Service", ID "Layanan Publik"), not `ANNOUNCEMENT` | Proposal assumption A1 |
| D4 | `publicService = true` adds the type and removes none | Proposal assumption A2 |
| D5 | No migration; `eventTypeEnum` not edited | Epic AC; Story 11.27 AC 5 |
| D6 | The `PUBLIC_SERVICE` backfill is group G4 of Story 11.29 | Owner, 2026-12-25 |
| D7 | The POC script keeps working through a frozen snapshot of the pre-11.39 text | **Owner, 2026-12-27** (dialog relayed by the root session): "Pin a frozen copy"; touch only the two POC files |
| D8 | The gate figure is computed by a new read-only scorer and script | **Owner, 2026-12-27** (same dialog): "New read-only scorer + script"; two new files outside the epic's AC list, accepted by the owner |
| D9 | A prerequisite Story 11.39a lets the replay gate A/B a second-call change; this story's gate (phase 2) waits for it; the root session adds it to `epics.md`, `sprint-status.yaml` and the slice file | **Owner, 2026-12-27** (same dialog): "Prerequisite story 11.39a" |
| D10 | Status after dev and after review: `in-progress`; `review` only after the owner's gate passes | Root session's delegation, 2026-12-27 (not an owner word on this point), precedent Story 11.27 |

**Assumptions the owner confirms at the Pre-Coding Approval Gate (each its own question):**

- **A-1 (highlight row).** `TYPE_RULES.PUBLIC_SERVICE`: ladder `['free', 'inclusions']` (the epic's planned ladder); the `OTHER` row's `people` copy "Penampil" (performers) does not fit a notice, so this story proposes `people: 'Pelaksana'`, `free: 'Gratis'`, `includes: 'Termasuk'`, `prizeRank: {}` (`prizeRank` is `Partial<Record<PrizeKind, number>>`, so an empty map type-checks; no prize is a headline of a notice); `TYPE_PRECEDENCE` places `PUBLIC_SERVICE` **immediately before `OTHER`**, so it changes the output of no event that carries another real type (a tax discount typed `PROMOTION` and `PUBLIC_SERVICE` keeps the promotion row). The alternative is a higher position (before `CIVIC`), which would make a town hall that also carries `PUBLIC_SERVICE` read as a notice. The exact copy ("Pelaksana", "Termasuk") is for the owner to confirm; it is user-visible text.
- **A-2 (`HIGHLIGHT_RULES_VERSION` stays 1).** No stored event carries `PUBLIC_SERVICE` before the deploy, so no stored highlight is stale; Story 11.29's backfill composes the new highlight for the events it retypes (the Story 11.27 item b reasoning).
- **A-3 (the gated reading of the figures).** A post counts as flagged in a run when any event of that run's second-call events carries `PUBLIC_SERVICE`; the gated figures are **per post, by strict majority of the answered runs** (with six runs: at least four); per run cell, "flagged in any run" and the per-set split (old, fresh) are reported, not gated. Reason: Story 11.38 had one run per post; the gate has six, and a rule must say how six answers become one. A stricter alternative (a post is flagged if flagged in any run, for false positives only) is a one-line change in the scorer.
- **A-4 (the golden corpus type axis).** Two optional fields on the existing fixture shape and a second-call step in the opt-in live test, instead of a second corpus file.
- **A-5 (position of the type in `types`).** The type is appended at the end of `types` (as `ACTIVITY` is) and `OTHER`, when present, stays; "removes no type" (AC 3).

**Observations (recorded, not decided here):**

- **O-1 (tier merge).** `applyTierMerge` runs after the second call and keeps the base member's `types`; a `PUBLIC_SERVICE` set on another member of a merged group is not carried (the same already holds for `ACTIVITY`). The merge is for variants of one event ("5K" and "10K"), where a notice is unlikely; no change here.
- **O-2 (hand-off to Story 11.29).** Group G4's write rule is written as "the second-call answer's `publicService` field is true". This story does not keep the field on the event payload: after the call the outcome is `PUBLIC_SERVICE` in the event's `types`. The creator of Story 11.29 reads the types of the re-read event (or asks for the field to be kept) when that story is written.
- **O-3 (long text on Windows).** Story 11.27 found that a longer main prompt passed the 32,000-character Windows command-line guard of the local reader (Story 11.15), fixed by passing the system text with `--system-prompt-file`. The second-call text grows by about 800 characters; `layer2/read-post.ts` passes it as `systemInstruction` through the same reader, so check the same guard once (a test that builds the arm S text and compares its length with the reader's limit, if the reader exposes it).

### Architecture and technical constraints

- **`PUBLIC_SERVICE` reaches the second call, not the main call.** `production-extraction-variant.ts` builds `promptEventTypes = Object.values(EventType).filter((type) => !CODE_DERIVED_EVENT_TYPES.includes(type))` and the response-schema enum from the same list, so adding the member to `CODE_DERIVED_EVENT_TYPES` keeps the main text, schema and fingerprint where they are (AC 1; the request lock proves it). The validators (`extracted-event.schema.ts` and `proposed-event-correction.schema.ts`, `filter-node-schema.ts`, `transformGeminiResponseToEventInfo`) derive from `Object.values(EventType)`, so the new member is accepted without an edit (add a test pin for the message schema, as `ACTIVITY` has).
- **The second call is frozen text.** `post-extraction-prompts.ts` carries "NEVER edit a text or a schema here: the fingerprint ratchet fails on any difference, and the only way past it is the replay gate". This story is that gate's change. In phase 1 the ratchet's second-call lines are red **on purpose** (AC 12): recording a locally computed hash of an intentionally changed prompt is exactly what the gate exists to prevent.
- **The field is applied, not stored (AD-60 Rule 5).** Unlike `participationMode`, `publicService` has no column and no payload field: `setNaming` sets `participationMode` on the payload and applies the mode to `types`; `publicService` is read from the answer and applied to `types` in the same place and goes no further. Hence no migration, no `build-event-insert-values.ts` change, no `scrub-event-payload.ts` entry, no GraphQL field.
- **The input hold is two constants.** `HELD_INPUT_ENUM_VALUES` (the web lists; empty since Story 11.28, now `[PUBLIC_SERVICE]`) and `AI_FILTER_HELD_ENUM_VALUES` (the AI-filter prompt and its transform; gains the value). They are separate on purpose: lifting one never lifts the other (Story 11.28). Story 11.40 empties the first; the second is lifted with `IDEA-261224-oac`.
- **Deploy order (AD-44 Rule 7, `project_deploy_skew_web_before_api`).** The web deploys 2.5 to 3 minutes before the API; the AI processor and the ingestor deploy separately, so for a short time a writer may emit `PUBLIC_SERVICE` before the API can serialize it (an unserializable value nulls that event's list with a masked error and heals when the deploy completes). The hold keeps the web from offering the value as an input meanwhile. One pull request: API, AI processor, web with the hold.
- **Package boundaries.** The pure function, the reader and the gate scorer are in `packages/domain` (no `fs`, no DB, no React; the script in `apps/backend/scripts/` does the file reading); constants and the two hold lists in `packages/shared-types`; the wording is text in `apps/backend` (`post-extraction-prompts.ts`); the web lists only read the existing constants. No state management, no new loader, no analytics event, no cloud or external service.
- **The replay gate's own limit** is Gate finding G1-1 below.

### Current state of the files this story changes (read at story creation, against `origin/master` `933da646`; the dev agent re-reads each before editing)

| File | Today | This story changes | Must be preserved |
| --- | --- | --- | --- |
| `packages/shared-types/src/index.ts` | `EventType` 13 values (`ACTIVITY` before `OTHER`); `CODE_DERIVED_EVENT_TYPES = [ACTIVITY]`; `HELD_INPUT_ENUM_VALUES = []`; `AI_FILTER_HELD_ENUM_VALUES` = the three values of Story 11.27 | the member, the three lists | declaration order is facet order; `OTHER` last; the two predicates; extensionless imports |
| `apps/backend/src/lib/ai-processor/post-extraction-prompts.ts` | frozen S (five parts), X (two parts), tier; schemas without `publicService` | wording A, two schemas, header comment | the tier call; `POST_CALL_OUTPUT_CAP`; `postCallMaxOutputTokens`; the exact text outside the substitutions |
| `apps/backend/src/lib/ai-processor/post-extraction-call.ts` | `setNaming` reads four naming fields and applies `participationMode` to the types; the `naming` outcome is "some naming field non-null" | apply `publicService` for both arms | never throws; counts-only log line; per-part independence (AD-52); the stepped path |
| `apps/backend/src/lib/ai-processor/extraction-fingerprints.ts`, `extraction-fingerprint.ratchet.test.ts` | `secondS` `3bd6da4070ff18cb+159dd9255bc2d937`, `secondX` `fcab594fe65d8479+198d082ed20a5fa7`, main `16e171de2516c251+c983ca972abd9748`, tier `b1c3e3ce67c8617f+bfacd2f54dd6ec37` | **nothing in phase 1** | every value and negative control; phase 2 changes only the second-call lines, from `release` |
| `packages/domain/src/events/extraction-facts.ts`, `apply-participation-mode-to-types.ts` | `readEventNaming` (four fields); the mode function (pattern for the new one) | `normalizePublicService`; new file | `EventNamingResult` stays four fields |
| `packages/domain/src/events/compose-highlight.ts` | 13 `TYPE_RULES` rows, `TYPE_PRECEDENCE` ending `... 'CIVIC', 'GATHERING', 'OTHER'` | row and precedence | every other row's output (pinned) |
| `apps/backend/src/schema/events.graphql`, `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts`, `apps/web/locales/{en,id}.json` | 13 `EventType` members | the member and two labels | generated files only by `pnpm codegen` |
| `apps/web` lists (`home-content.tsx`, `feed-content.tsx`, `favorites-content.tsx`, `[platformSlug]/[username]/account-content.tsx`, `correction-dialog.tsx`) | already read `withoutHeldInputValues(Object.values(EventType)[, event.types])` | nothing, unless the search finds a bypass | labels via `buildEnumLabels`; URL parsing; the form's submit payload |
| `apps/backend/scripts/poc-public-service-call.ts` and test | builds arms from the imported production text | frozen snapshot (D7) | the 11.38 commands, counts, hashes and the decision rule |
| `apps/backend/src/lib/ai-processor/event-category-golden-corpus.fixtures.ts`, `...live-eval.test.ts` | category axis only | optional type axis, four fixtures, a second-call step | the 20+ existing fixtures and their expectations |
| `apps/backend/src/schema/event-matching-inputs-not-exposed.ratchet.test.ts` | five names | `publicService` | the roots and the accept rule |

### Expected-red tests (AC 12)

**Measured 2026-12-27, extended after Story 11.39a** (dev agent; the six gate and ratchet files run with `NODE_ENV=test npx tsx --test` against the local database of `DATABASE_URL`: 95 pass, 8 fail). The measured list is exactly R1 to R8 below, nothing else in those files; R1 to R4 were first measured before the merge (27 pass, 4 fail in two files). Each fails only on a message that names `second call arm S` or `second call arm X`: R1 prints the four lines `second call arm S/X: system text differs` and `response schema differs` (S now `2622dc316446fb38+7b6adb2249047e02`, X `8129bed1f99feab3+cbf99235b542c0ed`, working tree, not recorded anywhere); R3 and R4 print `STOP AND ASK: the production second or tier call differs from the record` for arms S and X only. R5 to R8 (tests of Story 11.39a) fail on the same two second-call lines or on the proof of the working tree against its own record. The main and tier lines pass.

| # | File | Test name | Why red |
| --- | --- | --- | --- |
| R1 | `apps/backend/src/lib/ai-processor/extraction-fingerprint.ratchet.test.ts` | `the four frozen calls match the recorded fingerprints, model and output caps` | the working tree's `secondS` and `secondX` differ from the recorded values (the main and tier lines pass) |
| R2 | same file | `the post-extraction requests carry the recorded caps: S, X and tier, below and at the 8192 ceiling` | its last assertion (`compareToRecorded(observed)` is empty) reports the second-call lines; the caps assertions before it pass |
| R3 | `apps/backend/src/lib/ai-gateway/extraction-replay-gate-commands.test.ts` | `plan prints the ceiling, the pre-flight and the second-call check with no key; identical arms are refused unless --allow-identical-arms (AC 3, 4, 7)` | asserts `second and tier calls match the record`, which `secondCallProblems()` now contradicts |
| R4 | same file | `run refuses without a freeze, a key, --max-requests, six runs, or a recording to resume; with them it records a rehearsal that scores as "not a gate"` | the same `secondCallProblems()` check (measured: no other test in that file is red) |
| R5 | `apps/backend/src/lib/ai-gateway/extraction-replay-gate-second-call-commands.test.ts` | `plan with the option prints the shared-main ceiling and the four fingerprints and exits 0; without it the plan is the one of today` | its "without the option" half expects the working tree's second call to match the record; it prints `STOP AND ASK` with the two second-call lines |
| R6 | same file | `both pairs equal is refused unless --allow-identical-arms, and an A/A control can never release` | the arm A proof reads the second call from the working tree and compares it with the record: exit 5 (`STOP AND ASK`) instead of the expected 1 |
| R7 | `apps/backend/src/lib/ai-gateway/gate-second-call-baseline.test.ts` | `the proof passes for the working tree against its own record and for a consistent fictional ref` | "the working tree against its own record" is `EXTRACTION_FINGERPRINTS`, which the working tree's `secondS` and `secondX` no longer equal |
| R8 | same file | `the proof fails for a changed text with unchanged fingerprints (one character), and for a changed schema` | it expects only the changed fingerprint to be reported; with the record out of date both `secondS` and `secondX` are reported |

The negative controls of the ratchet (`oneCharacter` mutations, cap changes) stay green: they mutate an observed value and look for a line, not for equality with the record. **Why they turn green:** after the owner's gate passes, `release` prints the new `secondS` and `secondX` and the reference line, the dev agent (or a follow-up session) pastes them (Task 12.2) and the working tree and the record agree again. Nothing else turns R1 to R8 green (AC 12): the owner's `release` output is pasted (Task 12.2), never a locally computed value.

### Architecture & UX Gate Findings

Epic 11's readiness report (`epic-readiness/epic-11-readiness.md`, `swept: true`, 2026-11-27) covers Stories 11.1 to 11.22 and predates this story, so the guard "does this story contain something the sweep did not anticipate" was applied. Gate 1 and Gate 3 were run **inline** in this session (the harness does not spawn subagents unless the owner asks) from the evidence read for this story; Gate 2 was run inline with Freya's lens.

- **G1-1 (Gate 1, blocking gap, split off): the replay gate tool cannot A/B a second-call change.** Read in `apps/backend/src/lib/ai-gateway/extraction-replay-gate-commands.ts`, `gate-arms.ts`, `extraction-replay-gate-run.ts` and `docs/infrastructure/extraction-accuracy-eval.md` ("this tool does not gate a change to them"): (1) arms A and B are two **main-call** variants, so with the main prompt unchanged (this story's AC 1) the arms are identical and `plan` refuses unless `--allow-identical-arms`; (2) the second call is not an arm: `runSecondCall` runs the working-tree production second call on both arms' events; (3) `plan`, `run`, `score` and `release` stop with STOP AND ASK (exit 5, `secondCallProblems`) the moment the working-tree second-call fingerprints differ from the record, which is exactly what this change causes; (4) `release` prints only the main fingerprint, never `secondS` or `secondX`. Story 11.27 never met this because it changed the main prompt. **Resolution (owner, 2026-12-27):** a prerequisite **Story 11.39a, "Let the replay gate A/B a second-call change"** (Process tier Full, code only, no live call), added to `epics.md`, `sprint-status.yaml` and the slice file by the root session in a separate planning pull request; this story's gate run (phase 2, Task 12) waits for it. The code of this story does not depend on it. This child created no story row and edited no planning file. Pre-Coding gate item: prerequisite recorded, gap accepted by the owner's answer.
- **Gate 1, the rest: no gap.** No resolver, query or mutation is added (one additive enum member of an existing GraphQL enum); no database access from the web; no secret or business rule in the frontend; no infrastructure. The AI path stays on the adapter and the three-queue pipeline (the field is inside the existing second call, which already goes through `callVendor`, AD-32).
- **Gate 2 (UI complexity and reusability): no gap found.** No new component, hook or variant: the filter lists and `CorrectionForm` already render options generically from props and the hold constants already exist; the only visible change is two locale labels. `DESIGN.md` and `EXPERIENCE.md` were not loaded: nothing visual changes. **Observation for the owner (not scope):** the label "Layanan Publik" (EN "Public Service") appears on cards and the type tiles from the first deploy that stores such data, before Story 11.40's width check at 320, 768 and 1280 px; it is no longer than "Alam & Petualangan" of Story 11.28, which was proven.
- **Gate 3 (foundational and cross-cutting): no gap beyond G1-1.** The definitions source, the held-input constants (Story 11.27, 11.28), the data-script harness, i18n, codegen and the fingerprint ratchet exist; Story 11.40 (lifts the hold) and Story 11.29 (backfill, group G4) are already in `epics.md`.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding:** no mismatch found. `events.types` is `text[]` (GIN-indexed); a new string value needs no DDL and no backfill (Story 11.29 re-tags existing events by a data script, not a migration). The `event_type` Postgres enum backs no column and is deliberately **not** extended.
- **Impacted fields and contracts:** `EventType` +1 in `packages/shared-types`; SDL enum +1 member; both generated files regenerated; two locale keys; `TYPE_RULES` row (its type `HighlightRuleType = keyof typeof TYPE_RULES` makes `tsc` fail until the row exists and `TYPE_PRECEDENCE` is consistent); the second-call response schemas gain one required boolean (a Gemini-side contract, not stored); `GeminiEventPayload`, the message schema, `build-event-insert-values.ts` and every GraphQL field are unchanged; nullability and optionality of every stored field unchanged.
- **Required DB migration changes:** No changes required (rationale above; `git diff` shows no file under `packages/database/`).
- **Required TypeScript type changes:** the enum member and the held lists; the new pure function and reader; the optional `expectedTypes` and `mustNotIncludeTypes` of the golden fixture type; the scorer's types.
- **Backward compatibility and rollout:** old stored events never carry the value, so no reader breaks; the value appears only after the AI processor deploys; labels ship in the same pull request and the web deploys first, so the reverse skew cannot happen; the opposite skew (web offering an input before the API accepts it) is closed by AC 7. The required field makes an old answer without it tolerated by the reader (it is read leniently), and Gemini is forced to return it by the schema. Rolling back after a row carries the value is the AD-44 Rule 8 problem: clean those rows first.
- **Verification:** `tsc` exhaustiveness (`TYPE_RULES`), `schema-consistency.test.ts` and `codegen-consistency.test.ts` (exact set equality, generic), `locales.test.ts` (exact key equality), `seed.test.ts` and `seed-volume.test.ts`, the request lock (unchanged), the fingerprint ratchet (second-call lines expected red, AC 12), the matching-inputs ratchet, `pnpm --filter web build`.

### Analytics, i18n, state, loaders, setup

- **Analytics (AD-5):** none; no event, no payload.
- **i18n (AD-6), exact keys:** `EventType.PUBLIC_SERVICE` = en "Public Service", id "Layanan Publik", each placed before its `OTHER` sibling. The highlight row's Indonesian copy (A-1) is composer output, not a locale key. The gate and script output is operator text, not UI.
- **State management:** none new (filters stay URL state through nuqs, server data through React Query); the hold changes only which options are offered.
- **Loaders:** none (no asynchronous UI added).
- **Cloud or external service setup:** none, so `SETUP_WALKTHROUGH.md` is not touched.

### Testing standards that apply here

- `packages/domain`: 100% lines, statements, functions and branches (`c8`, `all: true`); never exclude a production file; every branch of the function, the reader and the scorer has a test.
- `apps/backend`: `node:test`; rebuild `packages/domain` and `packages/database` dist before backend tests; `pnpm --filter backend test` runs through the row-count ratchet (the new tests write no database rows); the POC script's test uses the local database (`assertLocalDatabase()`; the owner's throwaway cluster `postgresql://postgres:postgres@localhost:55432/festgrid` when the native service is stopped). Two backend tests are known local-only failures (`mailbox-runner/test-baseline.json`); lock-fixture tests read CRLF on a Windows checkout: this story does not change those fixtures.
- `apps/web`: Vitest and Testing Library; component tests for the lists and the dialog; the source-scan ratchet. No accessibility case is added (no control is added or changed; the lists only keep one more value out).
- **Live runs:** none by the dev agent (no Gemini, no production database, no AWS, no paid scrape). The gate and the golden-corpus live run are the owner's.
- Use the repo's own tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw `pnpm`.

### Previous story intelligence

- **Story 11.27** (the closest pattern; `done`): same shape (a code-derived type through the replay gate, the held-input constant and its ratchet, a draft pull request with a red ratchet until the owner's gate, "Owner steps" and "Gate run record"). Lessons carried: a `HELD_INPUT_ENUM_VALUES` list is read through `withoutHeldInputValues(values, keep)`; the AI-filter prompt holds values separately; schema size pins moved in CI after the first run (here only the second-call schema gains a boolean, not an enum value); the local model reader's Windows command-line limit (O-3); `extraction-replay-gate-commands.test.ts` fails until the fingerprint is recorded (AC 12); review round 1 patched a scorer that dropped unreadable runs silently, ignored unknown label ids, numbered posts over cells instead of the gate's list, looked labels up in a plain `{}` and accepted a repeated flag: the new scorer (AC 10) avoids all five from the start (count unreadable runs per arm, report label ids with no recording, number over the gate's sorted post list, use a `Map` or a prototype-free object, refuse a duplicate flag).
- **Story 11.28** (`done`): emptied `HELD_INPUT_ENUM_VALUES` and split the AI-filter hold; this story puts one value back in the first and adds it to the second.
- **Story 11.38** (`done`, verdict A): boolean `publicService`, wording A; recall 9 of 11 (81.8%), 0 of 19 control false positives, 0 of 36 hard negatives; by draw: the positives drawn by the script were found 3 of 5, the six added by hand 6 of 6; the margin is one post (8 of 11 would fail); the G4 count is 8 active events (toll 7, tax 1). The script's `NOTICE` and `NOT_NOTICE` constants and substitutions are the source of wording A.
- **Story 11.34** (main prompt change through the gate, 2026-12-26): the main fingerprint `16e171de2516c251+c983ca972abd9748` is the current record; the second-call and tier-call fingerprints did not move then.

### Git intelligence

Recent work on `origin/master` touches the web status and Epic 15 (C17 web), not the files here (`git diff HEAD origin/master` on `packages/shared-types`, `apps/backend/src/lib/ai-processor`, `packages/domain/src/events` is empty at story creation). Other sessions run at the same time (C17, C20, C21 and local ones): touch none of their files; merge `origin/master` (merge, never rebase) before every push.

### Latest technical information

No library or API is added or upgraded. The only external contract is Gemini's `responseSchema` with a `BOOLEAN` property and `required`, already used elsewhere (the main schema in `production-extraction-variant.ts` has seven `BOOLEAN` nodes). The model stays `gemini-3.5-flash-lite`; the free tier allows about 200 requests a day and 15 a minute (`backend-database.md`), which is why the gate run spans Pacific days with `--resume`.

### Project Structure Notes

Paths follow the existing layout: shared constants in `packages/shared-types/src`, pure functions in `packages/domain/src/events` and `packages/domain/src/extraction-eval`, call code in `apps/backend/src/lib/ai-processor`, gate commands in `apps/backend/src/lib/ai-gateway`, operator scripts in `apps/backend/scripts`. No variance.

### References

- `_bmad-output/planning-artifacts/epics.md` "Story 11.39" (the contract), "Story 11.40" (the reader, out of scope), "Story 11.29" group G4.
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-25-public-service-event-type.md` (sections 2, 4, 6).
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`: AD-44 Rule 11 (lines about 3168 to 3175), AD-60 (second call; matching inputs never exposed), AD-61 (variant, replay gate, fingerprint ratchet), AD-32 (vendor calls), AD-58, AD-59.
- `_bmad-output/implementation-artifacts/11-38-measure-how-precisely-the-post-extraction-call-can-tell-a-public-service-post-read-only-poc.md` ("Production run record", Dev Agent Record) and `apps/backend/scripts/poc-public-service-call.ts` (wording A).
- `_bmad-output/implementation-artifacts/11-27-add-the-activity-type-and-the-parenting-and-nature-and-adventure-categories-through-the-replay-gate.md` and `11-28-offer-the-activity-type-and-the-new-categories-in-the-web-filters-and-the-correction-form.md`; `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-27.md`.
- `docs/infrastructure/extraction-accuracy-eval.md` ("The fingerprint ratchet", "The replay release gate (Story 11.2)").
- `_bmad-output/project-rules/backend-database.md` ("Event categories" note), `testing.md`, `security.md` (read; nothing here touches auth, user data or API routes), `frontend-ui.md` ("Locale-Sensitive Data Rendering").
- PRD: section 4.1 (`EventType` block), section 5 "AI Extraction Quality" (FR141).
- Owner decisions: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-39.md`.

## Global Rules References

- `_bmad-output/project-context.md` (core, and the "Planned changes in flight: Epic 11 and Epic 12" block: the extraction prompt changes only through a variant and the Story 11.2 gate; the post-extraction call is frozen text) plus the area files read for the paths in scope: `project-rules/backend-database.md`, `security.md`, `testing.md`, `frontend-ui.md`
- `_bmad-output/planning-artifacts/story-content-structure.md` (canonical order and status vocabulary)
- Architecture spine: AD-44, AD-58, AD-59, AD-60, AD-61, AD-32 (`_bmad-output/planning-artifacts/festgrid-architecture-spine.md`)
- Infrastructure docs: `docs/infrastructure/extraction-accuracy-eval.md` (read; **not** changed here: Story 11.39a owns the gate-tool documentation; no service, queue, Lambda or database is added)

## Implementation Plan (Rule-Compliant)

### File Change Plan

Create:
- `packages/domain/src/events/apply-public-service-to-types.ts` and its test
- `packages/domain/src/extraction-eval/public-service-recording-score.ts` and its test (names are the dev agent's call within this folder)
- `apps/backend/src/lib/ai-gateway/public-service-gate-recording-command.ts` and its test; `apps/backend/scripts/score-public-service-from-gate-recording.ts`
- a source-scan test for "no special-casing" (AC 6; name is the dev agent's call)

Modify:
- `packages/shared-types/src/index.ts`
- `apps/backend/src/lib/ai-processor/post-extraction-prompts.ts`, `post-extraction-call.ts`, `post-extraction-call.test.ts`, `frozen-schema-enums.test.ts` (only if it pins the changed lists)
- `packages/domain/src/events/extraction-facts.ts`, `extraction-facts.test.ts`, `compose-highlight.ts`, `compose-highlight.test.ts`, `compute-display-flags.test.ts`, the barrels (`events/index.ts`, `extraction-eval/index.ts`)
- `apps/backend/src/schema/events.graphql`, `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts` (regenerated), `apps/web/locales/en.json`, `apps/web/locales/id.json`
- `apps/backend/src/schema/event-matching-inputs-not-exposed.ratchet.test.ts`
- the hold tests: `apps/web/src/features/events/held-input-enum-values.ratchet.test.ts`, `correction-dialog.held-input.test.tsx`, `apps/web/src/app/[locale]/home-content.test.tsx`, `feed/feed-content.test.tsx` (and favorites and account if they have tests), `packages/domain/src/ai-event-filters/transform-gemini-response-to-event-filter.test.ts`, `apps/backend/src/lib/ai-event-filters/build-filter-extraction-request.test.ts` (only to record the measured count)
- `apps/backend/src/lib/ai-processor/event-category-golden-corpus.fixtures.ts` and `event-category-golden-corpus.live-eval.test.ts` (and the structure test that reads the fixtures)
- `apps/backend/scripts/poc-public-service-call.ts` and `poc-public-service-call.test.ts` (D7: these two only)
- documents of AC 11: `prd.md` (section 4.1 and the matching-inputs sentence), `_bmad-output/project-rules/backend-database.md`, `festgrid-architecture-spine.md` (AD-44 Rule 11; the AD-61 sentence after the gate), `_bmad-output/project-context.md` (after the gate)
- after the gate only: `extraction-fingerprints.ts`, `extraction-fingerprint.ratchet.test.ts`
- `sprint-status.yaml` (the one status line, by the workflow tool only), `backlog.yaml` (the `stories:` of `CC-261225-sda`)

Do not touch: the Story 11.2 gate tool and its modules (`apps/backend/scripts/run-extraction-replay-gate.ts`, `apps/backend/src/lib/ai-gateway/gate-*.ts`, `extraction-replay-gate-*.ts`, the existing files of `packages/domain/src/extraction-eval/` other than the barrel), `production-extraction-variant.ts` and `build-gemini-request.ts` (the main prompt), the request-lock fixtures, `POST_CALL_TIER_SYSTEM`, `packages/database/` (schema and migrations), dedup code, `design-artifacts/`, `docs/infrastructure/`, `architecture-diagram.md`, `epics.md`, the slice file, `mailbox-runner/test-baseline.json`, Stories 11.29, 11.40, 11.39a.

### Rule Mapping

- AD-44 Rule 6 (the closed register), Rule 11 (`EventType`, code-derived, no pgEnum edit) -> AC 1, 5, 11, Tasks 1, 5, 11
- AD-44 Rule 7 (rollout window), Rule 10 (golden corpus never a CI gate) -> AC 7, 8, Dev Notes
- AD-59 (composer) and AD-58 (flags unchanged) -> AC 6, Task 6
- AD-60 Rule 5 (matching inputs never exposed) -> AC 4, Task 4.3
- AD-61 / FR141 (prompt changes only through a variant and the gate; fingerprint ratchet; never edit to fit a hash) -> AC 2, 12, 13, Task 12
- AD-32 (vendor calls through the gateway) -> unchanged: the field rides the existing second call
- AD-1/AD-2 (no new endpoint) -> no query or resolver is added
- AD-3 (schema changes ship as drizzle-kit SQL migrations) -> **no schema change**, stated in AC 5 and the Data Type section
- AD-6 i18n (next-intl enum namespaces) -> AC 5; project-context "Locale-Sensitive Data Rendering" -> labels stay unheld (AC 7)
- Package rules (`packages/domain` pure and 100% tested; zod only in web, ajv only in backend; no React in domain) -> Dev Notes, File Change Plan
- Owner standing rules (no live call, no production database, no merge, merge `origin/master` before every push, public repo: fictional fixtures only, counts only; stage named files only) -> AC 10, 12, 13, Testing standards

### Verification Plan

- Unit: domain (the function, the reader, composer pins, flag pin, the scorer; 100% coverage); backend (the call, the matching-inputs ratchet, the golden corpus structure, the POC pins, the scorer command and script on a fictional recording, filter prompt count and ceiling, the source scan of AC 6, request lock unchanged); web (held-input ratchet with its negative controls, home, feed and correction-dialog component tests).
- Generic register tests run **unmodified**: `schema-consistency.test.ts`, `codegen-consistency.test.ts`, `locales.test.ts`, `seed.test.ts`, `seed-volume.test.ts`.
- Build and type: `pnpm --filter web build`, `tsc` of `packages/shared-types`, `packages/domain`, `apps/backend`; lint including `lint:invariants` for `apps/backend`; `eslint-a11y` scope for touched web files; `pnpm --filter web run check:graphql-skew` (no added exception).
- Expected red (AC 12): R1 to R8 only (R1 to R4 at the approval; R5 to R8 came with Story 11.39a), each failing on a message that names the second call.
- Owner-run: the gate (AC 13), the golden-corpus live run (AC 8), the merge.

## Pre-Coding Approval Gate

**Not delegated: the owner answers this gate themselves, one question at a time, each question carrying its own table or context** (decisions file, 2026-12-27). A message from a session or sub-agent, including the root session, is not the owner's approval unless it forwards the owner's answer explicitly. The dev agent starts only after the owner's answers are recorded here, with their source.

- [x] Scope confirmation (the 15 acceptance criteria; one pull request; phase 1 only; the gate, the golden-corpus live run and the merge are the owner's; the dev agent makes no live call). State: **APPROVED** (owner, 2026-12-27, decisions file "Gate approval 2026-12-27")
- [x] Architecture and boundary confirmation (no migration, no `eventTypeEnum` edit; the field applied and never stored; the main and tier prompts, the Story 11.2 gate tool and the request lock untouched; the pure function, the reader and the scorer in `packages/domain`; the second-call fingerprints recorded only after a gate `PASS`). State: **APPROVED** (owner, 2026-12-27, decisions file "Gate approval 2026-12-27")
- [x] Testing plan confirmation (the Verification Plan; the draft pull request carries the expected-red tests until phase 2: R1 to R4 when approved, R1 to R8 now that Story 11.39a is merged). State: **APPROVED** (owner, 2026-12-27, decisions file "Gate approval 2026-12-27")
- [x] **Assumptions A-1 to A-5 of Dev Notes, each its own question** (A-1 highlight row copy and precedence position; A-2 no `HIGHLIGHT_RULES_VERSION` bump; A-3 the gated reading of the figures; A-4 the golden-corpus type axis; A-5 the position of the type in `types`). State: **APPROVED** (owner, 2026-12-27, decisions file "Gate approval 2026-12-27")
- A-1 to A-5 answered as proposed (owner dialog 2026-12-27, relayed by the root session; decisions file "Pre-Coding Approval Gate answers"): A-1 `TYPE_RULES.PUBLIC_SERVICE` ladder `free`, `inclusions`, labels `Pelaksana` / `Gratis` / `Termasuk`, no `prizeRank`, precedence immediately before `OTHER`; A-2 `HIGHLIGHT_RULES_VERSION` stays 1; A-3 strict majority of the answered runs per post (six runs: at least four), "any run" and the old/fresh split only reported; A-4 two optional fields on the existing fixture shape plus the second-call step in the opt-in live test; A-5 appended at the end of `types`, `OTHER` stays.
- [x] Decisions already answered by the owner and recorded here for information: the POC script keeps working through a frozen snapshot (D7); the gate figure comes from a new read-only scorer and script (D8); a prerequisite Story 11.39a lets the replay gate A/B a second-call change and this story's gate waits for it (D9). State: **ANSWERED** (owner, 2026-12-27, dialog relayed by the root session; **not** an approval of this gate)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: no gap in Gates 2 and 3; Gate 1 finding G1-1 is split off as Story 11.39a, which the root session adds to the planning files; Stories 11.38 and 11.2 are `done`. State: **gap accepted by the owner's answer of 2026-12-27**, the prerequisite story itself is not yet in `epics.md` (the root session's separate planning pull request)
- [x] Explicit human approval state: **APPROVED** (owner, 2026-12-27, decisions file "Gate approval 2026-12-27")

## Testing Requirements

- [x] Unit tests (domain, 100%): the function, the reader, composer row and precedence (every existing type pinned, four new cases), the flag pin, the gate scorer.
- [x] Backend tests (PARTIAL, reopened by the review of 2026-12-28: the full backend suite was run on 2026-12-27/28 after the merge and R1 to R8 are red as expected, but 14 other top-level failures were put down to the Windows environment without a re-run on `origin/master` and `run-check.ts` could not start; CI is the judge, see Completion Notes): the call (both arms, tolerance, independence of the naming outcome), the ported text equals arm A of the POC over the frozen snapshot, the matching-inputs ratchet, the message schema accepts the type, the golden corpus structure, the filter prompt (ceiling and count unchanged), the no-special-casing scan, the scorer command and script on a fictional recording; stay green untouched: schema and codegen consistency, `gate-library-no-gateway.test.ts`, single-place ratchets, `build-gemini-request.test.ts`, the request lock. Closed 2026-12-29: all four backend shards green in CI.
- [x] Web: the held-input ratchet and its negative controls, component tests of the home, feed and correction-dialog lists, `locales.test.ts`, `pnpm --filter web build`.
- [x] Expected red, listed and explained (AC 12): R1 to R8, no other red in the files that hold them.
- [x] Integration or E2E: none added; the existing e2e filter spec must keep passing (the lists lose nothing they offer today).
- [ ] Owner-run, recorded in the Gate run record: the replay gate verdict, the figures of AC 10, the golden-corpus live run. (Gate verdict and AC 10 figures recorded 2026-12-29; the golden-corpus live run was not run.)

## Deliverables Checklist

- [x] The type, the code-derived rule, the register (enum, SDL, generated files, locales)
- [x] Wording A ported exactly into the second call (text and both schemas) and proved equal to arm A of the POC
- [x] `applyPublicServiceToTypes`, `normalizePublicService`, the call change, the matching-inputs ratchet line
- [x] The highlight row and precedence with the unchanged-output pins; the display-flag pin; the no-special-casing scan
- [x] The two holds and their tests; the measured filter enum count recorded
- [x] The golden-corpus type axis and four fictional fixtures
- [x] The POC script's frozen snapshot and its three pins
- [x] The gate scorer and script
- [x] Documents of AC 11 (PRD, AD-44, `backend-database.md`)
- [x] The expected-red list measured and recorded; the draft pull request lists it
- [x] After the gate: the second-call fingerprints, reference and ratchet literals recorded from `release`, `gate-report.md` attached, AD-61 and `project-context.md` sentences written
- [x] Dev Agent Record filled in (the Gate run record stays empty until phase 2)

## Out of Scope

- Story 11.40 (offers the value in the web filters and the correction form; lifts the web hold after this deploy), Story 11.29 (backfill of existing events, group G4, slice L9), Stories 11.31, 11.34 and 11.37, and **Story 11.39a** (the replay gate's second-call arm: the root session adds it; this story neither creates nor builds it).
- The main and tier prompts, schemas and fingerprints; the Story 11.2 gate tool and its modules; every migration, `eventTypeEnum` and `packages/database/`; dedup code; `design-artifacts/`; every write to production; the `Youth & Student` category; showing Public Service apart from the grid (backlog `IDEA-261225-kv9`); re-enabling the AI filter for the value (`IDEA-261224-oac`).
- A `HIGHLIGHT_RULES_VERSION` bump (A-2), a live Gemini call, a real post, caption, URL, name or phone in any committed file, and `gate-report-private.md`.
- Editing `mailbox-runner/test-baseline.json` (the pipeline owner supplies a scratch baseline).

## Definition of Done

- [x] All acceptance criteria satisfied (AC 12 and 13 after the owner's gate `PASS` and Story 11.39a) Exception: the 80% recall limit of AC 13 was not met (6 of 12) and was waived by the owner on 2026-12-29.
- [x] Required tests passing, run through the repo's check tooling, except the expected-red tests of AC 12 until phase 2; `packages/domain` at 100%
- [x] Lint (including `lint:invariants`) and type checks passing for the touched packages; `pnpm --filter web build` passes (`run-check.ts` lint and build, unfiltered, green 2026-12-27)
- [x] After phase 2: the fingerprint ratchet, the gate-commands tests and the request lock all green with the recorded second-call fingerprints; the main and tier fingerprints unchanged
- [x] `git diff --stat` against the baseline commit matches the File Change Plan (checked 2026-12-27: no migration, no `packages/database`, no gate-tool file, no main-prompt file, no request-lock fixture) (no migration, no gate-tool file, no main-prompt file)
- [x] Committed on `claude/p-11-39` (not pushed by this session; no merge) with `origin/master` merged in before every push; never merged by an agent; the story status moves only by the workflow tools and never to `done`; stage named files only

## Completion Status

- [x] Story file created, status `ready-for-dev` (2026-12-27); Pre-Coding Approval Gate approved by the owner 2026-12-27; status `in-progress` since the claim
- [x] Implemented and tested offline (Tasks 1 to 11; Task 13 partly: see Completion Notes); status stays `in-progress`
- [x] Gate run and record (Task 12, owner-run, after Story 11.39a); status `review` only after a `PASS` and the recorded fingerprints (Gate PASS; recall waived by the owner.)

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation and development, 2026-12-27)

### Debug Log References

- POC test file: 43 of 44 pass; the one failure is its integration test, `ECONNREFUSED` (no local Postgres).
- `compose-highlight.test.ts`: two Story 11.27 pins (`Object.keys(PINNED_OUTPUT).length === TYPE_PRECEDENCE.length - 1` and the exact precedence list) failed after the row was added; both changed on purpose (see Completion Notes).
- Full-suite preflight (`run-check.ts --kind test`) refuses to start without Postgres on :5432 (even with `--filter`), so the DB-free packages were run through their own commands.

### Gate run record (owner-run; counts, hashes and cost only; no post, URL, caption, name or id)

_Empty until phase 2. Fields: set sizes per group (positives, controls, hard negatives, UNSURE), runs, requests per Pacific day, verdict, the figures of AC 10 per arm and per set, labels sha256, arm A and arm B hashes, new `secondS` and `secondX`, report sha256, cost, the golden-corpus live run._

**Set prepared and frozen 2026-12-29, before any model output of this set was read** (no Gemini call yet):

- 72 posts. Old group 63 of the 66 posts of Story 11.38: 11 positives, 19 controls, 33 hard negatives, 0 UNSURE (the other 3, all labelled NOT, no longer exist on the platform). Fresh group 9 posts: 1 positive, 6 controls, 2 hard negatives, 0 UNSURE.
- One post of the 11.38 control group is labelled `PUBLIC_SERVICE`; the tool refuses a control with that label, so it is counted as a candidate (the label itself is unchanged).
- The old posts' images had expired and were fetched again (one paid scraper run, US$0.15).
- Public Service labels are the owner's. The event labels (`label.json`, `gate.json`) were drafted from images and captions only by `claude-sonnet` sub-agents; the owner was shown a sample of six and raised no correction.
- `public-service-labels.json` sha256: `8cdd85f03625ae07fda2e27d6ab04b0c2b339e7b40a9c86094cc347cec267c6d`. Freeze id (first 16): `150ba3f9982d63ca`.
- `plan --second-call-candidate`, 6 runs: ceiling 2160 requests (432 shared main requests and at most 1728 second-call requests); arm A proven against `origin/master`.
- Owner decision 2026-12-29, during the run and before any Public Service figure was read: a `MAX_TOKENS` finish of the shared main answer (one so far, run 4, both arms) is not held against arm B's cap criterion; it stays a lost run for both arms. Code change: pull request 559. The recording is reused.

**Run and result, 2026-12-29** (6 runs, 864 cells, 1545 requests; per Pacific day 2026-12-28: 483, 2026-12-29: 1062; three API keys, the owner's choice; Gemini cost not measured).

- **Gate (`score`): `PASS`, exit 0.** Lost runs A 17 / B 17; cap hits 2 / 2, both on the shared main answer; second-call cap hits and 400s 0 in both arms; composer precision 72.5% (29 of 40) in both arms. Main prompt hash (both arms) `59d2d6358e23`. Arm B `secondS 2622dc316446fb38+7b6adb2249047e02`, `secondX 8129bed1f99feab3+cbf99235b542c0ed` (not recorded in the fingerprint file). `gate-report.md` sha256 `c40f7d8a62148dfa35e8d9413b1acafbfe29d9219746083143473c7a5249f6a8`.
- **Public Service limits (AC 10, AC 13): NOT met. Recall 6 of 12 (50%), below 80%.** By set, arm B: old 5 of 11, fresh 1 of 1. Controls flagged 0 of 25, hard negatives flagged by majority 0 of 35 (1 in one or two runs). Arm A flagged nothing (no alarm).
- **The 6 positives not detected:** 3 where the main call returned no event in all 6 runs (video covers with no caption, so no second call was made and no type can be set); 2 that Story 11.38 also missed with the same wording (typed `CIVIC`, not `PUBLIC_SERVICE`); 1 flagged in 3 of 6 runs (the majority needs 4). Over the 9 positives that have an event, recall is 6 of 9 (67%), still below the limit.
- Nothing was released, no fingerprint was recorded and the second-call text and schema were not edited. Per step 6 of the owner steps, a `FAIL` of these limits stops the story and goes back to the owner.

- **Owner decision 2026-12-29 (after the figures were read):** the recall of 6 of 12 is accepted and the story goes on; AC 13's 80% recall limit is waived for this run only (the limit in the scorer is unchanged). The misses stay as known limits: no event from the main call (video covers with no caption), two notices typed `CIVIC`, one vehicle-tax call flagged in half the runs.
- **Released 2026-12-29:** `release --second-call-candidate --record` (history outside the repository); `secondS`, `secondX` and the reference line were copied from the tool's output into `extraction-fingerprints.ts` and the ratchet literals. `gate-report.md` (counts only) is attached to pull request 537.

### Implementation Plan

- Wording A was ported by mechanical substitution (constants `PUBLIC_SERVICE_NOTICE` / `PUBLIC_SERVICE_NOT_NOTICE` in `post-extraction-prompts.ts`, the POC's `NOTICE` / `NOT_NOTICE` words unchanged). The pre-change text and schema builders were copied into the POC script by a generated slice of `git show HEAD:...post-extraction-prompts.ts` (renamed `FROZEN_PRE_11_39_*`), not retyped; the snapshot's two fingerprints and the three wording hashes are pinned by tests, and the production text is proved equal to arm A built over the snapshot.
- `publicService` is applied inside `setNaming` after the mode, only when the answer is the JSON boolean `true`; the naming outcome still counts four fields; `types` is not rewritten otherwise.
- The scorer treats "answered run" as an `answered` main cell with a complete second call that has an arm. **With `--second-call-candidate` (Story 11.39a, merged) the recording keeps `secondCall` on every run of both arms**, so the majority rule reads all the runs; a recording made without the option holds run 1 only and the scorer now refuses it (Task 12.0).

### Completion Notes List

- **Development (2026-12-27, phase 1).** Tasks 1 to 11 done; Task 12 is the owner's and stays unticked; Task 13.1 is partial. Results: `run-check.ts --kind lint` and `--kind build`, unfiltered, both green (8 of 8 tasks). `packages/domain`: 3208 of 3208 tests, 100% lines, statements, functions and branches, `coverage-badge.mjs --check` current. `apps/web` vitest: 2230 pass, 3 fail, none touching this change (a Windows `NODE_OPTIONS` quoting assertion in `fake-geoapify.test.ts`, the sign-in gates ratchet, a locale-formatting assertion in `reextract-images-banner.test.tsx`). `packages/ui` vitest: 2748 pass, 5 fail, all in `overlay-single-copy.ratchet.test.ts` (it inspects the installed dependency tree; no dependency changed). I did not re-run those eight on `origin/master`, so "pre-existing" is an inference from what they test, not a measurement; CI judges. **The full `run-check.ts --kind test` could not start at that time (no Postgres on port 5432); the backend suite was run later, see the entry "Backend suite run" below.** The backend tests touched or added were run one by one and pass (post-extraction call, matching-inputs ratchet, no-special-casing scan, validators, filter request, category-definitions ratchet, golden-corpus structure, scorer command, gate-library ratchet); the POC test passes 43 of 44 (its integration test needs the database). The two files holding R1 to R4 were run and show exactly those four red tests. `drizzle-kit generate` reports "No schema changes".
- **Backend suite run (2026-12-27/28, after Story 11.39a merged), `pnpm test` in `apps/backend` against the local database of `DATABASE_URL` (not through `run-check.ts`, whose preflight expects port 5432, so no comparison with `test-baseline.json`).** It exited 1 with 23 failing top-level tests. Eight are R1 to R8. One was mine and is fixed: `extraction-prompt-single-place.ratchet.test.ts` found the frozen snapshot in the POC script as a second holder of the second-call text; it now names that one file as an exception with its reason (a necessary consequence of the owner's "pin a frozen copy", outside the two POC files; passes 13 of 13). The other 14 are in files this story did not touch and fail on Windows line endings, path separators or bash (`dedup-review-workflow.test.ts`, `kms.test.ts`, the discovery ratchets and rebuild tests, `jobs-read-no-whole-json.ratchet.test.ts`, `libphonenumber` and `event-list-conditions` path assertions, the request-lock and `recordLive` golden-hash tests that read CRLF fixtures, `score-month` report test); I read the first error of each, I did NOT re-run them on `origin/master`, so "environmental" is an inference from the messages and the memory note on false failures of the local Windows run; CI judges. The POC test now passes in full (its integration test ran against the database).
- **Existing tests changed on purpose (each pinned something this story changes):** `compose-highlight.test.ts` (Story 11.27's precedence list and pinned-row count), `event-category-definitions.ratchet.test.ts` (13 to 14 types), `held-input-enum-values.ratchet.test.ts` (the web hold is `[PUBLIC_SERVICE]` and the AI hold lists four values; the names and the owner-decision wording are kept), `correction-dialog.held-input.test.tsx` (the dialog hides the held type unless the event carries it). `frozen-schema-enums.test.ts` needed no change (it pins enum lists, and the new field is a boolean). `build-filter-extraction-request.test.ts` passes unchanged: the held value is not in the schema, so the measured enum count stays 219 of the 345 ceiling.
- **Task 12.0 (2026-12-27, after Story 11.39a merged).** Re-checked `public-service-recording-score.ts` and its command against the merged `gate-types.ts` and the docs ("Gating a change to the second call"): the cell shape the scorer reads (`outcome`, `secondCall.arm`, `secondCall.incomplete`, `secondCall.events[].types`) is unchanged; a candidate recording adds `secondCall` on every run, both arms share one main text per post and run (so an arm B cell `rejected` on the main call does not occur), and `capHits` and `rejections` are gated by the gate's own `score`, not here. One fix: the command refuses a recording with no `secondCallCandidate` record (test added; the fixtures of the command test carry it). The scorer itself needed no change; its tests were not touched. The Owner steps now carry the real flags (`--second-call-candidate` on every command except `freeze`). Expected red tests are R1 to R8 (R5 to R8 are Story 11.39a's four tests named in the decisions file; each checked to fail only on the second-call record, see the table). Backend tests run against the database of `DATABASE_URL` (local, port from the environment).
- **Observations recorded (no code change):** O-1 tier merge keeps the base member's `types` (unchanged). O-3 the second-call text reaches the local reader through `--system-prompt-file`, not the command line, so the 32,000-character Windows guard does not see it. The account page's type list has no component test that opens the filter (its list is the same `withoutHeldInputValues` code, covered by the source-scan ratchet). The scorer's majority rule needs the second call on every run, see Implementation Plan.
- **Legal docs: no change** (checked against the CLAUDE.md section 8 triggers: no new personal data, vendor, cookie or storage key, retention, sign-in or notification; the existing AI call on posts gains one boolean that is applied and not stored).
- **Architecture diagram: no change** (no service, queue, Lambda, scraper, database, hosting provider or library added).
- Story creation (2026-12-27): decisions applied from the decisions file; three owner answers relayed by the root session recorded as D7 to D9; Gate 1 finding G1-1 recorded and split off as Story 11.39a (not created here). Legal docs: no change expected, to be re-checked against the diff at the end.

### File List

Created:
- `packages/domain/src/events/apply-public-service-to-types.ts` and `.test.ts`
- `packages/domain/src/extraction-eval/public-service-recording-score.ts` and `.test.ts`
- `apps/backend/src/lib/ai-gateway/public-service-gate-recording-command.ts` and `.test.ts`
- `apps/backend/scripts/score-public-service-from-gate-recording.ts`
- `apps/backend/src/schema/public-service-not-special-cased.ratchet.test.ts`
- `apps/backend/src/lib/ai-processor/event-category-golden-corpus.structure.test.ts`

Modified:
- `packages/shared-types/src/index.ts`
- `packages/domain/src/events/extraction-facts.ts`, `extraction-facts.test.ts`, `index.ts`, `compose-highlight.ts`, `compose-highlight.test.ts`, `compute-display-flags.test.ts`
- `packages/domain/src/extraction-eval/index.ts`
- `packages/domain/src/ai-event-filters/transform-gemini-response-to-event-filter.test.ts`
- `apps/backend/src/lib/ai-processor/post-extraction-prompts.ts`, `post-extraction-call.ts`, `post-extraction-call.test.ts`
- `apps/backend/src/lib/ai-processor/event-category-golden-corpus.fixtures.ts`, `event-category-golden-corpus.live-eval.test.ts`
- `apps/backend/src/lib/ai-gateway/event-category-definitions.ratchet.test.ts`, `apps/backend/src/lib/ai-gateway/public-service-gate-recording-command.ts` and `.test.ts` (Task 12.0), `apps/backend/src/lib/ai-processor/extraction-prompt-single-place.ratchet.test.ts` (one named exception for the POC's frozen snapshot)
- `apps/backend/src/schema/events.graphql`, `event-matching-inputs-not-exposed.ratchet.test.ts`
- `apps/backend/src/validation/validate.test.ts`
- `apps/backend/src/generated/resolvers-types.ts`, `apps/web/src/generated/graphql.ts` (by `pnpm codegen`)
- `apps/backend/scripts/poc-public-service-call.ts`, `poc-public-service-call.test.ts`
- `apps/web/locales/en.json`, `id.json`
- `apps/web/src/features/events/held-input-enum-values.ratchet.test.ts`, `correction-dialog.held-input.test.tsx`
- `apps/web/src/app/[locale]/home-content.test.tsx`, `feed/feed-content.test.tsx`, `favorites/favorites-content.test.tsx`
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`, `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, `_bmad-output/project-rules/backend-database.md`
- this story file and the status row of `sprint-status.yaml` (set by the workflow tool at the claim)

Not changed (checked): `backlog.yaml` (the row of `CC-261225-sda` already lists this story), every file under `packages/database/`, the request-lock fixtures, `extraction-fingerprints.ts` and its ratchet literals, `mailbox-runner/test-baseline.json`.

## Change Log

- 2026-12-27: story created (`bmad-create-story`, `claude-sonnet-5-5`); status `ready-for-dev`.
- 2026-12-27: phase 1 implemented (`bmad-dev-story`, `claude-sonnet-5-5`): the type and holds, wording A in the second call, `applyPublicServiceToTypes` and the call, the register, the highlight row, the golden-corpus type axis, the POC frozen snapshot, the gate scorer and script, the document marks (PRD, AD-44, `backend-database.md`). Expected-red tests R1 to R4 measured (R5 to R8 added after Story 11.39a merged). Status stays `in-progress` until the owner's gate (phase 2, after Story 11.39a).
- 2026-12-27: Task 12.0 after Story 11.39a merged (`bmad-dev-story`, `claude-sonnet-5-5`): scorer re-checked against the merged recording shape (the command now refuses a recording made without `--second-call-candidate`), Owner steps (gate) brought to the real commands, expected-red list extended to R1 to R8. No fingerprint typed or recorded; status stays `in-progress`.
- 2026-12-29: phase 2 (`claude-sonnet-5-6`, at the owner's direction): gate set of 72 posts, 6 runs, `score` PASS; Public Service recall 6 of 12 accepted by the owner; released and fingerprints recorded; status `review`. The shared-main cap rule of the gate tool changed first (pull request 559).
