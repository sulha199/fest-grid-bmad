---
baseline_commit: 0e2615a541b4dbcb4aee639078bc72f170c3e4df
---

# Story 11.34: Extract month-only dates as month precision through the replay gate

## Story Details

- Epic: 11
- Story ID: 11.34
- Status: done
- Process tier: Full (extraction prompt and schema change)
- Where: local (the replay gate runs real posts with images on the owner's key; the dev agent never makes a live call and never asks for a key)
- Slice: L12 (this story only). Branch `claude/p-11-34`. The owner merges; no agent merges (a merge to master deploys production). Never touch Story 11.35 (slice C12, rule M) or Story 15.1 (slice C13): other sessions may be running them.

<!-- Backlog row: CC-261223-j4n (proposal, `promoted`; this story's key is appended to its `stories:`). Owner decisions of this batch: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-34.md` (tracked source; read only). Source proposal: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-23-month-only-event-dates.md`, section 4.1 block "Extraction (Story 11.34)". -->

## Story

As a visitor,
I want the items of a calendar post that give only a month to appear as month dates,
so that they are neither lost nor shown on a day that nobody announced.

## Acceptance Criteria

**Differences from `epics.md`, the proposal and the PRD (owner decisions, 2026-12-25; the story file is the source of truth, `epics.md` Story 11.34 was tidied in this pull request, Pre-Coding Gate item (a)):** the owner decided several points of the month handling differently from the earlier texts (Story 11.36, "Production run record", informed the decision). The PRD is not edited for them beyond the marks and the one Roundup sentence of gate item (c).

**(Schema and validator)**

1. The model-facing schema in `production-extraction-variant.ts` gains, per schedule, an optional `datePrecision` with the values of `DATE_PRECISIONS` (`@festgrid/shared-types`, `['day', 'month']`); absent means `day`; `eventStartDate` stays required. The AJV schema `geminiScheduleSchema` (`apps/backend/src/validation/extracted-event.schema.ts`) declares it (optional, nullable, the same enum), and `GeminiSchedulePayload` (`packages/domain/src/events/types.ts`) gains `datePrecision?: DatePrecision | null`. A test proves: absent, `null`, `'day'` and `'month'` validate; another value does not. `extraction-variant-checks.ts` passes and its size report line is recorded in the Dev Agent Record; `frozen-schema-enums.test.ts` ties the enum to `DATE_PRECISIONS`. [AD-61, AD-44 Rule 2]
2. The prompt changes only by the text the owner approved at gate item (d); `build-gemini-request.ts` is not edited for prompt text. The header comment of `production-extraction-variant.ts` records that this one optional field enters the main call by the owner's decision (proposal OPEN Q-h); the **fingerprint in that comment waits for the gate** (AC 12).

**(The domain function and where it runs)**

3. One pure function in `packages/domain/src/events/` (`apply-month-precision.ts`, `applyMonthPrecision(events)` over `GeminiEventPayload[]`) returns **new** events (it never mutates its input) and numbers: `{ events, counts: { monthRows, monthTimeDropped, monthSpanKeptAsDay, monthWeekdaysKeptAsDay, monthDateInvalid } }`. Every `month` row it emits satisfies the `month` row invariant of Story 11.33 (`isWholeMonthRange(start, end)`, null times); rows it does not keep as `month` stay day rows. No event is ever dropped by this function, and applying it twice gives the same events (idempotent). Tests, fictional fixtures, **100% domain coverage**, including a property check over every month of two years that every emitted `month` row holds the invariant. [FR147]
4. **Where it runs** (code, not the model; before the cursor's "new event" key is read): right after the answer is parsed and validated, in exactly these three places and **not** in `process-manual-extraction-job.ts` (a correction proposal is always `day`, a known limit):
   - `processAiJob` (`process-ai-job.ts`), the one-request path, before the per-post cap and the post-extraction call;
   - `processExtractionStep` (`process-extraction-step.ts`), inside `runWindow` where a validated `payload` is accepted, before `newEventsByKey(cursor.foundKeys, run.events)`;
   - `generateReextractionPreview` (`generate-reextraction-preview.ts`), right after `extractEventsWithGemini` returns, before `runPostExtractionCall`.
   The counts are numbers on **one new log line per post** (one per request on the stepped path), printed only when a count is above 0: `[processAiJob] month-precision post=<id> monthRows=<n> monthTimeDropped=<n> monthSpanKeptAsDay=<n> monthWeekdaysKeptAsDay=<n> monthDateInvalid=<n>` (the stepped path says `[processExtractionStep]`). Numbers and the post id only, never a name or a caption. A test reads the line from each of the three callers.
5. **The `month` precision reaches the database.** `transformGeminiResponseToEventInfo` copies `datePrecision` onto the schedule of `ExtractedEventMessage` only when it is `'month'` (an old-shape message stays identical), `ExtractedScheduleMessage` (`types.ts`) gains `datePrecision?: DatePrecision`, and `buildEventInsertValues` copies it onto `ScheduleInsertValues` only when present (the key stays absent for a day row so the column default fires). The one file that writes the literal `'month'` is the domain function of AC 3; it is registered in `ALLOWED_WRITERS` of `apps/backend/src/schema/date-precision-month-write.ratchet.test.ts` with a reason, and the ratchet's negative controls stay. No other production file writes `'month'`.
6. **The stepped path** (AC 4): the same schema and the same function serve every step. A test in the style of `process-ai-job.cursor.test.ts` proves that one month item returned with two different invented days in two steps is one event, and a unit test pins `newEventsByKey` over two normalised answers.

**(Preview, Apply, tier merge: the writer path of the 106 month rows already in production)**

7. The call sites that read an extraction message's rows carry the precision: the re-extract preview (`build-reextraction-preview.ts`, through `buildEventInsertValues`), the Apply pairing and merge (`apply-post-reextraction.ts`, `mergeSchedules` in `set-event-primary-post.ts`), and the tier merge's main-row choice (`mainRowOf` in `packages/domain/src/events/tier-merge.ts` passes `datePrecision` to `computeDisplayFlags`). **A test on local Postgres with a fictional stored event that holds one `month` row re-runs `applyPostReextraction` with an extraction that lists the same item as `month`: the result reuses the event, adds no event, adds no schedule row, and leaves the month row as it is.** A second test shows the same stored event and an extraction that returns a real day for it: no duplicate row, no second event. The other call sites named by Story 11.33's deferrals stay on the board (Dev Notes, "Story 11.33 hand-offs").
8. **Registration-stage month row (Story 11.33 "Differences" item 3, decided by the owner 2026-12-25).** The `month` date filter reads the row's **stored** first and last day, not the display columns. One optional pair on the `scheduleDateRange` descriptor (`precisionStartCol` and `precisionEndCol` = `schedules.eventStartDate` and `schedules.eventEndDate`, set in `resolvers.ts`) is read in `packages/graphql-select/drizzle-where.ts` only when `precisionCol` is set; a descriptor without the pair, and every `day` row, behave exactly as before (the existing `drizzle-where.test.ts` cases pass unmodified). Local-Postgres tests (fictional event, fixed `now`) show a registration `month` row excluded and included by the date filters as a visitor would expect; an `event`-stage `month` row behaves as in Story 11.33. `EXPLAIN` of the list query on the volume-seeded local database is re-run (`explain-events-queries.ts`) and recorded: the plan shape must not change. **No GraphQL schema change, no migration.** The owner allowed **one clarifying sentence** in AD-58's planned amendment (3) (Readers); no other AD text changes.

**(Measuring the gate: a new read-only scorer; the Story 11.2 gate tool is not edited)**

9. The Story 11.2 gate tool **is not edited** (owner answer 2026-12-25). A separate **read-only** reporting step delivers the month figures of AC 10: a pure scorer in `packages/domain/src/extraction-eval/` (new file; the only existing file touched there is the barrel, one export line; 100% unit tested on a fictional recording) and a script `apps/backend/scripts/score-month-from-gate-recording.ts` that reads `gate-recording.json` and a **private** `month-labels.json` in the set folder. It uses the eval's own matcher (`packages/domain/src/extraction-eval/match-events.ts`; never a second name matcher) and the same domain function of AC 3, and prints **counts only**, with the same `#n` post numbering as the gate's public report. It refuses a recording or labels path inside the checkout (reuse `refuseInsideCheckout` from `gate-files.ts`), names no post, URL, caption or event name, writes no file in the repo, is never a CI step, refuses a repeated flag, counts an unreadable run (never drops it silently), and reports a label id with no recording. `gate-library-no-gateway.test.ts` and the single-place ratchets stay green.
10. The script prints, per arm, per post and pooled, the month figures the owner reads for the gate verdict and the reported figures (including the five counts of AC 3 summed over the runs of each arm).

**(The gate, owner-run)**

11. The candidate passes the Story 11.2 replay gate (AD-61), run **by the owner** in their own shell with their own Gemini key: interleaved A/B against production, a fresh never-read caption set with labels written first, covering the post kinds this change affects. The gate's verdict plus the scorer's gated figure decide; the other figures are reported, not gated. **The dev agent never runs the gate live, never asks for a key and treats a rehearsal as no gate.**
12. **Only after a `PASS`** (or an `OWNER DECISION` the owner accepts with `--owner-accepted "<reason>"`), in the same pull request, with the public `gate-report.md` attached: `EXTRACTION_FINGERPRINTS.main` and `EXTRACTION_FINGERPRINT_GATE_REFERENCE` in `extraction-fingerprints.ts` (paste the `release` output, never compute and type a value by hand), the literal in `extraction-fingerprint.ratchet.test.ts`, the fingerprint quoted in the header comment of `production-extraction-variant.ts`; the request-lock fixtures of `build-gemini-request.request-lock.test.ts` (`instruction-default.txt`, `instruction-L2.txt`, `response-schema.json`, and any `request-L*.json` that moves) are regenerated **at coding time** (Task 2) so that the test stays green and the gate's arm B is the working tree (LF line endings, no update switch). **`extraction-fingerprints.ts` stays untouched until the owner's `PASS`.** No child, a check-fix child included, edits a hash, a fingerprint, a gate reference, a prompt text or a schema to make a red test pass.
13. **Expected red until the gate passes, and left red:** `extraction-fingerprint.ratchet.test.ts` (main fingerprint only) and `extraction-replay-gate-commands.test.ts`. Every other test is green. The second-call (arms S and X) and the tier-call fingerprints **do not change**; if one moves, **stop and ask the owner**.
14. If the candidate fails the gate, the story stops and asks the owner (fallback named in the proposal, OPEN Q-h); no text or schema is edited to make a hash fit. The story is **not** `review` or `done` on code alone: the pull request with the code is merged only after the gate `PASS`; a child never sets `done` (the root session does it after the merge and a green deploy). The root session asks the owner about the ordering with Story 11.29 (slice L9, still `backlog`) before the code pull request is merged.

**(Documents)**

15. Documents, reviewed by hand and listed in the story checklist: (a) the PRD marks only, per the owner's rule: `[PLANNED: Story 11.34; not yet built]` of Section 3.7 "Roundup Posts" and the mark of FR147 (narrowed so it no longer lists 11.34; exact wording is Pre-Coding Gate item (c)); (b) `_bmad-output/project-rules/backend-database.md` "Schedule date precision" (now built, the writer is `applyMonthPrecision` and the three callers); (c) `docs/infrastructure/3-database.md` ("Who writes it": now built); (d) `docs/infrastructure/extraction-accuracy-eval.md` gains a short paragraph in "The replay release gate" on the scorer and the `month-labels.json` file (no real name); (e) AD-58's one clarifying sentence (AC 8); (f) AD-61's "First release and fingerprint ratchet" paragraph gains one sentence naming the new main fingerprint **after** the gate passes; (g) the block "Planned changes in flight" of `_bmad-output/project-context.md` gets one sentence that Story 11.34 changed the main prompt (worded "candidate, pending the replay gate" until the `PASS`); (h) `epics.md` Story 11.34 text is tidied in the same pull request **only if** the owner says so at Pre-Coding Gate item (a). Nothing else in the PRD, AD-30, AD-58 (other than the one sentence) or AD-63 changes: if the work seems to need it, stop and ask.
16. The pull request description (written by the dev agent, public: no real post, name or URL) lists the owner-run steps of "The gate run" in order, attaches `gate-report.md` once it exists (never `gate-report-private.md`, never the set folder), and the story's "Gate run record" (Dev Agent Record) holds the verdict, the new fingerprint and the schema size line. `git diff --stat` against the baseline is reviewed against the File Change Plan; **out-of-scope files stay untouched** (Out of Scope).

## Tasks / Subtasks

- [x] Task 1: The schema, the validator and the type (AC: 1)
  - [x] 1.1 `GeminiSchedulePayload.datePrecision`, `geminiScheduleSchema.datePrecision` (`extracted-event.schema.ts`), the model-facing property in `production-extraction-variant.ts`; tests of the values; `extraction-variant-checks` passes; the size report line recorded; the `frozen-schema-enums.test.ts` tie.
- [x] Task 2: The prompt through the variant (AC: 2, 12)
  - [x] 2.1 The approved prompt text; header comment **without** a fingerprint; `build-gemini-request.test.ts` assertions.
  - [x] 2.2 Regenerate the request-lock fixtures (LF endings, no update switch); confirm `request-L*.json` do not move (or say which and why).
  - [x] 2.3 `pnpm --filter backend exec tsx scripts/run-extraction-replay-gate.ts plan --set <empty or synthetic set outside the checkout>` (offline, no key, no call). Record the candidate hashes in the Dev Agent Record **as not yet recorded in `extraction-fingerprints.ts`**.
- [x] Task 3: The domain function (AC: 3, 5)
  - [x] 3.1 `applyMonthPrecision` and its counts, tests to 100% coverage.
  - [x] 3.2 `ExtractedScheduleMessage.datePrecision`, the copy in `transformGeminiResponseToEventInfo` and in `buildEventInsertValues` (absent-not-empty), tests; `ALLOWED_WRITERS` entry with its reason.
- [x] Task 4: The three callers, the log line and the stepped test (AC: 4, 6)
  - [x] 4.1 `processAiJob`, `processExtractionStep` (inside `runWindow`), `generateReextractionPreview`; **not** `process-manual-extraction-job.ts` (a test shows a correction proposal is unchanged); the log line and a test per caller.
  - [x] 4.2 The stepped test in the style of `process-ai-job.cursor.test.ts`, and the `newEventsByKey` unit test.
- [x] Task 5: Preview, Apply, tier merge (AC: 7)
  - [x] 5.1 `mainRowOf` passes the precision; the preview and Apply paths carry it; the two local-Postgres Apply tests.
- [x] Task 6: The registration-stage reader (AC: 8)
  - [x] 6.1 The descriptor pair, `drizzle-where.ts`, `drizzle-where.test.ts` additions (existing cases unmodified), the local-Postgres tests, `EXPLAIN` recorded (the volume run of the root session, 2026-12-25, Debug Log); the AD-58 sentence.
- [x] Task 7: The scorer (AC: 9, 10)
  - [x] 7.1 Pure scorer in `packages/domain/src/extraction-eval/` + barrel line + tests (fictional recording, 100% coverage).
  - [x] 7.2 The script, argument errors, path refusals, counts-only output; tests on a fictional recording written to a temp folder outside the checkout.
- [x] Task 8: Documents (AC: 15)
  - [x] 8.1 Items (a) to (e), (g) and (h) (the owner said yes at gate item (a)) are done. Item (f) and the fingerprint wording of item (a) are in 8.2.
  - [x] 8.2 Item (f), the AD-61 sentence, and the fingerprint wording (done 2026-12-26, after the gate).
- [x] Task 9: Gate run and record (AC: 11, 12, 13, 14, 16), **owner-run, dev agent waits**
  - [x] 9.1 The dev agent finishes Tasks 1 to 8, opens the pull request as a **draft** (the fingerprint ratchet and the gate-commands test are expected red until 9.3) and hands the owner the steps of "The gate run".
  - [x] 9.2 The owner runs the gate and the scorer. A `FAIL` stops the story and goes back to the owner (AC 14).
  - [x] 9.3 After a `PASS`: paste the `release` output into `extraction-fingerprints.ts`, the ratchet literal and the variant header; attach `gate-report.md`; the AD-61 sentence; the PRD marks; the `project-context.md` wording.
  - [x] 9.4 Full checks through the repo tooling; mark the pull request ready; status `review` only after the merge conditions of AC 14 (never `done`).
- [x] Task 10: Verification (AC: all; open, see 10.1)
  - [x] 10.1 (open for the whole backend suite: not completed locally; the checks that were run are in the Debug Log and Completion Notes) `run-check.ts` / `run-act-with-checks.ts` for lint, build and tests of `packages/shared-types`, `packages/domain`, `packages/graphql-select`, `apps/backend` (rebuild `packages/domain` and `packages/database` dist before backend tests; compare the two known local-only backend failures with `mailbox-runner/test-baseline.json` when it exists; `lint:invariants`).
  - [x] 10.2 `git diff --stat` against `baseline_commit` reviewed against the File Change Plan and Out of Scope.

## Dev Notes

### Design decisions of this story (recorded, with their status)

| # | Decision | Status |
| --- | --- | --- |
| D1 | Month handling of roundup items | **Owner, 2026-12-25** (Story 11.36 record; decisions file) |
| D2 | Handling of a month row whose dates run past one month; the PRD is not edited for it | **Owner, 2026-12-25**, answered in the story-creation session |
| D3 | The month figures of the gate come from a new read-only scorer; the gate tool is not edited | **Owner, 2026-12-25**, answered in the story-creation session |
| D4 | Scope of Story 11.33's hand-offs: the writer path plus the registration-stage reader fix plus one AD-58 sentence; the other deferrals stay on the board | **Owner, 2026-12-25**, answered in the story-creation session |
| D5 | The label of the new prompt sub-rule | Created here; confirmed at Pre-Coding Gate item (d) |
| D6 | The function runs in three places and not in the correction job | Created here (a correction proposal is always `day`); confirmed at item (e) |
| D7 | The rows the function keeps as day rows; five counts and one new log line | Created here; confirmed at item (e) |
| D8 | Where the prompt addition sits | Created here; confirmed at item (d) |

### Exact prompt text (the proposal's section 4.1, copied; do not reword)

The approved prompt text is recorded in the proposal and pinned byte for byte by `build-gemini-request.test.ts` and the request-lock fixtures; every other line of the prompt is unchanged.

### Architecture and technical constraints

- **The field reaches the main call by decision, not by derivation.** `datePrecision` is a hand-added property, so the fingerprint ratchet fails at once (expected, AC 13). **Do not record a locally computed fingerprint before the owner's `PASS`** (AD-61).
- **Second call (arms S and X) and tier call:** `post-extraction-prompts.ts` is untouched; their fingerprints must not move (if one moves, stop and ask).
- **The key of the stepped path.** `eventDedupeKey` (`packages/domain/src/posts/extraction-cursor.ts`) is computed by `newEventsByKey` in `process-extraction-step.ts` on the raw model events, before `buildExtractedEventMessage` runs the transform. That is why the function of AC 3 runs on the raw events right after validation, and the transform only carries the result (AC 5).
- **Where each raw payload is made:** `process-ai-job.ts`, `process-extraction-step.ts`, `extract-events-with-gemini.ts` (shared by the preview and by the correction job). `stripMalformedLocationKeywords` is the precedent for "a pure domain function run on the parsed payload".
- **The invariant of a `month` row** (Story 11.33, `3-database.md`): `event_start_date` first day, `event_end_date` last day of one month, both times null. `normalizeMonthSchedule` builds it; `isWholeMonthRange` checks it. Do not change those two functions in this story.
- **Package boundaries:** the pure function and the scorer in `packages/domain` (no `fs`, no DB, no React); the script reads files in `apps/backend/scripts/`; AJV only in `apps/backend`; the schema enum is read from `DATE_PRECISIONS` in `packages/shared-types` (no new constant). No state management, no new loader, no analytics event, no i18n key.
- **Stage guard.** `guardScheduleStages` (transform) now sees the normalised range of a month row. Nothing to change; a test with a `registration` month row pins that the stage survives.
- **Concurrency with Story 11.35** (rule M, in progress in another session): it also touches the ingestion path and `packages/domain/src/events/`. Merge `origin/master` (merge, never rebase) before every push; the shared files are `types.ts`, `build-event-insert-values.ts` and `transform-gemini-response-to-event-info.ts`. Keep this story's edits to those files to the few lines of AC 5.

### Current state of the files this story changes (read at story creation, baseline `0e2615a5`; the dev agent re-reads each before editing)

| File | This story changes | Must be preserved |
| --- | --- | --- |
| `apps/backend/src/lib/ai-processor/production-extraction-variant.ts` | one property, the approved prompt text, header comment | every other byte; `maxOutputTokens`; the `promptEventTypes` filter |
| `apps/backend/src/validation/extracted-event.schema.ts` | `datePrecision` | every other property; the schema stays `JSONSchemaType<GeminiSchedulePayload>` |
| `packages/domain/src/events/types.ts` | two optional fields | the `ScheduleInsertValues` comment is updated (extraction now sets it) |
| `packages/domain/src/events/transform-gemini-response-to-event-info.ts` | copy `datePrecision` when `month` | every other line; the old-shape message stays identical |
| `packages/domain/src/events/build-event-insert-values.ts` | copy `datePrecision` when present | the `detailLevel` and `stage` absent-key convention |
| `packages/domain/src/events/tier-merge.ts` | pass `datePrecision` | the merge decision and its tests |
| `apps/backend/src/lib/ai-processor/process-ai-job.ts`, `process-extraction-step.ts`, `generate-reextraction-preview.ts` | one call each, one log line | the order of the post-extraction call, the tier merge and the cap; the cursor lease logic |
| `apps/backend/src/lib/ai-processor/process-manual-extraction-job.ts` | **nothing** (a test pins it) | corrections write `day` |
| `packages/graphql-select/drizzle-where.ts`, `apps/backend/src/schema/resolvers.ts` | the optional pair of stored-date columns, read only for a month row | every `day` row, every descriptor without the pair |
| `apps/backend/src/schema/date-precision-month-write.ratchet.test.ts` | one entry with its reason | the scan, its floor and negative controls |
| `apps/backend/src/lib/ai-processor/__fixtures__/extraction-request-lock/*` | the approved prompt text, the property | `request-L*.json` unless they really move |
| `apps/backend/src/lib/ai-processor/extraction-fingerprints.ts`, `extraction-fingerprint.ratchet.test.ts` | **only after the owner's `PASS`** (Task 9.3) | S, X and tier values; model; caps; all negative controls |
| `apps/backend/scripts/reextract-event.ts` | **nothing** | see "Operator hand-off" below |

### The gate run (owner-run steps, in order)

The dev agent has no key and makes no live call. Nothing here runs until the owner says so.

1. **Write a fresh set outside the checkout** (the tool refuses a path inside it): real posts with images, never read by a model before and never used by an earlier release (the history file decides). Per post `label.json` and `gate.json` as in `extraction-accuracy-eval.md`, and one private `month-labels.json` (AC 9). **Write every label before any model output is read.**
2. `freeze`, then a `--rehearsal` run on a few posts (`plan` prints the request ceiling, proves arm A is the last gate's prompt at `origin/master`, prints the schema size line; a rehearsal is not a gate).
3. `run` with `--max-requests` sized from the ceiling, over one or more Pacific days with `--resume`.
4. `score`, then `pnpm --filter backend exec tsx scripts/score-month-from-gate-recording.ts --recording <set-or-out>/gate-recording.json --labels <set>/month-labels.json` (AC 9, 10).
5. `release` prints the new main fingerprint and the gate-reference line for AC 12; `release --record --history <file>` appends the set to the history. The owner reads the figures and decides; a `FAIL` stops the story and asks (AC 14).
6. The dev agent (or a follow-up session) pastes the `release` output (AC 12), attaches `gate-report.md`, and the owner merges after reading it. `gate-report-private.md`, `month-labels.json` and the set folder are never committed or attached.

### Re-extraction of the hand-written calendar post (answer to Pre-Coding Gate item (b), from the code)

Production holds 106 `month` rows from one calendar post written by hand on 2026-12-24. The one path that extracts a stored post again is the moderator re-extract, preview then Apply (AD-40, `apply-post-reextraction.ts`, `set-event-primary-post.ts`). With the precision carried (AC 5 and 7), re-extracting that post reuses the stored events and patches the month rows in place; without it the same re-extract would replace the month rows. That is why AC 5 and AC 7 are one change and why the test of AC 7 exists. Residual duplicate paths are listed in the Dev Agent Record ("Re-extraction duplicate paths"). Whether another path (a re-scrape) can run extraction again on a stored post was not traced here; the dev agent does not assume it cannot.

- **Operator hand-off, not a code change:** `apps/backend/scripts/reextract-event.ts` still has the `--meta` option that flips rows to `month` by one guarded `UPDATE ... WHERE date_precision = 'day'` and throws (rolling the flip back) when it touches fewer rows than expected. After this release the extraction itself writes `month`, so the owner must **not** pass `--meta` (the guard would touch 0 rows and abort the flip); the script's own header says "drop --meta once Story 11.34 writes it from extraction". The script is not edited here.

### Story 11.33 hand-offs: what this story takes and what stays on the board (owner, 2026-12-25, D4)

Production already holds 106 `month` rows, so Story 11.33's "latent until 11.34" notes are live today for those rows. This story takes: carrying the precision on the writer path (AC 5 and 7: the re-extract preview, the Apply pairing, the tier merge's main row), the registration-stage reader (AC 8) and the check on its own writer (AC 3 property test). Everything else stays on the board and is **not** done here; each remains a row and none is closed by this story:

| Item (Story 11.33 deferrals) | Row | Disposition |
| --- | --- | --- |
| negated date filter still lists month rows | `FIND-261224-0w2` | stays (confirmed by the owner at item (e)) |
| primary-post choice and superseded month rows; AI-review evidence without precision (Story 11.35) | `FIND-261224-0w2`, `FIND-261224-t0r` | stays |
| dedup scoring of month rows (Story 11.35); month rows beside same-month day rows on enrich | `FIND-261224-t0r` | stays |
| display-flag readers of month rows; the calendar toggle; notifications for non-organizer day rows | `FIND-261224-cnt`, `FIND-261224-t0r` | stays |
| shared UI predicate for month rows, related-events order, two pills on a month climax row, WCAG 2.5.3 wording of the card | `FIND-261224-dk3` | stays (UI) |
| `normalizeMonthSchedule` and `isWholeMonthRange` accept a malformed date | `FIND-261224-cnt` | **handled at the writer** (AC 3 validates before calling them); the two functions are not changed |

### Architecture & UX Gate Findings

Epic 11's readiness report (`epic-readiness/epic-11-readiness.md`, `swept: true`, 2026-11-27) covers 11.1 to 11.22 and predates this story (added 2026-12-23), so the guard "does this story contain something the sweep did not anticipate" was applied. It adds **no** new external service, data entity, queue, Lambda or infrastructure dependency (the column exists: Story 11.33; the gate exists: Story 11.2; the fingerprint ratchet exists: Story 11.4). Gates 1 and 3 were therefore **not re-run**; Gate 2 was run **inline** in this session.

- **Gate 1 (architecture and infrastructure): no gap found.** No resolver, query, mutation or GraphQL field is added; the AI path stays on the adapter and the three-queue pipeline; AJV only in the backend; the new local script imports no gateway client. The registration reader fix changes one SQL branch in the single query path (AD-1/AD-2) and adds no endpoint.
- **Gate 2 (UI complexity and reusability): not applicable.** No component, hook or variant is added or changed; nothing visual changes.
- **Gate 3 (foundational and cross-cutting): no gap found.** The shared mechanisms this story needs exist (11.2, 11.4, 11.33, 11.36). The one new reusable mechanism, the scorer, is part of this story, so `epics.md` and `sprint-status.yaml` get no new row.

### Data Type Compatibility & Migration Requirements

- **Mismatch check:** none blocking. The chain model schema (Gemini `STRING` enum) -> AJV `geminiScheduleSchema` -> `GeminiSchedulePayload` -> `ExtractedScheduleMessage` -> `ScheduleInsertValues` -> `schedules.date_precision` (text with CHECK, Story 11.33) -> GraphQL `Schedule.datePrecision` (Story 11.33) has two gaps this story closes: `GeminiSchedulePayload` and `ExtractedScheduleMessage` have no field, and `buildEventInsertValues` does not copy it.
- **Required DB migration changes:** **No changes required.** `date_precision` exists and its CHECK allows `day` and `month`. The story stops and asks if it seems to need a migration or a GraphQL change.
- **Required TypeScript changes (all additive and optional):** the two interface fields above; one AJV property; one model-facing schema property; an optional descriptor pair for the reader. The model may omit the field (day) or send `null` (day); both are valid.
- **Backward compatibility and rollout:** an answer or a stored job result without the field means `day` (old results in `jobs.result_data` replay as before). A message in flight during the deploy has no `datePrecision`. The API already knows the column and the enum (Story 11.33, done and deployed), so no new skew window opens. The web already reads `Schedule.datePrecision`.
- **Verification:** AJV tests of the values; the tie test; the domain property test of the invariant; transform, insert-values and ratchet tests; the Apply and reader tests on local Postgres; `tsc` for the four packages; the request lock; the fingerprint ratchet after the gate.

### Analytics, i18n, state, loaders, setup

- **Analytics (AD-5):** none. **i18n (AD-6):** none (no user-facing text; the log line and the script output are operator text). **State management:** none. **Loaders:** none. **Cloud or external service setup:** none, so `SETUP_WALKTHROUGH.md` is not touched. **CLAUDE.md section 4** (architecture diagram upkeep) is not triggered.

### Testing standards that apply here

- `packages/domain`: 100% lines, statements, functions and branches (`c8`, `all: true`); never exclude a production file.
- `apps/backend`: `node:test` files; rebuild `packages/domain` and `packages/database` dist before backend tests; `pnpm --filter backend test` runs through the row-count ratchet (the two Apply tests must clean up what they create, snapshot-then-delete-created-since). Two backend tests are known local-only failures (`test-baseline.json`); generate the lock fixtures with LF endings and compare with the master baseline before claiming a regression. **Some tests fail on Windows only; CI decides.**
- **Time in tests:** pass a fixed `now`; never read the real clock for an exact value (`testing.md`).
- **Local Postgres:** a scratch cluster runs on `localhost:55432` (database `festgrid`, migrated and seeded) and `DATABASE_URL=postgresql://postgres:postgres@localhost:55432/festgrid` is exported to the run and wins over `.env`. No production database, no AWS, no writer credential, no paid call.
- **Live runs:** none by the dev agent (no Gemini, no scrape). The gate and the scorer run are the owner's.
- Use the repo's own tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw `pnpm`. Do not change the line endings of any file. The repository is public: **fictional fixtures only** (no real caption, post URL, account or event name, phone, key or database URL in any committed file, PR text or log); stage named files only, never a directory.

### References

- Epic text: `_bmad-output/planning-artifacts/epics.md`, "Story 11.34" (superseded where "Differences" above says so)
- Source proposal: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-23-month-only-event-dates.md`, section 4.1 block "Extraction (Story 11.34)", sections 7 and 9 (OPEN Q-a, Q-h, Q-l, Q-m)
- Story 11.36, "Production run record"
- Story 11.33 (the contract of a `month` row; "Differences" item 3; the review deferrals, `deferred-work.md`, backlog `FIND-261224-0w2`, `-cnt`, `-t0r`, `-dk3`)
- Story 11.27, "The gate run", "Gate run record" and the replay gate notes (the precedent for this story's structure, the scorer and the expected red tests)
- `docs/infrastructure/extraction-accuracy-eval.md`, "The fingerprint ratchet" and "The replay release gate"
- Architecture spine: AD-58, AD-61, AD-44 Rule 2, AD-46 to AD-51, AD-40
- PRD: Section 3.1 FR147, Section 3.7 "Roundup Posts", Section 5 "AI Extraction Quality" (FR141)
- Project rules read: `project-context.md` (core and the Epic 11 and 12 block), `project-rules/backend-database.md`, `security.md`, `testing.md`
- Owner decisions: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-34.md`

## Global Rules References

- `_bmad-output/project-context.md` (core, and the "Planned changes in flight: Epic 11 and Epic 12" block: the extraction prompt changes only through a variant and the Story 11.2 gate) plus the area files read for the paths in scope: `project-rules/backend-database.md`, `security.md`, `testing.md` (`frontend-ui.md` is not in scope: no web or UI path changes)
- `_bmad-output/planning-artifacts/story-content-structure.md` (canonical order and status vocabulary)
- Architecture spine: AD-58, AD-61, AD-44, AD-40, AD-46 to AD-51 (`_bmad-output/planning-artifacts/festgrid-architecture-spine.md`)
- Infrastructure docs: `docs/infrastructure/extraction-accuracy-eval.md` and `3-database.md` (read; both receive the small updates of AC 15; no service, queue, Lambda or database is added)

## Implementation Plan (Rule-Compliant)

### File Change Plan

Create:
- `packages/domain/src/events/apply-month-precision.ts` and its test (the one pure writer of `month`)
- `packages/domain/src/extraction-eval/month-recording-score.ts` and its test (pure scorer)
- `apps/backend/scripts/score-month-from-gate-recording.ts` and its test (read-only)
- tests: the stepped test (next to `process-ai-job.cursor.test.ts`), the Apply-with-a-stored-month-row tests and the registration-stage reader tests (local Postgres, next to `schedule-date-precision.test.ts`), the three-caller log tests

Modify:
- `apps/backend/src/lib/ai-processor/production-extraction-variant.ts` (property, prompt text, header; fingerprint in the header after the gate), `extraction-fingerprints.ts` and `extraction-fingerprint.ratchet.test.ts` (**after the gate only**), `__fixtures__/extraction-request-lock/*`, `build-gemini-request.test.ts`, `frozen-schema-enums.test.ts`
- `apps/backend/src/validation/extracted-event.schema.ts` (+ its test)
- `packages/domain/src/events/types.ts`, `transform-gemini-response-to-event-info.ts`, `build-event-insert-values.ts`, `tier-merge.ts` (and their tests), `packages/domain/src/events/index.ts` (barrel, one export), `packages/domain/src/extraction-eval/index.ts` (barrel, one line)
- `apps/backend/src/lib/ai-processor/process-ai-job.ts`, `process-extraction-step.ts`, `generate-reextraction-preview.ts` (one call and one log line each)
- `packages/graphql-select/drizzle-where.ts` (+ test), `apps/backend/src/schema/resolvers.ts` (the descriptor pair only)
- `apps/backend/src/schema/date-precision-month-write.ratchet.test.ts` (`ALLOWED_WRITERS`)
- documents of AC 15: `prd.md` (marks only), `_bmad-output/project-rules/backend-database.md`, `docs/infrastructure/3-database.md`, `docs/infrastructure/extraction-accuracy-eval.md`, `festgrid-architecture-spine.md` (AD-58 one sentence; AD-61 sentence after the gate), `_bmad-output/project-context.md`, and `epics.md` only if the owner says so (item (a))
- `sprint-status.yaml` (status moves by the workflow tool only), `backlog.yaml` (`stories:` of `CC-261223-j4n`)

Do not touch: the Story 11.2 gate tool and its modules (`apps/backend/scripts/run-extraction-replay-gate.ts`, `apps/backend/src/lib/ai-gateway/gate-*.ts`, `extraction-replay-gate-*.ts`, the existing files of `packages/domain/src/extraction-eval/` other than the barrel), `post-extraction-prompts.ts` and `extraction-fingerprints.ts` before the gate, any migration, any `.graphql` file or generated GraphQL file, `process-manual-extraction-job.ts`, `apps/backend/scripts/reextract-event.ts`, `normalizeMonthSchedule` and `isWholeMonthRange`, Story 11.35's files (rule M, the matcher), anything under `apps/web` or `packages/ui`, `design-artifacts/`, Stories 11.35, 15.1, 11.29, 11.37.

### Rule Mapping

- AD-61 / FR141 (prompt changes only through a variant and the gate; fingerprint ratchet; never edit to fit a hash) -> AC 1, 2, 11 to 14, Tasks 1, 2, 9
- AD-58 planned amendment (month rows, readers) and the registration-stage difference -> AC 5, 7, 8
- FR147 and PRD Section 3.7 (month-only dates, roundup items) -> AC 2, 3, 15
- AD-46 to AD-51 (stepped extraction; the key `eventDedupeKey` is read on raw events) -> AC 4, 6
- AD-40 (re-extract preview and Apply) -> AC 7, Dev Notes
- AD-44 Rule 2 (the AJV validator declares every model-facing property) -> AC 1
- AD-1/AD-2 (no new endpoint) -> none added; AD-3 (migrations) -> **no schema change**, stated in the Data Type section
- Package rules (`packages/domain` pure and 100% tested; ajv only in backend; no React in domain) -> Dev Notes, File Change Plan
- Owner standing rules (no live call, no production database or AWS or writer credential, no merge, merge `origin/master` before every push, public repo: fictional fixtures only, counts only; stop and ask for a migration, a GraphQL change, a change of AD-30, AD-58 or AD-63 beyond the one sentence, a PRD change beyond the marks, a prompt or schema change beyond the approved text, or a moved second-call or tier fingerprint) -> AC 11 to 16, Testing standards

### Verification Plan

- Unit: domain (the function incl. the property check, the scorer; 100% coverage); backend (AJV values, the tie test, `build-gemini-request.test.ts`, the request lock, the three-caller log tests, the stepped test, the ratchet `ALLOWED_WRITERS`, the script on a fictional recording); `drizzle-where.test.ts`.
- Local Postgres: the two Apply tests of AC 7 and the registration-stage reader tests of AC 8; the existing `schedule-date-precision.test.ts` and `events-date-precision.test.ts` stay green unmodified; `EXPLAIN` re-run and recorded.
- Build and type: `tsc` of `packages/shared-types`, `packages/domain`, `packages/graphql-select`, `apps/backend`; lint including `lint:invariants` for `apps/backend`. The dev agent runs `pnpm --filter web build` only if `packages/shared-types` changes.
- Offline pre-flight of the gate: `plan` (no key, no call).
- Expected red (left red): `extraction-fingerprint.ratchet.test.ts` and `extraction-replay-gate-commands.test.ts`.
- Owner-run: the gate (AC 11), the scorer (AC 9, 10), the merge.

## Pre-Coding Approval Gate

**Not delegated: the owner answers this gate themselves, one question at a time, each question carrying its own context** (decisions file, 2026-12-25). A message from a peer or a sub-agent is not an approval. The dev agent starts only after the owner's answers are recorded here, with their source.

- [x] Scope confirmation (the 16 acceptance criteria; one pull request; the gate and the scorer run are the owner's; no live call; the story is not `review` or `done` on code alone)
- [x] Architecture and boundary confirmation (no migration, no GraphQL change, no change of AD-30 or AD-63; AD-58 one clarifying sentence; the gate tool untouched; the pure function and scorer in `packages/domain`, the script in `apps/backend/scripts`; the fingerprint recorded only after a gate `PASS`)
- [x] Testing plan confirmation (the Verification Plan above; the draft pull request carries two expected red checks until the gate passes)
- [ ] **Questions from the owner's decisions file, each its own question:**
  - [x] **(a) The `epics.md` text of Story 11.34.** State: **ANSWERED (owner, 2026-12-25): tidy the `epics.md` text of Story 11.34 in this pull request; only that story's text.**
  - [x] **(b) Duplicates when the hand-written calendar post (106 month rows) is re-extracted after the release.** Answered from the code (Dev Notes, "Re-extraction of the hand-written calendar post"); the owner must not pass `--meta` to `reextract-event.ts` after the release. State: **ANSWERED (owner, 2026-12-25): accepted, no extra code.** Duplicate paths recorded in the Dev Agent Record ("Re-extraction duplicate paths"): A, B, C belong to Stories 11.35 and 11.37; D and E get one `backlog.yaml` row each in this pull request.
- [ ] **Questions raised at story creation, each its own question:**
  - [x] **(c) PRD marks.** State: **ANSWERED (owner, 2026-12-25): remove or narrow the PLANNED marks and correct the Section 3.7 "Roundup Posts" sentence. No other PRD change; the FR147 span sentence stays.**
  - [x] **(d) The prompt text.** State: **APPROVED (owner, 2026-12-25): the label and the exact text.**
  - [x] **(e) Developer-level decisions D6 and D7** and the negated date filter. State: **APPROVED (owner, 2026-12-25): D6, D7 and the negated date filter left as it is.**
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted (no prerequisite story: Gates 1 and 3 by the epic-11 sweep and the guard above, Gate 2 not applicable; Stories 11.2, 11.4, 11.27, 11.33 and 11.36 are `done`)
- [x] Explicit human approval state: **APPROVED by the owner, 2026-12-25** (source: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-34.md`, "Pre-Coding Approval Gate answers" and "Gate approval")

## Testing Requirements

- [x] Unit tests (domain, 100%): `applyMonthPrecision`, the transform and insert-values copy, `mainRowOf` with precision, the scorer.
- [x] Backend tests: AJV values, the tie test, the prompt assertions, the request lock, the three callers' log lines and normalisation, the correction job unchanged, the stepped test, the `ALLOWED_WRITERS` ratchet, the script on a fictional recording, `drizzle-where.test.ts`; stay green untouched: schema and codegen consistency, `gate-library-no-gateway.test.ts`, single-place ratchets, the S, X and tier fingerprint assertions.
- [x] Local Postgres: the two Apply tests, the registration-stage reader tests, `EXPLAIN` recorded (volume run, same plan shape: Debug Log); the Story 11.33 reader suites pass unmodified.
- [ ] Integration or E2E: none added (no web change).
- [x] Owner-run, recorded in the Gate run record: the replay gate verdict, the scorer figures.

## Deliverables Checklist

- [x] Schema property, AJV property, type fields, the tie test, the size report line
- [x] The approved prompt text; request-lock fixtures regenerated; `plan` rehearsal hashes recorded
- [x] `applyMonthPrecision` with its counts and tests; `ALLOWED_WRITERS` entry
- [x] The three callers, the log line, the stepped test; the correction job pinned unchanged
- [x] Carry through message and insert; preview, Apply and tier merge; the two Apply tests
- [x] Registration-stage reader fix, tests and `EXPLAIN` (volume run recorded in the Debug Log); the AD-58 sentence
- [x] Month scorer and script
- [x] Documents of AC 15 (marks, `backend-database.md`, `3-database.md`, `extraction-accuracy-eval.md`, AD-58 and AD-61 sentences, `project-context.md`, `epics.md` if the owner says so)
- [x] Draft pull request with the owner-run steps; after the gate: fingerprints and gate reference recorded, `gate-report.md` attached
- [x] Dev Agent Record filled in; the Gate run record stays empty until the owner's gate run

## Out of Scope

- Changes to the month handling beyond the owner's decisions (D1, D2); a code backstop for recurring items (added only if the gate shows it is needed, as its own change).
- Every other Story 11.33 deferral (table "Story 11.33 hand-offs"), the notification gaps, dedup scoring of month rows and rule M (Story 11.35, slice C12), the labelling and stored-pair scan (Story 11.37), the backfill (Story 11.29, slice L9), Story 15.1 (slice C13), the relabelling of stored whole-month day rows (`IDEA-261223-mmq`), wider precision such as a quarter or a season (`IDEA-261223-sgv`), a month strip on the weekly calendar (`IDEA-261223-2w9`), rule M stage 2 (`IDEA-261223-kwd`).
- Any change to the Story 11.2 gate tool; the second-call and tier-call prompts and schemas; any migration; any GraphQL file; `apps/web` and `packages/ui`; `design-artifacts/`; `reextract-event.ts`; the correction path (corrections write `day`).
- A live Gemini call, a real post, caption, URL, name or phone in any committed file, `gate-report-private.md` and `month-labels.json` in the repository.

## Definition of Done

- [x] All acceptance criteria satisfied (AC 11 and 12 after the owner's gate `PASS`)
- [x] Required tests passing, run through the repo's check tooling: `packages/domain` (100% gate) and `packages/graphql-select` pass; the whole-repo run stops at `infrastructure` and `ui` (unrelated, Windows or local) and the whole backend suite did not complete locally, so only the backend files this story touches were run; CI decides (see Debug Log)
- [x] Lint (including `lint:invariants`) and type checks passing for the touched packages
- [x] The fingerprint ratchet, the request lock and the second-call and tier-call fingerprints all green after Task 9.3 (until then the two expected reds of AC 13 only)
- [x] `git diff --stat` against the baseline commit matches the File Change Plan (no migration, no `.graphql` file, no gate-tool file)
- [x] Committed on `claude/p-11-34` with `origin/master` merged in before every push; merged by the root session on the owner's instruction (no child merged); `done` set by the root session after a green deploy

## Completion Status

- [x] Story file created (2026-12-25); Pre-Coding Approval Gate approved by the owner (2026-12-25); status stays `in-progress` until the gate `PASS` (decisions file; AC 14)
- [x] Implemented and tested offline (Tasks 1 to 8); two review follow-up rounds done 2026-12-25
- [x] Item (f), the AD-61 sentence and the fingerprint wording (Task 8.2), 2026-12-26
- [x] Owner's gate run and release (Task 9): run 2 accepted 2026-12-26

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation, dev and the follow-up round)

### Debug Log References

- `plan` of the replay gate on a copy of the synthetic fixture set in a folder outside the checkout (offline, no key, no call), 2026-12-25: arm A proven to be the last gate's prompt; candidate hashes printed. **These are candidate hashes, NOT recorded in `extraction-fingerprints.ts`** (that waits for the owner's gate `PASS`).
- Size report (AC 1) recorded from the same `plan`.
- `EXPLAIN` (AC 8), volume run, recorded 2026-12-25 by the root session on the owner's decision (a separate local database `festgrid_vol` on the scratch cluster: migrate, `seed`, `seed:volume`, `vacuum analyze`), `apps/backend/src/explain-events-queries.ts` with `EXPLAIN_PRINT_PLANS=1`, run once with this story's code and once with `precisionStartCol` / `precisionEndCol` removed from `resolvers.ts` (restored afterwards). The plan shape is identical in both runs; only the `month` filter text differs. **Limit:** the volume data holds no `month` row, so the cost of the new read on many `month` rows was not measured.
- Full test run, 2026-12-25 follow-up round: `packages/domain` all green (100% coverage gate included), `packages/graphql-select` green, `lint` and `build` of the whole repo green. The whole-repo `test` run stopped at `infrastructure` and `ui`, neither touched by this story (Windows-only or local failures; CI decides). The whole `backend` suite **timed out** locally; the backend test files this story adds or changes were run directly with `tsx --test` (all green). The backend suite as a whole was therefore **not** completed locally: CI decides.

- Extra follow-up round (2026-12-25), real runs: `lint` and `build` green through `run-check.ts`, `pnpm --filter web build` green (the `shared-types` comment changed); `run-check.ts --kind test --filter` for `@festgrid/domain` (coverage gate included) and `@festgrid/graphql-select` green; the unfiltered `--kind test` run failed at `infrastructure` and `ui`, the same two as before, and turbo did not reach `backend`; the backend files this round touches were run directly with `tsx --test`: green. Whole backend suite: **not run to completion locally**; CI decides.

### Re-extraction duplicate paths (gate answer (b), owner 2026-12-25)

Re-extraction of the hand-written calendar post does not duplicate when the precision is carried (the AC 7 tests). The paths that can still create a duplicate:

- **A** the organizer later posts the real day (Stories 11.35 and 11.37).
- **B** a second roundup lists the same month item (Stories 11.35 and 11.37).
- **C** the dated event exists first and a roundup then gives only the month (Stories 11.35 and 11.37). A, B and C are not all closed by those stories.
- **D** a re-extract and Apply where an item's name changed a lot: a new stub. Backlog row `FIND-261225-src`.
- **E** accepting a URL correction proposal turns a month row into a day row. Backlog row `FIND-261225-5m3`.

### Gate run record (owner-run; counts only, no post, URL, caption or name)

**Run 1, 2026-12-25: NOT PASSED.** Run by the root session on the owner's instruction (the owner lifted "the owner runs `run`" for this story). The set was frozen before any model output, labels approved by the owner. **Owner decision (2026-12-25):** revise the prompt and run the gate again on a fresh set; the revision was approved by the owner. The set of run 1 has been read by a model and is not used again.

**Run 2, 2026-12-26: accepted by the owner (verdict `OWNER DECISION`).** Run by the root session on the owner's instruction, with the keys the owner named, on a fresh set frozen before any model output, labels approved by the owner. The owner accepted a looser per-post setting after seeing the result (`--per-post-slack`, Story 11.2 D6 leaves it to the owner; the owner was told this loosens the rule after the result was seen); rescored offline on the same recording and released with `--owner-accepted`, recorded in the release history. The labels were not changed after the output was seen. Reported, not gated: a gap in image ticket prices (the trigger of `IDEA-261124-ofm`).
- New main fingerprint: `16e171de2516c251+c983ca972abd9748`; second-call and tier-call fingerprints unchanged.

**Merge and deploy, 2026-12-26.** The owner chose to merge before Story 11.29 (slice L9, still `backlog`, not started). Pull request #480 merged (`1f192808f`);
every CI job green before the merge, the full backend suite included; the `master` pipeline (database migrations step, AWS infrastructure deploy) and Vercel green.
Not yet observed in production: the first real extraction of a post with a month-only item.

### Implementation Plan

As in the Dev Notes: the pure function `applyMonthPrecision` runs on the parsed events in the three callers, the precision is carried through message, insert, Apply and tier merge, the registration-stage reader reads the stored dates, and a read-only scorer reports the gate's month figures. The follow-up rounds changed the scorer, two passages of `epics.md`, one paragraph of `extraction-accuracy-eval.md`, three comments or docs that said only Story 11.34 will write `month`, and this file.

### Completion Notes List

- Follow-up round after the code review (2026-12-25), three patches, all done:
  - ✅ Resolved review finding [Patch]: scorer gated figure (owner decision on what the gated line counts); tests and the paragraph in `extraction-accuracy-eval.md` updated. The ratchet `date-precision-month-write.ratchet.test.ts` caught a doc comment that contained the literal precision text; reworded.
  - ✅ Resolved review finding [Patch]: this Dev Agent Record, the status, tasks, checklists and the duplicate-path section (above). Not done and said so: the owner's gate run (Task 9), the whole backend suite locally (timed out; see the Debug Log, "Extra follow-up round"). The volume `EXPLAIN` was done afterwards by the root session (Debug Log), the AD-61 sentence and the fingerprints (wait for the gate `PASS`).
  - ✅ Resolved review finding [Patch]: `epics.md` Story 11.34 "Depends on" and NOT TAKEN paragraph aligned with the owner's decisions.
- Extra follow-up round (2026-12-25), three patches, all done:
  - ✅ Resolved review finding [Patch]: scorer pairing; new counts `unmatchedRuns`, `exactDayUnmatched`, `monthOnlyUnmatched` are printed so a 0 on the gated line can be told from "nothing matched"; test added.
  - ✅ Resolved review finding [Patch]: ticked boxes. EXPLAIN settled by the owner's volume run; Task 8 split (8.2 open); Task 10.1 and the DoD test line un-ticked and say what was run. No code test possible for text fixes.
  - ✅ Resolved review finding [Patch]: three "only 11.34 will write" passages reworded (`7-event-dedup.md`, `event-notification-eligibility.ts`, `shared-types/src/index.ts`). Other instances searched: `reextract-event.ts` and its skill state a conditional that is still true. No test possible: comments and docs only.
- Docs touched by the fix: `docs/infrastructure/extraction-accuracy-eval.md` ("Month-only gate items"); the story's Acceptance Criteria header gets one bullet recording the owner decision, no AC meaning changed.
- **Status.** The story stays `in-progress`, not `review`: the decisions file ("Status after dev: in-progress; Status after review: in-progress") and AC 14 say the story is not `review` or `done` on code alone, before the owner's gate `PASS`. This differs from the generic skill step that sets `review`; the recorded owner decision wins. `sprint-status.yaml` was not moved. `extraction-fingerprint.ratchet.test.ts` and `extraction-replay-gate-commands.test.ts` stay red as expected (AC 13).

### File List

Extra follow-up round (second): `packages/domain/src/extraction-eval/month-recording-score.ts`, `packages/domain/src/extraction-eval/month-recording-score.test.ts`, `apps/backend/src/lib/ai-gateway/month-gate-recording-command.test.ts`, `docs/infrastructure/extraction-accuracy-eval.md`, `docs/infrastructure/7-event-dedup.md`, `apps/backend/src/lib/events/event-notification-eligibility.ts`, `packages/shared-types/src/index.ts`, this story file.

First follow-up round: `packages/domain/src/extraction-eval/month-recording-score.ts`, `packages/domain/src/extraction-eval/month-recording-score.test.ts`, `apps/backend/src/lib/ai-gateway/month-gate-recording-command.test.ts`, `docs/infrastructure/extraction-accuracy-eval.md`, `_bmad-output/planning-artifacts/epics.md`, this story file.

Whole story (`git diff --stat origin/master...HEAD`, 50 files): the story file, `backlog.yaml` (`CC-261223-j4n` stories list, `FIND-261225-src`, `-5m3`, `-een`), `deferred-work.md`, `sprint-status.yaml`, `epics.md`, `festgrid-architecture-spine.md` (AD-58 sentence), `prd.md` (marks and the Roundup sentence), `project-context.md`, `project-rules/backend-database.md`, the decisions file; backend: `score-month-from-gate-recording.ts`, `month-gate-recording-command.ts` and test, the three request-lock fixtures, `build-gemini-request.test.ts`, `extraction-variant-checks.test.ts`, `frozen-schema-enums.test.ts`, `generate-reextraction-preview.ts`, `process-ai-job.ts`, `process-ai-job.cursor.test.ts`, `process-extraction-step.ts`, `process-manual-extraction-job.test.ts`, `process-reextraction-preview.test.ts`, `production-extraction-variant.ts`, `apply-post-reextraction.test.ts`, `date-precision-month-write.ratchet.test.ts`, `events-registration-month-precision.test.ts`, `resolvers.ts`, `extracted-event.schema.ts`, `validate.test.ts`; docs: `3-database.md`, `extraction-accuracy-eval.md`; domain: `apply-month-precision.ts` and test, `build-event-insert-values.ts` and test, `events/index.ts`, `scrub-event-payload.ts`, `tier-merge.ts` and test, `transform-gemini-response-to-event-info.ts` and test, `types.ts`, `extraction-eval/index.ts`, `month-recording-score.ts` and test; `packages/graphql-select/drizzle-where.ts` and test.

## Change Log

- 2026-12-25: story created from `epics.md`, the proposal's section 4.1, the Story 11.36 record and the owner's decisions; three owner answers recorded in the story-creation session.
- 2026-12-25: addressed code review findings, 3 items resolved: the scorer's gated figure, the Dev Agent Record and story text reconciled with real runs, two stale passages of `epics.md` fixed.
- 2026-12-25: extra follow-up round (owner-approved), 3 items resolved: the month scorer's pairing and unmatched counts, ticked boxes reconciled with the record (EXPLAIN by the owner's volume run, Task 8 split, test runs stated as run), three comments and docs no longer say only Story 11.34 will write `month`.

### Review Findings

Code review 2026-12-25 (branch diff `origin/master...HEAD`, three layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three read the four rule files). Owner answer to the one decision, 2026-12-25.

- [x] [Review][Patch] Scorer gated figure [packages/domain/src/extraction-eval/month-recording-score.ts] — FIXED in the follow-up round; tests and doc paragraph updated
- [x] [Review][Patch] Dev Agent Record is empty and the story file is stale (status, tasks, Gate run record, File List, size report line, `EXPLAIN`, candidate hashes marked "not yet recorded in `extraction-fingerprints.ts`", the "Re-extraction duplicate paths" section). Fill them from real runs only; if a run was not done, say so [story file, "Dev Agent Record"] — FIXED in the follow-up round (real runs only; what was not done is said so)
- [x] [Review][Patch] `epics.md` Story 11.34 passages the tidy missed [_bmad-output/planning-artifacts/epics.md] — FIXED in the follow-up round
- [x] [Review][Defer] Two `month` rows of one event in the same month; `mergeSchedules` matches only one — deferred, rare model answer [packages/domain/src/events/apply-month-precision.ts]
- [x] [Review][Defer] A re-extract of an event stored earlier with an invented day may become an orphan plus a new stub — deferred, same class as duplicate paths D and E [packages/domain/src/events/pair-post-events.ts]
- [x] [Review][Defer] Local-only readers (`layer2/read-post.ts`, `poc-ingestion-preview.ts`, `gate-highlight.ts`) call the transform without `applyMonthPrecision` — deferred, none writes schedules to a database (answer files and previews), add the call if one ever does [packages/domain/src/events/transform-gemini-response-to-event-info.ts]
- [x] [Review][Defer] Deploy skew: an AI processor deployed before the ingestor sends a `month` row an old ingestor stores as a plain first-to-last-day range — deferred, one CDK deploy, window of seconds to minutes; name the deploy order in the pull request [apps/backend/src/lib/ai-processor/process-ai-job.ts]
- [x] [Review][Defer] Stepped path: a known limit of the step keys — deferred, not fixable in code [apps/backend/src/lib/ai-processor/process-ai-job.cursor.test.ts]

### Review Findings (round 2)

Code review 2026-12-25, round 2 (the whole story diff `69e28f4e..HEAD`, three layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three read the four rule files; this session read them too). The owner's recorded decisions (`decisions/p-11-34.md`) were applied; no new decision is needed. Round 1's three patches were checked against the code and are fixed where they named. Result: 0 decision-needed, 3 patch, 0 defer, 16 dismissed. Left as action items (owner answer: "Leave as action items"); no code or text was changed by this review.

- [x] [Review][Patch] Scorer pairing and unmatched items [packages/domain/src/extraction-eval/month-recording-score.ts] (edge + auditor + blind) — FIXED in the extra follow-up round: `unmatchedRuns` / `exactDayUnmatched` / `monthOnlyUnmatched` printed, doc paragraph, test
- [x] [Review][Patch] Ticked boxes contradict the Dev Agent Record (Task 6.1, Testing Requirements and Deliverables `EXPLAIN` lines; Task 10.1 and the Definition of Done test line; Task 8 and its item (f)). [story file] — FIXED in the extra follow-up round: EXPLAIN settled by the owner's volume run (Debug Log), Task 8 split into 8.1 (done) and 8.2 (open), Task 10.1 and the Definition of Done line say what was and was not run
- [x] [Review][Patch] Comments and a doc still say only Story 11.34 WILL write `month`: `docs/infrastructure/7-event-dedup.md`, `apps/backend/src/lib/events/event-notification-eligibility.ts`, `packages/shared-types/src/index.ts`. Reword all three; the `shared-types` comment change needs `pnpm --filter web build` (project rule). `packages/database/schema.ts` is still true and stays. [three files above] — FIXED in the extra follow-up round: the three passages reworded; `pnpm --filter web build` run and green; `reextract-event.ts` and `SKILL.md` checked and left: still true, they name a manual route

Dismissed (16, not repeated).

### Review Findings (round 3)

Code review 2026-12-25, round 3, the last one (the whole story diff `69e28f4e..HEAD`, 52 files; three layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three and this session read the four rule files: `project-context.md`, `backend-database.md`, `security.md`, `testing.md`). The decisions file (`11.34_bmad-code-review-3.md`) was read and applied; it answers nothing new, so no question to the owner. Round 1 and round 2 patches were checked against the code and are fixed where they named. No fingerprint, hash, gate reference, `extraction-fingerprints.ts`, migration, `.graphql` file or `process-manual-extraction-job.ts` is in the diff; the prompt text matches the approved text. Result: 0 decision-needed, 2 patch, 4 defer, 11 dismissed. Left as action items (owner answer: "Leave as action items"); no code or text outside this subsection was changed by this review.

- [x] [Review][Patch] The scorer can print a gated `0 item(s)` that says nothing about the model; a second line `EXACT-DAY ITEM NOT MATCHED IN A MAJORITY OF RUNS` is printed under it. [packages/domain/src/extraction-eval/month-recording-score.ts] (edge + auditor) -- FIXED by the root session after round 3 (owner answer 2026-12-25: fix directly, no further review round): the second line, one test, one doc sentence.
- [x] [Review][Patch] Text and records that contradict the code or the Dev Agent Record, ONE finding, six places: `docs/infrastructure/3-database.md` (the re-extract Apply keeps the precision the extraction carries), the header comment of `apps/backend/src/schema/date-precision-month-write.ratchet.test.ts`, the count of counts in this story (five), a stale Completion Notes pointer, the parent box of Task 10, and the File List (omitted files; files outside the File Change Plan and why). Fix all six places in one pass; no code behaviour changes. [places above] (auditor) -- FIXED by the root session after round 3 (owner answer 2026-12-25): all six places; comments and text only, no code behaviour.
- [ ] [Review][Defer] A known limit of the shared `matchEvents` used by the scorer; AC 9 forbids a second matcher and an edit of the gate modules, so this is not fixable in this story; record it in the "Month-only gate items" paragraph of `extraction-accuracy-eval.md` and read a surprising figure against the private labels [packages/domain/src/extraction-eval/month-recording-score.ts, match-events.ts] — deferred, the owner reads the gate figures themselves; a backlog row waits for the deferral registration below
- [ ] [Review][Defer] A recorded answer is read without the validator: malformed `applicableDaysOfWeek` or `datePrecision` values pass through `applyMonthPrecision`; production never sees either (the AJV schema rejects them), only a hand-made recording would; `Array.isArray(days) && days.length > 0` closes it [packages/domain/src/events/apply-month-precision.ts] — deferred, unreachable in production
- [ ] [Review][Defer] A schedule whose `eventStartDate` is not a string is dropped by `readMonthAnswer`, and a duplicate `runIndex` in a recording counts as two runs. Both read a recording the gate tool itself wrote and validated; deferred with the matcher note above [packages/domain/src/extraction-eval/month-recording-score.ts, readMonthAnswer]
- [ ] [Review][Defer] One uncounted case in `applyMonthPrecision` (round 2 dismissed it as harmless) [packages/domain/src/events/apply-month-precision.ts] — deferred

Dismissed (11, not repeated where an earlier round already decided them).

Rules read: this session: `_bmad-output/project-context.md`, `project-rules/backend-database.md`, `security.md`, `testing.md`. Blind Hunter, Edge Case Hunter, Acceptance Auditor: the same four files each (their reports end with the line).
