---
baseline_commit: 018fb7b94c61808fe020ea643b88daa39cecb5b9
---

# Story 11.38: Measure how precisely the post-extraction call can tell a public-service post, read-only (POC)

## Story Details

- **Epic:** 11 (Extraction and honest dates)
- **Story ID:** 11.38 (sprint-status key `11-38-measure-how-precisely-the-post-extraction-call-can-tell-a-public-service-post-read-only-poc`)
- **Status:** done (the build, Tasks 1 to 8, is done; the owner steps O1 to O6 are done, 2026-12-26, verdict A; set done on the owner's instruction, 2026-12-27)
- **Process tier:** Small (a read-only script and its test; no database write, no schema, no production prompt, no fingerprint). **Where:** local, slice L15 (the production reads and the model run are done by the owner's local session, one step at a time, each with the owner's go-ahead; the pipeline session never connects to production and never makes a model call). **Depends on:** nothing.
- **Created:** 2026-12-25 (bmad-create-story, `claude-sonnet-5-5`). Decisions file (tracked source): `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-38.md` (sections "For every story in this batch", "Shared references", "Story 11.38").
- **Source documents:** `epics.md` "Story 11.38" (the acceptance criteria are the contract), "Story 11.39" (the reader of the verdict), "Story 11.29" group G4 (the reader of the cue list); `sprint-change-proposal-2026-12-25-public-service-event-type.md` (backlog `CC-261225-sda`) Sections 2, 3 and 6; `apps/backend/scripts/measure-month-dates.ts` and `measure-core-name-dedup.ts` (the patterns, Stories 11.36 and 11.32). Read only, never edited here: the post-extraction prompts, schemas and call (`post-extraction-prompts.ts`, `post-extraction-call.ts`), `extraction-fingerprints.ts`, the main prompt, AD-44, AD-60, AD-61, the PRD.
- **Owner decisions that bind this story:** only the `PUBLIC_SERVICE` type, no `Youth & Student` category, displayed mixed, a vehicle-tax discount may be `PROMOTION` and `PUBLIC_SERVICE` together, the POC comes first (owner, 2026-12-25); the `PUBLIC_SERVICE` backfill is group G4 of Story 11.29; the name is `PUBLIC_SERVICE`, not `ANNOUNCEMENT`; the script has **no `--dry-run` flag**, any step that costs money needs an explicit flag, and the argument parser refuses unknown arguments (standing rule since 2026-12-13); the owner labels the posts before any model result is opened and no session writes or guesses a label; the story file has a `Production run record` holding hashes, cost and the verdict only. Two further owner answers at story creation (2026-12-25, `AskUserQuestion`) fixed the decision rule; `epics.md` Story 11.38 carries them.
- **Delivery (owner, standing rules):** one pull request, merged by the owner, never by hand and never with `--merge`; merge `origin/master` before every push; the story is never set to `done` by an agent. The diff changes `apps/backend/scripts/` only (two new files), so the merge deploys nothing that runs in production (no Lambda imports the script).
- **Two parts, two owners of the work:** the **build** (Tasks 1 to 8, the dev agent, offline, local Postgres, a stub model, fictional fixtures) and the **owner's run** (section "Owner steps": production reads and one paid model run, by the owner's local session with a go-ahead per step). The dev agent never connects to production, never reads `.env.local`, never holds a Gemini key, never makes a real model call, and leaves the owner steps unticked.

## Story

**As a** visitor, **I want** a notice such as a SIM service change, a road closure, a vehicle-tax discount or a toll opening to be recognised as a public service, **So that** the type is added to the right posts and not to promotions that merely mention a government body, and Story 11.39 builds the wording that was measured, not a guess.

## Acceptance Criteria

AC 1 to 5 are the five criteria of `epics.md` (AC 3 with the owner's two answers of 2026-12-25). AC 6 to 13 fix meanings the epic leaves open, from the rules of this repository and the proposal (marked *derived*); "Meanings fixed at story creation" in Dev Notes records them for the owner to confirm at the Pre-Coding Approval Gate.

**The draw and the blind labelling (AC 1)**

1. **A POC script that draws, writes private files, and waits for the owner's labels.** `apps/backend/scripts/poc-public-service-call.ts` (new) has a mode `sample --seed <integer> --out <directory>` that runs its production reads in `runInReadOnlyTransaction` (`apps/backend/src/lib/events/dedup-review-export.ts`) after `assertRoleBypassesRls`, writes **only** to a directory outside the repository or inside a gitignored `private/` folder (`isAllowedOutputDirectory`, imported from `measure-core-name-dedup.ts`, not copied), and draws with a fixed seed (`seededRandom`, imported) the candidate posts and controls of AC 10. It writes three files with the `wx` flag: a **labels file** (`index`, `post_url`, `event_names`, `label` empty; nothing else), an **inputs file** (JSON lines: `index`, `caption`, `event_names`) and a **counts file** (a first line with the seed, sizes and generation instant, then per index the group, stratum, arm `S` or `X`, number of events, cue group and post id). The owner labels each post `PUBLIC_SERVICE`, `NOT` or `UNSURE` **before any model result exists**. The step prints the seed, the two sample sizes, the sha256 of the candidate list and the **sha256 of each file**, and nothing else from the database. The story records the labels file's sha256 **after labelling and before the model run** (Owner steps).

**The two candidate wordings (AC 2)**

2. **Arms P, A and B are run on the labelled posts, offline, on the owner's key.** A mode `run` sends, for every labelled post, three text-only requests built from the production second call (arm S for a post with one stored event, arm X for two or more): **P** the production wording unchanged; **A** the production wording plus a required boolean `publicService`; **B** the production wording with a seventh `participationMode` value `inform`. The production texts and schemas are **imported** from `post-extraction-prompts.ts` and edited **in memory** by exact-once substitutions (a substitution that matches zero or two places throws before any request); the frozen file is never edited. The three wordings are fixed in the build, printed by `plan` with their sha256, and recorded in the story before the run.

**The decision rule (AC 3)**

3. **The rule is fixed before any result is opened, and applied by code.** A mode `decide --labels <file> --counts-file <file> --answers <file>` joins the three files on `index` (strict parsers) and prints counts only. It applies the decision rule of `epics.md` Story 11.38 and prints one verdict: **A**, **B**, `NEITHER QUALIFIES: STOP AND ASK` (the story reports and Story 11.39 does not start), `INSUFFICIENT LABELS` (treated as "neither qualifies": stop and ask) or `INCOMPLETE` with the missing count (a missing answer cell is never scored as zero). `UNSURE` is counted apart.

**The record and the G4 cue list (AC 4)**

4. **The story records the verdict, the cost and the G4 cue list hash.** The Production run record holds the chosen wording, the cost (tokens and US dollars from the prices the owner passes) and, from a mode `keywords` (read only, counts only, on **active** events), the size of Story 11.29's group G4 with the cue list's sha256. The G4 list (AC 12) is revised only **before** that count is opened.

**Tests and scope (AC 5)**

5. **Offline tests with fictional fixtures; nothing else changes.** `apps/backend/scripts/poc-public-service-call.test.ts` (new) covers the counting, the draws, the parsers, the request builder, the run loop with a stub model, and the decision rule, with local-Postgres fixtures for the two readers. **No file under `apps/` other than the script and its test changes**; nothing under `packages/`; no production prompt, schema, fingerprint, migration, GraphQL or workflow change.

**Safety and shape (derived)**

6. **No `--dry-run`; strict arguments; exit codes.** The argument parser (`node:util` `parseArgs`, `strict: true`) refuses an unknown mode, flag or positional with exit code 2; it has **no `--dry-run`**. `plan` is a separate offline mode (no key, no request). Exit 0 on a completed run, 1 on a failure, 2 on a refusal (no `DATABASE_URL` for a production mode, a role that cannot bypass RLS, an `--out` inside the repository outside `private/`, a missing or invalid `--seed` (integer 0 to 4294967295), an existing sample file, a missing key, a missing `--max-requests`). Arguments are validated before any connection or request; the module imports no connection and no Gemini client at load (both only under `require.main === module`, the client by dynamic import as `run-extraction-replay-gate.ts` does).
7. **Counts only on stdout; no secret anywhere.** stdout, stderr and thrown messages never carry a caption, event name, post URL, id, account name, key or database URL; a database error prints its class and SQLSTATE only (`describeUnexpectedFailure`), a model error its class name and HTTP status only. The only strings printed from the database are members of closed lists. A test feeds fixtures whose captions, names and URLs carry a marker string and asserts the marker appears in no printed line and in the files only where AC 1 allows it.
8. **No write, and no change outside the script.** The script holds no `INSERT`, `UPDATE`, `DELETE` or DDL (a source-scan test), the transaction is read only (a test proves a write inside it fails with SQLSTATE 25006), and the diff changes no other file under `apps/`.
9. **A paid step is explicit and bounded.** `run` refuses without `EXTRACTION_EVAL_GEMINI_API_KEY` in the environment (never a flag, never printed), without `--max-requests <n>` (no default), without `--usd-per-million-input` and `--usd-per-million-output` (no default: prices drift), and when the labels file has a blank label or a hash that differs from `--labels-sha256` if the owner passes it. It stops at `--max-requests` and keeps the answers (a file opened append-only, one line per finished cell); a second call with the same files **continues** (done cells are skipped); a 429 or 503 run of three in a row stops with the file kept. The model is `EXTRACTION_FROZEN_MODEL` (`extraction-fingerprints.ts`, imported), the spacing `--interval-ms` defaults to 4200. One run per arm and post (at most 180 requests for 60 posts); the six-run, interleaved measurement is Story 11.39's gate, not this POC. The answers file stores the parsed enum or boolean per event, the finish reason and the token counts, **never the model's text**.
10. **Sample definition (derived).** *Unit:* a post. The population, the candidate draw (posts matching the candidate list of AC 12, with a seeded fill from typed posts when too few match, owner 2026-12-25), and the control strata are as the owner approved at the gate; a filled post is recorded with the stratum `fill-other` or `fill-civic` and the cue group `none`, and is never also a control. Both draws are shuffled before the `index` is assigned, so the order carries no group information.
11. **Probable error shares (derived).** For each wording, `decide` prints the false positives by origin and the false negatives split by the current answer of arm P for the same post.
12. **Two keyword lists and the `keywords` mode (owner, 2026-12-25).** Two exported constants, fixed by the owner and changed only by the owner: `PUBLIC_SERVICE_G4_CUES` (the **G4 cue list**, Story 11.29 group G4; used by mode `keywords`) and `PUBLIC_SERVICE_CANDIDATE_CUES` (the **candidate list**; used by mode `sample`, on the caption and the stored event names). The candidate list is built from the G4 list by spread, so the G4 list is a subset of it by construction; a test asserts the subset.
    - The mode `keywords` runs in `runInReadOnlyTransaction`, selects active events with `buildActiveEventCondition(nowIso, events)` and matches the **G4 list only** against stored event fields (never a caption), and prints counts and the sha256 of the canonical **G4** list (the hash recorded before the count; the candidate list has its own hash, printed by `sample`). The matcher is a local pure function: Story 11.29 writes the shared cue function in `packages/domain`; this script does not import from it and it does not import from this script.
13. **Time and determinism (derived).** Every function that reads the clock takes `now` as a parameter; both draws are a pure function of the sorted candidates and the seed; the same data and seed give the same samples.

## Tasks / Subtasks

- [x] **Task 1: Pure core: cues, draw, arms (AC 1, 10, 12, 13)**
  - [x] 1.1 `PUBLIC_SERVICE_G4_CUES` and `PUBLIC_SERVICE_CANDIDATE_CUES` (the candidate list is built from the G4 list), `matchCueGroups(text, list)`, `cueListSha256(list)`.
  - [x] 1.2 Row types (`PostRow`: id, url, caption, events with name and types) and `drawCandidates(rows, seed)`, `drawControls(rows, seed)` (AC 10), `assignIndexes(...)` (final shuffle), `postArm(eventCount)`.
  - [x] 1.3 `buildArmRequest(arm: 'P' | 'A' | 'B', post)` returning `{ systemInstruction, responseSchema, contents, maxOutputTokens }` for S and X from the imported production constants, with `replaceOnce` (throws on zero or two matches); `describeWordings()` for `plan` (the three system texts' sha256, nothing else).
- [x] **Task 2: Readers (AC 1, 8, 12)** reader functions over a `DbExecutor`, written with Drizzle table objects: the candidate-population read and the active-event cue read (`events`, `schedules` titles). No account table, no `date_precision`, no `links` column.
- [x] **Task 3: Files (AC 1, 7, 11)** `writeSampleFiles(dir, files, repoRoot)` (`isAllowedOutputDirectory`, `wx`, cleanup of earlier files on a later failure, every TSV cell with tab, CR, LF, U+2028 and U+0085 replaced by a space and a leading `=`, `+`, `-` or `@` prefixed by `'`, sha256 returned), the inputs JSON lines writer, strict parsers `parseLabels` (a leading BOM stripped; labels `PUBLIC_SERVICE`, `NOT`, `UNSURE` in any case; a blank, unknown or repeated label or index refused naming the index only), `parseCountsFile`, `parseInputs`, `parseAnswers`.
- [x] **Task 4: The run loop (AC 2, 9)** `runArms({ inputs, labels, callGemini, apiKey, maxRequests, prices, intervalMs, sleep, now, answersPath })`: order interleaved by post (P, A, B for one post, then the next), skip done cells, stop at the budget or at three 429/503 in a row, parse each answer through the arm's expected shape (a malformed answer is recorded as `malformed`, a missing cell is never zero), append-only answers file, token and cost totals.
- [x] **Task 5: The decision (AC 3, 4, 11)** `decide(...)` with the verdicts, `INSUFFICIENT LABELS`, `INCOMPLETE`, the error shares, and `formatDecision(...)` (counts only).
- [x] **Task 6: The entry point (AC 6, 7, 9)** `parseArgs` for `sample`, `plan`, `run`, `decide`, `keywords` (no `--dry-run`, unknown input exits 2), `DATABASE_URL` from the environment only for the two production modes, `runPoc(io)` with injected `readOnly`, `callGemini`, `now`, `sleep`, `log`, `error`; the real connection and the dynamic import of `callGeminiGenerateContent` only under `require.main === module`; `process.exitCode`, not `process.exit` straight after a log. `prepareEvalEnv` (from `extraction-eval-run.ts`) sets the placeholder variables the client reads.
- [x] **Task 7: Tests (AC 1 to 13)** in `apps/backend/scripts/poc-public-service-call.test.ts`, as Testing Requirements lists. Run through the repository's check tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw pnpm; rebuild the `packages/domain` and `packages/database` dist first; compare failures with `mailbox-runner/test-baseline.json`.
- [x] **Task 8: Dev notes and records.** Record in the Dev Agent Record the exact command lines the owner runs (every mode), the printed output shape, the two keyword lists' hashes, the three wording hashes and every meaning the code had to fix beyond this story's list. Edit no other file.

### Owner steps (not for the dev agent; the owner's local session, a go-ahead per step; production reads are read only)

The order is fixed: **no model result exists before the labels do**, and the G4 cue list is frozen (its hash recorded) before the count.

- [x] **O1. Sample** (`sample --seed <n> --out <repo>\private\public-service`, from the owner's machine with the `backup_ro` login as `DATABASE_URL` for that one command). Record the seed, the two sizes and the sha256 of the three files (counts only).
- [x] **O2. Blind labelling (owner, 2026-12-25).** The owner gives each label (`PUBLIC_SERVICE`, `NOT` or `UNSURE`) **in chat**, as an index plus the post URL plus a few words (post URLs are shown in chat only, never in a repository file), and the owner's local session copies each answer **verbatim** into the `label` column of the labels file. **No session guesses, infers or fills a label the owner did not give**; a post the owner has not answered stays blank, and `run` refuses a blank label. The counts and inputs files are not opened, and `run` is not started, before the labels are complete. Recompute the labels file's sha256 and record it **before** O3.
- [x] **O3. Plan and run** (`plan`, then `run` with the key in the owner's shell, `--max-requests`, the two prices; offline from the database). Record the three wording hashes, the requests, tokens and cost (counts only).
- [x] **O4. Decide** (`decide`, local files only). Record the verdict. A `NEITHER QUALIFIES` or `INSUFFICIENT LABELS` stops the story and goes to the owner.
- [x] **O5. Keywords** (`keywords`, same login and route, after a go-ahead, **after** the sha256 of the **G4 list** is recorded here).
- [x] **O6. Hand-off.** Tell Story 11.39's creator the verdict and Story 11.29's creator the G4 cue list and its size; no other document is edited by this story.

## Production run record

Hashes, cost and the verdict only (no URL, name, caption or id). To be filled by the owner's session.

- **O1 (sample):** the first sample (seed 20261225) was discarded on 2026-12-25 before any label and any model result; nothing from it is used. Second sample: seed 20261225; candidate list sha256 `19558aab1d55132d0a1449ce7c51589f83ebeb69dd9a7e3990c3a32f558e3f08`; sha256 labels `a07831272167dee49d1e8fc8c1fd4cd5fa62c5578505229d66e4cb3e07bee061`, inputs `437fddb117dc3fc4d6cc28a838c00059dfe220fa0e1fe0c15b5d45393735b2ee`, counts `937cd8768084bc2f4fef35497eba0ac3b1e6d6f8a08a27943db318bc2e9580d1`.
- **O2 (labelling):** all labelled by the owner in chat; labels sha256 `494ec657c539a33eaae051d838f4cfd7bf118500d2a652aadc993fd5c529e538` (after the owner changed one label, before any model result).
- **O2 (final sample, locked before O3):** the second sample plus 6 posts the owner added (below); all labelled by the owner; sha256 labels `30d08735d788e32515c2247d50aefd11ac7a6ed10fe1592470833302d58ee301`, inputs `9ce679c533c5f85b12da2963fdde786d12217f7c4faa12a2086d940e77a09c9f`, counts `aee51189196601563edd9d9cdfe8a6c5cb40ea228a0e4dadfbe0d5a24e3f9845`.
- **O3 (run, 2026-12-26, final sample):** script commit `a8555e23ad8e8546d95491b4b9881710069f3ee0`; model `gemini-3.5-flash-lite`; wording sha256 P `001c8b1563098fa11cae0edb2a85f2781dd1574157f924afa66b7948d660646d`, A `354985b3f669a6edbab4c9248fee4d9f2e6763ad540729102bf11e97a017ab40`, B `2e28269fed3be09b0f8ca4f894674c7b2497aee8a956a2763c1d994b9cdadd20`; cells answered 198 of 198; requests sent by the script 217 (one refused for a badly read key, two stops on the free-tier daily request limit, then the finishing run), plus one quota check outside the script; tokens in 365628, out 23455, thinking 0; cost US$ 0.17 at US$ 0.30 and US$ 2.50 per million; answers sha256 `62a214f3af4e5eb1e8dcf5c0ab579dc8638b7effa0f62f7da4ef3bf42b019f80`.
- **O4 (decision, interim, second sample):** `INSUFFICIENT LABELS`. No model run. The candidate list was then extended (below); no new draw was made, the owner added 6 posts to the second sample by hand (below).
- **O4 (decision, final sample, 2026-12-26):** **verdict `A`**.
- **O5 (G4):** G4 cue list sha256 `fbed4d729cdcdc6f384b8da89a0a99ed8a6c9f3ccc280a5a03864d45785d74e6` (recorded before the count); candidate list sha256 of the draw `19558aab1d55132d0a1449ce7c51589f83ebeb69dd9a7e3990c3a32f558e3f08` (the extended list `0f2f955c3a8e319e15fd2ab1f69f5b2956f5edbc3de4268b5fd2e2aed262aaab` drew nothing); counted 2026-12-26.
- **O6 (hand-off):** for Story 11.39: verdict `A`, a required boolean `publicService`, with the caveats the owner read under O4. For Story 11.29 group G4: the G4 cue list (AC 12, sha256 under O5) and its size. No other document was edited.

## Dev Notes

### Architecture and technical constraints

- **A local, owner-run operator script, not application code.** It lives in `apps/backend/scripts/` beside `measure-month-dates.ts` (Story 11.36, the pattern: pure counting and drawing functions over plain rows, thin readers over a `DbExecutor`, a `run...(io)` with injected dependencies, the real connection only under `require.main === module`). No Lambda imports it. **Nothing here belongs in `packages/ui` or `packages/domain`**: it is not reusable production logic. The cue list that Story 11.29 needs is written there as its own exported list and function; this script's copy is a measurement artefact and the two are not linked.
- **Reuse, never re-implement:** `runInReadOnlyTransaction`, `assertRoleBypassesRls`, `DedupReviewRoleError` (`dedup-review-export.ts`), `describeUnexpectedFailure` (`dedup-review-failure.ts`), `buildActiveEventCondition` and `activeOnly` (`@festgrid/graphql-select`; never a hand-written `isNull(events.deletedAt)`, the backend `lint:invariants` pass fails on it), from `./measure-core-name-dedup.js`: `isAllowedOutputDirectory`, `seededRandom`, `UsageError`, `RefusalError`, `EXIT_OK`, `EXIT_FAILED`, `EXIT_REFUSED` (that file is **not edited**), the production prompt constants and schema builders and `postCallMaxOutputTokens` (`post-extraction-prompts.ts`), `EXTRACTION_FROZEN_MODEL` (`extraction-fingerprints.ts`), `prepareEvalEnv` (`extraction-eval-run.ts`). The Gemini client `callGeminiGenerateContent` is imported only inside the entry point, dynamically, as `scripts/run-extraction-replay-gate.ts` does (AD-32 check C scans `apps/backend/src` only; the script is outside it).
- **The frozen prompts stay frozen.** `post-extraction-prompts.ts` carries "NEVER edit a text or a schema here" (the fingerprint ratchet). The three wordings are built **in memory** from its exports by `replaceOnce`; a test asserts that arm P equals the imported production text and schema byte for byte, that arms A and B differ from it only by the listed substitutions, and that the imported constants are unchanged after the builder ran (no mutation: `buildPostCallSchemaS()` returns a fresh object, the builder must not edit a shared one). **No production prompt, schema, fingerprint or ratchet literal changes.**
- **Privacy (public repository).** Captions, post URLs and event names exist only in the three private files and in the model request (the production pipeline already sends the same caption to the same vendor); the story, the test, comments and logs hold none (fictional fixtures: `Fixture Notice 2090`, `https://example.test/p/...`, dates in 2090 and 2020). The answers file keeps no model text. The post URL of a post is `posts.post_url`.
- **Role and connection.** The `backup_ro` login (BYPASSRLS, read only; `docs/infrastructure/3-database.md`), from the owner's machine for one command at a time, as in Stories 11.32 and 11.36. `readonly_2` returns 0 rows since migration 0084, which is why the RLS refusal exists. The link is slow: expect minutes. **The model run** uses the owner's key in the owner's shell (`EXTRACTION_EVAL_GEMINI_API_KEY`, the replay gate's variable); the Gemini free tier is about 15 requests a minute and about 200 a day (`backend-database.md`): 180 requests fit one day, a 429 stops the run and `run` continues the next time.
- **State management and loaders:** none (no UI). **No analytics events**, **no locale keys**, **no cloud or external service set up** (the Gemini key is the owner's own, `SETUP_WALKTHROUGH.md` is not touched), **no schema change** (no Drizzle-kit migration; AD-3 is not triggered), **no GraphQL change**.

### Meanings fixed at story creation (the owner confirms or corrects them at the Pre-Coding Approval Gate)

Eleven meanings fill places the epic leaves open (the per-post unit and label, the population, the two keyword lists, the controls and hard negatives, what the request carries, one run per arm, the decision limits, the tie, the wordings, the error shares, the cost). The owner confirmed them at the gate, with meaning 3 changed to two keyword lists (AC 12). Those with an operational effect:

5. **Locations are not sent.** The request is smaller and not byte-identical to production's; Story 11.39's gate runs the full request on real posts.
6. **One run per arm and post.** The POC measures wording, not variance; Story 11.39's gate runs six interleaved runs. At most 180 requests.
9. **Wordings.** The dev writes the exact sentences in the style of the existing text, the script prints their hashes, and the story records them before the run. They are not edited after a result is opened.
11. **Cost.** Tokens from `usageMetadata` (`thinkingTokens` billed as output), dollars from the two prices the owner passes; the script holds no price table.

### Current state of the files this story changes (read at story creation, against `origin/master` `018fb7b9`)

No existing file is modified except this story's record files. Two new files: `apps/backend/scripts/poc-public-service-call.ts` and `apps/backend/scripts/poc-public-service-call.test.ts`. Read-only references:

- `apps/backend/src/lib/ai-processor/post-extraction-prompts.ts`: `POST_CALL_S_SYSTEM`, `POST_CALL_X_SYSTEM`, `buildPostCallSchemaS()`, `buildPostCallSchemaX(names)`, `PARTICIPATION_MODE_ENUM` (module-private), `postCallMaxOutputTokens('S' | 'X', items)`.
- `apps/backend/src/lib/ai-processor/post-extraction-call.ts`: the request shape, `ask()` (`responseMimeType: 'application/json'`), `setNaming` (the one place `participationMode` is read). Not edited; the builder copies the shape.
- `apps/backend/scripts/measure-month-dates.ts` and `.test.ts` (Story 11.36) and `measure-core-name-dedup.ts` (Story 11.32): the structure, the helpers, the test shape (`node:test`, `assertLocalDatabase()`, fixtures removed in `test.after`, a stub executor for the RLS refusal, the read-only proof, the source scan).
- `apps/backend/scripts/run-extraction-replay-gate.ts`: how a script reaches the gateway client and the owner's key; `src/lib/ai-gateway/extraction-replay-gate-commands.ts`: the `--max-requests` refusal text pattern.
- `packages/database/schema.ts`: `posts` (`postUrl`, `content`, `groupingReason`), `events` (`eventName`, `description`, `postId`, `types`, `mergedIntoEventId`, `deletedAt`), `schedules` (`title`, `eventId`).
- `epics.md` "Story 11.29" group G4 (the cue list's reader), "Story 11.39" (the verdict's reader).

**What must be preserved:** the frozen prompts and fingerprints, the dedup code, every other script; the script changes no row, variable, workflow or document.

### Data Type Compatibility & Migration Requirements

**No changes required.** No schema, GraphQL, API contract or shared type changes. `events.types` is `text[]` (read as a string array; `PUBLIC_SERVICE` is not yet an `EventType` member, and the script never writes or types it: the label vocabulary of the owner's file is local to the script). `posts.content` is nullable `text` (null and blank are out of the population). Verification: the tests run both readers on the local database with fixtures of each shape.

### Architecture & UX Gate Findings

- The Epic 11 readiness report (`epic-readiness/epic-11-readiness.md`, swept 2026-11-27) predates this story, so the lightweight guard was applied: Gate 1 and Gate 3 were checked fresh for this story only, inline, against the code read above (the Stories 11.32 and 11.36 precedent; no subagent was started because the owner has not authorised one for this run).
- **Gate 1 (architecture and infrastructure): no gap.** No API surface, no queue or Lambda, no IaC, no workflow; a local script that touches no write path. The model call goes through the production gateway client the way the replay gate does (AD-32); no new vendor call path.
- **Gate 2 (UI complexity and reusability): not applicable.** No screen, component, hook or token.
- **Gate 3 (foundational and cross-cutting dependencies): no gap.** Every dependency exists: the read-only wrapper and RLS refusal (AD-45), the active-event selector (Story 0.55), the frozen prompt exports (Story 11.4), the model constant, the 11.32 helpers. No i18n, analytics, shell or code-generator dependency.
- **New prerequisite stories added to `sprint-status.yaml`:** none.
- **Anything outside the story?** No migration, GraphQL change, production prompt or schema change, fingerprint change, or AD or PRD edit is needed (the decisions file's stop-and-ask list). The one document change is the owner's own answer of 2026-12-25: `epics.md` Story 11.38 gains one decision-rule clause.

### Previous story intelligence

- **Story 11.36** (`done`, the direct precedent: a read-only script with a blind-labelled sample). Its review rounds found, and this story applies from the start: print only the seed, sizes and hashes from `sample`; spreadsheet formula prefixes and U+2028/U+0085 in label files; `process.exitCode` instead of `process.exit` after a log (Windows truncates piped stdout); `statement_timeout`, `idle_in_transaction_session_timeout` and `search_path` on the production connection; validate `--out` before the long read; an unreadable labels or counts file is a refusal (exit 2), not a failure; an integration test that samples must be isolated to its own fixtures; the read-only test asserts SQLSTATE 25006; `decide` prints the sha256 of each file it reads. Its owner run had a session label most items from captions on the owner's instruction; **here no session writes, infers or fills a label** (decisions file; owner, 2026-12-25): the owner gives every label in chat, the local session copies it verbatim, and a label the owner does not give stays blank, which `run` refuses.
- **Story 11.32** (`done`): the helpers imported here and the seed range 0 to 4294967295 (`seed >>> 0`).
- **`feedback_poc_scripts_dry_run_flag_may_be_a_real_run` (2026-12-13):** a POC's trailing `--dry-run` was parsed as undefined and ran 20 real Gemini calls. Hence AC 6: no such flag, strict parsing, `plan` as its own mode, and a test that every unknown argument exits 2 and that no mode makes a request without `--max-requests` and the key.
- **Extraction-prompt changes need a live A/B** (project memory, 2026-11-10): this POC does not decide that: Story 11.39's gate does. The POC reports the number of events returned per post and arm against the number sent (counts only).

### Git intelligence

`018fb7b9` is the current branch head (decisions file `b5124f77` merged with `origin/master` at `4736fcbc`). The recent commits touching `apps/backend/scripts` are the Story 11.36 measurement script and its review rounds, which this story follows. No dependency or library change is needed.

### Latest technical information

No external library or API question: `postgres`, `drizzle-orm`, `@google/genai` (through the existing client), `node:crypto`, `node:fs`, `node:util` and `node:test` are used by the sibling scripts at the repository's pinned versions. No web research was needed. The Gemini model is the frozen `gemini-3.5-flash-lite` (`EXTRACTION_FROZEN_MODEL`).

### Project Structure Notes

- Two new files in `apps/backend/scripts/`, named as the epic proposes. A cross-import from `./measure-core-name-dedup.js` is deliberate (reuse; that file may not be edited here). No variance from the unified structure.

### References

- `epics.md`: "Story 11.38" (the contract, with the owner's clause of 2026-12-25), "Story 11.39", "Story 11.29" group G4.
- `sprint-change-proposal-2026-12-25-public-service-event-type.md` Sections 2, 3, 6; `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-38.md`.
- `_bmad-output/project-rules/backend-database.md` (Event categories note incl. the planned `PUBLIC_SERVICE` paragraph, Gemini limits, data scripts), `security.md`, `testing.md`; `project-context.md` (block "Planned changes in flight: Epic 11 and Epic 12").
- `docs/infrastructure/3-database.md` (`backup_ro`), `docs/infrastructure/extraction-accuracy-eval.md` (the replay gate, where Story 11.39 uses this verdict).
- Spine AD-32 (vendor calls), AD-44 Rule 11 (code-derived types), AD-45 (read-only export), AD-60 (matching inputs), AD-61 (replay gate), all read only.

## Global Rules References

- `_bmad-output/project-context.md` and the area files `project-rules/backend-database.md`, `security.md`, `testing.md` (read at creation; `apps/backend/CLAUDE.md` makes them mandatory for this path).
- `_bmad-output/planning-artifacts/story-content-structure.md` (this file's section order and status vocabulary; the "Owner steps" and "Production run record" sections sit beside Tasks, the Story 11.36 layout) and `story-split-gate.md` (the gates, Gate Findings above).
- Architecture spine `festgrid-architecture-spine.md`: AD-32, AD-44 Rule 11, AD-45, AD-60, AD-61 (all read only).
- `docs/infrastructure/index.md` and `3-database.md` (read-only roles).
- `CLAUDE.md` sections 5 (post URLs: chat only, never in repository files; this story file has none) and 6 (status moves and pull requests).

## Implementation Plan (Rule-Compliant)

**File Change Plan**

| File | Change |
|---|---|
| `apps/backend/scripts/poc-public-service-call.ts` | **New.** Cue lists, draws, arm request builder, readers, file writers and parsers, run loop, decision rule, entry point. |
| `apps/backend/scripts/poc-public-service-call.test.ts` | **New.** Pure tests and local-Postgres integration tests (fictional fixtures, cleanup in `test.after`), a stub model. |
| `_bmad-output/implementation-artifacts/11-38-...md` (this file) | Dev Agent Record and checkboxes only; the owner's run goes into "Production run record" by the owner's session. |
| `_bmad-output/implementation-artifacts/sprint-status.yaml` | Status row only, as the workflow directs. |

Nothing else. In particular **not** `post-extraction-prompts.ts`, `post-extraction-call.ts`, `extraction-fingerprints.ts`, `measure-core-name-dedup.ts`, anything under `packages/`, `epics.md`, the proposal, the spine, the PRD, a workflow, `docs/` or `design-artifacts/`.

**Rule Mapping**

| Decision | Rule |
|---|---|
| Wordings built in memory from imported frozen constants, exact-once substitutions | `post-extraction-prompts.ts` header (never edit; fingerprint ratchet, FR141); the epic: "the production wording otherwise unchanged" |
| `runInReadOnlyTransaction` + `assertRoleBypassesRls`; `activeOnly`, `buildActiveEventCondition` | AD-45 export precedent; Story 0.55; AD-8 and the backend invariants lint |
| No `--dry-run`; strict parser; paid step needs key, `--max-requests` and prices | The owner's standing rule since 2026-12-13; the replay gate's own refusals |
| The model client reached only from the entry point | AD-32 and `no-vendor-call-bypasses-wrapper.ratchet.test.ts`; the replay-gate script's precedent |
| Counts only on stdout; names, captions and URLs only in the private files | `CLAUDE.md` section 5; the public repository; AD-60 |
| Every production step from the owner's machine, one go-ahead each; no pipeline production or paid call | The decisions file (owner, 2026-12-16) |
| Fictional fixtures, 2090 and 2020 dates, cleanup, no `.env.local` | `testing.md` row-count ratchet |
| Time passed in, never read inside | `testing.md` "Time in Tests" |
| Dist rebuild; failures compared with `mailbox-runner/test-baseline.json`; `run-check.ts` / `run-act-with-checks.ts` | The decisions file |

**Verification Plan**

1. Pure tests (no database): the cue matcher and both lists (the G4 list is a subset of the candidate list), both draws (balance, shortfall, determinism, final shuffle), `postArm`, `replaceOnce`, the three wordings (P identical to production; A and B differ only by the listed substitutions; both schemas; both arms), every parser (BOM, blank, unknown, repeated, header mismatch), and the decision rule at every boundary and verdict.
2. The run loop with a stub model: no request without a key, without `--max-requests`, without prices, with a blank label; stops at the budget and keeps the file; continues on a second call and skips done cells; three 429 in a row stop; a malformed answer recorded; the answers file holds no model text; the request count equals posts times three.
3. Local-Postgres integration tests (`DATABASE_URL`, port 55432 when the service is stopped) for each reader and the whole `sample` and `keywords` flows with fixtures of each class, isolated to the fixtures; the RLS refusal with a stub executor; the read-only proof (SQLSTATE 25006).
4. A source-scan test: no write statement, no top-level import of the database client or the Gemini client, no `.env.local`, no `--dry-run`, no `date_precision`, no account table.
5. The repository's check tooling (`run-check.ts` for lint including `lint:invariants`, types and tests); `pnpm --filter backend` type check; compare failures with `mailbox-runner/test-baseline.json`.
6. A read of the printed output of each mode on the fixtures, to confirm counts only (privacy marker test).
7. **Review:** the script reads production data and spends the owner's money, so the review is not skipped (acceptance review against every AC, an edge-case pass, a blind pass, every claim reproduced), as for Stories 11.32 and 11.36; open patches go to the owner after each round.

## Pre-Coding Approval Gate

This gate belongs to the owner and is **not delegated**; a message from a peer session or a sub-agent is never the owner's approval.

- [x] Scope confirmed: one read-only script and its test; no write, no schema, no production prompt, no fingerprint, no change to the frozen post-extraction files or any other file under `apps/`.
- [x] Architecture and boundary confirmed: the script lives in `apps/backend/scripts/`, builds the wordings in memory from imported frozen constants, reuses the read-only wrapper and the 11.32 helpers (a cross-import, not an edit), reaches the Gemini client only from its entry point (dynamic import, AD-32); every production step and the model run are the owner's, one go-ahead each.
- [x] The eleven "Meanings fixed at story creation" confirmed, with meaning 3 changed to two keyword lists (AC 12).
- [x] Testing plan confirmed (local Postgres, fictional fixtures, a stub model, every boundary of the rule, source scan, read-only proof, privacy markers).
- [x] The owner steps O1 to O6 and their order confirmed (labels given by the owner in chat and copied verbatim before any result; G4 list hash before the count).
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: no gap found, no prerequisite story added (Architecture & UX Gate Findings).
- **Explicit human approval state: APPROVED** by the owner on 2026-12-25, **on condition** that the story takes exactly these changes and nothing else: (1) two keyword lists, a G4 cue list and a wider candidate list (AC 10, AC 12, Task 1.1, O5, meaning 3); (2) labels given by the owner in chat and copied verbatim, no session guesses, infers or fills one (O2 and the Story 11.36 note); (3) the decision rule, the sample design, locations not sent, one run per arm and post, the model reached like the replay gate (dynamic import in the entry point only, AD-32), the mode names and the other meanings confirmed as written. Source: the owner's message in the local session (`AskUserQuestion`, 2026-12-25), not the decisions file, which names no gate approval for this story.

## Testing Requirements

- `node:test` through the repository's check tooling; `assertLocalDatabase()` for the integration tests (never a production URL; a refusal test for a non-local URL); fixtures inserted by the test and removed in `test.after` by the ids it created (the row-count ratchet: `posts`, `events`, `schedules` cascade, `event_posts` if used), never a blanket delete.
- Every test of a printed line runs the privacy-marker check; every function that reads the clock takes `now`.
- Cases listed in Verification Plan 1 to 4. No test calls Gemini: the model is a stub function; a test fails if the script imports `@google/genai` or the gateway client at module load.

## Deliverables Checklist

- [x] `apps/backend/scripts/poc-public-service-call.ts` with the five modes (`sample`, `plan`, `run`, `decide`, `keywords`) and no `--dry-run`.
- [x] `apps/backend/scripts/poc-public-service-call.test.ts` passing through `run-check.ts`.
- [x] Dev Agent Record: owner command lines, output shapes, the two keyword lists' hashes, the three wording hashes, extra meanings.
- [ ] Review rounds done; patches applied or answered by the owner.
- [x] Owner steps O1 to O6 and the Production run record filled by the owner's session (after merge or on the branch, as the owner decides).

## Out of Scope

- Stories 11.39 (the type, the call change, the gate), 11.40 (the web filters), 11.29 (the backfill and its shared cue function in `packages/domain`), 11.31, 11.34 and 11.37; the main extraction and tier prompts, schemas and every fingerprint; dedup code; `design-artifacts/`; any write to production; the `Youth & Student` category.
- The six-run interleaved replay gate, a second-call fingerprint, and a production wording: Story 11.39. Showing public-service events apart: `IDEA-261225-kv9`.
- Any model call or production read by the pipeline session.

## Definition of Done

- Every AC satisfied by code and test; the script's own tests pass through `run-check.ts` (lint, types, tests) and the failures list matches `mailbox-runner/test-baseline.json`.
- No change outside the two files and this record; the diff shows no `INSERT`, `UPDATE`, `DELETE`, `--dry-run`, key, URL, caption or real name.
- The code review's three layers ran and every claim was reproduced.
- The owner steps are recorded (verdict, cost, G4 list hash) before Story 11.39 starts; **the story is never set to `done` by an agent.**

## Completion Status

- Status: **done** (2026-12-27). The build (Tasks 1 to 8) is done and verified offline; the owner steps O1 to O6 and the Production run record are done (2026-12-26, verdict A). Set `done` by the root session on the owner's explicit instruction of 2026-12-27 ("set done untuk story yang kamu pikir layak done"); the review round 1 findings (5) are all closed.
- Prerequisites: none. Stories waiting on this one: 11.39 (a qualifying verdict), 11.29 (the G4 cue list and size, through 11.39).

## Dev Agent Record

### Agent Model Used

`claude-sonnet-5-5` (bmad-dev-story, 2026-12-25; a pipeline child of batch `p-11-38`; no production database, no AWS, no writer credential, no key and no model call was used).

### Implementation Plan

One module, `apps/backend/scripts/poc-public-service-call.ts`, in the shape of `measure-month-dates.ts`: pure functions over plain rows (cue lists and matcher, the two draws, the three wordings, the file writers and strict parsers, the run loop, the decision), two thin readers over a `DbExecutor` (`readPostPopulation`, `readActiveEventTexts`), and `runPoc(io)` with injected `readOnly`, `loadCallGemini`, `sleep`, `now`, `log`, `error`. The real connection and the model client are reached only under `require.main === module` (the client by dynamic import, after `prepareEvalEnv`, and only for `run`). The three wordings are built in memory from the imported frozen constants by `replaceOnce` (exact-once substitutions on a fresh copy of each schema); the frozen file is not edited. Reused, not copied: `isAllowedOutputDirectory`, `seededRandom`, `UsageError`, `RefusalError` and the exit codes (`measure-core-name-dedup.ts`, not edited), `describeUnexpectedFailure`, `DedupReviewRoleError`, `activeOnly`, `buildActiveEventCondition`, `EXTRACTION_FROZEN_MODEL`, `postCallMaxOutputTokens`.

### Debug Log References

- A first run of the new test file found a real defect in the script: the cue-group cell of a control was `-`, which the spreadsheet-formula guard (`tsvCell`) quoted as `'-`, so the strict counts parser refused the file `sample` had just written. The token is now `none`. (The guard was kept: a leading `-` in a post URL or an event name is exactly what it is for.)
- A test run of the whole file hung for 4 minutes once while an earlier, stopped run of the same file was still holding the local database; run alone it passes in about 7 seconds.
- `pnpm test` (turbo) stops at the first failing package, so the first unfiltered run never reached the backend tests; it was repeated with `--continue`, the command the recorded baseline used (results below).

### Completion Notes List

- **Done:** the five modes (`plan`, `sample`, `run`, `decide`, `keywords`), no `--dry-run`, the strict argument parser (`node:util` `parseArgs`, `strict: true`, tokens used to refuse a repeated flag; an unknown mode, flag, positional or a missing required flag exits 2 before any connection or request), and the test file `poc-public-service-call.test.ts` (keyword lists, matcher, both draws, the three wordings against the production text byte for byte, the request shape, the file writers and parsers, the run loop with a stub model, every boundary of the decision rule, the argument parser, the exit codes, privacy markers on every printed line, the source scan, and the local-Postgres integration subtests for both readers, the whole `sample` and `keywords` flows, the RLS refusal and the read-only proof with SQLSTATE 25006).
- **No file other than the two new ones and this record changed under the story's scope** (`git status`: two untracked files under `apps/backend/scripts/`, this story file and its one `sprint-status.yaml` row). No production prompt, schema, fingerprint, migration, GraphQL, workflow or document was touched.
- **Verified (repository tooling, `run-check.ts`):** `--kind build` unfiltered: all 8 tasks passed (this includes `tsc` for the backend). `--kind lint` unfiltered: all 8 tasks passed (backend lint includes `lint:invariants`). `--kind test`: see the result lines at the end of this list. The Verification Plan's item 7 (review) is the next step and is not done here.
- **Owner command lines** (from `apps/backend`; `$env:` is PowerShell; the production steps use the `backup_ro` login as `DATABASE_URL` for that one command, each with the owner's go-ahead; `--out` and `--answers` must be outside the repository or under a `private/` folder):
  - O3a `pnpm --filter backend exec tsx scripts/poc-public-service-call.ts plan` (offline, no key).
  - O1 `$env:DATABASE_URL='<backup_ro url>'; pnpm --filter backend exec tsx scripts/poc-public-service-call.ts sample --seed <n> --out <repo>\private\public-service`
  - O3b `$env:EXTRACTION_EVAL_GEMINI_API_KEY='<key>'; pnpm --filter backend exec tsx scripts/poc-public-service-call.ts run --labels <dir>\public-service-labels.tsv --inputs <dir>\public-service-inputs.jsonl --answers <dir>\public-service-answers.jsonl --max-requests <n> --usd-per-million-input <price> --usd-per-million-output <price> [--interval-ms 4200] [--labels-sha256 <hex>]` (at most 180 requests for 60 posts; a second call with the same files continues).
  - O4 `pnpm --filter backend exec tsx scripts/poc-public-service-call.ts decide --labels <labels file> --counts-file <dir>\public-service-counts.tsv --answers <answers file>`
  - O5 `$env:DATABASE_URL='<backup_ro url>'; pnpm --filter backend exec tsx scripts/poc-public-service-call.ts keywords`
- **Printed output shapes (counts, sizes and hashes only):** `plan`: the model name, `wording P|A|B sha256`, `G4 cue list sha256`, `candidate cue list sha256`. `sample`: `seed`, `candidates: n; controls: n`, `candidate cue list sha256`, then the sha256 of the labels, inputs and counts files, and a reminder to label first. `run`: requests sent, cells answered and still to answer, why it stopped (`done`, `budget`, `rate-limit`), cells in the answers file, tokens (in, out, thinking), cost in US$ at the prices given, the answers file sha256. `decide`: the sha256 of the three files read, label counts, per-wording counts, then `verdict: A | B | NEITHER QUALIFIES: STOP AND ASK | INSUFFICIENT LABELS | INCOMPLETE`. `keywords`: `G4 cue list sha256` and counts.
- **Hashes recorded here before any run (from `plan`, offline; Task 8):** wording P `001c8b1563098fa11cae0edb2a85f2781dd1574157f924afa66b7948d660646d`, wording A `354985b3f669a6edbab4c9248fee4d9f2e6763ad540729102bf11e97a017ab40`, wording B `2e28269fed3be09b0f8ca4f894674c7b2497aee8a956a2763c1d994b9cdadd20` (each hashes both arms' system text and schema, with the placeholder names `<event name 1>` and `<event name 2>`); G4 cue list `fbed4d729cdcdc6f384b8da89a0a99ed8a6c9f3ccc280a5a03864d45785d74e6`; candidate cue list `19558aab1d55132d0a1449ce7c51589f83ebeb69dd9a7e3990c3a32f558e3f08` (widened 2026-12-25; the earlier `6fc4aa86...` list belonged to the discarded first sample). These change if a sentence, a term or a term's order changes: the owner copies them again from `plan` into "Production run record" before O3 and O5.
- **The wordings (meaning 9):** A adds a required boolean `publicService` to both arms' schemas and its description to both system texts; B adds a seventh `participationMode` value `inform` to both enums and its description to both system texts. The test proves A and B differ from production only by these insertions.
- **Meanings the code had to fix beyond the story's list (the owner can correct any of them; none changes an AC's meaning):**
  1. *Out-of-scope count.* AC 1 says `sample` prints "nothing else from the database", so the number of out-of-scope posts is written in the first line of the counts file (`out_of_scope_posts=`), which the owner opens only after labelling.
  2. to 5. Readings of the draw, the control strata, malformed answers and `UNSURE` posts (sent too, in no rate).
  6. *A 429 or 503* is retried on the same cell after a 20-second wait; every request sent, a failed one included, counts against `--max-requests`; three in a row stop the run with the file kept. Any other model error stops the run (exit 1) and prints the class name and the HTTP status only.
  7. *`--answers`* must also be outside the repository or under a `private/` folder (the same check as `--out`); the answers file is opened append-only, one line per finished cell.
  8. *The `keywords` mode* also leaves out events merged into another (`merged_into_event_id IS NULL`), as the live set of the other measurement scripts does; the story text said "active events".
  9. *Task 2 said "chunks of 500 with `inArray`".* The population reader is one join of live events with their primary post, so no chunking by id was needed.
  10. *Cell format of the files:* separators and the formula guard are applied to every text cell of the labels and counts files; the inputs file is JSON lines and carries the caption unchanged.
  11. *`decide`'s completeness:* a missing P, A or B cell for a scored post is `INCOMPLETE` with the number of missing cells; `INSUFFICIENT LABELS` is judged first.
- **Not done here, by design:** O1 to O6 and the Production run record (the owner's local session, a go-ahead per step); the review rounds (the Definition of Done asks for three layers and reproduction); nothing was pushed or merged.
- **Check-tooling results (`run-check.ts`, on this Windows machine):** build and lint, unfiltered: all 8 tasks passed each. The new test file passes alone and through `scripts/run-tests-with-row-count-ratchet.ts` (the ratchet exits 0, so the test leaves no row). The whole `pnpm test -- --continue` run is **not green**: 66 failing tests against the baseline file `mailbox-runner/test-baseline.json`, which is dated 2026-12-01 and records none, so the tool lists all 66 as new. None names this story's files (Windows path separators, CI workflow wiring checks, and other environment-specific failures; not re-run on a clean `master` checkout). **Two backend failures were mine and are fixed:** two earlier runs of the new test file were killed mid-test and left their fixture rows (all carrying the test's marker) in the local database, which broke the event-post consistency invariant and a discovery test; the rows were deleted by marker and both tests pass again. The owner's CI (Linux) is the clean signal for the rest. The owner should compare against `master`'s own run before merge.

### Review round 1 fixes (2026-12-25)

- **R1** `falsePositiveUnder` in `decide` (owner answer). **R2** `MIN_HARD_NEGATIVES` joins the `INSUFFICIENT LABELS` test. **R3** `fewerEventsReturned` per wording, printed as `scored posts that returned fewer events than were sent: n` (counts only). **R4** the answers file's first line is `# inputs_sha256=<sha256 of the inputs file>`, written by `run` for a new file; `run` refuses an existing file without or with another hash (exit 2, no request), and `decide` refuses a cell whose index is not in the counts file or whose events sent differ from its row. **R5** `REQUEST_TIMEOUT_MS = 120000`: each request gets an `AbortSignal` and is raced against the limit; a timeout is `ModelTimeoutError`, a transient failure (three in a row stop the run with the file kept).
- Tests: five new (R1 to R5), seen failing before the fix. The script's test file passes through `run-check.ts`; `tsc` clean; eslint on the two files: no error. The full repository suite was not run (known Windows-only failures). The answers files of any earlier run have no header and are refused by `run`: none exists (no model run yet).

### Sample pool widened (2026-12-25, owner, after O1, before any label and any model result)

- The first sample (seed 20261225) drew too few keyword candidates; nothing was labelled and it is discarded. The candidate list was widened by the owner; the G4 list is unchanged (sha256 `fbed4d729cdcdc6f384b8da89a0a99ed8a6c9f3ccc280a5a03864d45785d74e6`). New candidate cue list sha256 `19558aab1d55132d0a1449ce7c51589f83ebeb69dd9a7e3990c3a32f558e3f08` (from `cueListSha256`, offline; the owner copies it again from `plan` before O1).
- `drawFillCandidates`: a seeded fill when keyword candidates are too few (stratum `fill-other` / `fill-civic`, cue group `none` in the counts file, which still parses). The controls are drawn first and a fill post is never a control.
- Tests first: two new tests failed (red) against the old script, then passed; the file's own test through `run-check.ts`, `tsc --noEmit` clean, eslint on the two files: 0 errors. Legal docs: no change.

### Candidate list extended (2026-12-25, owner, after O2; no model result exists)

- The owner asked to extend the candidate list. The G4 list is unchanged. New candidate cue list sha256 `0f2f955c3a8e319e15fd2ab1f69f5b2956f5edbc3de4268b5fd2e2aed262aaab`.
- The labels already given are kept: the next draw adds only the newly matched posts to the second sample; the owner labels only those.
- Test first, then all pass through `run-check.ts`, `tsc --noEmit` clean, eslint on the two files: 0 errors. Legal docs: no change.

### Six posts added by hand (2026-12-25, owner, before any model result)

- The sample script reads only posts with a stored caption, so posts of curator-guide accounts (caption blanked after extraction) can never be drawn. The owner saw public-service notices of such accounts in the app.
- Six such posts were added to the second sample as keyword candidates. Their captions were read, read only, from the stored vendor run output; no scrape and no vendor call.
- These six were picked because the owner saw them, not drawn: a bias the owner keeps in mind when reading the result.
- The pool limit (curator-guide accounts are never drawn) stays in the script.

### File List

- `apps/backend/scripts/poc-public-service-call.ts` (new)
- `apps/backend/scripts/poc-public-service-call.test.ts` (new)
- `_bmad-output/implementation-artifacts/11-38-measure-how-precisely-the-post-extraction-call-can-tell-a-public-service-post-read-only-poc.md` (this story: status, task checkboxes, Dev Agent Record, Change Log)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (the story's one row and `last_updated`)

## Review Findings (bmad-code-review, 2026-12-25, round 1)

Reviewer: `claude-sonnet-5-5`, run outside the pipeline with the owner's approval. Scope: `018fb7b9..HEAD`, the script and its test, against this story. Three layers (Blind Hunter on the diff alone, Edge Case Hunter over every branch, Acceptance Auditor against AC 1 to 13 and the owner's decisions) were run inline, one reviewer, no subagent. No production database, no AWS, no model call, no `.env.local`. **No code was changed; every item below is an open decision for the owner.** Probe scripts live in the scratchpad, outside the repository; each claim below was reproduced by running the script's exported functions with fictional data.

**Verified, no defect**
- The script's own test through `run-check.ts` with the exported local `DATABASE_URL` passes.
- `plan` output equals the hashes in the Dev Agent Record (wordings P, A, B; G4 list; candidate list).
- `--dry-run` exits 2. The model client wiring matches `gemini-client.ts` (request keys, `usage` field names; a 429 is `GeminiRateLimitedError`, a 503 is read from `originalError.status`). The request body matches the production second call except the two documented omissions (stored price, locations).
- Wordings A and B differ from production only by the listed substitutions; the cost sum counts thinking tokens as output (the client reports `candidatesTokenCount` without them). No printed line carries a caption, name, URL, id or key.

**Open items (all for the owner to decide; severity is the reviewer's)**

- [x] **[Review][Decision] R1 (medium): how unusable answers count in the decision.** No test pinned the behaviour.
- [x] **[Review][Decision] R2 (medium): one limit of the decision could pass with no evidence.**
- [x] **[Review][Decision] R3 (medium): the event-collapse report that the story promises is not produced.** The answers file stores `eventsSent` and `eventsReturned`, but neither `run` nor `decide` prints or uses them. Options: add a counts-only line per wording (posts where returned is below sent), or drop the sentence from the story.
- [x] **[Review][Patch] R4 (low): the answers file is not tied to the labels and inputs files.** `runModel` skips every cell already in `--answers` and `decide` scores whatever cell has the index. If the owner samples again (another seed or folder) and points `--answers` at the old file, the old cells are reused silently and no request is sent. Reproduced: a stub client received 0 requests with three stale cells present. Suggested fix: write the inputs file's sha256 into the answers file name or a first line (the strict parser changes with it), or refuse an answers file whose cell indexes do not match the posts' event counts (`eventsSent`).
- [x] **[Review][Patch] R5 (low): no per-request timeout.** `runArms` calls `callGemini(apiKey, request)` with no `AbortSignal` (the client's third parameter), and the SDK has none by default; a request that never answers holds the run for ever (reproduced with a never-resolving stub). Answers already appended are kept, so the cost is the owner's time, not money. Suggested: an `AbortController` per request with a limit (for example 120 s) counted as a transient failure.

**Not raised** (checked, behave as the story says): the decision boundaries; the tie rule; `INSUFFICIENT LABELS` before `INCOMPLETE`; the cue matcher; draws are pure in rows and seed; spreadsheet-formula guard; `wx` flag and cleanup; the dynamic import of the client only for `run`; unknown or repeated arguments exit 2.

**Owner answers and fixes (2026-12-25, before any model result exists).** R1 and R2 answered by the owner; R3: `decide` prints per wording the scored posts that returned fewer events than were sent; R4: an answers file is tied to its inputs file; R5: 120-second request limit, a timeout is a transient failure. All five are applied in the script with one test each, seen failing before the fix. **Status:** review round 1 items are applied; the Deliverables Checklist line "Review rounds done" stays unticked until the owner decides whether another review round runs. Status stays `review`; never `done` by an agent.

## Change Log

| Date | Change |
|---|---|
| 2026-12-25 | Candidate list extended (owner); run record O1, O2 and the interim O4 filled. |
| 2026-12-25 | Review round 1 answers applied (R1 to R5), including the fewer-events line, the answers file tied to the inputs file and the 120 s request limit. One test each; `epics.md` Story 11.38 decision-rule clause updated. |
| 2026-12-25 | Review round 1 (three layers, reproduced): 5 open items (R1 to R3 decisions, R4 and R5 patches) written into "Review Findings"; no code changed. |
| 2026-12-25 | Built the read-only POC script and its tests (Tasks 1 to 8): cue lists, draws, in-memory wordings, files and strict parsers, the run loop, the decision rule, the five modes. Owner steps O1 to O6 left to the owner. Status `ready-for-dev` to `review`. |
| 2026-12-27 | Status `review` to `done` on the owner's instruction: review round 1 closed (5 of 5), owner steps O1 to O6 done, verdict A recorded. No code change. |
