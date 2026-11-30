---
baseline_commit: f9070e5b33d4d0fd6215f062e4a45ea2568a7483
---

# Story 11.1: Add a prompt seam to the extraction request builder

## Story Details

- Epic: 11
- Story ID: 11.1
- Status: done

<!-- Backlog row: CC-261124-vjh (proposal, `promoted`; this story's key is appended to its `stories:`). Slice C2 (cloud), branch `claude/slice-c2`, one pull request per slice, never merged by an agent (`epic-11-12-execution-slices.md`; owner decisions of this batch in `_bmad-output/specs/ritual-session-orchestrator/decisions/slice-c2.md`). Order inside the slice: 11.1, 11.3, 11.5, 11.22. -->

## Story

As a developer,
I want the extraction request builder to take its prompt and response schema through one seam,
so that the replay gate (Story 11.2) can run a candidate prompt against the production prompt on the same posts, and every later prompt story (11.4, 11.6, 11.8, 12.2) changes the prompt or schema in that one place only.

## Acceptance Criteria

1. **The production request is locked first, from the unchanged code.** Before any refactor, a new test `apps/backend/src/lib/ai-processor/build-gemini-request.request-lock.test.ts` compares the **whole serialized request** (`JSON.stringify(result.request)`: `contents` and its part order, `systemInstruction`, `responseSchema` including property order, `responseMimeType`, `maxOutputTokens`) with committed golden fixtures, byte for byte, for these seven inputs (all captions, account names and image bytes made up; no real post content anywhere):
   - **L1** text only, no account metadata, publish date `2026-08-10`, env defaults (`MAX_EXTRACTED_EVENTS_PER_POST` 10, `GEMINI_MAX_OUTPUT_TOKENS` 8192);
   - **L2** text only, with `ownerDisplayName` and `ownerUsername` (display name wins), publish date `2027-01-05`, and a **non-default env** (`MAX_EXTRACTED_EVENTS_PER_POST=3`, `GEMINI_MAX_OUTPUT_TOKENS=4096`), so the two interpolated values and the cap are proven to flow through;
   - **L3** an empty caption with an account name (`(no caption)` inside the account wrapper);
   - **L4** cover image only, no blur option (`aiImageInput` `original_mode_off`);
   - **L5** cover plus two slides, no blur, with account metadata;
   - **L6** cover plus two slides with **blur on** (`blurFacesBeforeAi: { isOwnerOptedIn: false }`, the seam stubbed with `setDetectAndBlurFacesSeam` to return fixed bytes), so the blurred base64 is what is locked;
   - **L7** the moderator re-extract options (`maxCarouselImages`, `slidesWhenCoverFails: true`) with a cover fetch that fails, so `contents` is the caption part followed by the slides.
   - The test pins the env values it relies on and restores them. The failure message says: "the production extraction prompt or schema changed: a change goes through the replay gate (AD-61, Story 11.2); update the fixtures in that story, not here".
   - The fixtures are written from the **unchanged** code, the test is green against it, and both are committed **before** the first line of the refactor (Task 1 is its own commit). There is **no** "update the goldens" switch. After Task 1 the fixtures directory is not edited in this story (a `git diff` of it against that commit is empty at the end).

2. **One variant type and one production variant.** A new module `apps/backend/src/lib/ai-processor/extraction-variant.ts` exports:
   - `ExtractionVariant`, a plain object: `{ id: string; buildSystemInstruction(context: ExtractionPromptContext): string; buildResponseSchema(): unknown; validationSchema: Schema; maxOutputTokens?: number }` (`Schema` is Ajv's type, as in `validation/validate.ts`);
   - `ExtractionPromptContext`: the three values the prompt interpolates from outside the variant: `publishDate` (`YYYY-MM-DD`), `maxEvents` (the live `env.maxExtractedEventsPerPost`) and `categoryGlossary` (the string `renderEventCategoryGlossary()` returns, rendered once by the builder: the one place that formats it, AD-44 Rule 4);
   - `buildExtractionRequestParts(variant, context, env)`: a pure function returning `{ systemInstruction, responseSchema, maxOutputTokens }` for one variant, where `maxOutputTokens` is `variant.maxOutputTokens ?? env.geminiMaxOutputTokens`. The builder calls it, and Story 11.2 may call it to get another arm's parts for a request whose images were already fetched and blurred once.
   - The production prompt text, `geminiEventResponseSchema`, `buildGeminiExtractionResponseSchema()` and the constant **`PRODUCTION_EXTRACTION_VARIANT`** (`id: 'production'`, no `maxOutputTokens`, so the env value applies) move **unchanged** into a new `apps/backend/src/lib/ai-processor/production-extraction-variant.ts`. Not one character of the prompt text and not one schema field, property order or enum changes (AC 1 proves it). Only the template's own interpolations move: `allowedTypes`, `allowedGroupingReasons`, `allowedSlideRoles` and `allowedDaysOfWeek` are derived inside this module from the same enums, `publishDate`, `maxEvents` and `categoryGlossary` come from the context.
   - `build-gemini-request.ts` keeps exporting `buildGeminiExtractionResponseSchema` and `geminiExtractionResponseSchema` with the same values (re-exported from the production module), so every existing importer (tests, `event-category-golden-corpus.live-eval.test.ts`, `process-ai-job*.test.ts`, `build-gemini-request.live-*.test.ts`) compiles without a change.

3. **The builder takes the variant as an option; production is the default** (owner decision 2026-11-30). `BuildGeminiExtractionRequestOptions` gains `variant?: ExtractionVariant`.
   - With no `variant`, the builder uses `PRODUCTION_EXTRACTION_VARIANT`. `process-ai-job.ts`, `process-extraction-step.ts` and `extract-events-with-gemini.ts` are **not edited**, and neither is `extract-event-data-routes-through-ai-lambda.test.ts` (it counts one `buildGeminiExtractionRequest(` call in `extract-events-with-gemini.ts`).
   - With a variant, only `systemInstruction`, `responseSchema` and `maxOutputTokens` come from it. For the same message and options, a candidate request and a production request have an **identical `contents`** (parts, order, blur result, caption and account wrapper) and identical `responseMimeType`; a test builds both arms for the same post (image fetch and blur seam stubbed) and compares them field by field.
   - The result type gets no new required field; existing callers ignore any addition.
   - **Image-failure fallbacks, blur fail-closed and the carousel cap are untouched** (the whole body of the builder after the prompt and before the `request` object does not change).

4. **A variant supplies its own response validation** (owner decision 2026-11-30). `validationSchema` is the AJV schema that arm's answer is checked against.
   - `PRODUCTION_EXTRACTION_VARIANT.validationSchema` **is** `extractedEventSchema` (the same object, asserted with `strictEqual`). The three production callers keep importing `extractedEventSchema` directly and keep validating with it, so production validation does not change; a test fails if the two ever differ.
   - A candidate whose model-facing schema adds a field builds its `validationSchema` as an extended copy of `extractedEventSchema` (never a mutation of it, never a second hand-written copy of unchanged fields). Moving that extension into `extractedEventSchema` itself is part of promoting the candidate (the promoting story's work, not this one's).

5. **Structure check for every variant.** A new `apps/backend/src/lib/ai-processor/extraction-variant-checks.ts` exports `checkExtractionVariant(variant, env)`, returning a list of problems (empty when fine), each naming the variant id and, for a schema problem, the property path:
   - **Parity:** every property the variant's `buildResponseSchema()` declares (walk `properties` and `items`, Gemini upper-case `OBJECT`/`ARRAY`) is also declared by `validationSchema` at the same path (lower-case `object`/`array`, `properties`, `items`). Only this direction is checked: the production AJV schema already declares more than the model-facing one (`locationKeywords`, `locationCountryCode`), which is correct. This catches the failure the AJV comments describe: a field added on the Gemini side only is silently dropped because `additionalProperties: false` rejects the whole answer.
   - **Glossary before publish date (AD-44 Rule 4):** in the instruction built from a sentinel context, the category glossary text occurs and ends before the publish-date line (`published on <date>`). It is the order in the rendered text that matters for prefix caching, not the call order.
   - `PRODUCTION_EXTRACTION_VARIANT` passes both. Negative controls (the style of `event-category-definitions.ratchet.test.ts`): a candidate with a model-facing property missing from its validator, one with a nested property missing, and one that puts the date line before the glossary each produce exactly one problem naming the variant and, where it applies, the path.

6. **Every variant gets the schema-size check, and it measures and reports; it never fails** (owner decision 2026-11-30). `extraction-variant-checks.ts` also exports `measureExtractionVariantSize(variant)`, returning `{ variantId, size, production, delta, largerThanProduction }` where `size` and `production` are `measureGeminiSchemaComplexity(...)` of the variant's and the production variant's `buildResponseSchema()` (reuse `lib/ai-gateway/gemini-schema-complexity.ts`, do not copy it), `delta` is the per-field difference and `largerThanProduction` is true when any of the three fields is larger.
   - **No ceiling constant exists anywhere.** Nothing offline can ask Gemini (project-context, 2026-10-30), and the 345-value pin belongs to the filter schema, not this one. A test pins **only the production figure**: `{ enumValues: 52, nodes: 51, serializedChars: 2595 }`, measured offline on 2026-11-30 from the unchanged code (re-measure it in Task 1 before writing the number down; the schema does not depend on env). It is a lock that changes only on purpose, not a limit.
   - A variant larger than production is **flagged, not refused**: the report line reads `variant <id>: schema <enumValues> enum values, <nodes> nodes, <chars> chars (+<delta> vs production); size not proven by a live call`. Whether a larger schema may ship is a Story 11.2 gate decision, proved by the live A/B run, where a Gemini `400 INVALID_ARGUMENT` counts as a failure, never as "unavailable".

7. **The eval harness runs a variant; there is no second harness** (`extraction-eval-run.ts`, readiness AC-6). In `apps/backend/src/lib/ai-gateway/extraction-eval-run.ts`:
   - `RecordLiveOptions` gains `variant?: ExtractionVariant` (default production), passed to `buildGeminiExtractionRequest`. Before any call, `recordLive` runs `checkExtractionVariant` and **throws without a call** when it reports a problem, then logs the `measureExtractionVariantSize` line of AC 6 once.
   - `parseLikePipeline(text, validationSchema = extractedEventSchema)` validates with the given schema; compiled validators are cached per schema object (`WeakMap`) so a gate run does not recompile per answer. With no second argument it behaves exactly as today (the existing tests pass untouched).
   - `hashPrompt` and the recorded-file format are unchanged: a candidate's `promptHash` differs because its instruction or schema differs; the production hash is unchanged (a test compares `hashPrompt` of the L1 golden instruction and schema with the hash `recordLive` records for the production variant).
   - The script `scripts/run-extraction-accuracy-eval.ts`, the domain `extraction-eval` scorer and the recording type are **not changed** (no `--variant` flag: there is no registry, and the interleaved A/B runner is Story 11.2's).
   - A test with a stub `callGemini` and a made-up candidate (one extra optional model-facing field, a changed instruction line, a different `maxOutputTokens`) shows: the request the stub receives for the candidate carries the candidate's instruction, schema and cap and the production request carries the golden ones; an answer containing the extra field **passes** `parseLikePipeline` with the candidate's `validationSchema` and **fails** with the production one.

8. **The seam is the only place the prompt or schema can change** (ratchet). A test scans the non-test `.ts` files under `apps/backend/src` and `apps/backend/scripts` and fails when the extraction instruction's opening sentence (`You are an expert event information extraction system`) or a definition of the extraction response schema (`const geminiEventResponseSchema`, `function buildGeminiExtractionResponseSchema`) appears anywhere except `production-extraction-variant.ts`. Test files (including a candidate defined inside a test) are not scanned; the builder's own `responseSchema: parts.responseSchema` line is not a definition and must not match. It is a regex scan, not a full guarantee (say so in a comment, as `suggested-match-resolve-ratchet.test.ts` does), has a positive confirmation that the scan finds the production module (so it is not vacuous) and a negative control on a synthetic offender string.

9. **No behaviour change anywhere else.** No prompt text, schema field, enum, `maxOutputTokens` value, env variable, GraphQL operation, UI file, migration or infrastructure file changes. `pnpm --filter @festgrid/backend test` for the touched areas (`ai-processor`, `ai-gateway`, `schema` source-scan tests) passes with no existing test edited except to import from a moved location, if any does. The extraction accuracy eval's CI path filter (it watches the builder) replays the synthetic set with the **same prompt hash** as before.

10. **Docs say what is built.** In the same change: AD-61 in `festgrid-architecture-spine.md` (status line: the seam is built by 11.1, the gate is not), the FR141 marker in the PRD (`[PLANNED: Epic 11, Stories 11.1 and 11.2; not yet built]` becomes "seam built (11.1); gate not yet built (11.2)"), `docs/infrastructure/extraction-accuracy-eval.md` (Code map and "The prompt hash": the variant seam and its files), and one bullet in the "Planned changes in flight" block of `project-context.md`: the extraction prompt and schema live in `production-extraction-variant.ts`; change them only through a variant and the Story 11.2 gate, never inline in `build-gemini-request.ts`. `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` need no update (no service, queue, Lambda, scraper, database, host or library changes).

## Tasks / Subtasks

- [x] **Task 1: Lock the production request from the unchanged code (AC: 1, 6) — own commit, before any refactor**
  - [x] 1.1 Write a throwaway capture script **in the scratchpad, not in the repo** (it imports the unchanged builder with the fetch and blur seam stubbed as in `build-gemini-request.test.ts`) and generate the golden fixtures under `apps/backend/src/lib/ai-processor/__fixtures__/extraction-request-lock/`: the two system-instruction texts (L1 and L2 differ in publish date and `maxEvents`; the other cases reuse them), the one `responseSchema` text, and one serialized request per case L1 to L7 with the instruction held by reference to its text file. All inputs are made up (captions such as "Test festival caption", image bytes such as `fake-cover-bytes`).
  - [x] 1.2 Write `build-gemini-request.request-lock.test.ts` (node:test, style of `build-gemini-request.test.ts`) that rebuilds each case and compares the serialized request byte for byte; make it pin and restore the env values it depends on.
  - [x] 1.3 Measure the production schema size offline again (`measureGeminiSchemaComplexity(buildGeminiExtractionResponseSchema())`, no database, no Gemini, no AWS; build `@festgrid/domain` first, its `dist` is git-ignored) and record the figures for AC 6.
  - [x] 1.4 Run the test against the **unchanged** builder: green. Prove it bites: change one character of the prompt locally, see it fail with the AC 1 message, revert. Commit fixtures and test alone (`test(backend): lock the production extraction request byte for byte (Story 11.1)`).
- [x] **Task 2: The variant module and the production variant (AC: 2, 3, 4)**
  - [x] 2.1 Create `extraction-variant.ts` (types and `buildExtractionRequestParts`).
  - [x] 2.2 Move the prompt template, `geminiEventResponseSchema` and `buildGeminiExtractionResponseSchema` into `production-extraction-variant.ts` **by cut and paste, with no re-typing**; export `PRODUCTION_EXTRACTION_VARIANT` whose `validationSchema` is `extractedEventSchema`. Keep every code comment that explains why a field is or is not in the schema (the `maxItems` bisection note, the `groupingReason` required note, the flat-primitives note).
  - [x] 2.3 In `build-gemini-request.ts`: add the `variant` option, render the glossary once, call `buildExtractionRequestParts`, re-export the two schema names; leave the image, blur and fallback code untouched. Run Task 1's test after each step: it must stay green at every commit.
  - [x] 2.4 Tests (AC 3, 4): production default equals the golden (already AC 1); a candidate and the production arm give an identical `contents` for the same post (stubs for fetch and blur); `PRODUCTION_EXTRACTION_VARIANT.validationSchema === extractedEventSchema`; `buildExtractionRequestParts` for production equals the builder's request fields.
- [x] **Task 3: Structure and size checks (AC: 5, 6)**
  - [x] 3.1 Create `extraction-variant-checks.ts` with `checkExtractionVariant` and `measureExtractionVariantSize`; reuse `measureGeminiSchemaComplexity`.
  - [x] 3.2 Tests: production passes; the three negative controls of AC 5; the size result for production (delta zero, `largerThanProduction` false) and for a made-up larger candidate (flagged, never throws); the pinned production figure; the report line text.
- [x] **Task 4: Eval harness (AC: 7)**
  - [x] 4.1 `recordLive`: `variant` option, structure check before any call, size line, pass the variant to the builder. `parseLikePipeline`: schema argument and per-schema validator cache.
  - [x] 4.2 Tests in `extraction-eval-run.test.ts`: the stub-call test of AC 7; a candidate with a parity problem makes `recordLive` throw with no call made; the production hash is unchanged; the existing tests are untouched and green.
- [x] **Task 5: The "only place" ratchet (AC: 8)**
  - [x] 5.1 Add the scan test with its positive confirmation and negative control (next to `extract-event-data-routes-through-ai-lambda.test.ts` or in `ai-processor/`, following whichever the neighbouring ratchets use).
- [x] **Task 6: Docs (AC: 10)**
  - [x] 6.1 Amend AD-61 and the FR141 marker; update `extraction-accuracy-eval.md` and the `project-context.md` bullet. Do not edit `epics.md` acceptance wording.
- [x] **Task 7: Verify (AC: all)**
  - [x] 7.1 `pnpm --filter @festgrid/backend test` for the touched files (`ai-processor`, `ai-gateway`, the source-scan tests in `schema`), then the backend lint (`pnpm --filter @festgrid/backend lint`, including `lint:invariants`) and `tsc` for the backend and `@festgrid/domain` if its exports are touched (they should not be).
  - [x] 7.2 `git diff <Task 1 commit> -- apps/backend/src/lib/ai-processor/__fixtures__/extraction-request-lock/` is empty; `git diff --stat` lists no `.graphql`, migration, UI or infrastructure file.
  - [x] 7.3 In the Dev Agent Record, list every file that imports `build-gemini-request.ts` and confirm none needed an edit (the callers: `process-ai-job.ts`, `process-extraction-step.ts`, `extract-events-with-gemini.ts`, `extraction-eval-run.ts`, `scripts/poc-ingestion-preview.ts`, `scripts/replay-keywords-oneoff.ts`, `event-category-golden-corpus.live-eval.test.ts`).

### Review Findings

Code review of 2026-11-30, commit range `fd9ec72^..66b3d43` on `claude/slice-c2`, with this story as the spec and the owner's decisions file as given. **Method note:** the three review layers (Blind Hunter on the diff alone, Edge Case Hunter, Acceptance Auditor against the ten ACs and the decisions file) were run **inline, one after another, by a single agent in the review session, not as parallel subagents**. Three subagents were launched first, but the permission layer refused their file reads and their report handback, and that refusal could not be relayed to the owner, so none returned a report; their output was discarded and nothing from it is used. Because the layers share one reader, they are less independent than the workflow intends.

**Own checks:**
- Baseline: the diff of `f9070e5` against `fd9ec72` for `build-gemini-request.ts` is empty, so the Task 1 commit holds the lock test and fixtures on top of the unchanged builder. The lock test was also run with `build-gemini-request.ts` temporarily restored to its `f9070e5` content (restored right after; the working tree was clean before and after): 10 of 10 pass. It passes on the final code with the same fixtures. The fixtures directory is unchanged between `fd9ec72` and `66b3d43`.
- The new and touched tests pass (`extraction-variant`, `extraction-variant-checks`, the single-place ratchet, `extraction-eval-run`, `build-gemini-request`): 111 of 111.
- The diff has no `.graphql`, migration, UI or infrastructure file (the workflow `paths` addition is the owner's). No real caption, name or phone number was found in the fixtures or tests; the prompt text carries its existing generic examples.
- Acceptance Auditor result: all ten ACs and every item of the decisions file are met. One recorded trade-off (below, dismissed).

0 `decision-needed`, 1 `patch`, 2 `defer`, 4 dismissed as noise. All findings are low severity.

- [x] [Review][Patch] The `ExtractionVariant.buildResponseSchema` comment said "A fresh object per call", but the per-event object inside the production schema is one shared module-level constant, so a candidate author following the comment could mutate production's schema [apps/backend/src/lib/ai-processor/extraction-variant.ts:1809] — fixed in the review (comment only; no prompt text, schema field or request byte changed).
- [x] [Review][Defer] The parity check compares property names only: an enum value or type changed on the Gemini side but not in the variant's `validationSchema` passes the check and fails AJV on live answers [apps/backend/src/lib/ai-processor/extraction-variant-checks.ts:1579] — deferred, beyond AC 5; the Story 11.2 live run is the guard, or 11.2 adds enum and type parity.
- [x] [Review][Defer] The shared per-event schema object (`geminiEventResponseSchema`) is mutable across calls and across variants built from the production schema [apps/backend/src/lib/ai-processor/production-extraction-variant.ts:1858] — deferred, pre-existing (same at `f9070e5`); already noted by the dev as a hand-off to 11.2. Registered as `FIND-261130-24y` with the finding above.

Dismissed (4): the size line is logged only when a `variant` is passed, not for a default production run (AC 7 reads "logs once"; the Dev Agent Record documents the reason, an existing test asserts the exact log lines of a default run, and the production figure is pinned by test); two new tests assume the default env values (`8192`, `10`) without pinning them (the same assumption as the existing tests, and no CI or env file sets either variable); the text fixtures would break loudly under CRLF conversion (no `.gitattributes`, CI is Linux, a failure is loud, not silent); the workflow `paths` parser in the ratchet stops at an unexpected line (guarded by the "more than 5 paths read" assertion and by the negative control).

## Dev Notes

### Architecture & UX Gate Findings

- **No gap found (Gate 1, Gate 2, Gate 3).**
- **Gate 1 and Gate 3: already run epic-wide.** `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` (`swept: true`, 2026-11-27, owner answers 2026-11-28) names **no prerequisite story and no infrastructure gap for 11.1**; its prerequisite (Story 0.55) feeds other stories. Its "AC-6, 11.1 and 11.2" correction is carried into this story: build on the existing eval harness (`extraction-eval-run.ts`, the domain `extraction-eval` scorer) and the schema-size helper (`gemini-schema-complexity.ts`), not a second tool (AC 6, 7); the gate must also replay Story 11.8's post-extraction call, which the eval does not score today (that is **Story 11.2's** scope; see "Hand-off to Story 11.2").
- **Lightweight guard (no subagent call):** the scope is one refactor inside the AI-processor, three small backend modules, a harness option and tests. No new external service, queue, Lambda, data entity, column, secret or infrastructure dependency, and no GraphQL surface. The three-queue architecture and the Adapter-pattern AI Gateway are untouched: no new file references the gateway client's call function (`extraction-eval-run.ts` keeps receiving `callGemini` from the script, so the AD-32 ratchet allowlist is not widened; new modules import `GeminiCallRequest` as a type only). No fresh Gate 1 or Gate 3.
- **Gate 2 (UI complexity and reusability): not applicable.** The story has no UI, hook, component or visual scope; no trigger can fire. No split.
- **New prerequisite stories: none. No `sprint-status.yaml` entry and no `epics.md` section added.**

### Design Decisions

The three forks the brief named were put to the owner on 2026-11-30 and are recorded in `_bmad-output/specs/ritual-session-orchestrator/decisions/slice-c2.md` (owner, 2026-11-30). The rest are mechanical consequences, listed so the dev does not reopen them.

- **D1 (owner): a variant is an option on the builder, not a registry.** `variant?` on `BuildGeminiExtractionRequestOptions`, a plain object `{id, buildSystemInstruction, buildResponseSchema, maxOutputTokens?}` (plus `validationSchema`, D2). The production variant is one exported constant and the default. Consequence: candidates (11.4, 11.6, 11.8, 12.2) are built from the production constant by the story or gate that needs them and never ship in the production bundle until promoted; a promoted candidate replaces the production constant's content. A named registry (`--variant stage-v1`) was rejected: every candidate would ship in the Lambda bundle and each story would edit a shared map. `maxOutputTokens` is on the variant because Stories 11.6 and 11.8 re-size the cap (readiness AC-5, spine AD-30 planned amendment) and the gate requires zero output-cap hits.
- **D2 (owner): a variant supplies its own response validation.** The gate scores each arm with that arm's `validationSchema`. Consequence for production: `PRODUCTION_EXTRACTION_VARIANT.validationSchema` is the very object `extractedEventSchema`, asserted by test, so the three production callers keep importing it and nothing changes for them. The parity check (AC 5) is added on top because a hand-built candidate validator can still forget a field and `additionalProperties: false` would drop the answer silently. **Promotion rule for later stories:** when a candidate becomes production, its extension of the AJV schema is folded into `extractedEventSchema` and the production constant takes the candidate's prompt and schema; the lock fixtures are regenerated **in that story**, with the gate report attached.
- **D3 (owner): the size check measures and reports, never fails.** No ceiling constant exists; only the production figure is pinned. The gate (11.2) decides whether a larger schema may ship, on live evidence. Evidence to carry: a bounded array was once unrolled by Gemini into `maxItems` copies of its item schema and a 400 followed (comment above `events` in the schema); 2026-11-10, one added schema field collapsed a multi-event poster into one event in 17-50% of runs while unit tests stayed green (brief of this story); the filter schema's pinned 345 enum values are a different schema's evidence and must not be reused.
- **D4: the builder does not run the checks; the harness does.** Production paths pay nothing and cannot throw from a check. `recordLive` (and Story 11.2's gate through it) refuses a variant with a structure problem before any paid call. A candidate used through the builder directly (a test, a script) is the caller's responsibility; the ratchet and the harness cover the gate path.
- **D5: the glossary stays rendered by the builder and handed in through the context.** It keeps one formatter (AD-44 Rule 4) and every variant sees the same text; a candidate that wants to change the category glossary changes `EVENT_CATEGORY_DEFINITIONS` through its own story, not through a variant.
- **D6: the fixtures hold the full instruction text.** A readable diff on failure is worth the size (about 14 KB per text; two texts plus small request files). The prompt is already public in the source.
- **D7: nothing about the interleaved A/B runner is built here.** The seam makes it possible: two requests for one post differ only in the variant's three fields (AC 3) and `buildExtractionRequestParts` lets 11.2 reuse one fetch-and-blur of the images for both arms, which also keeps the arms' images byte-identical.

### Data Type Compatibility & Migration Requirements

- **Compatibility finding:** no mismatch; **No changes required.** No database column, enum, GraphQL type or shared TypeScript model changes.
- **Impacted contracts:** `BuildGeminiExtractionRequestOptions` (one new optional `variant`), `RecordLiveOptions` (one new optional `variant`), `parseLikePipeline` (one new optional second argument). New backend-only types `ExtractionVariant`, `ExtractionPromptContext`. `GeminiCallRequest` (`gemini-client.ts`) is unchanged and already carries the three fields a variant sets (`systemInstruction`, `responseSchema`, `maxOutputTokens`).
- **Required DB migration changes:** none (no drizzle-kit file, no data migration, no backfill). **Backward compatibility and rollout:** every existing caller passes no `variant` and gets the production variant; the request they send is byte-identical (AC 1); deploys like any backend change with nothing to switch. **Verification:** AC 1's lock, AC 3's field-by-field comparison, AC 4's identity assertion.

### Current code state, what changes, and what must be preserved

Files read in full for this story (all **UPDATE**, none new except the three modules and tests):

- `apps/backend/src/lib/ai-processor/build-gemini-request.ts` (568 lines). **Today:** the per-event schema `geminiEventResponseSchema` (lines 28-98) and `buildGeminiExtractionResponseSchema()` (104-172) sit at module level; `geminiExtractionResponseSchema` is the default-cap copy (176); the function body loads env, renders the glossary once **before** `publishDate` is used (252), builds the instruction as one template literal (261-307) interpolating `allowedTypes`, `categoryGlossary`, `allowedDaysOfWeek`, `allowedGroupingReasons`, `allowedSlideRoles`, `publishDate` and `maxEvents`; then the caption wrapper (309-314), the image de-duplication and cap (321-324), the cover and slide fetch, blur and fallback logic (326-539), and finally the `request` object (541-548): `contents`, `systemInstruction`, `responseSchema: buildGeminiExtractionResponseSchema()` (a **fresh** object per call), `responseMimeType: 'application/json'`, `maxOutputTokens: env.geminiMaxOutputTokens`. **What changes:** the prompt and schema code moves out; the request object is built from `buildExtractionRequestParts`. **What must be preserved:** the key order of the request object (`contents`, `systemInstruction`, `responseSchema`, `responseMimeType`, `maxOutputTokens`), the fresh schema object per call, the dynamic import of `detect-and-blur-faces.js` (production incident 2026-10-04; do not turn it into a static import), the fail-closed blur, `appendSlideImages` and `sendSlidesWithoutCover`, every returned field, and the exports of the two schema names.
- `apps/backend/src/lib/ai-gateway/extraction-eval-run.ts`: `recordLive` builds one request per post and calls it `runs` times, paced; `parseLikePipeline` (79) validates with one module-level validator; `hashPrompt` (108) masks the publish date. **Preserved:** the AD-32 rule that the gateway client is passed in, the blur parity with production (`blurFacesBeforeAi` when on), the `imagesSent !== post.images.length` unavailable rule, the save-after-every-run behaviour, and every existing test.
- `apps/backend/src/lib/ai-gateway/gemini-schema-complexity.ts`: pure measure of enum values, nodes and serialized characters; reused, not copied.
- `apps/backend/src/validation/extracted-event.schema.ts`: `extractedEventSchema` (`additionalProperties: false` at the root, per event and per schedule). Its comments make a model-facing field and its AJV declaration one change; that rule now has a test (AC 5).
- `apps/backend/src/validation/validate.ts`: `compileValidator(schema)` over one shared Ajv instance (`allErrors`, `ajv-formats`); the validator cache in AC 7 wraps it.
- Callers (read, **not** edited): `process-ai-job.ts` (~254), `process-extraction-step.ts` (158; also logs `built.request.maxOutputTokens ?? env.geminiMaxOutputTokens` for cap detection, so the request must keep carrying the cap), `extract-events-with-gemini.ts` (70). Other callers: `extraction-eval-run.ts`, `scripts/poc-ingestion-preview.ts` (calls with an optional blur option, validates with `extractedEventSchema`), `scripts/replay-keywords-oneoff.ts`, `event-category-golden-corpus.live-eval.test.ts`, and the live tests `build-gemini-request.live-*.test.ts`. None passes a variant.
- Existing tests that touch the prompt: `build-gemini-request.test.ts` (asserts `PERFORMANCE` is in the instruction, content shapes, blur cases), `event-category-definitions.ratchet.test.ts` (glossary and tokens in both prompts; keep it green and **do not merge it with the lock**: it protects the definitions source, the lock protects the whole request).

### Project Structure Notes

- All new code is **backend-only** under `apps/backend/src/lib/ai-processor/` (variant modules, checks, lock test and fixtures in `__fixtures__/`, which already exists for the face images). It is **not** placed in `packages/domain`: it needs `ajv` (allowed only in `apps/backend`), the backend env and the backend size helper, and nothing in `apps/web` or `packages/ui` may import it. **Gate 3 cross-check:** no frontend package imports these modules (nothing to wire).
- No state management, no loaders, no i18n keys, no analytics events, no new cloud or external service (so no `SETUP_WALKTHROUGH.md` change), no database schema change (so no drizzle-kit migration).
- Test style: `node:test` with `node:assert`, run through `tsx` by the backend's `pnpm test` (which wraps the suite in the row-count ratchet and needs the local test database; the new tests touch no table). Use `setDetectAndBlurFacesSeam` for the blur cases exactly as `build-gemini-request.test.ts` does, and restore `globalThis.fetch` and the seam in `afterEach`.
- Import paths end in `.js` (ESM), as in the neighbouring files.

### Hand-off to Story 11.2 (so this story leaves the right seam)

- The gate needs, per post, a production request and a candidate request with the **same images**; this story gives it `buildGeminiExtractionRequest(message, { variant })` per arm (two fetches and two blurs) or `buildExtractionRequestParts` over one build (one fetch and blur). Interleaving the calls (arm A run 1, arm B run 1, A2, B2 ...) and the 6+ runs live in 11.2.
- Scoring each arm needs that arm's validator: `parseLikePipeline(text, variant.validationSchema)`.
- The replay of Story 11.8's post-extraction call (readiness AC-6) is **not** covered by this seam: it is a separate request built elsewhere (`generate-location-keywords.ts` today). 11.2 decides whether that call gets its own variant seam or a replay of its own; 11.1 does not touch it.
- The size report of AC 6 is what the gate report must quote for every candidate.

### Previous story intelligence (same epic, same slice pattern)

- Story 11.19's file (read by its section headers): its conventions carry here: one sprint-status key moved by the workflow tools, `scripts/sprint-status-comment-check.py` after the status change, the gate section written as a lightweight decision, docs updated in the same change as the code, and no `epics.md` acceptance wording edited. Its record says the `backlog.yaml` edit was denied in that run: if it is denied again, say so in the completion summary instead of retrying around it.
- Readiness "AC corrections" that apply to this story: only AC-6 (above).

### Git intelligence

- Recent commits touching the builder and the harness: `b622d01` (Stop re-buying Bright Data posts, caption-less posts), `81e89fa` and `866e168` (face-detection downscale and memory log, in the blur path this story must not touch), `aab4f16` and `e490d3a` (Story 10.6a: per-image outcomes; the `imageOutcomes` result field and `unreadOutcome` logic must be preserved), `0d4bece` (the eval blurs faces before images reach the model, as production does, AD-28: the blur-on path is why AC 1 has L6), `7f659d7` (the eval library takes the gateway call from the script; AD-32 ratchet stays untouched). The patterns to copy: change the builder in small steps with its tests green, keep the gateway call injected.

### Latest tech information

No external research needed: no library is added or upgraded (Ajv, `node:test`, `tsx`, `@google/genai` untouched). The only external fact is Gemini's structured-output schema-size behaviour, and it is known only from this repository's own evidence (project-context "Gemini `responseSchema` size is a third limit", 2026-10-30; the `maxItems` bisection comment in the schema). Nothing here can be verified offline, which is why AC 6 reports instead of asserting.

### References

- `_bmad-output/planning-artifacts/epics.md` — Story 11.1 (line ~6452), Story 11.2 (the consumer), Epic 11 header and order.
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` — AD-61 (line ~4038), AD-44 Rule 4 (glossary order), AD-32 (vendor-call wrapper), AD-30 Rule 5 (grouping, `maxExtractedEventsPerPost`).
- `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` — "AC-6, 11.1 and 11.2".
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` — FR141 (line ~1936).
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-11-24-registration-extraction.md` — the proposal's replay-gate sections.
- `_bmad-output/project-context.md` — "Planned changes in flight" block; the Gemini `responseSchema` size rule.
- `docs/infrastructure/extraction-accuracy-eval.md` — the existing eval.
- `_bmad-output/specs/ritual-session-orchestrator/decisions/slice-c2.md` — the owner's decisions for this batch (read only).

## Global Rules References

- [x] `_bmad-output/project-context.md` (read; the "Planned changes in flight: Epic 11 and Epic 12" block applied)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] Architecture spine (`festgrid-architecture-spine.md`: AD-61, AD-44 Rule 4, AD-32, AD-30)
- [x] Infrastructure docs: index read; `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` need no update (no service, queue, Lambda, scraper, database, host or major library changes)
- [x] PRD (`prd.md`, FR141)

## Implementation Plan (Rule-Compliant)

- **File Change Plan**
  - New: `apps/backend/src/lib/ai-processor/extraction-variant.ts`, `production-extraction-variant.ts`, `extraction-variant-checks.ts` (+ `extraction-variant.test.ts`, `extraction-variant-checks.test.ts`).
  - New: `apps/backend/src/lib/ai-processor/build-gemini-request.request-lock.test.ts` and `apps/backend/src/lib/ai-processor/__fixtures__/extraction-request-lock/*` (two instruction texts, one schema text, seven request files).
  - New: the "only place" ratchet test (AC 8).
  - Changed: `apps/backend/src/lib/ai-processor/build-gemini-request.ts` (option, parts call, re-exports; prompt and schema removed), `apps/backend/src/lib/ai-gateway/extraction-eval-run.ts` and its test.
  - Docs: `festgrid-architecture-spine.md` (AD-61), `prd.md` (FR141 marker), `docs/infrastructure/extraction-accuracy-eval.md`, `_bmad-output/project-context.md` (one bullet).
  - Tracking: `sprint-status.yaml` (key `11-1-add-a-prompt-seam-to-the-extraction-request-builder` to `ready-for-dev` by the tool), `backlog.yaml` (append this key to `CC-261124-vjh` `stories:`).
  - **Not touched:** `process-ai-job.ts`, `process-extraction-step.ts`, `extract-events-with-gemini.ts`, `extract-event-data-routes-through-ai-lambda.test.ts`, `validation/extracted-event.schema.ts`, `gemini-client.ts`, `scripts/run-extraction-accuracy-eval.ts`, `packages/domain/src/extraction-eval/*`, any `.graphql`, resolver, migration, UI file or infrastructure file.
- **Rule Mapping**
  - Production request byte-identical, prompt untouched → owner decision 2026-11-30 (decisions file); AC 1, 9; brief (2026-11-10 collapse incident).
  - Glossary before publish date → AD-44 Rule 4; AC 5.
  - One seam as the only place to change prompt or schema → AD-61; epics 11.1 AC 2; AC 8.
  - Build on the existing eval harness and size helper → readiness AC-6; AC 6, 7.
  - No ceiling invented → project-context 2026-10-30; owner decision D3; AC 6.
  - `ajv` only in `apps/backend`; no frontend import; no `packages/domain` placement → package dependency rules; Project Structure Notes.
  - Gateway client stays behind the AD-32 wrapper and is passed into the eval → AD-32; Gate 1 guard.
  - No DB, AWS, writer credential or Gemini call on real posts; no real captions or names in files → decisions file (every story in the batch); Task 1.1 fixtures.
  - Planning isolation: this story file is the only planning output; code lands in the dev-story step.
- **Verification Plan**
  - Unit: the lock test (7 cases), variant and checks tests, the harness tests (stub `callGemini`), the ratchet.
  - Static: backend `tsc`, `pnpm --filter @festgrid/backend lint` including `lint:invariants`.
  - Evidence: the lock test is green on the unchanged builder at the Task 1 commit and on the final code with the same fixtures; one deliberate one-character prompt change fails it (Task 1.4); the production size figure printed by the harness equals the pinned one; the extraction-eval CI replay of the synthetic set shows the unchanged prompt hash.
  - No live call: nothing in this story calls Gemini (owner decision for the batch).

## Pre-Coding Approval Gate

- [x] Scope confirmation (the ten acceptance criteria; the prompt text, schema fields, env, GraphQL, UI and migrations stay out; Story 11.8's post-extraction call stays out)
- [x] Architecture and boundary confirmation (backend-only modules in `ai-processor/`; `ajv` stays in `apps/backend`; the AD-32 gateway client is still injected; no `packages/domain` placement)
- [x] Testing plan confirmation (Task 1 lock first, in its own commit; Tasks 2.4, 3.2, 4.2, 5.1)
- [x] Design Decisions D1 to D3 are the owner's (decisions file, 2026-11-30); D4 to D7 confirmed
- [x] Explicit human approval state: **APPROVED** by the owner in the orchestrator session, 2026-11-30 (decisions file `slice-c2.md`: D4 to D7 as written, plus the AC 9 addition about the workflow `paths`)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted (Gate 1 and 3: epic-11 sweep, no 11.1 prerequisite; Gate 2: not applicable, no UI)

## Testing Requirements

- [x] Unit tests: variant parts, production variant identity with `extractedEventSchema`, structure checks with negative controls, size report, pinned production figure, harness variant option and `parseLikePipeline` schema argument.
- [x] Lock test: seven input cases, whole serialized request, green on the unchanged code before the refactor and on the final code.
- [x] Source-scan ratchet with positive confirmation and negative control.
- [x] Integration tests: none needed (no database, no network, no AWS; fetch and the blur seam are stubbed). The backend suite still runs under the row-count ratchet and must not leak rows.
- [x] Component, accessibility and E2E tests: none (no UI).

## Deliverables Checklist

- [x] Lock fixtures and test committed first, from the unchanged code
- [x] `extraction-variant.ts`, `production-extraction-variant.ts`, `extraction-variant-checks.ts` with tests
- [x] `variant?` option on the builder; production default; callers unedited
- [x] `recordLive` runs a variant; `parseLikePipeline` takes a validation schema
- [x] "Only place" ratchet
- [x] AD-61, FR141 marker, eval docs and project-context bullet updated
- [x] Dev Agent Record filled in (caller list of Task 7.3, the re-measured production size)

## Out of Scope

- Any change to the prompt text, a schema field, an enum, `maxOutputTokens`'s value or an env variable (Stories 11.4, 11.6, 11.8, 12.2 do that, each through this seam and the gate).
- The replay release gate itself: the interleaved A/B runner, six or more runs, the fresh caption set, the pass criteria and the report (Story 11.2, local slice L2).
- A seam or replay for Story 11.8's post-extraction call (Story 11.2 and 11.8 decide).
- A named variant registry or a `--variant` flag on the eval script (rejected in D1).
- A size ceiling, in any form (a gate decision in Story 11.2).
- Changing the recorded-run format or the domain scorer in `packages/domain/src/extraction-eval/`.
- Any migration, GraphQL or UI change; any production data change; any Gemini call on real posts.

## Definition of Done

- [x] All acceptance criteria satisfied
- [x] Required tests passing (`ai-processor`, `ai-gateway`, source-scan tests)
- [x] Lint (including `lint:invariants`) and type checks passing for `apps/backend`
- [x] Task 1's fixtures unchanged since their commit; the lock green on the final code
- [x] No GraphQL schema or codegen diff; no migration file; no UI file
- [x] Docs of AC 10 updated in the same change
- [x] Committed on `claude/slice-c2` (never on master, never merged by an agent), with the sprint status moved by the workflow tools

## Completion Status

- [x] Implemented, status `review` (2026-11-30)

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation)

### Debug Log References

- 2026-11-30, offline, from the unchanged code (`measureGeminiSchemaComplexity(buildGeminiExtractionResponseSchema())`, no database, no AWS, no Gemini): `{"enumValues":52,"nodes":51,"serializedChars":2595}`. Re-measure in Task 1.3 before pinning.

### Implementation Plan

Task 1 first, from the unchanged builder: the lock cases (`build-gemini-request.request-lock.cases.ts`, shared by the test and by whoever regenerates fixtures in a later story) were run once through a throwaway capture script kept in the scratchpad (not in the repo) to write the fixtures. The lock test was then proven to bite (one prompt character changed locally, all cases failed with the AC 1 message, reverted) and committed alone as `fd9ec72`. Then the refactor: the prompt template, `geminiEventResponseSchema` and `buildGeminiExtractionResponseSchema` were cut by line range with a script and pasted into `production-extraction-variant.ts` (no re-typing); the template's four enum-derived lists are computed inside that module, while `publishDate`, `maxEvents` and the glossary come from the context. The builder renders the glossary once, calls `buildExtractionRequestParts`, and keeps the request object's key order. The lock was re-run after the refactor with unchanged fixtures.

Design points, as decided by the owner (decisions file): variant as an option on the builder, with its own `validationSchema`; the size check reports and never fails, no ceiling constant; D4 to D7 as written.

Decisions taken inside the story's room, for the reviewer:
- `recordLive` always runs the structure check (production included: free, and it cannot fail), but logs the size line only when a `variant` was passed explicitly: an existing test asserts the exact log lines of a default run and the story says existing tests stay untouched.
- The size report line prints the delta in serialized characters (`+<delta> vs production`); the report object carries all three per-field deltas.
- The lock and the harness test share a made-up candidate from `extraction-variant.test-support.ts` (a non-test file name on purpose; it holds no prompt text).
- AC 9 addition (owner): `.github/workflows/extraction-accuracy-eval.yml` `paths` gets `apps/backend/src/lib/ai-processor/*extraction-variant*.ts`; `extraction-prompt-single-place.ratchet.test.ts` also fails when a file holding the prompt or schema is not covered by that list (negative control included).

Finding for Story 11.2 (not fixed here, outside scope): `buildGeminiExtractionResponseSchema()` returns a fresh top-level object, but `events.items` is the module-level `geminiEventResponseSchema` constant, shared across calls. A candidate that mutates a nested node of a schema it took from the production variant would change production's schema in the same process. The tests deep-copy before mutating; a candidate must do the same (or build its own schema).

### Completion Notes List

- All ten acceptance criteria implemented. The production request is byte-identical: the seven-case lock (`build-gemini-request.request-lock.test.ts`) is green on the unchanged code (commit `fd9ec72`) and on the final code with the same fixtures (`git diff fd9ec72 -- .../__fixtures__/extraction-request-lock/` is empty).
- Production schema size re-measured offline (Task 1.3): `{"enumValues":52,"nodes":51,"serializedChars":2595}`, equal to the story's figure; pinned in `extraction-variant-checks.test.ts` as a lock, not a limit. No ceiling constant exists.
- Verification Plan commands run by me and exit 0: `pnpm lint` (includes `lint:invariants`; 8 of 8 tasks), `pnpm build` (8 of 8; the first run's `web#build` failed with no diagnostic and did not reproduce: `pnpm --filter web build` passed alone and the unfiltered build passed on the rerun), `tsc --noEmit` for the backend, and the targeted backend tests (below).
- Test result (2026-11-30, local seeded database): `pnpm turbo run test --filter=backend -- 'src/lib/ai-processor/*.test.ts' 'src/lib/ai-gateway/*.test.ts'` exits 0 with 596 tests, 592 passed, 0 failed, 0 cancelled, 4 skipped (the skips are existing tests). The lock, variant, checks, single-place ratchet and the new `recordLive` variant tests are all in that run and pass. The foreign-key and 403 lines in that log are logged errors from existing tests, not failures. **The full backend suite was not run in this cloud session (time limit); CI covers it.** The earlier unfiltered run's output was lost with the previous session and is not relied on.
- No Gemini call, no database write, no AWS, no real caption: all inputs are made up, and the fetch, the blur seam and `callGemini` are stubs.
- Callers of `build-gemini-request.ts` (Task 7.3), none edited: `process-ai-job.ts`, `process-extraction-step.ts`, `extract-events-with-gemini.ts`, `scripts/poc-ingestion-preview.ts`, `scripts/replay-keywords-oneoff.ts`, `event-category-golden-corpus.live-eval.test.ts`, `build-gemini-request.live-*.test.ts`, `build-gemini-request.test.ts`, `process-ai-job.cc024-grouping.test.ts`, `extract-event-data-routes-through-ai-lambda.test.ts`. The one importer edited is `ai-gateway/extraction-eval-run.ts`, for AC 7 only. Other files only mention the name in comments (`event-category-definitions.ratchet.test.ts`, `render-event-category-glossary.ts`, `build-filter-extraction-request.ts`, `instagram-adapter.ts`, `extracted-event.schema.ts`, `lambda-sharp-isolation.test.ts`, `build-instagram-permalink.ts`).
- `backlog.yaml` was not edited by this run (the File Change Plan lists it; the story creation run owns it).
- `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md`: no update needed (no service, queue, Lambda, scraper, database, host or library change).

### File List

New:
- `apps/backend/src/lib/ai-processor/extraction-variant.ts`
- `apps/backend/src/lib/ai-processor/production-extraction-variant.ts`
- `apps/backend/src/lib/ai-processor/extraction-variant-checks.ts`
- `apps/backend/src/lib/ai-processor/extraction-variant.test.ts`
- `apps/backend/src/lib/ai-processor/extraction-variant-checks.test.ts`
- `apps/backend/src/lib/ai-processor/extraction-variant.test-support.ts`
- `apps/backend/src/lib/ai-processor/extraction-prompt-single-place.ratchet.test.ts`
- `apps/backend/src/lib/ai-processor/build-gemini-request.request-lock.test.ts`
- `apps/backend/src/lib/ai-processor/build-gemini-request.request-lock.cases.ts`
- `apps/backend/src/lib/ai-processor/__fixtures__/extraction-request-lock/` (`instruction-default.txt`, `instruction-L2.txt`, `response-schema.json`, `request-L1.json` to `request-L7.json`)

Changed:
- `apps/backend/src/lib/ai-processor/build-gemini-request.ts`
- `apps/backend/src/lib/ai-gateway/extraction-eval-run.ts`
- `apps/backend/src/lib/ai-gateway/extraction-eval-run.test.ts` (tests appended only)
- `.github/workflows/extraction-accuracy-eval.yml`
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (AD-61)
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` (FR141 marker)
- `_bmad-output/project-context.md` (one bullet)
- `docs/infrastructure/extraction-accuracy-eval.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (by the workflow tool)
- this story file

### Change Log

- 2026-11-30: story created (bmad-create-story); owner decisions D1 to D3 from `decisions/slice-c2.md`.
- 2026-11-30: implemented (bmad-dev-story): lock first (`fd9ec72`), variant seam, structure and size checks, harness `variant` option, single-place and workflow-paths ratchet, docs; status review.
