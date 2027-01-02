---
backlog_id: CC-261223-j4n
---

# Sprint Change Proposal: month-only event dates (a precision marker on the schedule row), kept out of day filters, and matched to the real post later

Date: 2026-12-23. Trigger: owner question of 2026-12-23 ("how should an event whose schedule is only an approximate MONTH be
stored, so that it is deduplicated when the real post of the event appears later?"). Mode: batch (the owner was not available
during the run; the decision below is the owner's, every other judgement call is listed in section 9 as an ASSUMPTION or an
OPEN question with a recommendation). Scope classification: **Moderate** (five new stories in Epic 11, five new slices, one
migration that adds one column, one extraction prompt and schema change through the replay gate, a planned AD-58 amendment, a
planned AD-30 amendment ("rule M"), planned PRD sentences and a new FR147; no MVP change).

## 1. Issue summary

A calendar roundup post (a carousel of 14 slides, a "calendar of events" for one region and one year) lists about 189 monthly items
and 25 recurring "regular events". About 80 items have an exact date; about 109 name only a month ("May: <a performer>"). The
owner wants those 109 kept, and wants each of them to become the same event as the organizer's own post when that post arrives
later with the real date.

Checked in this run (file references re-verified on `b0cea41d`):

1. **The model must invent a day today.** `apps/backend/src/lib/ai-processor/production-extraction-variant.ts` and the AJV validator
   (`validation/extracted-event.schema.ts`) require `eventStartDate` as a full date. PRD Section 3.7 "Roundup Posts" keeps a roundup
   item only with a readable date and location, and whether "May" is a readable date is not defined, so the model decides per run.
2. **Production already holds one precedent**: an event stored with a schedule from the 1st to the last day of one month (from a
   reel). Stored as an ordinary day range, it cannot be told apart from a real month-long event (an exhibition, a bazaar month).
3. **The schedule row** (`packages/database/schema.ts`, `schedules`, line 835): `event_start_date date NOT NULL`,
   `event_end_date date` (nullable), `stage` and `stage_source` as `text` with a CHECK on a closed list (hand-edited migration
   0106, owner decision 2026-11-30: "text with a CHECK, not Postgres enums"), `is_display`, and three `GENERATED ALWAYS ...
   STORED` columns `display_start_date`, `display_end_date`, `display_is_dummy` that read `event_start_date`, `event_end_date`,
   `stage` and `is_display`. The schema comment and migrations 0106 and 0109 say a migration that changes any of those four inputs
   must drop and re-create the three columns, `schedule_display_date_idx` and `schedule_display_range_gist_idx`. **A new column
   that the generation expressions do not read needs no drop.**
4. **The dedup matcher cannot see a month placeholder.** A month row stored as a guessed day and the later real post dated in the
   same month are not suggested as one event today, and no existing dedup rule covers two roundups listing the same month item.
7. **The list query would show a month row on every day of the month.** The temporal filter (`buildEventsQueryCondition.ts`,
   lines 264 to 305): `TODAY` = `overlaps {today, today}` plus `notEnded`; `NEXT_7_DAYS` = `overlaps {today, today + 6}` plus
   `notEnded`; `UPCOMING` = `overlaps {tomorrow, null}`. A date range (`resolveDateRangeFilter`: `THIS_WEEK`, `THIS_MONTH`, day
   offsets) and a weekday filter (`getDays`: one `overlaps` per date) use the same operator. The default visibility (hide-past,
   `buildDefaultEventVisibilityConditions`) is `overlaps {threshold, null}` with `pastCutoff`. All of them go through the
   `scheduleDateRange` descriptor of the AD-17 field map (`apps/backend/src/schema/resolvers.ts`, lines 3858 to 3874:
   `startCol: displayStartDate`, `endCol: displayEndDate`, `conditionCol: isDisplay`) into the `overlaps` case of
   `packages/graphql-select/drizzle-where.ts` (line 121). The ordering key (resolvers.ts lines 4318 to 4335, subqueries `s2`,
   `s3`, `s4`) is the earliest upcoming `display_start_date`, so a month row would sort as the 1st of the month, above the events
   of today. The weekly calendar fetch is an `overlaps` on the week, so a month row would sit on every day of four weeks.
8. **Merging today keeps the wrong side's face.** `resolveSuggestedMatch` merges the new `mid` event into the existing candidate
   (`mergeEvents(tx, suggestion.candidateEventId, suggestion.eventId, ...)`, line 78); `mergeEvents` copies each loser schedule
   with no start-date twin onto the winner and does not re-evaluate the primary post or `detail_level`. For a placeholder (the
   stored candidate, a roundup stub) and the real post (the new event), the survivor would keep the roundup cover, the stub
   treatment and the roundup slug.
9. **Enrichment matches schedules by start date only** (`findScheduleByStartDate`, `schedule-date-match.ts`): a real event on the
   1st of a month would update a month row in place.
10. **Notifications** (AD-30 Rule 10, `evaluate-ingestion-match.ts`, `write-ingestion-decision.ts`): a roundup- or curator-sourced
    stub never notifies at creation; the one later notification fires when the primary becomes organizer-authored. A month-only
    event from an organizer's own teaser post ("Festival Contoh, May 2027, date to follow") would notify today, with no date.
11. **The stepped (cursor) path uses the same request builder** (`build-gemini-request.ts` takes `PRODUCTION_EXTRACTION_VARIANT`;
    `CURSOR_EXTRACTION_ENABLED` defaults to on in the stack, `festgrid-backend-stack.test.ts` line 977), so one schema change
    serves the first request and every step. A month item must be normalised before the stepped path compares items, or the same
    item could repeat across steps with two invented days.
12. **The frozen main prompt takes no new fields by rule.** This change has to put one optional field in the main call: only the
    call that reads the date can say the date has no day. See ASSUMPTION A7 and OPEN Q-h.
13. **Recurring "regular events"** (weekly patterns) already have a field, `applicable_days_of_week` (AD-19). They are not part of
    this change.

### Owner decision (2026-12-23, recorded as given)

- **Option A.** One `schedules` row per month-only item, with start = the first day of the month and end = the last day of the
  month, plus a new precision marker column. Rejected, for the record: **(B)** a null date and a month text (too many readers of the
  date: calendar, sort, expiry, indexes, the generated display columns); **(C)** a separate table of tentative events promoted on
  arrival (two stores; visitors cannot see them); **(D)** skip month-only items (loses about 109 items and the dedup goal).
- Standing decision D1 of CC-261223-ed3 (2026-12-23): a name-based dedup suggestion is **capped at `mid`** (a moderator decides) in its
  first stage. This proposal applies the same cap to the month rule (ASSUMPTION A9).
- **Owner rule R (2026-12-23, received during the run, narrowed the same day): daily and weekly "regular events" are not stored.
  Monthly ones are.** An item that is only a repeating pattern more often than monthly ("every Sunday", "daily at the square") with no
  dates of its own is never extracted as an event from a roundup or curator post. A pattern that repeats monthly or less often ("every
  first Saturday of the month") is worth storing (owner, 2026-12-23): it is stored as one dated item for the first occurrence the post
  itself implies, a day when the post states or fixes the day, otherwise the month; later occurrences are not generated (ASSUMPTION A17,
  OPEN Q-m). Today this is not guaranteed, so Story 11.34 changes the extraction (section 4.1, "Extraction") and the gate reports how many
  daily or weekly items still come back. Not affected: an item that lists its own dates or states a finite period with weekdays is a
  dated item and is kept (ASSUMPTION A16).
- **Owner statement (2026-12-23): "only store dated events" ("hanya simpan acara bertanggal saja"), clarified by the owner the same day:
  do not store daily or weekly recurring events; monthly ones are still worth storing; an event with only a month is also stored.**
  So an item is stored when it carries a date, **either an exact day or a single calendar month** (option A stays); items with no date
  at all and daily or weekly patterns are not stored. **This resolves Q-l (reading 1) and confirms ASSUMPTION A15.** The "if Q-l is
  answered day-precision only" fallback in section 9 is therefore not taken and is kept only as a record. Whether month-only items whose
  name cannot be told apart (a bare performer name) are stored is a separate OPEN question, Q-a.

## 2. Impact analysis

### 2.1 Checklist record

| Item | Status | Finding |
|---|---|---|
| 1.1 Trigger | [x] | Owner question 2026-12-23 on a calendar roundup post; no trigger story. |
| 1.2 Problem | [x] | Missing data shape: the schema has no way to say "this date has no day"; the model invents one; the matcher, the filters and the card treat the guess as a real day. |
| 1.3 Evidence | [x] | Code read in this run (section 1); the size comes from the read-only check of Story 11.36 (section 7). |
| 2.1 Current epic | [x] | Epic 11 ("honest dates") absorbs it as five stories; nothing done is reopened. |
| 2.2 Epic changes | [x] | Epic 11 gains 11.33 to 11.37 and Order step (9). |
| 2.3 Other epics | [!] | Epic 13: an AD-63 note on how month rows are treated by grouping; readiness report note. Epic 12: none. |
| 2.4 New or obsolete epics | [N/A] | None. |
| 2.5 Order | [x] | The extraction change runs after L8 (Story 11.27) is merged and deployed; the dedup rule after C10 (Story 11.30); the web label after C4 (Story 11.14). Section 5. |
| 3.1 PRD | [!] | New FR147 "Month-Only Dates" under Section 3.1 Honest Card Dates; amended sentences in Section 3.7 Roundup Posts and Cross-Post Event Matching; Section 4.4 Schedule gains `datePrecision`. All PLANNED (section 4.3). |
| 3.2 Architecture | [!] | AD-58 planned amendment (column, display rule 0, read rules); AD-30 planned amendment (Rule 7 rule M, the precision safety rule, the merge winner rule, Rule 10 notification clause); AD-63 note; AD-17 field-map line inside the AD-58 text; AD-61 unchanged (the change passes it); AD-19 out of scope. |
| 3.3 UX | [!] | Small: the card date line and the detail sentence for a month row; no new screen. `EVENT-CARD-DESIGN.md` and `EXPERIENCE.md` are updated by Story 11.33 part B. |
| 3.4 Other artifacts | [x] | One migration; one GraphQL enum and field; one environment variable (`DEDUP_MONTH_PLACEHOLDER`); `docs/infrastructure/7-event-dedup.md`, `extraction-accuracy-eval.md` (gate set note) and the dedup flow diagram change in their stories. No service, queue, Lambda or library is added, so the architecture diagram does not change (CLAUDE.md section 4 not triggered). |
| 4.1 Direct adjustment | Viable | Effort medium to large (five stories), risk medium (prompt change through the gate; the dedup rule ships dark). |
| 4.2 Rollback | Not viable | Nothing to roll back. |
| 4.3 MVP review | Not needed | MVP unchanged. |

### 2.2 Why each part is needed (and why in this order)

- **Column first (11.33).** Every reader must know a row is `month` before any such row exists, or the first month item lands in
  "Today" and "Next 7 days", on every day of the calendar, and in the day dedup as the 1st of the month.
- **Extraction second (11.34).** It is the only writer of `month` rows. It needs the column, the name rule from the data check
  (11.36), and the main fingerprint after L8.
- **Dedup third (11.35, 11.37).** Without it, a month placeholder and the later real post stay two events (today's behaviour with the
  invented day, so not a regression). It reuses the shadow-mode code and log line of Story 11.30, so it builds after C10.

### 2.3 Artifact conflicts

- **PRD:** Section 3.1 Honest Card Dates (new FR147 bullet), Section 3.7 Roundup Posts and Matching (planned sentences), Section 4.4.
- **Architecture:** AD-58 (planned amendment), AD-30 (planned amendment), AD-63 (note), AD-61 (no text; the change passes the gate).
- **Frozen prompt rule:** the main prompt's no-new-field rule (finding 12) versus the owner's option A.
- **Readiness report (Epic 13):** one dated note.
- **Epics, slices, status, board:** five stories, five slices, five `sprint-status.yaml` rows, board rows (section 8).

## 3. Recommended approach

**Direct adjustment** in five stories:

| Story | What | Tier | Where | Slice |
|---|---|---|---|---|
| 11.36 | Measure month-range rows, invented first-of-month days and roundup name quality read-only; the owner labels a sample; the result sets the name rule | Small (read-only) | local | **L13**, needs nothing |
| 11.33 | Add `schedules.date_precision` and teach every reader: day filters, ordering, display rule 0, day-dedup safety, notifications, GraphQL field (part A, API); the card and detail label (part B, web) | Full (migration, GraphQL schema) | cloud | **C11**, needs nothing (part B after C4's card label) |
| 11.34 | Extract month-only dates as `month` through the replay gate; code normalises the range, applies the name rule | Full (prompt and schema change) | local | **L12**, needs L8, C11, L13 |
| 11.35 | Rule M: match a month placeholder and a real date (both directions, plus two roundups), shadow mode, switch `DEDUP_MONTH_PLACEHOLDER` off; merge winner rule | Full (ingestion write path) | cloud | **C12**, needs C10, C11 |
| 11.37 | Label a sample of rule-M pairs before reading the log, decide the switch, scan stored pairs | Full (the scan writes suggestions on production) | local | **L14**, needs C12, L12, L10 |

**Recommended flow:** (1) Story 11.36 now (read-only; sizes the work and picks the name rule) and Story 11.33 part A at once (cloud,
ships with every row `day`, so nothing visible changes); (2) Story 11.33 part B after part A is deployed and after C4 has merged
Story 11.14's date line; (3) Story 11.35 after C10 (ships dark); (4) Story 11.34 after L8 is merged and deployed and after 11.33 part A
and 11.36: the replay gate, then the release (from here on new month items are stored as `month`); (5) the shadow log of rule M runs
for two to four weeks (month items are rarer than ordinary pairs); (6) Story 11.37 after L10 (Story 11.31) has decided the core-name
switch: the owner labels, the switch goes on by a repository variable, then a scan of stored pairs. The existing first-to-last-day
rows are never reclassified by code (backlog `IDEA-261223-mmq`, owner-run and labelled).

**Alternatives weighed and rejected** (besides the owner's B, C and D):

1. *Make `display_is_dummy` true for a month row and reuse the dummy-date label of Story 11.14.* Needs a change of the generation
   expression, so a drop and re-create of three generated columns and two indexes (a full table rewrite under an exclusive lock);
   and the dummy label is chosen by stage ("Daftar s/d ..."), while a month row's stage is usually `event`. The UI reads the new field
   instead (ASSUMPTION A3).
2. *Upgrade the placeholder row in place* (the month row becomes the real date on a match). Mutates a row outside the merge journal,
   so undo cannot restore it, and two writers would own the schedule. Rejected for "merge the placeholder into the real event; display
   rule 0 hides the superseded month row" (section 4.1, M1 effect).
3. *Let the model also return multi-month ranges, quarters or seasons as precision values.* Not needed for the trigger (single months);
   a wider precision cannot be matched to a day without a long window. Backlog `IDEA-261223-sgv`.

Effort: medium to large. Risk: medium (section 6). Timeline: the first visible effect is Story 11.34's release; dedup acts only after
Story 11.37.

## 4. Detailed change proposals

### 4.1 The rules (what the stories build)

**Storage (Story 11.33, part A).**

- Column `schedules.date_precision text NOT NULL DEFAULT 'day'` with `CONSTRAINT schedules_date_precision_check CHECK
  (date_precision IN ('day','month'))`, the 0106 pattern for `stage` (text plus CHECK on a closed list; a constant default with NOT
  NULL does not rewrite the table on Postgres 11+; the CHECK is validated by one scan under the `ADD COLUMN` lock). The closed list
  is one exported constant in `packages/shared-types` (`DATE_PRECISIONS = ['day', 'month'] as const`, type `DatePrecision`), next to
  `SCHEDULE_STAGES`.
- Migration: generated with `drizzle-kit generate` (never a hand-set journal `when`, BUG-095), number = the next free one when the
  story runs (0112 on `b0cea41d`; another branch may take it first), then hand-edited to add the CHECK, with a header comment that
  the column is **not** read by the three generated display columns, so they and `schedule_display_date_idx` and
  `schedule_display_range_gist_idx` are not dropped. `migrations-journal-order.ratchet.test.ts` passes.
- **Invariant of a `month` row:** `event_start_date` is the first day of a month, `event_end_date` is the last day of the same
  month, `event_start_time` and `event_end_time` are null. One pure domain function (proposed `normalizeMonthSchedule` in
  `packages/domain/src/events/`) builds it from any date of the month; every writer that sets `month` calls it; a domain predicate
  (`isWholeMonthRange`) checks it. The CHECK constraint does not encode the invariant (it would read `event_start_date`); a unit test
  and a source-scan ratchet do (only `normalizeMonthSchedule`'s callers write `'month'`).
- **Which writers write `day`:** every write that sets a date through the correction or moderator edit path, the re-extract apply
  of a `day` extraction, and every insert that does not name the column (the default). A user who corrects a month row's date to a
  real day therefore turns it into `day`.

**Display rule 0 (AD-58 Rule 2, computed by `computeDisplayFlags`).** When the same event also has a real dated row in that month, the
card shows the dated row; a month-only event shows its month row. Effect: after a merge the real date wins the card at once and the
month row stays stored (the merge journal and undo keep working). The healing sweep re-derives it like every flag.

**Readers (Story 11.33, part A).**

| Reader | Rule for a `month` row |
|---|---|
| `overlaps` on `scheduleDateRange` (all temporal filters, date ranges, weekday filters, the default visibility, the weekly calendar fetch, AI filters) | Matches only when the window is open-ended (`to` is null) **or** contains the row's whole display range (`from <= display_start_date AND to >= COALESCE(display_end_date, display_start_date)`). Effect: `TODAY`, `NEXT_7_DAYS`, `THIS_WEEK`, a weekday filter, a short custom range and the weekly calendar exclude it; Anytime (the default visibility, hide-past) and `UPCOMING` include it until its last day; `THIS_MONTH` (a whole calendar month) and a range that covers the month include it. Built as one optional `precisionCol` on the descriptor (`schedules.datePrecision`), so the field map stays the single place (AD-17). |
| `notEnded` (`scheduleEndedBoundary`) | Unchanged (it reads the end date: the last day of the month). |
| Hide-past | Unchanged: the row ends on the last day, so the event leaves the list after the month (plus the user's `hidePastEventsAfterDays`). "A placeholder that is never matched expires at month end" needs no code. |
| Ordering by next date (`s2`, `s3`, `s4`) | The sort date of a `month` row is its last day (`CASE WHEN date_precision = 'month' THEN COALESCE(display_end_date, display_start_date) ELSE display_start_date END`), so a month item sorts after the dated items of its month and never above today's events. The final `events.id` tie-break stays. `EXPLAIN` on the volume-seeded local database is recorded (hot endpoint, `backend-database.md`). |
| Pinned-date ordering (`s5` to `s7`) | Unreachable for a `month` row (a single-date `overlaps` excludes it); no change. |
| Weekly calendar (`isMultiDaySchedule`, `dayRank`) | Unreachable (excluded by the week `overlaps`). A month strip on the calendar is backlog `IDEA-261223-2w9`. |
| Add to calendar | A `month` row has no calendar toggle and `addToCalendar` refuses its schedule id (no date to add). |
| Dedup safety (no switch; see below) | A `month` row is never compared as a day. |
| Notifications | No notification while the event has no displayed `day` row (section "Notifications"). |

**Dedup safety rule (Story 11.33, part A; no switch: no `month` row exists before Story 11.34).**

- A `month` row is never compared as a day by the dedup, and its matching and admission treat `month` and `day` rows apart. With
  every row `day`, results are identical to today (ratchet test).
- `findScheduleByStartDate` (enrichment and merge) matches on start date **and** precision, so a real event on the 1st never updates a
  month row in place.

**Notifications (Story 11.33, part A; AD-30 Rule 10 clause).** The ingestion eligibility (`evaluate-ingestion-match.ts`) adds: no
notification when the new event has no `day` row. The later trigger widens from "the primary became organizer-authored and
`notified_at` is null" to "the event is organizer-authored, has a displayed `day` row, and `notified_at` is null" after any enrich or
merge, through the one helper `notifyNewEvent` (which claims `notified_at` atomically, so it can never fire twice). A roundup or curator
stub still never notifies (unchanged), including after it gets a `day` row through a roundup.

**GraphQL (Story 11.33, part A).** `enum DatePrecision { day month }` (lower case, the `ScheduleStage` precedent) and
`Schedule.datePrecision: DatePrecision!`, additive. API first: part A ships alone; the web selects the field only in part B, after
part A's deploy is green and `pnpm --filter web run check:graphql-skew` passes with no added exception (the web deploys 2.5 to 3
minutes before the API).

**Display (Story 11.33, part B).**

- Card date line (the mono line of the neobrutalist card, `frontend-ui.md`): a `month` row shows the month and year and a short
  marker, proposed ID "Mei 2027 · tgl menyusul", EN "May 2027 · date TBC" (final copy at story creation; EN and ID keys, locale parity
  ratchet). A `month` row whose stage is not `event` or `other` puts the stage word first ("Daftar Mar 2027"). It takes the place the
  dummy-date label of Story 11.14 takes and has priority over it; the date is not repeated beside it.
- Status pill: a `month` row never reads as live or now; before its month it reads as upcoming; during its month the pill shows the
  neutral upcoming state (we do not know whether it has happened). OPEN Q-f.
- Detail page, "Schedule and stages" rail (Story 11.25): the full sentence, proposed ID "Tanggal pastinya belum diumumkan; dijadwalkan
  Mei 2027.", EN "The exact date has not been announced; planned for May 2027."; no calendar toggle on that card.
- Accessibility: the marker is text, not colour; the screen-reader text of the date line is the full sentence; axe, keyboard and
  screen-reader cases per changed block; `a11y-baseline.json` stays empty; parity ledger entries for the card and the rail.

**Extraction (Story 11.34).**

- Model-facing schema: per schedule an optional `datePrecision` with `enum: ['day', 'month']` (not in `required`, so older answers and
  a missing value mean `day`); the AJV validator declares it (`extraction-variant-checks.ts` requires every model-facing property in
  the validator). `eventStartDate` stays required.
- Prompt: the main prompt learns to mark a month-only date as `month` without inventing a day, to treat one calendar month as a
  readable date in a roundup, and to follow owner rule R. Nothing else in the frozen text changes.
- Code, not the model (domain, in `transform-gemini-response-to-event-info.ts`'s path, before the stepped path compares items):
  - `month`: the row becomes `normalizeMonthSchedule(start)` (first and last day of the month, times cleared); an item that spans
    several months is dropped and counted (`monthSpanDropped`), never stored as a day range;
  - the year comes from the source;
  - **name rule** (OPEN Q-a): a `month` item from a roundup- or curator-sourced post is stored only when it passes the rule Story 11.36
    picks; otherwise it is dropped and counted (`monthNameDropped`), never guessed. An organizer's own month post is not filtered;
  - the stage guard and the display flags run as today.
- The stepped path: the same schema and the same transform serve every step, so one month item never repeats across steps with two
  invented days (a test).
- Release through the replay gate (AD-61, section 4.1 of Story 11.34's ACs): a fresh, never-read caption set with labels written first,
  including calendar and roundup posts with month-only items and "regular events" lists, posts with exact dates only, multi-event posts
  and single-event posts; the gated and reported items are in Story 11.34. In the same pull request: the new main fingerprint and gate
  reference in `extraction-fingerprints.ts`, the ratchet literal, the header comment, the request-lock fixtures. The post-extraction call
  and the tier call do not change; if one moves, stop and ask.
- Sequencing: after L8 (Story 11.27) is merged and deployed, because both change the main prompt and arm A of the gate is the
  request-lock fixtures at a git ref: two prompt changes in flight at once corrupt the baseline and the fingerprint. If Story 12.2
  (slice L2b) changes the prompt or schema, its gate and this one run one after the other.

**Rule M, the month-placeholder match (Story 11.35, AD-30 Rule 7 planned rule M).**

Rule M covers three cases: **M1** a new dated event against a stored month-only stub (a placeholder) whose month holds the new date;
**M2** a new `month` item against a stored event with a dated row in that month (the roundup arrives after the real post); **M3** two
`month` items of the same month (two roundups). The pipeline decides whether the pair is the same event; a match is only ever a
suggestion to a moderator (`mid`) in stage 1.

- **Effect on accept (moderator or the AI reviewer, through `resolveSuggestedMatch`):** a merge. **Winner rule** (new, applies to every
  accepted pair, no switch): when exactly one side is a month-only event, the other side wins; otherwise the candidate wins (today).
  So for M1 and M2 the real event survives with its organizer post as primary, its slug, its `detail_level` and its `notified_at`; the
  placeholder's roundup link, favorites, reports and aliases move to it (Rule 9); its month row is copied and display rule 0 hides it;
  the merge is journaled and `undoEventMerge` restores both (the copied row is removed by the undo: verify at story creation).
- **Never a merge without a person in stage 1:** `mid` only; the AI reviewer leaves pairs found only by rule M to moderators at first.
- **A placeholder that is never matched** leaves the list after its month (hide-past) and stays stored; pending suggestions on it expire
  through `expire-match-suggestions.ts` like any other.
- **Same name in several months of one year** (a series or editions): never merged with each other by rule M (AD-63 note).
- **Switch:** `DEDUP_MONTH_PLACEHOLDER` with values `off` (default), `place` and `all`, read once in `apps/backend/src/env.ts`; set by the
  stack on every Lambda that runs the matcher (the Story 11.30 list) and passed by the deploy job from a repository variable. **Off = the
  decision used is identical to today** (ratchet); the rule-M decision is still computed and logged. Separate from
  `DEDUP_CORE_NAME_CLUE`; rule M needs Story 11.30's code, not its switch (ASSUMPTION A10).
- **Log** (numbers, ids and codes only, AD-60 Rule 5): the `event_dedup_decision` line gains `monthRule` (`m1 | m2 | m3 | null`),
  `monthShadowTier`, `monthCandidateEventId`, `monthGate` (a reason code or `null`), `monthNameOnly`, `monthPlaceAnchor`,
  `monthRuleSwitch` (`off | place | all`).

**Stage 2 (not built here):** for M2, attach a later roundup item to the existing event as a link only (an `event_posts` row, no field
filled, no row added), so no placeholder is ever created; only after Story 11.37's labels support it. Backlog `IDEA-261223-kwd`.

### 4.2 Stories (applied to `epics.md`)

Inserted after Story 11.32, before "### Epic 12". The Epic 11 header gains an "Added 2026-12-23 (CC-261223-j4n)" paragraph with
Order step (9). `epics.md` carries the full acceptance criteria; they are summarised here.

- **Story 11.33: Store month-only dates with a precision marker and keep them out of day filters, day matching and notifications.**
  Full, cloud, slice C11, parts A (API) and B (web). ACs: the column and migration; the domain constant, `normalizeMonthSchedule`,
  `isWholeMonthRange`; display rule 0; the `overlaps` precision rule and the sort date; the dedup safety rule (identical results with
  every row `day`, ratchet); the notification clause; no calendar toggle and `addToCalendar` refusal; the GraphQL enum and field (part A
  ships alone, part B selects after the deploy); part B: card line, status pill, detail sentence, EN and ID, accessibility; tests on
  local Postgres with fictional fixtures for every reader; docs.
- **Story 11.34: Extract month-only dates as month precision through the replay gate.** Full, local, slice L12. ACs: schema, validator,
  the prompt change (month as a readable date; owner rule R, recurring patterns skipped); the code normalisation, the multi-month drop,
  the name rule chosen by Story 11.36; the stepped path; the gate (set, gated and reported items); fingerprints and lock fixtures in the
  same pull request; after L8.
- **Story 11.35: Match month placeholders and real dates in shadow mode (rule M).** Full, cloud, slice C12. ACs: the pure helper
  (`decideMonthPlaceholderMatch`), the admission queries, gates, cap, choice, winner rule, switch, log, AI floor clause, evaluation mode,
  property test (never `high`), the fixture list, diagram and docs.
- **Story 11.36: Measure month-range rows, invented first-of-month days and roundup name quality read-only.** Small, local, slice L13.
  ACs: the script and its measurements (section 7), the sample and labels, the decision rule for the name rule; owner-run.
- **Story 11.37: Label a sample of month-rule pairs before reading the log, decide the switch, scan stored pairs.** Full, local, slice
  L14. ACs: a sample of lifted pairs and controls labelled first; pass bar; the switch value (`place` or `all`); the scan (dry run,
  bounds approval, go-ahead per step; more than 50 suggestions makes it Story 11.37b).

### 4.3 PRD (applied, marked PLANNED)

**Section 3.1, under "Honest Card Dates (FR136)", a new sub-bullet:**

> **Month-Only Dates (FR147) (added 2026-12-23, CC-261223-j4n) [PLANNED: Epic 11, Stories 11.33 to 11.37; not yet built]:** A post
> may give only a month for an event ("May 2027"). Such a schedule is stored as the whole month (first to last day) and marked as a
> month date (`datePrecision`, Section 4.4); the day is never guessed. The card shows the month and year with "date to be confirmed"
> (ID "tgl menyusul"), the detail page says the exact date has not been announced, and it has no add-to-calendar. It is listed under
> Anytime until the month has passed, sorts after the dated events of its month, and is left out of Today, Next 7 days, a week, a
> weekday filter and the weekly calendar (a filter that covers the whole month includes it). It sends no notification until a real
> date is known. When the organizer's post with the real date arrives, the two are suggested as one event to a moderator (capped at a
> suggestion in the first stage) and, once merged, the real date and the organizer's post lead; the same holds when a roundup lists the
> month after the real post. Only a single calendar month counts; a span of months, a quarter or a season is not a readable date.
> Events already stored as a whole month are not changed by a guess.

**Section 3.7, "Roundup Posts", appended:** "(Amended 2026-12-23, CC-261223-j4n) [PLANNED: Story 11.34] A single calendar month
counts as a readable date (a month date, FR147). A month-only item is kept only when it passes a name check confirmed by a read-only
data check (Story 11.36); other month-only items are skipped."

**Section 3.7, "Matching", appended after the CC-261223-ed3 sentence:** "(Amended 2026-12-23, CC-261223-j4n) [PLANNED: Stories 11.35
and 11.37] A month date (FR147) is never compared as a day. A new dated event in the month of a stored month-date event of the same
event, and a month-date item whose month holds the same dated event, are suggested to a moderator (mid), never linked automatically in
the first stage; when the merge is accepted the dated event survives. It ships switched off with its decisions logged."

**Section 4.4 Schedule interface, a new field after `eventEndDate`:** `datePrecision?: 'day' | 'month'` with a PLANNED comment
(FR147, Story 11.33; default `'day'`; `'month'`: start is the first and end the last day of one month, no times).

### 4.4 Architecture spine (applied, marked PLANNED)

**AD-58, a new bullet after "Enforced by":**

> *   **Planned amendment, CC-261223-j4n (2026-12-23, `sprint-change-proposal-2026-12-23-month-only-event-dates.md`; owner decision
>     option A), Epic 11 (Stories 11.33 to 11.35); NOT YET BUILT.** (1) *Column* `[PLANNED: Story 11.33]`: `schedules.date_precision
>     text NOT NULL DEFAULT 'day'`, CHECK on `day | month` (the 0106 pattern; closed list `DATE_PRECISIONS` in `packages/shared-types`).
>     The generated display columns do **not** read it, so they and both display indexes stay as built (no drop). A `month` row's start is
>     the first and its end the last day of one month, with no times, built only by `normalizeMonthSchedule` (`packages/domain`). Corrections
>     and moderator date edits write `day`. (2) *Display rule 0* (before rules 1 to 5 of Rule 2, in `computeDisplayFlags`): when the event
>     also has a real dated row in that month, that row leads the card; a
>     month-only event follows rules 1 to 5. (3) *Readers* (AD-17 field map, one optional `precisionCol` on `scheduleDateRange`): a `month`
>     row matches an `overlaps` window only when the window is open-ended or contains its whole display range (so Today, Next 7 days, a week,
>     a weekday filter and the weekly calendar leave it out; Anytime, hide-past, `UPCOMING` and a whole-month window keep it); its sort date
>     in the next-date ordering is its last day; it has no calendar addition. (4) *GraphQL:* `enum DatePrecision { day month }`,
>     `Schedule.datePrecision: DatePrecision!`, API before web. (5) *Not reclassified:* stored first-to-last-day rows stay `day`; a change
>     needs the owner's labelled check (backlog IDEA-261223-mmq). Enforced by: the Story 11.33 reader tests, a source-scan ratchet that
>     only `normalizeMonthSchedule`'s callers write `'month'`, the Story 11.13 flag ratchet.

**AD-30, a new bullet after the CC-261223-ed3 planned amendment:**

> *   **Planned amendment, CC-261223-j4n (2026-12-23, `sprint-change-proposal-2026-12-23-month-only-event-dates.md`), Epic 11 (Stories
>     11.33, 11.35, 11.37); NOT YET BUILT.** (1) *Precision safety* `[PLANNED: Story 11.33]`: a `month` row is never compared as a day;
>     `findScheduleByStartDate` keys on start date and precision. With every row `day` nothing changes (ratchet).
>     (2) *Rule 7, rule M "month placeholder"* `[PLANNED: Story 11.35, switch decided by Story 11.37]`: M1, a new `day` event against a
>     stored month-only event of that month; M2, a new `month` item against a stored event with a `day` row in that month; M3, two `month`
>     events of one month. Rule M only suggests (at most `mid`). (3) *Switch*
>     `DEDUP_MONTH_PLACEHOLDER` = `off` (default) `| place | all`; off = the decision used is identical to today; the rule-M result is
>     logged (`monthRule`, `monthShadowTier`, `monthGate`, `monthNameOnly`, `monthPlaceAnchor`). The AI reviewer leaves rule-M-only pairs
>     to moderators at first. (4) *Rule 9, merge winner:* when exactly one side of an accepted pair is month-only, the other side
>     wins (its primary post, slug, detail level and `notified_at` lead); display rule 0 hides the copied month row; undo as today.
>     (5) *Rule 10:* no notification while an event has no displayed `day` row; the one later notification fires through the one helper
>     when an organizer-authored event first gets a displayed `day` row with `notified_at` null; stubs never notify (unchanged). (6) Stage
>     2 (M2 as a link-only attach) is backlog IDEA-261223-kwd.

**AD-63, a dated note after the CC-261223-ed3 note** (text in `festgrid-architecture-spine.md`): how a month placeholder and `month`
rows are treated by grouping and by the duplicate-sweep measurement, and that two placeholders of one core name in different months are
never merged.

### 4.5 Epic 13 readiness report (applied, a dated note)

Under "What exists today", after the CC-261223-ed3 correction: a note that `schedules.date_precision` is planned (Story 11.33) and
what it means for the detectors, the sweep and Q1 (none for Q1).

### 4.6 Slices (`epic-11-12-execution-slices.md`, applied; table and manifest in one edit)

Five rows appended at the end of the table and five manifest entries; no existing row or entry changes.

| Slice | Where | Stories | Needs | Note |
|---|---|---|---|---|
| L13 Month-date measurement | local | 11.36 | nothing | can start now; read-only; the owner labels |
| C11 Month precision column and readers | cloud | 11.33 (parts A and B) | nothing | part A at once; part B after part A's deploy and after C4 has merged Story 11.14's date line (not checked by the board) |
| C12 Month rule in shadow | cloud | 11.35 | C10, C11 | ships dark |
| L12 Month-only extraction release | local | 11.34 | L8, C11, L13 | after L8 is merged and deployed (not checked by the board) |
| L14 Month rule switch decision | local | 11.37 | C12, L12, L10 | after two to four weeks of shadow log with month items |

### 4.7 Status and board (applied)

- `sprint-status.yaml`: five rows at `backlog` after `11-32-...`, with a comment line; `last_updated` moved; no other row changed.
- `backlog.yaml`: the proposal row `CC-261223-j4n` (`triaged`) and seven child rows (section 8).

## 5. Implementation handoff

| Who | What |
|---|---|
| Owner, local (slice L13) | Story 11.36: create the story; a local session builds the read-only script; the owner runs it through the read-only route with a go-ahead per step, labels the sample before opening the counts file, records the name rule. |
| Developer agent, cloud (slice C11) | Story 11.33 part A (API, migration) any time; one pull request; the owner merges; then part B (web) after the deploy is green and after C4 merged Story 11.14. |
| Developer agent, cloud (slice C12) | Story 11.35 after C10 and C11 part A are merged; ships dark. |
| Owner, local (slice L12) | Story 11.34 after L8 is deployed, C11 part A merged and L13 done: the gate set (fresh captions, labels first), the live replay with the owner's key, the release pull request with the fingerprints. |
| Owner, local (slice L14) | Story 11.37 after C12 and L12 are deployed, two to four weeks of shadow log, and L10 decided: label, set the variable, then the scan steps. Can share the labelling session with L10 or L7. |
| Whoever creates Story 13.1 | Reads the AD-63 note on `month` rows. |
| Slice status session | Keeps the Status column and the ledgers current. |

**Order and conflicts.**

- **L8 (Story 11.27, running):** Story 11.34 starts only after L8 is merged and deployed (one prompt change at a time; arm A and the
  fingerprint). Story 11.33 has no prompt change and no file overlap with L8 except the shared planning files (`epics.md`,
  `sprint-status.yaml`, own rows only).
- **C4 (Story 11.14, running):** Story 11.33 part B edits the same card date line (the label slot and its priority over the dummy-date
  label), so it starts after C4's merge. Part A has no overlap.
- **C10, L11, L10 (CC-261223-ed3):** Story 11.35 reuses Story 11.30's shadow code and log line, and adds fields to the same
  `event_dedup_decision` line and the same helper file family; it builds after C10. Story 11.37 waits for L10 so the core-name
  switch is decided first and the owner labels both kinds of pairs with known settings. L11 is independent.
- **C9, L9:** no overlap (taxonomy). **L9's targeted re-read** runs the production request: if it runs after Story 11.34's release,
  its re-read may return `month` rows; its story already uses the production builder, so nothing changes in L9 (noted only).
- **L2b (Story 12.2):** if it changes the prompt or schema, its gate and Story 11.34's gate run one after the other.
- **Epic 13:** no blocker; the AD-63 note.

Success criteria: no month-only item gets an invented day after Story 11.34; no `month` row appears in Today, Next 7 days, a week or
the weekly calendar; with the switch off no dedup decision differs from today (ratchet); the shadow log shows how many placeholders the
real posts would meet; the owner's blind sample passes before the switch; the first-to-last-day rows already stored are untouched.

## 6. Risks

- **R1 The prompt change collapses events (high impact).** Adding a field to the one-call extraction once collapsed multi-event flyers.
  Guard: the replay gate with multi-event posts in the set; the field is optional.
- **R2 False `month` on dated items** (a real date hidden from day filters). Guard: the gated criterion of the replay gate; the gate
  report counts `month` rows that came with a time (ASSUMPTION A6).
- **R3 Name-only matches of generic names** (one generic festival name in May from two different organizers). Guard: the rule's checks,
  the `mid` cap, the `place` switch value, the blind sample (OPEN Q-b).
- **R4 Series inside one month** (a weekly market every Saturday in May with the same core): every real Saturday post meets the
  placeholder; the first accepted merge removes it, later posts dedup normally. Guard: `mid` only; moderators see the pair. Epic 13
  groups the series later.
- **R5 Performer-only items** ("May: <a performer>") stored as events. Guard: the name rule (Story 11.36 picks it on labelled data;
  the sample labels "is this an event a visitor can attend").
- **R6 The month marker leaks into a reader nobody listed** (an export, the moderator tools, the widget, the related-events list). Guard:
  every list reader goes through `Query.events` and the field map; Story 11.33 searches for direct reads of `display_start_date` and
  `event_start_date` outside it and lists them; the widget and the moderator queue show the label through the same component.
- **R7 Merge winner rule surprises a moderator** (the placeholder had favorites). Guard: favorites move (Rule 9); undo restores.
- **R8 Ordering cost on the hot endpoint.** Guard: the `CASE` runs inside the per-event subqueries already using
  `schedule_display_date_idx`; `EXPLAIN` recorded.
- **R9 Precedent rows stay ambiguous.** Accepted: no code guess; the labelled owner check (IDEA-261223-mmq).

## 7. The data check (Story 11.36): specification

Read-only, run by the owner through the approved route (`backup_ro` through the GitHub runner, or a local read-only role with
BYPASSRLS; the script refuses a role that cannot bypass row level security, `assertRoleBypassesRls`, so an empty answer cannot pass for
a real one); a go-ahead per step; the pipeline session never connects to production. Script (proposed)
`apps/backend/scripts/measure-month-dates.ts`, in `runInReadOnlyTransaction`. "Not deleted" = `events.deleted_at IS NULL AND
merged_into_event_id IS NULL`; "active" = `buildActiveEventCondition` at the run instant; "roundup-sourced" = the event's primary post
has `grouping_reason = 'roundup'`; "curator-sourced" = `detail_level = 'stub'` and not roundup-sourced. Every count goes into the story
file; ids, URLs and names only into the gitignored `private/` files.

- **D1 Whole-month rows stored as `day`** (the precedent class), and multi-month rows.
- **D2 Invented first days** on roundup- and curator-sourced events.
- **D3 Name quality of roundup- and curator-sourced events.**
- **D4 and D5 Would-be M1 and M2 pairs** among stored events.
- **D6 Share** of active events.
- **Sample and labels (before any count is opened):** (a) up to 30 roundup- or curator-sourced events, fixed recorded seed, labels file
  with index, post URL and event name only; the owner labels EVENT (a visitor could attend it), NOT AN EVENT, UNSURE; (b) up to 20
  D4 or D5 pairs, labels SAME, DIFFERENT, UNSURE. The story records each labels file's sha256 before the counts file is opened.
- **Name rule:** picked from the labels and recorded in Story 11.36, read by Story 11.34. The pair labels (b) are reported to Story
  11.37 as prior evidence only (not a pass bar).

## 8. Board rows (`backlog.yaml`, applied)

- `CC-261223-j4n` (proposal, `triaged`, impact `user-visible`, effort `l`).
- `IDEA-261223-mmq` (backlog, `latent`, `s`): owner-run labelled check of the stored first-to-last-day `day` rows; relabel to `month`
  only the ones the owner labels month-only, through the data-script harness (dry run, rollback copy, go-ahead). The PLANNED cleanup row.
- `IDEA-261223-sgv` (backlog, `latent`, `m`): wider date precision (a span of months, a quarter, a season).
- `IDEA-261223-2w9` (backlog, `latent`, `s`): a "date to be confirmed this month" strip on the weekly calendar.
- `IDEA-261223-kwd` (backlog, `latent`, `s`): rule M stage 2, a later roundup month item attached to the dated event as a link only.
- `IDEA-261223-rkx` (skipped): option B, a null date and a month text.
- `IDEA-261223-xd0` (skipped): option C, a separate table of tentative events.
- `IDEA-261223-a7c` (skipped): option D, skip month-only items.

## 9. Assumptions and OPEN questions for the owner

**Assumptions (each with the reason; say if you disagree):**

1. **A1 Change ID** `CC-261223-j4n`, minted by `scripts/backlog-new-id.py`.
2. **A2 Naming:** column `date_precision`, values `day | month` in lower case everywhere (database, domain, GraphQL enum
   `DatePrecision`, model schema), following `stage` and `ScheduleStage` (lower case in GraphQL); the request said `DAY | MONTH`.
3. **A3 The generated display columns are not changed.** The new column is read by the list query and the UI; changing the generation
   would drop and re-create three columns and two indexes for a label the UI can choose itself.
4. **A4 Postgres CHECK plus a closed list in `packages/shared-types`** is the repo norm for a closed text list on a table (0106 for
   `stage`, AD-60's new columns); `activity_type` (plain text) is the exception, not the norm.
5. **A5 The "window contains the whole month" rule** for date filters: a month item belongs to "May" but not to "this week". The weekly
   calendar therefore shows no month items (IDEA-261223-2w9).
6. **A6 A `month` row never keeps a time:** when the model returns a time with `month`, code drops the time (counted as
   `monthTimeDropped`; the prompt says to leave times absent, so a time there is more likely invented than a real "May, 19:00"); a
   `month` item whose end is in a later month is dropped (`monthSpanDropped`). Both counts go to the log and the gate report.
7. **A7 The field goes into the main call** although the frozen header says new fields never do (finding 12): only the call that reads
   the date can say it has no day; the gate decides whether the cost is acceptable (OPEN Q-h).
8. **A8 The extraction story is local** (L12): the replay gate's live steps use real posts with images and the owner's key (the L8
   precedent); the code part could be written in the cloud, but one pull request carries the code, the gate report and the
   fingerprints.
9. **A9 Rule M is capped at `mid` in stage 1**, consistent with D1 of CC-261223-ed3, although D1 was decided for rule B.
10. **A10 A separate switch** `DEDUP_MONTH_PLACEHOLDER` (three values) rather than `DEDUP_CORE_NAME_CLUE`: different gates and risks; the
    owner can switch either alone.
11. **A11 The merge winner rule needs no switch:** it only acts when exactly one side of an accepted pair is month-only, which cannot
    happen before Story 11.34.
12. **A12 The dedup safety rule ships in Story 11.33, not 11.35,** so Story 11.34 can release without waiting for C10; with every row
    `day` it changes nothing (ratchet).
13. **A13 Five stories, not four:** the switch decision and the stored-pair scan write production rows, so they are a Full local story
    of their own (the 11.30 / 11.31 split).
14. **A14 The measurement script is committed** (queries and counting code only); its outputs stay in `private/`.
15. **A15 "Only store dated events" means "a day or a single month".** CONFIRMED by the owner on 2026-12-23 ("an event with only a
    month information is also stored"); Q-l is closed. Daily and weekly recurring items are not stored; monthly ones are (A17).
16. **A16 Owner rule R covers pattern-only items:** an item with its own listed dates or a finite period with weekdays is dated and
    stays; only a daily or weekly repeating pattern with no dates of its own is not stored. Recurring items are otherwise out of scope
    (AD-19 unchanged).
17. **A17 A monthly (or rarer) recurring pattern is stored as one item for the first occurrence the post implies,** a day when the
    post fixes it, otherwise the month; no series expansion, no `applicableDaysOfWeek` for it. The owner said only that monthly ones
    "are still worth storing", not how; see Q-m.

**OPEN questions (each with a recommendation):**

- **Q-a. The name rule for month-only roundup items** (store all, or only those that pass a rule?). *Recommendation:* store a month-only
  roundup or curator item only when it passes the rule Story 11.36 picks on labelled data; an organizer's own month post is never
  filtered. Measure first (D3 and the sample).
- **Q-b. May a strong name alone (no place on one side) reach `mid`?** It is the only way to catch most calendar items (they rarely
  name a venue). Risk: generic names from different organizers in one month (R3). *Recommendation:* yes in the shadow log; at the
  switch, start with `place` and move to `all` only if the Story 11.37 sample supports it.
- **Q-c. The second roundup listing the same month item (M3): merge at `mid`, or leave two placeholders?** *Recommendation:* `mid`.
- **Q-d. The roundup arriving after the real post (M2): `mid` now and a link-only attach later?** *Recommendation:* `mid` in stage 1
  (a placeholder appears under Anytime until a moderator accepts); the link-only attach only after labelled evidence (IDEA-261223-kwd).
- **Q-e. The pass bar of Story 11.37.** *Recommendation:* a sample of lifted pairs and controls, labelled first; the bar is set at the
  creation of Story 11.37.
- **Q-f. The status pill of a month row** (Story 11.14 left the flagged-date pill open). *Recommendation:* never live or now; upcoming
  before and during its month; no "ended" until after its last day.
- **Q-g. The card wording** ("Mei 2027 · tgl menyusul" / "May 2027 · date TBC"). *Recommendation:* approve the pattern; the final copy is
  fixed at `bmad-create-story 11.33` with the parity ratchet.
- **Q-h. A new field in the frozen main call.** *Recommendation:* accept it for this field only, gated as written; if the gate fails, the
  fallback is a code-only rule without a field, which is weaker and needs its own gate.
- **Q-i. Multi-month spans, quarters and seasons.** *Recommendation:* skip them (not a readable date; counted); wider precision later
  (IDEA-261223-sgv).
- **Q-j. The precedent rows.** *Recommendation:* no code change; the owner-run labelled check (IDEA-261223-mmq) after Story 11.36 has
  counted them (D1).
- **Q-k. Story 11.37 waits for L10** (the core-name switch decision). *Recommendation:* yes: the owner labels rule-M pairs with the
  core-name settings known, and both labelling sessions can be one.
- **Q-l. "Only store dated events": does a single month count as a date?** **ANSWERED 2026-12-23: reading 1** (owner: month-only events
  are stored; daily and weekly recurring ones are not; monthly ones are). The text below is kept as the record of the question. Reading 1 (assumed, A15): a day **or** a single calendar
  month; option A and this whole change stand. Reading 2: a day only; month-only items (about 109 of 189 in the trigger post) are
  skipped like undated items, nothing needs a precision marker, and the dedup goal for them is given up (a later organizer post simply
  creates the event with its real date). *Recommendation:* reading 1, because the owner's own goal ("deduplicated when the real post
  appears") needs the month item to exist first, and the 109 items are most of that calendar. If the owner prefers less noise, reading 1
  plus a strict name rule (Q-a) keeps only the month items that look like real events.

- **Q-m. How is a monthly recurring pattern stored?** (new, from the owner's clarification). Option 1 (assumed, A17): one item for the
  first occurrence the post implies, a day if the post fixes it ("every first Saturday" in a post that names the month), else the month
  row; the next month's occurrence appears when its own post comes. Option 2: one row per month listed in the post,
  more rows and more guessed days. Option 3: one month row only, never a day. *Recommendation:* option 1; it adds no new storage and
  the rule M dedup applies to it unchanged.

**If Q-l is answered "day-precision only" (NOT TAKEN, kept as record):** the PRD FR147 bullet, the AD-58 and AD-30 planned amendments of this proposal and the AD-63
note are withdrawn; Stories 11.33, 11.35 and 11.37 and slices C11, C12 and L14 are removed (rows set to `skipped` on the board, story
rows removed from `sprint-status.yaml` and the manifest); Story 11.34 keeps only the two skip clauses (a month-only item and a recurring
pattern are not readable dates; both go to `skippedItems`), still through the replay gate after L8, and its slice L12 then needs only L8;
Story 11.36 keeps D1 (the stored precedent rows) and D2 (invented first days), which then show how many stored events carry a guessed day.

## 10. Verification of this planning run (2026-12-23)

Recorded in the run report: `mailbox-runner` `npx tsx --test src/resolve-slice.test.ts` and `scripts/backlog-check.py --quiet` (compared
with the unmodified tree). No application code, schema, migration, locale, prompt or generated file was changed; nothing was committed.
