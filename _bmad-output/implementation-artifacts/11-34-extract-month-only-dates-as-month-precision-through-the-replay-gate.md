---
baseline_commit: 0e2615a541b4dbcb4aee639078bc72f170c3e4df
---

# Story 11.34: Extract month-only dates as month precision through the replay gate

## Story Details

- Epic: 11
- Story ID: 11.34
- Status: in-progress
- Process tier: Full (extraction prompt and schema change)
- Where: local (the replay gate runs real posts with images on the owner's key; the dev agent never makes a live call and never asks for a key)
- Slice: L12 (this story only). Branch `claude/p-11-34`. The owner merges; no agent merges (a merge to master deploys production). Never touch Story 11.35 (slice C12, rule M) or Story 15.1 (slice C13): other sessions may be running them.

<!-- Backlog row: CC-261223-j4n (proposal, `promoted`; this story's key is appended to its `stories:`). Owner decisions of this batch: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-34.md` (tracked source; read only). Source proposal: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-23-month-only-event-dates.md`, section 4.1 block "Extraction (Story 11.34)" (exact text of the prompt rule and the two ROUNDUP HANDLING clauses). -->

## Story

As a visitor,
I want the items of a calendar post that give only a month to appear as month dates,
so that they are neither lost nor shown on a day that nobody announced.

## Acceptance Criteria

**Differences from `epics.md`, the proposal and the PRD (owner decisions, 2026-12-25; the story file is the source of truth, `epics.md` Story 11.34 was tidied in this pull request, Pre-Coding Gate item (a)):**

- **No name rule.** A month-only item of a roundup or curator post is kept whatever its name. `epics.md` (Story 11.34, third criterion) and the proposal's sections 4.1 and 7 still describe the default rule R2 and the count `monthNameDropped`: **do not implement either.** Source: Story 11.36, "Production run record", O4 and O5 (29 of 29 labelled sample items were events; no rule met the limit; owner decision 2026-12-25).
- **A `month` row whose end date lies in a later month is kept as a day row over that range, not dropped.** `epics.md` and the proposal say "the item is dropped, counted `monthSpanDropped`"; PRD FR147 says a span of months is not a readable date. The owner (2026-12-25) chose: keep the day range; **the PRD is not edited for this**; the difference is recorded here. The count is `monthSpanKeptAsDay`. Start and end dates and times of such a row stay **exactly as the model returned them** (it is a day row now, so the month invariant "times null" does not apply to it). The prompt text is unchanged by this (rule 4e still tells the model that a span of months is not a readable date).
- **The gated month figure counts the model's raw answer.** AC 10's "returned with `datePrecision: 'month'`" means the value as the model returned it, before `applyMonthPrecision` (owner decision, 2026-12-25, delegated answer confirmed by the owner): an exact-day item the model marks `month` is counted even when the code then keeps the row as a day row (weekdays, an end date in a later month, an invalid start). The figure after the code is printed beside it as a reported figure, not gated. The same applies to the reported share of month-only items returned as `month` (the model's raw answer first, the figure after the code beside it).
- **The new sub-rule is `4e`, not `4d`.** `epics.md` and the proposal call it "4d", but rule 4d of the frozen prompt already exists (a schedule's location is the place of THAT date) and `build-gemini-request.test.ts` (line 391) pins its text. The new rule is inserted as `4e`; its text is the proposal's, byte for byte (Dev Notes, "Exact prompt text"). Pre-Coding Gate item (d).

**(Schema and validator)**

1. The model-facing schema in `production-extraction-variant.ts` gains, per schedule, an optional `datePrecision` with `type: 'STRING'` and `enum: [...DATE_PRECISIONS]` (`@festgrid/shared-types`, `['day', 'month']`), appended **after `stage`** in the schedule `properties`; it is **not** in `required` (absent means `day`); `eventStartDate` stays required. The AJV schema `geminiScheduleSchema` (`apps/backend/src/validation/extracted-event.schema.ts`) declares it (optional, nullable like its siblings, the same enum), and `GeminiSchedulePayload` (`packages/domain/src/events/types.ts`) gains `datePrecision?: DatePrecision | null`. A test proves: absent, `null`, `'day'` and `'month'` validate; `'week'` does not. `extraction-variant-checks.ts` passes (every model-facing property is declared by the validator) and its size report line is recorded in the Dev Agent Record; `frozen-schema-enums.test.ts` gains the tie "the main schema's `datePrecision` enum equals `DATE_PRECISIONS`, in order". [AD-61, AD-44 Rule 2]
2. The prompt changes **only** by rule `4e` and the two ROUNDUP HANDLING clauses, with the exact text of Dev Notes "Exact prompt text" (the proposal's section 4.1: only one calendar month is `month`; early, mid or late in a month is still `month`; a span of months, a quarter, a season or "later this year" is not a readable date; the first day of the month as `eventStartDate`; no times; and owner rule R for daily and weekly patterns). Nothing else in the text changes by hand; `build-gemini-request.ts` is not edited for prompt text. The header comment of `production-extraction-variant.ts` records that this one optional field enters the main call by the owner's decision (proposal OPEN Q-h); the **fingerprint in that comment waits for the gate** (AC 12).

**(The domain function and where it runs)**

3. One pure function in `packages/domain/src/events/` (proposed `apply-month-precision.ts`, `applyMonthPrecision(events)` over `GeminiEventPayload[]`) returns **new** events (it never mutates its input, unlike `stripMalformedLocationKeywords`) and numbers: `{ events, counts: { monthRows, monthTimeDropped, monthSpanKeptAsDay, monthWeekdaysKeptAsDay, monthDateInvalid } }`. For each schedule whose `datePrecision` is `'month'` (a `'day'`, `null` or absent value leaves the row as it is, and a `'day'` or `null` key is removed so a day row is identical to today's):
   - **start date not a calendar date** (not `YYYY-MM-DD` with month 01 to 12 and a real day) -> the precision is removed, the row is left as the model gave it (today's behaviour for such a row), counted `monthDateInvalid`;
   - **end date in a LATER month than the start date** -> the precision is removed and the row stays a day row over the model's own range, dates and times as returned, counted `monthSpanKeptAsDay` (owner decision above);
   - **`applicableDaysOfWeek` present and non-empty** -> the precision is removed and the row stays as the model gave it (a finite period with its weekdays is dated, rule 4a), counted `monthWeekdaysKeptAsDay`;
   - **otherwise** the row becomes `normalizeMonthSchedule(eventStartDate)` (first and last day of the start date's month; an `eventEndDate` in the same month is ignored), both times removed (counted `monthTimeDropped` once per row that carried a non-empty time), `datePrecision: 'month'` kept, counted `monthRows`.
   No name rule, no event is ever dropped by this function, and applying it twice gives the same events (idempotent). Tests, fictional fixtures, **100% domain coverage**: every branch above; a leap and a non-leap February, December, 30- and 31-day months; every month of two years as a property check that **every `month` row it emits satisfies `isWholeMonthRange(start, end)` and has null times** (Story 11.33 left "a check on its own writer" to this story, `3-database.md`); a post with several events and schedules mixing day, month and span rows; no mutation; idempotence. [FR147]
4. **Where it runs** (code, not the model; before the cursor's "new event" key is read, because that key is computed on the raw model events): right after the answer is parsed and validated, in exactly these three places and **not** in `process-manual-extraction-job.ts` (a correction proposal is always `day`: Story 11.33, corrections and moderator date edits write `day`; a month in a correction proposal stays the invented first day it is today, recorded as a known limit):
   - `processAiJob` (`process-ai-job.ts`), the one-request path, before the per-post cap and the post-extraction call;
   - `processExtractionStep` (`process-extraction-step.ts`), inside `runWindow` where a validated `payload` is accepted, so every window, half and step is normalised before `newEventsByKey(cursor.foundKeys, run.events)`;
   - `generateReextractionPreview` (`generate-reextraction-preview.ts`), right after `extractEventsWithGemini` returns, before `runPostExtractionCall`, so the raw events stored for Apply in the job result are already normalised.
   The counts are numbers on **one new log line per post** (one per request on the stepped path), printed only when `monthRows` or any count is above 0, next to the `stage_writes=off` line it imitates: `[processAiJob] month-precision post=<id> monthRows=<n> monthTimeDropped=<n> monthSpanKeptAsDay=<n> monthWeekdaysKeptAsDay=<n> monthDateInvalid=<n>` (the stepped path says `[processExtractionStep]`). There is no "existing extraction log line" to extend (the audit row needs a migration: out of scope); numbers and the post id only, never a name or a caption. A test reads the line from each of the three callers.
5. **The `month` precision reaches the database.** `transformGeminiResponseToEventInfo` copies `datePrecision` onto the schedule of `ExtractedEventMessage` only when it is `'month'` (an absent key keeps an old-shape message identical), `ExtractedScheduleMessage` (`types.ts`) gains `datePrecision?: DatePrecision`, and `buildEventInsertValues` copies it onto `ScheduleInsertValues` only when present (the key stays physically absent for a day row so the column default fires, the `detailLevel` and `stage` convention). The one file that writes the literal `'month'` is the domain function of AC 3; it is registered in `ALLOWED_WRITERS` of `apps/backend/src/schema/date-precision-month-write.ratchet.test.ts` with a reason, and the ratchet's negative controls stay. No other production file writes `'month'` (the copy form `datePrecision: s.datePrecision` is a copy of a value, allowed by the ratchet).
6. **The stepped path** (AC 4): the same schema and the same function serve every step. A test in the style of `process-ai-job.cursor.test.ts` proves that **one month item returned with two different invented days in two steps is one event** (the dedupe key of `eventDedupeKey` is name plus earliest start date: both answers normalise to the first of the month, so the second step finds the key and ingests nothing new), and a unit test pins `newEventsByKey` over two normalised answers.

**(Preview, Apply, tier merge: the writer path of the 106 month rows already in production)**

7. The call sites that read an extraction message's rows carry the precision: the re-extract preview (`build-reextraction-preview.ts` builds its rows from the message, which now carries it, through `buildEventInsertValues`), the Apply pairing and merge (`apply-post-reextraction.ts`, `mergeSchedules` in `set-event-primary-post.ts`: the carried precision makes `findScheduleByStartDate(..., 'month', ...)` find a stored month row), and the tier merge's main-row choice (`mainRowOf` in `packages/domain/src/events/tier-merge.ts` passes `datePrecision` to `computeDisplayFlags`). **A test on local Postgres with a fictional stored event that holds one `month` row (May of a fixed year, written by the test as the hand-written calendar post was) re-runs `applyPostReextraction` with an extraction that lists the same item as `month`: the result reuses the event, adds no event, adds no schedule row, and leaves the month row as it is** (the answer to Pre-Coding Gate item (b), Dev Notes "Re-extraction of the hand-written calendar post"). A second test shows the same stored event and an extraction that returns a real day for it: the day row is added and the unmatched month row is removed by the existing rule (no duplicate row, no second event). The other call sites named by Story 11.33's deferrals stay on the board (Dev Notes, "Story 11.33 hand-offs").
8. **Registration-stage month row (Story 11.33 "Differences" item 3, decided by the owner 2026-12-25).** The `month` containment test of `overlaps` reads the row's **stored** first and last day, not the display columns (the display columns of a flagged `registration` row hold only its end, so its window was `[last day, last day]`). One optional pair on the `scheduleDateRange` descriptor (names the dev's call, proposed `precisionStartCol` and `precisionEndCol` = `schedules.eventStartDate` and `schedules.eventEndDate`, set in `resolvers.ts`) is read in `packages/graphql-select/drizzle-where.ts` only when `precisionCol` is set; a descriptor without the pair, and every `day` row, behave exactly as before (the existing `drizzle-where.test.ts` cases pass unmodified). Local-Postgres tests (the `schedule-date-precision.test.ts` style, fictional event, fixed `now`): an event whose only displayed row is a **registration** `month` row of May is excluded by a window of May 25 to 31, by `TODAY` on May 31 and by a 10-day range, and included by a window that contains all of May, `UPCOMING` and the default visibility (Anytime); an `event`-stage `month` row behaves as in Story 11.33 (pinned again). `EXPLAIN` of the list query on the volume-seeded local database is re-run (`explain-events-queries.ts`) and its result recorded: the new read happens only for a `month` row, so the plan shape must not change. **No GraphQL schema change, no migration.** The owner allowed **one clarifying sentence** in AD-58's planned amendment (3) (Readers) that says a month row's containment test reads its stored first and last day; no other AD text changes.

**(Measuring the gate: a new read-only scorer; the Story 11.2 gate tool is not edited)**

9. The Story 11.2 gate tool does not score precision (its labels carry none) and **is not edited** (owner answer 2026-12-25, as for Story 11.27). A separate **read-only** reporting step delivers the month figures of AC 11: a pure scorer in `packages/domain/src/extraction-eval/` (new file beside the gate modules; the only existing file touched there is the barrel, one export line; 100% unit tested with hand-calculated numbers on a fictional recording) and a script `apps/backend/scripts/score-month-from-gate-recording.ts` (modelled on Story 11.27's `score-taxonomy-from-gate-recording.ts`; read its shape first) that reads `gate-recording.json` and a **private** `month-labels.json` in the set folder: per post id, a list of labelled items, each with a private name fragment and a `kind`: `exact-day`, `month-only`, `recurring-daily-weekly` or `other`. It matches model events to labelled items with the eval's own matcher (`packages/domain/src/extraction-eval/match-events.ts`; never a second name matcher), runs **the same domain function of AC 3** over each answered run's parsed events (so the drop and keep counts are the real ones), and prints **counts only**, with the same `#n` post numbering as the gate's public report. It refuses a recording or labels path inside the checkout (reuse `refuseInsideCheckout` from `gate-files.ts`), names no post, URL, caption or event name, writes no file in the repo, is never a CI step, refuses a repeated flag, an unreadable run is counted (never dropped silently), and a label id with no recording is reported (the review lessons of Story 11.27's scorer apply: labels in a prototype-free map, post numbering over the gate's own list). `gate-library-no-gateway.test.ts` and the single-place ratchets stay green.
10. The script prints, per arm and per post and pooled: the **gated** figure (arm B: labelled `exact-day` items returned with `datePrecision: 'month'`, per item the share of answered runs, and the line `EXACT-DAY ITEM RETURNED AS MONTH IN A MAJORITY OF RUNS: n item(s)`), and the **reported** figures: the share of labelled `month-only` items returned as `month` (per arm), items moved to `skippedItems` (entries per arm), the four counts of AC 3 summed over the runs of each arm, labelled `recurring-daily-weekly` items that still come back as events (target 0) and the share of month-only items on the stepped path (read from the recording's text; `0` when the set has no stepped post).

**(The gate, owner-run)**

11. The candidate passes the Story 11.2 replay gate (AD-61), run **by the owner** in their own shell with their own Gemini key: interleaved A/B against production, six or more runs, a fresh never-read caption set with labels written first, including calendar and roundup posts with month-only items, posts with exact dates only, multi-event posts, single-event posts and roundup posts with a list of regular events. **Gated** (the tool's verdict `PASS`): no lost events or schedules on any gate post more often than production; zero output-cap hits; no Gemini 400; **and, from the scorer of AC 9, no item whose label has an exact day returned as `month` in a majority of runs.** **Reported, not gated:** the figures of AC 10. **The dev agent never runs the gate live, never asks for a key and treats a rehearsal as no gate.**
12. **Only after a `PASS`** (or an `OWNER DECISION` the owner accepts with `--owner-accepted "<reason>"`), in the same pull request, with the public `gate-report.md` attached: `EXTRACTION_FINGERPRINTS.main` and `EXTRACTION_FINGERPRINT_GATE_REFERENCE` in `extraction-fingerprints.ts` (paste the `release` output, never compute and type a value by hand), the literal in `extraction-fingerprint.ratchet.test.ts`, the fingerprint quoted in the header comment of `production-extraction-variant.ts`; the request-lock fixtures of `build-gemini-request.request-lock.test.ts` (`instruction-default.txt`, `instruction-L2.txt`, `response-schema.json`, and any `request-L*.json` that moves) are regenerated **at coding time** (Task 2) so that the test stays green and the gate's arm B is the working tree (precedent: Story 11.27 Task 4.2; LF line endings, no update switch). **`extraction-fingerprints.ts` stays untouched until the owner's `PASS`.** No child, a check-fix child included, edits a hash, a fingerprint, a gate reference, a prompt text or a schema to make a red test pass.
13. **Expected red until the gate passes, and left red:** `extraction-fingerprint.ratchet.test.ts` (main fingerprint only) and `extraction-replay-gate-commands.test.ts`. Every other test is green. The second-call (arms S and X) and the tier-call fingerprints **do not change**; if one moves, **stop and ask the owner**.
14. If the candidate fails the gate, the story stops and asks the owner (fallback named in the proposal, OPEN Q-h: the two ROUNDUP HANDLING clauses without the field); no text or schema is edited to make a hash fit. The story is **not** `review` or `done` on code alone: the pull request with the code is merged only after the gate `PASS`; a child never sets `done` (the root session does it after the merge and a green deploy). The root session asks the owner about the ordering with Story 11.29 (slice L9, still `backlog`) before the code pull request is merged.

**(Documents)**

15. Documents, reviewed by hand and listed in the story checklist: (a) the PRD marks only, per the owner's rule: `[PLANNED: Story 11.34; not yet built]` of Section 3.7 "Roundup Posts" (prd.md line 121) and the mark of FR147 (line 43, `[PLANNED: Epic 11, Stories 11.33 to 11.37; not yet built]`, narrowed so it no longer lists 11.34; exact wording is Pre-Coding Gate item (c)); (b) `_bmad-output/project-rules/backend-database.md` "Schedule date precision" (it says `month` is "written only by Story 11.34's extraction": now built, the writer is `applyMonthPrecision` and the three callers); (c) `docs/infrastructure/3-database.md` lines 80 and 81 ("Who writes it": now built; the month invariant is held by the domain function and its property test); (d) `docs/infrastructure/extraction-accuracy-eval.md` gains a short paragraph in "The replay release gate": the month-only gate items, the scorer and the `month-labels.json` shape (no real name); (e) AD-58's one clarifying sentence (AC 8); (f) AD-61's "First release and fingerprint ratchet" paragraph gains one sentence naming the new main fingerprint **after** the gate passes; (g) the block "Planned changes in flight" of `_bmad-output/project-context.md` gets one sentence that Story 11.34 changed the main prompt (worded "candidate, pending the replay gate" until the `PASS`, as Story 11.27's review decided); (h) `epics.md` Story 11.34 text is tidied in the same pull request **only if** the owner says so at Pre-Coding Gate item (a). Nothing else in the PRD, AD-30, AD-58 (other than the one sentence) or AD-63 changes: if the work seems to need it, stop and ask.
16. The pull request description (written by the dev agent, public: no real post, name or URL) lists the owner-run steps of "The gate run" in order, attaches `gate-report.md` once it exists (never `gate-report-private.md`, never the set folder), and the story's "Gate run record" (Dev Agent Record) holds the counts, the verdict, the new fingerprint, the schema size line and the figures of AC 10. `git diff --stat` against the baseline is reviewed against the File Change Plan; **out-of-scope files stay untouched** (Out of Scope).

## Tasks / Subtasks

- [x] Task 1: The schema, the validator and the type (AC: 1)
  - [x] 1.1 `GeminiSchedulePayload.datePrecision`, `geminiScheduleSchema.datePrecision` (`extracted-event.schema.ts`), the model-facing property in `production-extraction-variant.ts` (after `stage`, not required); tests of the five values; `extraction-variant-checks` passes; the size report line recorded; the `frozen-schema-enums.test.ts` tie.
- [x] Task 2: The prompt through the variant (AC: 2, 12)
  - [x] 2.1 Rule `4e` after rule `4d` and the two clauses in ROUNDUP HANDLING, exact text of Dev Notes; header comment (the field, owner decision, OPEN Q-h) **without** a fingerprint; `build-gemini-request.test.ts` keeps its `4c` and `4d` assertions and gains `4e` and the two clauses.
  - [x] 2.2 Regenerate the request-lock fixtures (LF endings, no update switch) so the diff shows only rule 4e, the two clauses and the one schema property; confirm `request-L*.json` do not move (or say which and why).
  - [x] 2.3 `pnpm --filter backend exec tsx scripts/run-extraction-replay-gate.ts plan --set <empty or synthetic set outside the checkout>`: proves arm A is the last gate's prompt at `origin/master` and prints arm B's hash and the schema size line (offline, no key, no call). Record the candidate hashes in the Dev Agent Record **as not yet recorded in `extraction-fingerprints.ts`**.
- [x] Task 3: The domain function (AC: 3, 5)
  - [x] 3.1 `applyMonthPrecision` and its counts, tests to 100% coverage (every branch, the property check over months and years, no mutation, idempotence).
  - [x] 3.2 `ExtractedScheduleMessage.datePrecision`, the copy in `transformGeminiResponseToEventInfo` and in `buildEventInsertValues` (absent-not-empty), tests; `ALLOWED_WRITERS` entry with its reason.
- [x] Task 4: The three callers, the log line and the stepped test (AC: 4, 6)
  - [x] 4.1 `processAiJob`, `processExtractionStep` (inside `runWindow`), `generateReextractionPreview`; **not** `process-manual-extraction-job.ts` (a test shows a correction proposal is unchanged); the log line and a test per caller.
  - [x] 4.2 The stepped test (two invented days in two steps, one event) in the style of `process-ai-job.cursor.test.ts`, and the `newEventsByKey` unit test.
- [x] Task 5: Preview, Apply, tier merge (AC: 7)
  - [x] 5.1 `mainRowOf` passes the precision; the preview and Apply paths carry it (read each file first; Dev Notes table); the two local-Postgres Apply tests (same item as `month`; a real day).
- [x] Task 6: The registration-stage reader (AC: 8)
  - [x] 6.1 The descriptor pair, `drizzle-where.ts`, `drizzle-where.test.ts` additions (existing cases unmodified), the local-Postgres tests, `EXPLAIN` recorded; the AD-58 sentence.
- [x] Task 7: The scorer (AC: 9, 10)
  - [x] 7.1 Pure scorer in `packages/domain/src/extraction-eval/` + barrel line + tests (fictional recording, hand-calculated numbers, 100% coverage).
  - [x] 7.2 The script, argument errors, path refusals, counts-only output; tests on a fictional recording written to a temp folder outside the checkout.
- [x] Task 8: Documents (AC: 15)
  - [x] 8.1 Items (a) to (e), (g) and (h) (the owner said yes at gate item (a)) are done. Item (f) and the fingerprint wording of item (a) wait for Task 9 (the gate `PASS`). Task 8 is ticked for what can be done before the gate.
- [ ] Task 9: Gate run and record (AC: 11, 12, 13, 14, 16), **owner-run, dev agent waits**
  - [ ] 9.1 The dev agent finishes Tasks 1 to 8, opens the pull request as a **draft** (the fingerprint ratchet and the gate-commands test are expected red until 9.3) and hands the owner the steps of "The gate run".
  - [ ] 9.2 The owner runs the gate and the scorer. A `FAIL` stops the story and goes back to the owner (AC 14).
  - [ ] 9.3 After a `PASS`: paste the `release` output into `extraction-fingerprints.ts`, the ratchet literal and the variant header; attach `gate-report.md`; the AD-61 sentence; the PRD marks; the `project-context.md` wording.
  - [ ] 9.4 Full checks through the repo tooling; mark the pull request ready; status `review` only after the merge conditions of AC 14 (never `done`).
- [x] Task 10: Verification (AC: all)
  - [x] 10.1 `run-check.ts` / `run-act-with-checks.ts` for lint, build and tests of `packages/shared-types`, `packages/domain`, `packages/graphql-select`, `apps/backend` (rebuild `packages/domain` and `packages/database` dist before backend tests; compare the two known local-only backend failures with `mailbox-runner/test-baseline.json` when it exists; `lint:invariants`).
  - [x] 10.2 `git diff --stat` against `baseline_commit` reviewed against the File Change Plan and Out of Scope.

## Dev Notes

### Design decisions of this story (recorded, with their status)

| # | Decision | Status |
| --- | --- | --- |
| D1 | No name rule: every month-only item is kept | **Owner, 2026-12-25** (Story 11.36 record O4, O5; decisions file) |
| D2 | A month row with an end date in a later month is kept as a day range; count `monthSpanKeptAsDay`; the PRD is not edited for it | **Owner, 2026-12-25**, answered in the story-creation session |
| D3 | The month figures of the gate come from a new read-only scorer; the gate tool is not edited | **Owner, 2026-12-25**, answered in the story-creation session |
| D4 | Scope of Story 11.33's hand-offs: the writer path plus the registration-stage reader fix plus one AD-58 sentence; the other deferrals stay on the board | **Owner, 2026-12-25**, answered in the story-creation session |
| D5 | The new sub-rule is `4e` (rule `4d` exists and is pinned) | Created here; confirm at Pre-Coding Gate item (d) |
| D6 | The function runs in three places and not in the correction job | Created here (a correction proposal is always `day`); confirm at item (e) |
| D7 | A month row with a malformed date, with a weekday pattern, or with a span stays a day row; four counts and one new log line | Created here; confirm at item (e) |
| D8 | The first location of the two ROUNDUP clauses: inside the ROUNDUP HANDLING paragraph, after the skippedItems sentence and before the cap sentence | Created here; confirm at item (d) |

### Exact prompt text (the proposal's section 4.1, copied; do not reword)

Rule `4e`, inserted as a new line after rule `4d` of item 4 (same three-space indent as `4a` to `4d`, one line):

```
   4e. When the source gives only a month for a schedule and no day (for example "May 2027", "Mei: ..."), set datePrecision to "month" and eventStartDate to the first day of that month (YYYY-MM-01), and leave eventEndDate, eventStartTime and eventEndTime absent; never invent a day. Words such as early, mid or late in a month (awal, pertengahan, akhir) still mean "month". Use "month" only for one calendar month: a span of several months, a quarter, a season or "later this year" is not a readable date. Otherwise omit datePrecision.
```

The two ROUNDUP HANDLING clauses, appended inside the existing paragraph (line 250 at story creation) after `(e.g. "Jakarta Fun Run -- no date stated").` and before `Do not extract more than ${maxEvents} events`, each preceded by one space. Only the first letter of clause 1 is capitalised (it now follows a full stop); nothing else differs from the proposal:

```
One calendar month with datePrecision "month" counts as a readable date. An item that is only a daily or weekly repeating pattern with no dates of its own (for example "every Sunday", "every Saturday night", "daily") is not a readable date: do not extract it, do not pick an occurrence for it, and add it to skippedItems ("<name> -- recurring, no date"). A pattern that repeats monthly or less often ("every first Saturday of the month", "every month") is extracted once, for the first occurrence the post implies: with that day when the post fixes it, otherwise as one calendar month (datePrecision "month"); do not generate later occurrences. An item that lists its own dates, or states a finite period with its weekdays, is dated and is extracted as rules 4a and 4c say.
```

The text sits in a template literal: no backtick and no `${`. A byte-level test pins both insertions and that every other line of the prompt is unchanged (`build-gemini-request.test.ts` and the request-lock fixtures).

### Architecture and technical constraints

- **The field reaches the main call by decision, not by derivation.** Unlike Story 11.27 (derived enums), `datePrecision` is a hand-added property, so the fingerprint ratchet fails at once (expected, AC 13). **Do not record a locally computed fingerprint before the owner's `PASS`** (AD-61: recording a fresh hash of an intentionally changed prompt is what the gate exists to prevent).
- **Second call (arms S and X) and tier call:** `post-extraction-prompts.ts` is untouched; their fingerprints must not move (the ratchet's second and tier assertions stay green; if one moves, stop and ask). Nothing here changes them.
- **The key problem of the stepped path.** `eventDedupeKey(eventName, earliestStartDate)` (`packages/domain/src/posts/extraction-cursor.ts`, lines 62 to 99) is computed by `newEventsByKey` in `process-extraction-step.ts` (line 260) on the **raw** model events, **before** `buildExtractedEventMessage` runs the transform. That is why the normalisation cannot live only inside `transformGeminiResponseToEventInfo` (it runs after the key): the function of AC 3 runs on the raw events right after validation, and the transform only carries the result (AC 5). A month item whose invented day differs between two steps then has the same key.
- **Where each raw payload is made:** `process-ai-job.ts` (validation near line 314, events taken at line 470), `process-extraction-step.ts` (parse and `validatePayload` at lines 194 to 203, `events: payload.events.slice(0, PER_CALL_EVENT_CAP)` at line 250), `extract-events-with-gemini.ts` (lines 104 to 115, shared by the preview and by the correction job). `stripMalformedLocationKeywords` is the precedent for "a pure domain function run on the parsed payload".
- **Weekdays and the month row.** A month row never carries `applicableDaysOfWeek`; a model answer that has both is read as a dated period with its weekdays (rule 4a) and stays a day row (AC 3).
- **The invariant of a `month` row** (Story 11.33, `3-database.md`): `event_start_date` first day, `event_end_date` last day of one month, both times null. `normalizeMonthSchedule` builds it; `isWholeMonthRange` checks it. Both accept a malformed date (`2027-13-05` gives `2027-13-01`: Story 11.33 round 2 deferral), which is why AC 3 validates the date **before** calling them; do not change those two functions in this story.
- **Package boundaries:** the pure function and the scorer in `packages/domain` (no `fs`, no DB, no React); the script reads files in `apps/backend/scripts/`; AJV only in `apps/backend`; the schema enum is read from `DATE_PRECISIONS` in `packages/shared-types` (no new constant). No state management, no new loader, no analytics event, no i18n key.
- **Stage guard.** `guardScheduleStages` (transform) reads start and end dates; it now sees the normalised first-to-last-day range of a month row. Nothing to change; a test with a `registration` month row pins that the stage survives.
- **Concurrency with Story 11.35** (rule M, in progress in another session): it also touches the ingestion path and `packages/domain/src/events/`. Merge `origin/master` (merge, never rebase) before every push; the shared files are `types.ts`, `build-event-insert-values.ts` and `transform-gemini-response-to-event-info.ts`. Keep this story's edits to those files to the few lines of AC 5.

### Current state of the files this story changes (read at story creation, baseline `0e2615a5`; the dev agent re-reads each before editing)

| File | Today | This story changes | Must be preserved |
| --- | --- | --- | --- |
| `apps/backend/src/lib/ai-processor/production-extraction-variant.ts` | frozen text of fingerprint `9d0bca31a0eac8e0+bb15322e8ab17692`; schedule properties lines 46 to 70 end with `stage`; rule 4 at lines 257 to 261 (`4a` to `4d`); ROUNDUP HANDLING at line 250 | one property, rule `4e`, two clauses, header comment | every other byte; `required: ['isMainSchedule', 'eventStartDate', 'stage']`; `maxOutputTokens` 8192; the `promptEventTypes` filter |
| `apps/backend/src/validation/extracted-event.schema.ts` | `geminiScheduleSchema` (lines 46 to 77), `additionalProperties: false` | `datePrecision` | every other property; the schema stays `JSONSchemaType<GeminiSchedulePayload>` |
| `packages/domain/src/events/types.ts` | `GeminiSchedulePayload` (line 18), `ExtractedScheduleMessage` (line 151), `ScheduleInsertValues` (line 273, already has `datePrecision` at line 280) | two optional fields | the comment of line 279 is updated (extraction now sets it) |
| `packages/domain/src/events/transform-gemini-response-to-event-info.ts` | maps each schedule, no precision (lines 128 to 154) | copy `datePrecision` when `month` | every other line; the old-shape message stays identical |
| `packages/domain/src/events/build-event-insert-values.ts` | schedule values mapped at lines 67 to 100, no precision | copy `datePrecision` when present | the `detailLevel` and `stage` absent-key convention |
| `packages/domain/src/events/tier-merge.ts` | `mainRowOf` (lines 146 to 163) builds rows without precision | pass `datePrecision` | the merge decision and its tests |
| `apps/backend/src/lib/ai-processor/process-ai-job.ts`, `process-extraction-step.ts`, `generate-reextraction-preview.ts` | raw payload used as parsed | one call each, one log line | the order of the post-extraction call, the tier merge and the cap; the cursor lease logic |
| `apps/backend/src/lib/ai-processor/process-manual-extraction-job.ts` | maps `payload.events[0]` to a correction proposal (lines 81, 103) | **nothing** (a test pins it) | corrections write `day` |
| `packages/graphql-select/drizzle-where.ts`, `apps/backend/src/schema/resolvers.ts` (descriptor at lines 3956 to 3971) | month containment reads the display columns (lines 175 to 183) | the optional pair of stored-date columns, read only for a month row | every `day` row, every descriptor without the pair |
| `apps/backend/src/schema/date-precision-month-write.ratchet.test.ts` | `ALLOWED_WRITERS` is empty | one entry with its reason | the scan, its floor and negative controls |
| `apps/backend/src/lib/ai-processor/__fixtures__/extraction-request-lock/*` | the locked request of the last gate | rule 4e, the two clauses, the property | `request-L*.json` unless they really move |
| `apps/backend/src/lib/ai-processor/extraction-fingerprints.ts`, `extraction-fingerprint.ratchet.test.ts` | main `9d0bca31a0eac8e0+bb15322e8ab17692`, S, X and tier values | **only after the owner's `PASS`** (Task 9.3) | S, X and tier values; model; caps; all negative controls |
| `apps/backend/scripts/reextract-event.ts` | the local re-extract operator flips `date_precision` by `--meta` (lines 393 to 421) | **nothing** | see "Operator hand-off" below |

### The gate run (owner-run steps, in order)

The dev agent has no key and makes no live call. Nothing here runs until the owner says so.

1. **Write a fresh set outside the checkout** (the tool refuses a path inside it): real posts with images, never read by a model before and never used by an earlier release (the history file decides): calendar and roundup posts with month-only items (including "early", "mid" and "late in the month" wording), posts with exact dates only (including posts that look like calendars but give a day for each item), multi-event posts, single-event posts, and roundup posts with a list of regular events (daily and weekly items next to dated ones). Per post `label.json` and `gate.json` as in `extraction-accuracy-eval.md`, and one private `month-labels.json` (AC 9). **Write every label before any model output is read.**
2. `freeze`, then a `--rehearsal` run on a few posts (`plan` prints the request ceiling, proves arm A is the last gate's prompt at `origin/master`, prints the schema size line; a rehearsal is not a gate).
3. `run --runs 6` or more with `--max-requests` sized from the ceiling, over one or more Pacific days with `--resume`.
4. `score`, then `pnpm --filter backend exec tsx scripts/score-month-from-gate-recording.ts --recording <set-or-out>/gate-recording.json --labels <set>/month-labels.json` (AC 9, 10).
5. `release` prints the new main fingerprint and the gate-reference line for AC 12; `release --record --history <file>` appends the set to the history. The owner reads the figures and decides; a `FAIL` stops the story and asks (AC 14).
6. The dev agent (or a follow-up session) pastes the `release` output (AC 12), attaches `gate-report.md`, and the owner merges after reading it. `gate-report-private.md`, `month-labels.json` and the set folder are never committed or attached.

### Re-extraction of the hand-written calendar post (answer to Pre-Coding Gate item (b), from the code)

Production holds 106 `month` rows, one per event, from one calendar post written by hand on 2026-12-24 (Story 11.36 record, D1: "rows already marked `month`: rows 106, events 106, all active"). The question is whether re-extracting that post after this release can create duplicates. Reading the code at the baseline:

- **The one path that extracts a stored post again is the moderator re-extract, preview then Apply (AD-40).** `applyInTransaction` (`apps/backend/src/lib/extraction/apply-post-reextraction.ts`) loads every event linked to the post and their stored start dates (lines 172 to 199) and **pairs** each extracted item to a stored event by name and date (lines 202 to 205, `pairPostEventsToItems`), "never by ordinal".
- **A month item whose name is similar pairs with its stored event.** After this story the item's `eventStartDate` is the first of the month (AC 3), which equals the stored month row's start date, so the date score is 1 (`dateScore`, `packages/domain/src/events/pair-post-events.ts`, lines 89 to 98); a pair needs a score of 0.5 and a name similarity of 0.4 (lines 39 to 45, 115); greedy one-to-one taking is at lines 129 to 133. A paired item is `reuse`: no new event is created (`apply-post-reextraction.ts`, lines 275 to 303).
- **A reused event is written by `enrichAndPromoteEvent`, then `mergeSchedules`** (`set-event-primary-post.ts`, line 415). With this story the new schedule value carries `datePrecision: 'month'` (AC 5), so `findScheduleByStartDate(currentSchedules, start, 'month', ...)` (line 427) **finds the stored month row and patches it in place; no schedule row is inserted** (line 443 is the insert branch, taken only without a match).
- **Without the carried precision the same re-extract would not duplicate but would damage:** the new row would be `day` at the first of the month, `findScheduleByStartDate` would not match the stored month row (precision differs, Story 11.33), a day row on the first would be inserted and the unmatched month row deleted (lines 505 to 520: the delete is skipped only when the post names only months). That is why AC 5 and AC 7 are one change and why the test of AC 7 exists.
- **If the model returns a real day for an item the hand wrote as a month,** the day row is inserted and the unmatched month row is deleted by the same rule (a calendar addition on the month row would keep it, but a month row has no calendar toggle: Story 11.33). One row replaces the other; no second event.
- **What is not covered by that answer:** an item whose name changes so much that the pairing score falls below its floor becomes a `new` item (`apply-post-reextraction.ts`, line 306 to 320), goes through the ordinary ingestion matcher and may be created as a second stub, and the old event becomes an orphan left untouched (`pair-post-events.ts`, line 137). That risk exists for every re-extraction today and does not depend on precision. Whether another path (a re-scrape) can run extraction again on a stored post was not traced here; the dev agent does not assume it cannot.
- **Operator hand-off, not a code change:** `apps/backend/scripts/reextract-event.ts` still has the `--meta` option that flips rows to `month` by one guarded `UPDATE ... WHERE date_precision = 'day'` and throws (rolling the flip back) when it touches fewer rows than expected (lines 393 to 421). After this release the extraction itself writes `month`, so the owner must **not** pass `--meta` (the guard would touch 0 rows and abort the flip); the script's own header says "drop --meta once Story 11.34 writes it from extraction". The script is not edited here.

### Story 11.33 hand-offs: what this story takes and what stays on the board (owner, 2026-12-25, D4)

Production already holds 106 `month` rows, so Story 11.33's "latent until 11.34" notes are live today for those rows. This story takes: carrying the precision on the writer path (AC 5 and 7: the re-extract preview, the Apply pairing, the tier merge's main row), the registration-stage reader (AC 8) and the check on its own writer (AC 3 property test). Everything else stays on the board and is **not** done here; each remains a row and none is closed by this story:

| Item (Story 11.33 deferrals) | Row | Disposition |
| --- | --- | --- |
| negated date filter ("not this week") still lists month rows | `FIND-261224-0w2` | stays. Default recorded for the owner's confirmation at item (e): a month-only event is not "this week", so a negated filter listing it is consistent. |
| `shouldNewPostBecomePrimary` completeness counts a month row as a complete date; `withoutSupersededMonthRows` month-only comparison; AI-review evidence without precision (Story 11.35) | `FIND-261224-0w2`, `FIND-261224-t0r` | stays |
| two month rows of one month score 0 days in `match-scoring.ts` (a 11.35 scoring question); a month-only post inserts month rows beside a same-month day row on every enrich | `FIND-261224-t0r` | stays |
| `compareRows` ranks a month row by its first day; rule 0 and a blocked vendor-registration day row; `readIsMonthOnly`; the highlight programme places a month row at the 1st; the calendar toggle; no notification for non-organizer day rows | `FIND-261224-cnt`, `FIND-261224-t0r` | stays |
| shared UI predicate for month rows, related-events order, two pills on a month climax row, WCAG 2.5.3 wording of the card | `FIND-261224-dk3` | stays (UI) |
| `normalizeMonthSchedule` and `isWholeMonthRange` accept `2027-13-05` | `FIND-261224-cnt` | **handled at the writer** (AC 3 validates before calling them); the two functions are not changed |

### Architecture & UX Gate Findings

Epic 11's readiness report (`epic-readiness/epic-11-readiness.md`, `swept: true`, 2026-11-27) covers 11.1 to 11.22 and predates this story (added 2026-12-23), so the guard "does this story contain something the sweep did not anticipate" was applied. It adds **no** new external service, data entity, queue, Lambda or infrastructure dependency (the column exists: Story 11.33; the gate exists: Story 11.2; the fingerprint ratchet exists: Story 11.4). Gates 1 and 3 were therefore **not re-run**, and the reasoning is recorded here; Gate 2 was run **inline** in this session (the harness does not spawn subagents unless the owner asks) from the loaded evidence, with Freya's lens.

- **Gate 1 (architecture and infrastructure): no gap found.** No resolver, query, mutation or GraphQL field is added; the AI path stays on the adapter and the three-queue pipeline (the change is inside the existing main call and the domain code that follows it); AJV only in the backend; the new local script imports no gateway client. The registration reader fix changes one SQL branch in the single query path (AD-1/AD-2) and adds no endpoint.
- **Gate 2 (UI complexity and reusability): not applicable.** No component, hook or variant is added or changed; `DESIGN.md` and `EXPERIENCE.md` were not loaded: nothing visual changes (the month date line, pill and detail text are Story 11.33 part B, done).
- **Gate 3 (foundational and cross-cutting): no gap found.** The shared mechanisms this story needs exist: the replay gate (11.2), the request-lock and fingerprint ratchet (11.4), the column and `normalizeMonthSchedule` (11.33), the measured name-rule decision (11.36). The one new reusable mechanism, the scorer, is part of this story (the Story 11.27 AC 18 precedent), so `epics.md` and `sprint-status.yaml` get no new row.

### Data Type Compatibility & Migration Requirements

- **Mismatch check:** none blocking. The chain model schema (Gemini `STRING` enum) -> AJV `geminiScheduleSchema` -> `GeminiSchedulePayload` -> `ExtractedScheduleMessage` -> `ScheduleInsertValues` (already typed, `types.ts` line 280) -> `schedules.date_precision` (text with CHECK, Story 11.33) -> GraphQL `Schedule.datePrecision` (Story 11.33) has two gaps this story closes: `GeminiSchedulePayload` and `ExtractedScheduleMessage` have no field, and `buildEventInsertValues` does not copy it.
- **Required DB migration changes:** **No changes required.** `date_precision` exists and its CHECK allows `day` and `month`. The story stops and asks if it seems to need a migration or a GraphQL change.
- **Required TypeScript changes (all additive and optional):** the two interface fields above; one AJV property; one model-facing schema property; an optional descriptor pair for the reader. Nullability: the model may omit the field (day) or, rarely, send `null` (day); both are valid.
- **Backward compatibility and rollout:** an answer or a stored job result without the field means `day` (old results in `jobs.result_data` replay as before). A message in flight during the deploy has no `datePrecision`. The AI processor, ingestor and API deploy separately but the API already knows the column and the enum (Story 11.33, done and deployed), so no new skew window opens. The web already reads `Schedule.datePrecision` (part B).
- **Verification:** AJV tests of the five values; the tie test; the domain property test of the invariant; transform, insert-values and ratchet tests; the Apply and reader tests on local Postgres; `tsc` for the four packages; the request lock; the fingerprint ratchet after the gate.

### Analytics, i18n, state, loaders, setup

- **Analytics (AD-5):** none. **i18n (AD-6):** none (no user-facing text; the log line and the script output are operator text). **State management:** none. **Loaders:** none. **Cloud or external service setup:** none, so `SETUP_WALKTHROUGH.md` is not touched. **CLAUDE.md section 4** (architecture diagram upkeep) is not triggered: no service, queue, Lambda, scraper, database, hosting provider or major library is added, removed or replaced.

### Testing standards that apply here

- `packages/domain`: 100% lines, statements, functions and branches (`c8`, `all: true`); never exclude a production file; the function and the scorer need a test for every branch.
- `apps/backend`: `node:test` files; rebuild `packages/domain` and `packages/database` dist before backend tests; `pnpm --filter backend test` runs through the row-count ratchet (no new row may remain: the two Apply tests write events and schedules and must clean up what they create, snapshot-then-delete-created-since). Two backend tests are known local-only failures (`test-baseline.json`); lock-fixture tests read CRLF on a Windows checkout and fail locally on files that are not LF: generate the fixtures with LF endings and compare with the master baseline before claiming a regression. **Some tests fail on Windows only; CI decides.**
- **Time in tests:** pass a fixed `now`; never read the real clock for an exact value (`testing.md`).
- **Local Postgres:** the native cluster is corrupt; a scratch cluster runs on `localhost:55432` (database `festgrid`, migrated and seeded) and `DATABASE_URL=postgresql://postgres:postgres@localhost:55432/festgrid` is exported to the run and wins over `.env`. No production database, no AWS, no writer credential, no paid call.
- **Live runs:** none by the dev agent (no Gemini, no scrape). The gate and the scorer run are the owner's.
- Use the repo's own tooling (`run-check.ts`, `run-act-with-checks.ts`), not raw `pnpm`. Do not change the line endings of any file. The repository is public: **fictional fixtures only** (no real caption, post URL, account or event name, phone, key or database URL in any committed file, PR text or log); stage named files only, never a directory.

### References

- Epic text: `_bmad-output/planning-artifacts/epics.md`, "Story 11.34" (superseded where "Differences" above says so)
- Source proposal: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-23-month-only-event-dates.md`, section 4.1 block "Extraction (Story 11.34)", sections 7 and 9 (OPEN Q-a, Q-h, Q-l, Q-m)
- Story 11.36, "Production run record" (O3, O4, O5: the name-rule decision and the 106 marked rows)
- Story 11.33 (the contract of a `month` row; "Differences" item 3; the review deferrals, `deferred-work.md`, backlog `FIND-261224-0w2`, `-cnt`, `-t0r`, `-dk3`)
- Story 11.27, "The gate run", "Gate run record" and the replay gate notes (the precedent for this story's structure, the scorer and the expected red tests)
- `docs/infrastructure/extraction-accuracy-eval.md`, "The fingerprint ratchet" and "The replay release gate"
- Architecture spine: AD-58 (display flags, planned amendment on month rows), AD-61 (replay gate, fingerprint ratchet), AD-44 Rule 2, AD-46 to AD-51 (cursor and stepped extraction), AD-40 (re-extract preview and Apply)
- PRD: Section 3.1 FR147 (line 43), Section 3.7 "Roundup Posts" (line 121), Section 5 "AI Extraction Quality" (FR141)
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
- `packages/domain/src/events/apply-month-precision.ts` and its test (the one pure writer of `month`; name is the dev agent's call within this folder)
- `packages/domain/src/extraction-eval/month-recording-score.ts` and its test (pure scorer; name is the dev agent's call within this folder)
- `apps/backend/scripts/score-month-from-gate-recording.ts` and its test (read-only)
- tests: the stepped test (next to `process-ai-job.cursor.test.ts`), the Apply-with-a-stored-month-row tests and the registration-stage reader tests (local Postgres, next to `schedule-date-precision.test.ts`), the three-caller log tests (names are the dev agent's call)

Modify:
- `apps/backend/src/lib/ai-processor/production-extraction-variant.ts` (property, rule `4e`, two clauses, header; fingerprint in the header after the gate), `extraction-fingerprints.ts` and `extraction-fingerprint.ratchet.test.ts` (**after the gate only**), `__fixtures__/extraction-request-lock/*`, `build-gemini-request.test.ts`, `frozen-schema-enums.test.ts`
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
- AD-58 planned amendment (month rows, display rule 0, readers) and the registration-stage difference -> AC 5, 7, 8
- FR147 and PRD Section 3.7 (month-only dates, roundup items, recurring patterns, owner rule R) -> AC 2, 3, 15
- AD-46 to AD-51 (stepped extraction; the key `eventDedupeKey` is read on raw events) -> AC 4, 6
- AD-40 (re-extract preview and Apply reuse events by name and date) -> AC 7, Dev Notes
- AD-44 Rule 2 (the AJV validator declares every model-facing property) -> AC 1
- AD-1/AD-2 (no new endpoint) -> none added; AD-3 (migrations) -> **no schema change**, stated in the Data Type section
- Package rules (`packages/domain` pure and 100% tested; ajv only in backend; no React in domain) -> Dev Notes, File Change Plan
- Owner standing rules (no live call, no production database or AWS or writer credential, no merge, merge `origin/master` before every push, public repo: fictional fixtures only, counts only; stop and ask for a migration, a GraphQL change, a change of AD-30, AD-58 or AD-63 beyond the one sentence, a PRD change beyond the marks, a prompt or schema change beyond rule 4e and the two clauses, or a moved second-call or tier fingerprint) -> AC 11 to 16, Testing standards

### Verification Plan

- Unit: domain (the function incl. the property check, the scorer; 100% coverage); backend (AJV values, the tie test, `build-gemini-request.test.ts`, the request lock, the three-caller log tests, the stepped test, the ratchet `ALLOWED_WRITERS`, the script on a fictional recording); `drizzle-where.test.ts`.
- Local Postgres: the two Apply tests of AC 7 and the registration-stage reader tests of AC 8; the existing `schedule-date-precision.test.ts` and `events-date-precision.test.ts` stay green unmodified; `EXPLAIN` re-run and recorded.
- Build and type: `tsc` of `packages/shared-types`, `packages/domain`, `packages/graphql-select`, `apps/backend`; lint including `lint:invariants` for `apps/backend`. No web build is needed (nothing under `apps/web` or `packages/ui` changes, and `check:graphql-skew` is not affected: no document or schema changes); the dev agent runs `pnpm --filter web build` only if `packages/shared-types` changes.
- Offline pre-flight of the gate: `plan` (no key, no call).
- Expected red (left red): `extraction-fingerprint.ratchet.test.ts` and `extraction-replay-gate-commands.test.ts`.
- Owner-run: the gate (AC 11), the scorer (AC 9, 10), the merge.

## Pre-Coding Approval Gate

**Not delegated: the owner answers this gate themselves, one question at a time, each question carrying its own context** (decisions file, 2026-12-25). A message from a peer or a sub-agent is not an approval. The dev agent starts only after the owner's answers are recorded here, with their source.

- [x] Scope confirmation (the 16 acceptance criteria; one pull request; the gate and the scorer run are the owner's; no live call; the story is not `review` or `done` on code alone)
- [x] Architecture and boundary confirmation (no migration, no GraphQL change, no change of AD-30 or AD-63; AD-58 one clarifying sentence; the gate tool untouched; the pure function and scorer in `packages/domain`, the script in `apps/backend/scripts`; the fingerprint recorded only after a gate `PASS`)
- [x] Testing plan confirmation (the Verification Plan above; the draft pull request carries two expected red checks until the gate passes)
- [ ] **Questions from the owner's decisions file, each its own question:**
  - [x] **(a) The `epics.md` text of Story 11.34.** It still describes the name rule R2 and `monthNameDropped`, the span drop `monthSpanDropped` and the rule label "4d" (this story differs on all three, "Differences" above). Table to show: the three passages and this story's text. Options: tidy `epics.md` Story 11.34 in this pull request (recommended: one source of truth), or leave it and let the story file stand. State: **ANSWERED (owner, 2026-12-25): tidy the `epics.md` text of Story 11.34 in this pull request; only that story's text.**
  - [x] **(b) Duplicates when the hand-written calendar post (106 month rows) is re-extracted after the release.** Answered from the code (Dev Notes, "Re-extraction of the hand-written calendar post", with file and line): no duplicate on the pairing path **provided the precision is carried** (AC 5 and 7, tested on local Postgres); the residual risk is an item whose name changes below the pairing floor, which exists today; and the owner must not pass `--meta` to `reextract-event.ts` after the release. Confirm the answer and the AC 7 test. State: **ANSWERED (owner, 2026-12-25): accepted, no extra code.** Duplicate paths recorded in the Dev Agent Record ("Re-extraction duplicate paths"): A, B, C belong to Stories 11.35 and 11.37; D and E get one `backlog.yaml` row each in this pull request.
- [ ] **Questions raised at story creation, each its own question:**
  - [x] **(c) PRD marks.** The owner's rule allows removing only the `[PLANNED: Story 11.34]` marks. Table to show: Section 3.7 "Roundup Posts" (line 121) still says "a month-only item is kept only when its name has at least two meaningful words or it names its own place", which the owner's no-name-rule decision made false, and FR147 (line 43) says "a span of months ... is not a readable date" while the owner kept span rows as a day range; the FR147 mark covers "Stories 11.33 to 11.37", so removing only 11.34's part means narrowing a range. Options: remove/narrow the marks only and leave those two sentences stale (the owner's rule as written), or also correct the Roundup sentence (needs the owner's word: a PRD change beyond marks). State: **ANSWERED (owner, 2026-12-25): remove or narrow the PLANNED marks and correct the Section 3.7 "Roundup Posts" sentence about the name filter (every month-only item is kept whatever its name). No other PRD change; the FR147 span sentence stays.**
  - [x] **(d) The prompt text.** Rule `4e` instead of `4d` (the label `4d` is taken and pinned by a test), and the two ROUNDUP HANDLING clauses placed after the skippedItems sentence and before the cap sentence with the first letter of clause 1 capitalised. Table to show: the exact text of Dev Notes. Approve? State: **APPROVED (owner, 2026-12-25): label `4e` and the exact text of Dev Notes.**
  - [x] **(e) Developer-level decisions D6 and D7** for the owner's confirmation: the function is not called in the correction job (a correction proposal is always `day`; a month in a correction stays the invented first day, as today); a month row with a malformed date, a weekday pattern or a span stays a day row (four counts, one new log line); the negated date filter is left as it is (a month-only event is not "this week", so "not this week" listing it is consistent). Approve? State: **APPROVED (owner, 2026-12-25): D6, D7 and the negated date filter left as it is.**
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted (no prerequisite story: Gates 1 and 3 by the epic-11 sweep and the guard above, Gate 2 not applicable; Stories 11.2, 11.4, 11.27, 11.33 and 11.36 are `done`)
- [x] Explicit human approval state: **APPROVED by the owner, 2026-12-25** (source: `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-34.md`, "Pre-Coding Approval Gate answers" and "Gate approval")

## Testing Requirements

- [x] Unit tests (domain, 100%): `applyMonthPrecision` (every branch, the property check, idempotence, no mutation), the transform and insert-values copy, `mainRowOf` with precision, the scorer.
- [x] Backend tests: AJV values, the tie test, the prompt assertions (`4c`, `4d`, `4e`, the clauses), the request lock, the three callers' log lines and normalisation, the correction job unchanged, the stepped test, the `ALLOWED_WRITERS` ratchet, the script on a fictional recording, `drizzle-where.test.ts`; stay green untouched: schema and codegen consistency, `gate-library-no-gateway.test.ts`, single-place ratchets, the S, X and tier fingerprint assertions.
- [x] Local Postgres: the two Apply tests (same item as `month`; a real day), the registration-stage reader tests, `EXPLAIN` recorded; the Story 11.33 reader suites pass unmodified.
- [ ] Integration or E2E: none added (no web change).
- [ ] Owner-run, recorded in the Gate run record: the replay gate verdict, the scorer figures. (Waits for the owner's gate run.)

## Deliverables Checklist

- [x] Schema property, AJV property, type fields, the tie test, the size report line
- [x] Rule `4e` and the two ROUNDUP HANDLING clauses; request-lock fixtures regenerated; `plan` rehearsal hashes recorded
- [x] `applyMonthPrecision` with its counts and tests; `ALLOWED_WRITERS` entry
- [x] The three callers, the log line, the stepped test; the correction job pinned unchanged
- [x] Carry through message and insert; preview, Apply and tier merge; the two Apply tests
- [x] Registration-stage reader fix, tests and `EXPLAIN`; the AD-58 sentence
- [x] Month scorer and script
- [ ] Documents of AC 15 (done except the AD-61 sentence and the fingerprint wording, which wait for the gate `PASS`; marks, `backend-database.md`, `3-database.md`, `extraction-accuracy-eval.md`, AD-58 and AD-61 sentences, `project-context.md`, `epics.md` if the owner says so)
- [ ] (Owner-run, open) Draft pull request with the owner-run steps; after the gate: fingerprints and gate reference recorded, `gate-report.md` attached
- [x] Dev Agent Record filled in; the Gate run record stays empty until the owner's gate run

## Out of Scope

- Any name rule or `monthNameDropped` (owner, 2026-12-25); dropping an item for a month span (kept as a day range); a code backstop for recurring items (added only if the gate shows the clause is not enough, as its own change).
- Every other Story 11.33 deferral (table "Story 11.33 hand-offs"), the notification gaps, dedup scoring of month rows and rule M (Story 11.35, slice C12), the labelling and stored-pair scan (Story 11.37), the backfill (Story 11.29, slice L9), Story 15.1 (slice C13), the relabelling of stored whole-month day rows (`IDEA-261223-mmq`), wider precision such as a quarter or a season (`IDEA-261223-sgv`), a month strip on the weekly calendar (`IDEA-261223-2w9`), rule M stage 2 (`IDEA-261223-kwd`).
- Any change to the Story 11.2 gate tool; the second-call and tier-call prompts and schemas; any migration; any GraphQL file; `apps/web` and `packages/ui`; `design-artifacts/`; `reextract-event.ts`; the correction path (corrections write `day`).
- A live Gemini call, a real post, caption, URL, name or phone in any committed file, `gate-report-private.md` and `month-labels.json` in the repository.

## Definition of Done

- [ ] All acceptance criteria satisfied (AC 11 and 12 after the owner's gate `PASS`)
- [x] Required tests passing, run through the repo's check tooling; `packages/domain` at 100% (the backend suite as a whole timed out locally, see Completion Notes)
- [x] Lint (including `lint:invariants`) and type checks passing for the touched packages
- [ ] The fingerprint ratchet, the request lock and the second-call and tier-call fingerprints all green after Task 9.3 (until then the two expected reds of AC 13 only)
- [x] `git diff --stat` against the baseline commit matches the File Change Plan (no migration, no `.graphql` file, no gate-tool file)
- [ ] Committed on `claude/p-11-34` with `origin/master` merged in before every push; never merged by an agent; the story status moves only by the workflow tools and never to `done` by a child

## Completion Status

- [x] Story file created (2026-12-25); Pre-Coding Approval Gate approved by the owner (2026-12-25); status stays `in-progress` until the gate `PASS` (decisions file; AC 14)
- [x] Implemented and tested offline (Tasks 1 to 8); one review follow-up round done 2026-12-25
- [ ] Owner's gate run and release (Task 9)

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (story creation, dev and the follow-up round)

### Debug Log References

- `plan` of the replay gate on a copy of the synthetic fixture set in a folder outside the checkout (offline, no key, no call), 2026-12-25: `arm A baseline@origin/master proven to be the last gate's prompt; prompt hashes A f1931011ae1f, B f4fa726526b1`; `the production second and tier calls match the record`; ceiling 48 requests for 3 posts and 6 runs. **These are candidate hashes, NOT recorded in `extraction-fingerprints.ts`** (that waits for the owner's gate `PASS`).
- Size report (AC 1) from the same `plan`: `variant production: schema 75 enum values, 66 nodes, 3397 chars (+57 vs arm A); size not proven by a live call`. (The variant is named `production` because arm B is the working tree.)
- `EXPLAIN` (AC 8): `src/explain-events-queries.ts` was run on the local scratch database (port 55432), which is seeded but **not** volume-seeded (the script says so and skips three scenarios). Its main selects ran 0.4 to 1.7 ms with sequential scans on every table, which is what a tiny table gives; this is **no evidence** about the plan shape at volume. Not done: the volume seed (`seed:volume` writes rows that break DB-backed tests). The code argument stays: the new stored-date read sits inside the `month` branch behind `precisionCol` and is read for a `month` row only.
- Full test run, 2026-12-25 follow-up round: `packages/domain` all green (100% coverage gate included), `packages/graphql-select` green, `lint` and `build` of the whole repo green (8 of 8 tasks each). The whole-repo `test` run stopped at `infrastructure` (11 `CI wiring` tests) and `ui` (radix timing lines), neither touched by this story (Windows-only or local failures; CI decides). The whole `backend` suite **timed out after 1200 s** locally on this machine; instead the backend test files this story adds or changes were run directly with `tsx --test`: scorer command, validator, frozen enums, request builder, cursor test, the month-write ratchet, Apply, registration reader, preview, correction job, variant checks (all green after the fix below). The backend suite as a whole was therefore **not** completed locally: CI decides.

### Re-extraction duplicate paths (gate answer (b), owner 2026-12-25)

Re-extraction of the hand-written calendar post does not duplicate when names still pair and the precision is carried (the AC 7 tests). The paths that can still create a duplicate:

- **A** the organizer later posts the real day: a second event (Stories 11.35 and 11.37).
- **B** a second roundup lists the same month item: a second stub, no suggestion (Stories 11.35 and 11.37).
- **C** the dated event exists first and a roundup then gives only the month: an extra stub (Stories 11.35 and 11.37). A, B and C are not all closed by those stories (one-word names; pairs without a place act only under the `all` switch).
- **D** a re-extract and Apply where an item's name changed below the pairing floor: a new stub, at most 10 per Apply. Backlog row `FIND-261225-src`.
- **E** accepting a URL correction proposal turns a month row into a day on the 1st. Backlog row `FIND-261225-5m3`.

### Gate run record (owner-run; counts only, no post, URL, caption or name)

### Implementation Plan

As in the Dev Notes: the pure function `applyMonthPrecision` runs on the parsed events in the three callers, the precision is carried through message, insert, Apply and tier merge, the registration-stage reader reads the stored dates, and a read-only scorer measures the gate's month figures. The review follow-up round (below) changed only the scorer, two passages of `epics.md`, one paragraph of `extraction-accuracy-eval.md` and this file.

### Completion Notes List

- Follow-up round after the code review (2026-12-25), three patches, all done:
  - ✅ Resolved review finding [Patch]: scorer gated figure. `month-recording-score.ts` now counts `datePrecision` as the model returned it (the raw event of the answer, matched through the same index as the normalised event, because `applyMonthPrecision` keeps order and number of events) for the gated line `EXACT-DAY ITEM RETURNED AS MONTH IN A MAJORITY OF RUNS` and for the pooled and per-item figures; the after-code figure is a new field (`monthRunsAfterCode`, `exactDayAsMonthAfterCode`) printed as "reported, after the code". **Other instance of the same cause, fixed:** the reported share of month-only items returned as `month` counted after the code too; it now counts the model's answer and prints the after-code share beside it (`monthOnlyAsMonthAfterCode`). Test that fails without the fix: `scoreMonth: the gated figure counts the model's raw month ...` (arm B, post #2: weekday and later-month-end rows are `month` in 2 of 2 raw runs, a majority, and 0 after the code; the old code said 0 items), plus the changed `formatMonthReport` and script assertions; all numbers hand-calculated in the test comments. The ratchet `date-precision-month-write.ratchet.test.ts` caught a doc comment of mine that contained the literal precision text; reworded (the ratchet is the test that guards this).
  - ✅ Resolved review finding [Patch]: this Dev Agent Record, the status, tasks, checklists and the duplicate-path section (above). Not done and said so: the owner's gate run (Task 9), the volume `EXPLAIN`, the whole backend suite locally (timed out), the AD-61 sentence and the fingerprints (wait for the gate `PASS`).
  - ✅ Resolved review finding [Patch]: `epics.md` Story 11.34 "Depends on" now says Story 11.36 measured the name rule and the owner decided there is none; the NOT TAKEN paragraph says "rule 4e and the month normalisation" and no name rule.
- Docs touched by the fix: `docs/infrastructure/extraction-accuracy-eval.md` ("Month-only gate items": the gated line counts the model's raw answer; the figure after the code is reported); the story's Acceptance Criteria header gets one bullet recording the owner decision, no AC meaning changed.
- **Status.** The story stays `in-progress`, not `review`: the decisions file ("Status after dev: in-progress; Status after review: in-progress") and AC 14 say the story is not `review` or `done` on code alone, before the owner's gate `PASS`. This differs from the generic skill step that sets `review`; the recorded owner decision wins. `sprint-status.yaml` was not moved. `extraction-fingerprint.ratchet.test.ts` and `extraction-replay-gate-commands.test.ts` stay red as expected (AC 13).

### File List

Follow-up round: `packages/domain/src/extraction-eval/month-recording-score.ts`, `packages/domain/src/extraction-eval/month-recording-score.test.ts`, `apps/backend/src/lib/ai-gateway/month-gate-recording-command.test.ts`, `docs/infrastructure/extraction-accuracy-eval.md`, `_bmad-output/planning-artifacts/epics.md`, this story file.

Whole story (`git diff --stat origin/master...HEAD`, 50 files): the story file, `backlog.yaml` (`CC-261223-j4n` stories list, `FIND-261225-src`, `-5m3`, `-een`), `deferred-work.md`, `sprint-status.yaml`, `epics.md`, `festgrid-architecture-spine.md` (AD-58 sentence), `prd.md` (marks and the Roundup sentence), `project-context.md`, `project-rules/backend-database.md`, the decisions file; backend: `score-month-from-gate-recording.ts`, `month-gate-recording-command.ts` and test, the three request-lock fixtures, `build-gemini-request.test.ts`, `extraction-variant-checks.test.ts`, `frozen-schema-enums.test.ts`, `generate-reextraction-preview.ts`, `process-ai-job.ts`, `process-ai-job.cursor.test.ts`, `process-extraction-step.ts`, `process-manual-extraction-job.test.ts`, `process-reextraction-preview.test.ts`, `production-extraction-variant.ts`, `apply-post-reextraction.test.ts`, `date-precision-month-write.ratchet.test.ts`, `events-registration-month-precision.test.ts`, `resolvers.ts`, `extracted-event.schema.ts`, `validate.test.ts`; docs: `3-database.md`, `extraction-accuracy-eval.md`; domain: `apply-month-precision.ts` and test, `build-event-insert-values.ts` and test, `events/index.ts`, `scrub-event-payload.ts`, `tier-merge.ts` and test, `transform-gemini-response-to-event-info.ts` and test, `types.ts`, `extraction-eval/index.ts`, `month-recording-score.ts` and test; `packages/graphql-select/drizzle-where.ts` and test.

## Change Log

- 2026-12-25: story created from `epics.md`, the proposal's section 4.1, the Story 11.36 record and the owner's decisions; three owner answers recorded in the story-creation session (span kept as a day range, a new read-only scorer, the writer path plus the registration-stage fix with one AD-58 sentence).
- 2026-12-25: addressed code review findings, 3 items resolved: the scorer's gated figure counts the model's raw `datePrecision` (after-code figure reported beside it, also for the month-only share), the Dev Agent Record and story text reconciled with real runs, two stale name-rule passages of `epics.md` fixed.

### Review Findings

Code review 2026-12-25 (branch diff `origin/master...HEAD`, three layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three read the four rule files). Owner answer to the one decision, 2026-12-25: gate the scorer on the model's raw answer.

- [x] [Review][Patch] Scorer gated figure counts the row after `applyMonthPrecision`, so an exact-day item the model marked `month` is not counted when the code removes the precision (weekdays, later-month end, invalid start). Owner decision: the gated line `EXACT-DAY ITEM RETURNED AS MONTH IN A MAJORITY OF RUNS` counts `datePrecision: 'month'` as the model returned it (raw event, before the function); the after-code figure stays as a reported figure; update the tests with hand-calculated numbers and the paragraph in `extraction-accuracy-eval.md` [packages/domain/src/extraction-eval/month-recording-score.ts:242] — FIXED in the follow-up round: the gated line and the month-only share count the raw answer, the after-code figure is printed beside them; tests with hand-calculated numbers; doc paragraph updated
- [x] [Review][Patch] Dev Agent Record is empty and the story file is stale: Status `ready-for-dev`, tasks unchecked, no Gate run record, File List, size report line of `extraction-variant-checks` (AC 1), `EXPLAIN` re-run (AC 8), `plan` candidate hashes marked "not yet recorded in `extraction-fingerprints.ts`" (Task 2.3), and the "Re-extraction duplicate paths" A to E section that gate answer (b) says is recorded here (the checkbox at line 305 points to a section that does not exist). Fill them from real runs only; if a run was not done, say so [story file, "Dev Agent Record"] — FIXED in the follow-up round (real runs only; what was not done is said so)
- [x] [Review][Patch] `epics.md` Story 11.34 still names the name rule in two places the tidy missed: "Story 11.36 done (the name rule)" in Depends on, and "rule 4d, the month normalisation and the name rule fall away" in the NOT TAKEN paragraph (the label is `4e`) [_bmad-output/planning-artifacts/epics.md:7115, 7117] — FIXED in the follow-up round (both passages; the label is `4e`, no name rule in either reading)
- [x] [Review][Defer] Two `month` rows of one event in the same month (for example two stages) become identical whole-month rows; `mergeSchedules` matches only one — deferred, rare model answer, pre-existing shape of the multi-schedule merge [packages/domain/src/events/apply-month-precision.ts:94]
- [x] [Review][Defer] A re-extract of an event stored earlier with an invented day (`05-09`) does not pair on date with the new `05-01` month row (date score 0, name only) and may become an orphan plus a new stub — deferred, same class as duplicate paths D and E, outside the 106 hand-written rows [packages/domain/src/events/pair-post-events.ts:89]
- [x] [Review][Defer] Local-only readers (`layer2/read-post.ts`, `poc-ingestion-preview.ts`, `gate-highlight.ts`) call the transform without `applyMonthPrecision`; a `month` row from them would not be normalised — deferred, none writes schedules to a database (answer files and previews), add the call if one ever does [packages/domain/src/events/transform-gemini-response-to-event-info.ts]
- [x] [Review][Defer] Deploy skew: an AI processor deployed before the ingestor sends a `month` row an old ingestor stores as a plain first-to-last-day range — deferred, one CDK deploy, window of seconds to minutes; name the deploy order in the pull request [apps/backend/src/lib/ai-processor/process-ai-job.ts]
- [x] [Review][Defer] Stepped path: the item is one event only when every step returns it as `month`; a `day` row with an invented day in one step gives a second key — deferred, known limit, not fixable in code [apps/backend/src/lib/ai-processor/process-ai-job.cursor.test.ts]

### Review Findings (round 2)

Code review 2026-12-25, round 2 (the whole story diff `69e28f4e..HEAD`, three layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor; all three read the four rule files; this session read them too). The owner's recorded decisions (`decisions/p-11-34.md`) were applied; no new decision is needed. Round 1's three patches were checked against the code and are fixed where they named (the scorer's raw gating, the Dev Agent Record content, the two `epics.md` passages; no stale name rule, `monthNameDropped`, `monthSpanDropped` or "4d for the new rule" remains in `epics.md` Story 11.34, the PRD, the spine, `project-context.md`, `backend-database.md`, `3-database.md`, `extraction-accuracy-eval.md` or the code). Result: 0 decision-needed, 3 patch, 0 defer, 16 dismissed. Left as action items (owner answer: "Leave as action items"); no code or text was changed by this review.

- [ ] [Review][Patch] Scorer matches labels against the events AFTER `applyMonthPrecision`, whose month rows have been moved to the first of the month, and never reports a labelled item that matched no model event. An exact-day item the model marked `month` with a slightly different name AND a day other than the 1st loses the name-plus-date pairing, counts as "not month", and the gated line can print `0 item(s)` on a naming mismatch or a wrong labels file (vacuous PASS). Fix: call `matchEvents(labelled, answer.events)` on the raw events and read the after-code row at the same index; print per arm the number of labelled item-runs with no matched event (exact-day first) so a 0 on the gated line can be told from "nothing matched"; state in the doc paragraph that a figure is per event (an event with a day row and a `month` registration row counts for the item); add a test (exact-day item, model name `X 2026`, `month` row on the 15th, 2 of 2 runs: counted). [packages/domain/src/extraction-eval/month-recording-score.ts:249] (edge + auditor + blind)
- [ ] [Review][Patch] Ticked boxes contradict the Dev Agent Record in ONE way, in these places: (1) Task 6.1 "`EXPLAIN` recorded" (line 93), Testing Requirements "`EXPLAIN` recorded" (line 318) and Deliverables "Registration-stage reader fix, tests and `EXPLAIN`" (line 329) are `[x]`, but AC 8 asks for the volume-seeded run and the record (line 367) says it was not done and is "no evidence"; (2) Task 10.1 (line 105) and Definition of Done "Required tests passing" (line 345) are `[x]`, but the record (line 368) says the backend suite as a whole timed out and the whole-repo test run stopped at `infrastructure` and `ui`; (3) Task 8 (line 97) is `[x]` while its item (f) and the fingerprint wording wait for the gate, and the Deliverables line for the documents (line 331) is `[ ]`. Fix: un-tick or split these lines and say "open" (or, for the EXPLAIN, get the owner's word that AC 8 is waived, as a question, not a decision of the story). [story file lines 93, 97, 105, 318, 329, 345]
- [ ] [Review][Patch] Comments and a doc still say only Story 11.34 WILL write `month`, which is now false as written: `docs/infrastructure/7-event-dedup.md:29` ("only Story 11.34's extraction will write it"), `apps/backend/src/lib/events/event-notification-eligibility.ts:12` ("Story 11.34 will store them"), `packages/shared-types/src/index.ts:135` ("Only the extraction story (11.34) writes `month`; every row is `day` until then"). Reword all three (the writer is `applyMonthPrecision`, built by Story 11.34 and pending the gate); the `shared-types` comment change needs `pnpm --filter web build` (project rule). `packages/database/schema.ts:877` ("only the extraction of Story 11.34 writes it") is still true and stays. [three files above]

Dismissed (16, not repeated): strict AJV enum on `datePrecision` (AC 1 requires `'week'` to fail; its sibling `applicableDaysOfWeek` is strict too); a same-month end date or a time on a `month` row is collapsed (AC 3 says so: the end is ignored, the times are dropped and counted); two month rows of one month, and a month item in one step plus a day item in another (round 1 deferrals); an end date in an EARLIER month than the start (the row stays a whole month, harmless, outside the AC); `precisionStartCol` without `precisionEndCol` (one descriptor, the AC makes the pair optional); `datePrecision: null` in the insert values (the transform copies only `'month'`); an unknown `arm` in a recording (the gate's own parser owns it); local paths in the script's refusal messages and the gated line in a rehearsal (owner-run, local output); the scorer exits 0 whatever the count (the tool's verdict is the gate, the line is read by the owner); a year window for a model-invented year and the missing day-precision log count (same gap as day rows today); the pinned size numbers as a second lock (the owner-run gate and the expected red tests guard them).

