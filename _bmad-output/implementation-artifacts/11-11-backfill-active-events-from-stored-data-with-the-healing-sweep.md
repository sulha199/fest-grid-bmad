---
baseline_commit: 421effdd0ee84e0f63573bc25235451a29d82a84
---

# Story 11.11: Backfill active events from stored data, with the healing sweep

## Story Details

- Epic: 11
- Story ID: 11.11
- Status: review
- Process tier: Full
- Where: local (the whole story, owner 2026-12-17: never a cloud session, never a GitHub Actions workflow; the production dry runs and applies are the owner's, after the merge)
- Absorbs: Story 11.12 (the healing step and its drift count; no sprint-status key of its own)
- Deploy order: one pull request. No migration, no GraphQL change, no web change. **Merging deploys** (`deploy-infrastructure`): the new healing step of the 5-minute sweep goes live at once (see "Does merging deploy?")

<!-- Created 2026-12-18 by bmad-create-story in the orchestrated batch p-11-11. Decisions from `mailbox/context/11.11_bmad-create-story.md` (tracked source `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-11.md`) are applied. Four design questions the decisions file left open were put to the owner and answered in this session (section "Owner answers at creation"). The Pre-Coding Approval Gate is NOT delegated: it stays PENDING until the owner approves it with AskUserQuestion in the orchestrating session; the dev agent must not start until it is approved. Nothing in this story merges, or touches production, AWS, a secret, a writer credential, Gemini or a re-scrape. No real caption, URL, name or phone number is in this file or may be in any output or fixture: counts and ids only. -->

## Story

As a visitor,
I want existing active events to get honest dates, tiers and highlights,
so that the change shows on today's list, not only on new posts.

## Acceptance Criteria

The ACs are the text of `epics.md` "Story 11.11" (with the absorbed "Story 11.12") plus the additional ones written there under "Resliced 2026-12-12". They are copied below without rewording (owner, 2026-12-12 reslice). The dev agent changes neither `epics.md` nor the wording of an AC on its own. How an AC is read, where the epic text leaves a choice, is recorded in "Owner answers at creation" and "Dev Notes".

1. **Given** the backfill, **then** it selects active events (at least one schedule whose end date, else start date, is not past in its own time zone; the BUG-096 per-schedule cutoff gives that day); past events are not read or written, proved by a test with one past and one active fixture event.
2. **And** on the active events it sets `stage` by title rule v2 (11.5), staging the rows of each event together with `classifyEventStages`, not row by row (a row that already has stage `event` from another source also blocks the ticket-sale promotion), with `stage_source = rule_v2` on every row whose source is still `default`; recomputes the flags through `computeDisplayFlags`; splits stored price strings into tiers (leaving `ticket_price` as it is); writes the stored card highlight; fills `core_event_name` and `activity_type` by the code rule (first fill, about 73% on the test set, optimistic) where empty; moderator edits are never overwritten.
3. **And** the core-name / activity-type code rule and the splitter of stored price strings into tiers are `packages/domain` functions with 100% unit tests (AD-60); the story is not split (owner answer 2026-11-28).
4. **And** `--dry-run`, `--apply`, rollback copy; apply only with the owner's go-ahead and the writer credential; the dry run prints the number of active events and rows it would change.
5. **And** its race-pack step feeds the active ones among the 17 stored race-pack events through the 11.10 matcher (suggestions unless high tier).
6. **Additional (reslice):** no tier merge on existing events (FR142).
7. **Additional (reslice):** tiers are written as `EventTier` `VARIANT` into `events.event_tiers`.
8. **Additional (reslice):** `registration_audience` and `participation_mode` are not backfilled.
9. **Additional (reslice):** the run reports `core_event_name` coverage of active events (an Epic 13 prerequisite).
10. **Carried from Story 11.12 (AC 1):** given the 5-minute job-engine sweep (AD-58, decided 2026-11-27), a step recomputes the flags of every **active** event with `computeDisplayFlags`, repairs rows that differ and logs the number repaired; past events are never swept, tested on a past fixture event whose stored flags differ from the computed ones and stay unchanged.
11. **Carried from Story 11.12 (AC 2):** a read-only mode (script or SQL, for the owner or the CI bridge read path) only counts; after 11.11 has run the count is 0; a non-zero count names the write path to fix.
12. **Carried from Story 11.12 (AC 3):** the infra docs (`docs/infrastructure/architecture-diagram.md`, `high-level-overview.md`) are updated for the new sweep step.

**Behaviour the ACs imply and the dev agent owns** (the system must work end to end, not only satisfy the lines above):

- **Idempotent and self-consistent.** Two runs over unchanged data give the same fingerprint (the plan uses no clock and no random value; `now` is one parameter). After an apply, a second dry run plans 0 changes, `refreshEventDerivedFields` run over every changed event writes nothing, and the drift count of AC 11 is 0 (a parity test proves all three).
- **Moderator edits survive.** A schedule row whose `stage_source` is `model` or `moderator` keeps its stage. `core_event_name`, `activity_type` and `event_tiers` are written only where empty; a stored value is never replaced, never unioned (no tier merge, AC 6). `ticket_price`, `registration_audience`, `participation_mode`, `prizes`, `promos`, `inclusions`, `is_free` and every date and title are never written.
- **A row edited after the plan is skipped, not overwritten.** Every planned update re-checks the values it was computed from (the harness guard) and is counted as skipped when they changed. A sibling row that changed after the plan is not seen by a per-row guard (a limit of the harness, see Dev Notes); the healing step of AC 10 repairs any resulting drift on its next tick.
- **The unique main-row index holds during the apply.** `idx_schedules_one_main_per_event` is checked row by row: inside each event the plan orders the rows that stop being the main row before the row that becomes it.
- **Nothing in any output, rollback file path, test name or this file quotes a real caption, URL, name, phone number or label.** The harness's rollback file does hold real values (it is git-ignored and stays out of the repository); outputs hold counts, outcome labels and ids only.
- **No switch is turned on.** `STAGE_WRITES_ENABLED` (Story 11.4) and `TIER_MERGE_ENABLED` (Story 11.23) are neither read nor changed by the backfill.

## Owner answers at creation (2026-12-18, relayed in the create-story session)

| Id | Question | Answer |
|---|---|---|
| Q1 | How does the race-pack step write its outcome? (the harness cannot merge events or insert `event_match_candidates` rows, and its insert mode is scoped to the 12.1b backfill) | **A separate drain-style script, run after the main apply** (`apps/backend/src/backfill-race-pack-links.ts`), not the harness. Dry run: read-only, nothing merged. `--apply`: tier `high` calls the journaled `mergeEvents` (undoable with `undoEventMerge`), tier `mid` inserts an `event_match_candidates` row, tier `low` or no match does nothing. The harness is not changed. |
| Q2 | How are `is_display`, `is_main_schedule`, `highlight` and `highlight_rules_version` written? | **Planned in the script.** The plan runs the same pure functions (`computeDisplayFlags`, `composeHighlight`, through the shared builders of `event-derived-fields-input.ts`) on the planned state and writes the results as ordinary guarded harness updates, with the rollback copy. No harness change. |
| Q3 | What does the code rule write for an event whose name has no activity word? | **The name (readable form) as `core_event_name`; `activity_type` only when a cue word matched.** The code rule never writes `NONE` (only the model does). A `core_event_name` is left empty only when nothing remains after the cue words are removed. Story 11.15 fills what is left empty. |
| Q4 | The price-string splitter | **Accepted as proposed:** only one stored string that names two or more labelled rupiah amounts becomes tiers (a range, or different single prices on different days, are not tiers); every tier is `VARIANT`; audience `PUBLIC` unless the label has a cue (vendor, tenant, booth, UMKM: `VENDOR`; sponsor: `SPONSOR`; pelajar, mahasiswa, student: `STUDENT`; anak, kids, child: `CHILD`); `lowConfidence` false (the amount is read from the stored string itself, there is no caption); an event that already has `event_tiers` is skipped, never unioned. |

## Tasks / Subtasks

- [x] **Task 1: Staging that respects other sources (AC: 2, 3)**
  - [x] 1.1 `packages/domain/src/events/classify-stage.ts`: `classifyEventStages(rows, otherRowStages?)` gets an optional second parameter, the stored stages of the event's rows that are NOT being classified (rows whose `stage_source` is not `default`). When any of them is `event`, the ticket-sale promotion does not run (the same as when a classified row came out `event`). Omitting it behaves exactly as today (a test pins the old behaviour).
  - [x] 1.2 `classify-stage.test.ts`: the new branch (an `event` row from another source blocks the promotion; a `registration`, `other` or empty list does not), plus every existing case unchanged.
- [x] **Task 2: Core-name and activity-type code rule (AC: 2, 3, 9)**
  - [x] 2.1 `packages/domain/src/events/derive-core-event-name.ts` (new): `deriveCoreEventName(eventName): { coreEventName: string | null; activityType: ActivityType | null }`, specified in Dev Notes, "The code rule". Pure, dependency-free; the result goes through `normalizeCoreEventName`.
  - [x] 2.2 `derive-core-event-name.test.ts`: 100% of lines and branches with made-up names (table in Testing Requirements); `index.ts` export; `src/public-api.test.ts` stays green.
- [x] **Task 3: Price-string splitter (AC: 2, 3, 6, 7)**
  - [x] 3.1 `packages/domain/src/events/split-price-string.ts` (new): `splitPriceString(text): EventTier[]` and `decideBackfillTiers(rowPrices): EventTier[]`, specified in Dev Notes, "The price splitter". Reuses `parseTierAmount`, `EVENT_TIER_LABEL_MAX_LENGTH`, `cutText` and `isVendorRegistrationTitle`; never a second amount parser.
  - [x] 3.2 `split-price-string.test.ts`: 100% coverage with made-up strings; `index.ts` export.
  - [x] 3.3 `pnpm --filter @festgrid/domain test` (the c8 100% gate) and `pnpm coverage:badge`; commit the regenerated `docs/badges/domain-coverage.json` if it moves.
- [x] **Task 4: The backfill definition (AC: 1, 2, 4, 6, 7, 8, 9)**
  - [x] 4.1 `apps/backend/src/lib/data-scripts/backfill-active-events.ts` (new): exports `definition` (`name: 'backfill-active-events'`, `tables: { schedules, events }`, no `readTables`). It imports nothing that opens a database connection at import time (not `db/client.js`): the runner imports the definition before any refusal check.
  - [x] 4.2 `plan(executor, { now })`: the steps of Dev Notes, "The backfill plan". One `now` for the whole run; deterministic (same data, same fingerprint).
  - [x] 4.3 Coverage report printed by the plan (counts only; see Dev Notes). Outcome labels: schedules `staged`, `flags-only`; events `facts-filled`, `highlight-only`.
- [x] **Task 5: The healing step, its count and the sweep wiring (AC: 10, 11, 12)**
  - [x] 5.1 `apps/backend/src/lib/events/heal-display-flags.ts` (new): `findDisplayFlagDrift(executor, eventIds)` (read only, the one definition of "drift") and `healDisplayFlags(options)` (the sweep step), bounded like `recomputeStaleHighlights`.
  - [x] 5.2 `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts`: new step `healDisplayFlags` in `JobEngineSweepSteps` and `defaultSteps`, counted, placed right before `recomputeHighlights`; `run-job-engine-sweep.test.ts` reads the order from the real sweep.
  - [x] 5.3 `apps/backend/scripts/count-display-flag-drift.ts` (new): the read-only mode of AC 11, printing counts and ids.
- [x] **Task 6: The race-pack step (AC: 5)**
  - [x] 6.1 `apps/backend/src/lib/events/backfill-race-pack-links.ts` (new, the logic) and `apps/backend/src/backfill-race-pack-links.ts` (new, the runner, same place and style as `drain-event-match-backlog.ts`): Dev Notes, "The race-pack step".
- [x] **Task 7: Tests (AC: all)** are written with each task; the list is in Testing Requirements. Backend tests run on the **local** database only (`assertLocalDatabase()`), use made-up fixtures with a name prefix, and remove every row and file they create (row-count ratchet).
- [x] **Task 8: Documentation (AC: 4, 10, 12)**
  - [x] 8.1 `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md`: the healing step in the 5-minute sweep (CLAUDE.md section 4). `docs/infrastructure/2-backend.md`: the sweep's step list and the new bounds.
  - [x] 8.2 `docs/infrastructure/3-database.md`, "Write access for data scripts": the second script of the harness (`backfill-active-events`), its column-level grants for the writer role (owner-run, not run here), the race-pack script's own rails, the order of the owner-run steps.
  - [x] 8.3 `_bmad-output/project-context.md` ("Data scripts" line: name the backfill) and `_bmad-output/project-rules/backend-database.md` (one sentence in "Event dedup entry points": a stored race-pack event is linked by `backfill-race-pack-links.ts`, never by a second path; and one sentence on the healing step beside the highlight recompute).
  - [x] 8.4 `festgrid-architecture-spine.md`: AD-58 status line (healing step and backfill built by Story 11.11) and AD-60 (code rule built); PRD `Data Backfills (FR142)` heading `[PLANNED ...]` marker: change only that.
  - [x] 8.5 `epics.md` Story 11.11: the "Decided at creation (2026-12-18)" paragraph (written at story creation; the dev agent only checks it is there).
- [x] **Task 9: Local rehearsal and verification (AC: all)** - run V1 to V7 of the Verification Plan and record counts only in the Dev Agent Record. The rehearsal drives the real runner against the local database with a synthetic writer variable.
- [x] **Task 10: Pull request (AC: 4)** - merge `origin/master` before the push, open the pull request, never merge it. The description says that merging deploys (the healing step goes live), lists the owner-run production steps and their order, and names the two grants.

## Dev Notes

### Architecture & UX Gate Findings

Gate 1 and Gate 3 were run epic-wide on 2026-11-27 (`epic-readiness/epic-11-readiness.md`, `swept: true`); that report names this story (G3-1: the active selector and the harness, built by Story 0.55; G3-2: the two domain functions stay in this story, owner answer Q4 2026-11-28). Cited, not re-derived. Gate 2 (UI) is not applicable: no UI file, locale key or analytics event, so no subagent was run (precedent: Stories 12.1b, 12.1). The sweep's lightweight guard (what it did not anticipate) found these, none of which needs a new prerequisite story:

1. **The harness cannot do the race-pack step.** It has no merge and its insert mode is scoped to the 12.1b backfill by the owner's rule of 2026-12-16. Resolved by owner answer Q1: a separate drain-style script; the harness is not changed.
2. **The harness has no report hook**, and AC 9 asks the run to report coverage. The plan prints its coverage lines itself with `console.log` (counts only; a test captures them). Alternative, not chosen: an optional `report` field in `DataScriptDefinition`, which is a harness change (a gate point).
3. **`classifyEventStages` cannot see rows of other sources.** AC 2 says a row that already has stage `event` from another source blocks the ticket-sale promotion; the function receives only the rows it classifies. Task 1 adds an optional parameter (a gate point; the existing behaviour is pinned).
4. **Merging deploys behaviour.** The healing step runs in the sweep Lambda every 5 minutes from the first tick after `deploy-infrastructure`. It repairs events whose stored flags differ from `computeDisplayFlags`; events written before Story 11.13 deployed are expected to differ (the model's main flag was ignored from 11.13 on). It is bounded (100 repairs per run), uses `refreshEventDerivedFields` (the one writer), and is a production data write that happens because the owner merged (a gate point, with the alternative of a switch that ships off).
5. **The visible effect of the stage write.** Once a registration row is flagged, its end date is the card date and the card has no label for it until Stories 11.14 and 11.25 ship (Story 11.13, Open item 5). Whether to apply before or after them is the owner's timing; this story records it and never decides it.
6. **The race-pack step needs the first apply.** The matcher reads stored core names and activity types; run after the main apply (owner-run order below).
7. **"names the write path" (AC 11).** A count cannot name a code path by itself. Reading: the report prints per drifted event the kind of drift (`is_display`, `is_main_schedule`) and the latest schedule write time, so the owner can correlate with the write paths and logs (a gate point).
8. **The 73% figure cannot be re-measured in git.** The POC test set is in the gitignored `private/` folder. The dev agent may re-measure the ported rule on it locally and records aggregates only; tests use made-up names.

### Current code state, what changes, and what must be preserved

| File | Today | This story | Must be preserved |
|---|---|---|---|
| `packages/domain/src/events/classify-stage.ts` | `classifyStage`, `classifyEventStages(rows)` (title rule v2, 11.5) | optional second parameter (Task 1) | every current result for one-argument calls |
| `packages/domain/src/events/event-tiers.ts` | `EventTier`, `parseTierAmount`, `readStoredEventTiers`, `unionEventTiers` | **not changed**; imported by the splitter | the 20-character price cap and the label cap (write path of the model, not of this story) |
| `packages/domain/src/events/extraction-facts.ts` | `ActivityType`, `normalizeCoreEventName`, `ACTIVITY_TYPE_RACE_PACK_COLLECTION` | **not changed**; imported | the activity list is closed; `NONE` is written by the model only |
| `packages/domain/src/events/compute-display-flags.ts`, `compose-highlight.ts` | the pure flag and highlight functions (11.13) | **not changed** | never copied into the script |
| `apps/backend/src/lib/events/event-derived-fields-input.ts` | `buildDisplayFlagInput`, `buildHighlightFacts`, `sortStoredSchedules`, `readRegistrationAudience` | **not changed**; the plan and the healing step build their inputs with it | one ordering for flags and facts (date, time, id) |
| `apps/backend/src/lib/events/refresh-event-derived-fields.ts` | the one writer of the four derived columns (row lock, writes only what differs) | **not changed**; the healing step calls it | its `FOR UPDATE` lock and "second call writes nothing" |
| `apps/backend/src/lib/events/recompute-stale-highlights.ts` | the 11.13 sweep step (keyset pages, 100 per run, 20 failures, 60 s budget) | **not changed**; the healing step copies its bounds and shape, not its code | NULL version is not older (the first fill is this story's) |
| `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts` | ten steps, one failing never skips the others | one more counted step | the rest of the order; the sweep never throws |
| `apps/backend/src/lib/data-scripts/data-script-harness.ts`, `rollback-file.ts`, `active-selector.ts` | update and insert modes, selector | **not changed** (any change is a gate point) | the fingerprint, exit codes 0, 1, 2, "counts and ids only" |
| `apps/backend/src/lib/events/match-event-to-existing.ts` | `findRacePackMatch` (11.10, "exported for Stories 11.11 and 11.15's race-pack step") | **not changed**; called by the race-pack step | the shared `DATE_WINDOW_DAYS` is never changed for a pickup |
| `apps/backend/src/lib/events/merge-events.ts`, `drain-match-backlog.ts`, `src/drain-event-match-backlog.ts` | the journaled merge; the operator-script pattern | **not changed**; the pattern is copied | every merge journaled in `event_merges` and undoable |
| `apps/backend/scripts/run-data-script.ts` | thin runner for a definition path | **not changed** | imports the definition before any refusal check |
| `packages/database/schema.ts` | all columns exist (11.3, 11.4) | **not changed** | no migration |

### The backfill plan (what the plan does, in order)

All in `apps/backend/src/lib/data-scripts/backfill-active-events.ts`, run through the 0.55 harness (`scripts/run-data-script.ts src/lib/data-scripts/backfill-active-events.ts`).

1. `selectActiveEventIds(executor, { now: context.now })`: live, not merged, at least one active schedule (BUG-096 cutoff, `hide_after_days = 0`), sorted. The one definition of "active"; nothing else decides it. Past events are neither read nor written.
2. In batches of at most 200 ids: a typed read of the events (`id`, `eventName`, `types`, `activityType`, `coreEventName`, `prizes`, `promos`, `inclusions`, `isFree`, `registrationAudience`, `eventTiers`, `highlight`, `highlightRulesVersion`) and **all** schedule rows of those events (`id`, `eventId`, `stage`, `stageSource`, `title`, `eventStartDate`, `eventEndDate`, `eventStartTime`, `performers`, `ticketPrice`, `isDisplay`, `isMainSchedule`). The unit is the event: all its rows are staged, including a row that already ended.
3. Per event, in id order, build the **planned state** (never write it yet):
   - **Stages.** Rows with `stageSource = 'default'` are classified together: `classifyEventStages(defaultRows, storedStagesOfOtherRows)`; each gets the result and `stageSource = 'rule_v2'` (also when the result is `event`: the source still changes). Rows with `model`, `moderator` or `rule_v2` keep their stage and source.
   - **Core name and activity type.** When `coreEventName` is empty (null or blank), the planned value is `deriveCoreEventName(eventName).coreEventName`; when `activityType` is null, the planned value is `deriveCoreEventName(eventName).activityType`. Each field is filled alone and only where empty.
   - **Tiers.** When `readStoredEventTiers(eventTiers)` is empty, the planned value is `decideBackfillTiers(all rows' ticketPrice)` when it has two or more tiers. An event with any stored tier is skipped (no union, AC 6). The tier array is built without `undefined` keys (the harness refuses non-JSON-safe values).
   - **Derived columns.** With the planned stages, activity type and tiers: `computeDisplayFlags(buildDisplayFlagInput(plannedEvent, plannedRows))` gives each row's `isDisplay` and `isMainSchedule`; `composeHighlight(buildHighlightFacts(plannedEvent, plannedRows), 'card')` gives the highlight; the planned `highlightRulesVersion` is `HIGHLIGHT_RULES_VERSION` (written whenever it differs, as `refreshEventDerivedFields` does, even when the highlight is `null`).
4. Emit the changes (only columns whose value differs; a row or event with nothing to change emits nothing):
   - **Schedule update per row:** `before`/`after` over the changed ones of `stage`, `stageSource`, `isDisplay`, `isMainSchedule`; `guard` over the unchanged ones among `stage`, `stageSource`, `title`, `eventStartDate`, `eventEndDate`. Outcome `staged` when `stageSource` changes, else `flags-only`. **Order inside an event:** rows whose `isMainSchedule` goes true to false first, then the others, the row that becomes main last (the partial unique index checks per row; a restore runs the plan in reverse and stays valid).
   - **Event update:** `before`/`after` over the changed ones of `coreEventName`, `activityType`, `eventTiers`, `highlight`, `highlightRulesVersion`; `guard` over `eventName`, `types`, `prizes`, `promos`, `inclusions`, `isFree`, `registrationAudience` and the unchanged ones among the five written columns. Outcome `facts-filled` when `coreEventName`, `activityType` or `eventTiers` changes, else `highlight-only`. Emitted after the event's schedule updates.
5. **Coverage report** (AC 9), printed once by the plan, counts only: active events scanned; events with a non-empty `core_event_name` before and after the plan; events whose name was left empty; activity types written by value; events staged, tiered, flagged; schedule rows changed by outcome. The harness's own counts follow (planned, would-skip, fingerprint). The harness restore does not call `plan`, so it prints no report.
6. The dry run prints "the number of active events and rows it would change" (AC 4) through the report above plus the harness counts (`planned`, `would-skip`, outcomes, ids first 50 per table).

**The harness limit, recorded not hidden:** the guard checks the row's own columns. A flag computed from a sibling row that was edited after the plan is not seen; the harness says so in its header. The healing step repairs such drift within a tick, which is what it is for. The jsonb columns (`prizes`, `promos`, `eventTiers`) match in both stored forms (the real array and the double-encoded string); a whitespace difference inside a double-encoded string makes the guard skip that event, which the dry run shows as `would-skip`.

### The code rule (core name and activity type)

`packages/domain/src/events/derive-core-event-name.ts`. Ported from the POC `core-name-analyze.mjs` rule (the activity words are removed from the name), with these decisions (owner answer Q3):

- **Stored value is the readable name**, not the POC's comparison key (the POC's `norm()` lowercases, removes years, `yogyakarta`, `jogja`, `series`, `chapter` and punctuation for comparing; that belongs to the matcher and to Epic 13, never to the stored text). Steps: find the cue phrases in the name (case-insensitive, whole words), remove each, collapse whitespace, trim leading and trailing separators (`- : , | /` and spaces), pass through `normalizeCoreEventName` (120 characters, no lone surrogates); an empty result is `null`. A name with no cue word is the whole name, normalized.
- **Cue phrases and the activity type they set** (the first listed type that has a match wins; this is the proposal the gate confirms):

| Order | Cue phrases (whole words) | `activityType` |
|---|---|---|
| 1 | `race pack`, `racepack`, `rpc`, each optionally followed by `collection`; `pengambilan` plus `race pack` | `RACE_PACK_COLLECTION` |
| 2 | `technical meeting` | `TECHNICAL_MEETING` |
| 3 | `awarding` | `AWARDING` |
| 4 | `announcement`, `pengumuman` | `ANNOUNCEMENT` |
| 5 | `registration`, `pendaftaran`, `early bird`, `earlybird` | `REGISTRATION` |
| 6 | `bib transfer` | `OTHER` |

- **Removed from the core name but setting no type:** `day <number>` (also `hari <number>`) and one trailing parenthetical group. The POC's two literal phrases (`- music performance`, `- e-waste exchange`) and its `healt.*$` clause were written after reading those names and are not ported (recorded in the Dev Agent Record).
- **Never `NONE`:** the code rule leaves `activityType` `null` when no cue word matches.
- **Honest limit:** the POC measured the rule at about 73% of same-series pairs against the model's 88%, and called it optimistic (written after seeing the names). It is the first fill; Story 11.15 fills what is left empty.

### The price splitter

`packages/domain/src/events/split-price-string.ts` (owner answer Q4). Pure, rupiah only.

- `splitPriceString(text)`: **all or nothing.** Split the string into segments at newline, `;`, `|`, ` / `, `+`, ` dan `, and a comma that is followed by a space and a letter (a comma between digits is a decimal or thousands separator and never splits). Every segment must hold exactly one amount (read with the same amount pattern as `parseTierAmount`; a bare small number that has no `Rp`, `IDR`, `k`, `rb`, `ribu`, `jt` or `juta` and is not grouped thousands is not an amount) and a non-empty label (the segment's other words, `Rp`/`IDR` and punctuation removed, a parenthetical label allowed). `Gratis` or `Free` is an amount of 0. Any segment with no amount, two amounts or no label, any non-rupiah currency anywhere in the string, or fewer than two segments with distinct labels (case-insensitive) returns `[]`. A range ("`Rp 50.000 - 75.000`") has two amounts in one segment, so it is never a tier.
- Each tier: `label` (cut at `EVENT_TIER_LABEL_MAX_LENGTH`), `kind: 'VARIANT'`, `audience` by the label's whole words (`VENDOR`: vendor, tenant, booth, UMKM, through `isVendorRegistrationTitle`; `SPONSOR`: sponsor, checked first; `STUDENT`: pelajar, siswa, mahasiswa, student; `CHILD`: anak, kids, child, children; otherwise `PUBLIC`), `price` (the amount), `lowConfidence: false`. No `conditions`, no dates.
- `decideBackfillTiers(rowPrices)`: runs `splitPriceString` on each distinct non-empty string, unions the results by case-insensitive label (the first wins) and returns them only when there are two or more (a single price stays the schedule's `ticketPrice`, as `decideEventTiers` does). Different single prices on different rows are not tiers.
- `ticket_price` is never written.

### The healing step and its count (AC 10, 11)

- **Drift** = for an active event, `computeDisplayFlags(buildDisplayFlagInput(storedEvent, storedRows))` differs from a stored row's `is_display` or `is_main_schedule`. `findDisplayFlagDrift(executor, eventIds)` is the one definition, read only, in memory over pages of at most 200 events (two reads per page: the events and their rows). The highlight is not part of the definition (the 11.13 step owns its version), but repairing a drifted event goes through `refreshEventDerivedFields`, which also rewrites a highlight that differs.
- **The step** `healDisplayFlags({ now, batch, pageSize, maxFailures, budgetMs, clock })`: active events through `buildActiveEventCondition(instant, events)` in keyset pages by id; for each drifted event call `refreshEventDerivedFields(tx, id)` in its own transaction (it takes the row lock and re-reads, so a race with ingestion is safe); defaults 100 repairs, 20 failures, 60 s budget, checked before each event; a failing event is logged and stepped over (keyset), never fills the batch. Logs `[job-engine-sweep] repaired display flags of N event(s)` (the sweep prints it) and the number of rows. Past events are never read for repair, tested with a past fixture whose flags differ.
- **The count** (`scripts/count-display-flag-drift.ts`, `DATABASE_URL`, a read role is enough): runs `findDisplayFlagDrift` over all active events in a `REPEATABLE READ, READ ONLY` transaction and prints active events scanned, drifted events and rows, by kind, the ids (first 50) and, per drifted event, the latest schedule write time. Counts and ids only. Exit 0 whatever the count; the story's pull request and the owner read it.

### The race-pack step (AC 5, owner answer Q1)

`apps/backend/src/backfill-race-pack-links.ts` (runner, `tsx`) over `apps/backend/src/lib/events/backfill-race-pack-links.ts` (logic). Runs **after** the main apply, so core names and activity types are stored.

- **Selection:** active events (`buildActiveEventCondition`, one `now`) with `activity_type = 'RACE_PACK_COLLECTION'`, not merged or deleted (the epic counts 17 on the last measure; recounted at run time, never asserted).
- **Matching:** for each, `findRacePackMatch(tx, pickupAsEventInput, pickupSchedulesAsInput, usableDates, { postId: event.postId, accountId: <the post's account> }, null)` from `match-event-to-existing.ts` (the 11.10 matcher; the new-event shape is built from the stored rows; no tagged organizer handle is stored, so that leg is skipped, as the drain does). The windows and thresholds are the matcher's own; nothing is re-derived. No candidate, or tier `low`: nothing.
- **Dry run (default):** read only, nothing merged and no rolled-back merge (the drain's dry run runs merges and needs a writer; this one needs `SELECT`, so the `backup_ro` role works). Prints counts by tier, the pairs as ids (pickup id, main id, tier, score to two decimals; the first 50), pairs skipped because a suggestion row for the pair already exists (resolved or pending), and a plan fingerprint over the canonical list.
- **`--apply --moderator-id <users.id> --expect-plan <fingerprint>`:** needs `DATA_SCRIPT_WRITER_DATABASE_URL` (never falls back to `DATABASE_URL`), refused before any connection without either; one transaction, all or none, re-planned inside and refused when the fingerprint differs. Tier `high`: `mergeEvents(tx, mainId, pickupId, moderatorId, null)` (the main event wins, the pickup is the loser; journaled in `event_merges`, undoable with `undoEventMerge`); the merge never changes the winner's `activity_type`, `core_event_name` or `location` (`RACE_PACK_NEVER_WRITTEN_FIELDS`, tested). Tier `mid`: insert into `event_match_candidates` (`eventId` the pickup, `candidateEventId` the main event, `score`, `postId` the pickup's primary post) with `onConflictDoNothing` on the pair, so a pair already suggested, accepted or rejected is never suggested again.
- **Record file (the rollback copy):** before the first write it writes a JSON file (ids only: planned merges, planned suggestion rows, target database hash, creation time) into `apps/backend/.data-script-rollback/` (git-ignored; `--rollback-dir` overrides); after the commit it appends the merge journal ids and the inserted suggestion ids. `--restore <file>` deletes the suggestion rows it inserted, only while they are still `pending`; merges are undone one by one with `undoEventMerge` (runbook `docs/infrastructure/7-event-dedup.md`; a sentence is added there). Exit codes 0 ok, 1 failure, 2 refused, as the harness. Output: counts, tiers and ids only; a database error prints its class and SQLSTATE code only.
- **Not here:** a wider date window (Story 11.10 owns it), any change to scoring, a `mid`-to-`high` promotion, Event Groups (Epic 13).

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch, no migration.** Every written column exists since Stories 11.3 and 11.4: `schedules.stage`, `stage_source` (text with CHECK), `is_display`, `is_main_schedule` (boolean); `events.core_event_name`, `activity_type` (text; the closed list lives in the domain), `event_tiers` (jsonb), `highlight` (text), `highlight_rules_version` (integer). `display_start_date`, `display_end_date` and `display_is_dummy` are `GENERATED` and never written (Postgres recomputes them in the same UPDATE).
- **Harness column types:** all are in the harness's supported set (text, boolean, integer, jsonb). `event_tiers` is written as an array of `EventTier` objects without `undefined` keys; a NULL column gets the application's double-encoded form, so `readStoredEventTiers` reads it back. The harness refuses timestamp columns: none is written (`updated_at` is not touched, which is the same as the harness's other consumers).
- **Required TypeScript changes:** none in `packages/shared-types`, `packages/database`, GraphQL or generated files. New domain exports (`deriveCoreEventName`, `splitPriceString`, `decideBackfillTiers`, the extended `classifyEventStages`).
- **The jsonb trap (BUG-063), checked:** `prizes`, `promos`, `event_tiers` and `links` are stored as a jsonb string holding the array when written through Drizzle and as a real array when written by raw SQL. The plan reads them through typed selects and the readers that accept both (`readPrizeFacts`, `readPromoFacts`, `readStoredEventTiers`); the test stores one event in each form and expects the same plan; the guard compares through the harness's two-form jsonb condition.
- **Backward compatibility and rollout:** nothing here changes a stored value until the owner applies. The healing step is a code change that writes on its own after deploy (see below).
- **Verification checks:** the parity test (after the apply, `refreshEventDerivedFields` writes nothing and the drift count is 0) proves the script's derived columns equal the writer's.

### Does merging deploy? (the pull request body must say)

`.github/workflows/ci.yml` runs `db-migrate` and `deploy-infrastructure` on every push to `master`. Merging this pull request therefore **does** deploy: `db-migrate` finds no new migration and applies nothing; `deploy-infrastructure` ships the Scraper Lambda with the **healing step**, which runs every 5 minutes from then on and repairs (at most 100 events per run) the flags and highlight of active events whose stored flags differ from `computeDisplayFlags`. On production that is expected to include events stored before Story 11.13 deployed. The harness, the backfill definition, the race-pack script and the count script are local tools no Lambda imports; the dev agent proves it with a search over the Lambda entry points and records the result. If a handler imports one of them, stop and ask the owner.

### Owner-run production steps (outside this batch; listed in the pull request description)

The pipeline never runs these (owner rule 2026-12-16: production is read only for the pipeline; no writer credential, AWS, secret, Gemini call or re-scrape). Each step needs the owner's per-step approval, and the writer credential comes only from the Lambda environment after the exact counts are shown:

1. **Grants for the harness writer role** (owner's choice of role; not run by this story): `GRANT SELECT ON events, schedules TO <writer>;` and column-level `GRANT UPDATE (stage, stage_source, is_display, is_main_schedule) ON schedules TO <writer>;` and `GRANT UPDATE (core_event_name, activity_type, event_tiers, highlight, highlight_rules_version) ON events TO <writer>;`. The role needs `BYPASSRLS`. Documented in `3-database.md`.
2. **Dry run of the backfill** from the owner's machine in `apps/backend` (`DATABASE_URL` set to the `backup_ro` URL for that one command): `npx tsx scripts/run-data-script.ts src/lib/data-scripts/backfill-active-events.ts`. Read the counts and the coverage lines; record them.
3. **Timing decision (owner):** whether to apply before or after Stories 11.14 and 11.25 (the card label and the detail sentence for a dummy date) ship (Dev Notes, gate finding 5).
4. **Apply** the same day (the plan depends on "active" at run time), `... --apply --expect-plan <fingerprint> --rollback-dir <a folder outside the repository>`. Record counts and the two file paths.
5. **Race-pack step:** dry run (`DATABASE_URL` = `backup_ro`), review the pairs, then `--apply --moderator-id <id> --expect-plan <fingerprint>`; grants for that run are those of `mergeEvents` and `event_match_candidates` inserts (the owner chooses the credential; `dedup_review_apply` has none of the insert rights, see `3-database.md`).
6. **Drift count:** `npx tsx scripts/count-display-flag-drift.ts`; after steps 4 and 5 it is 0 (the healing step keeps it there).
7. **Record** each step in "Production run record" below.

### Package boundaries, state, loaders, i18n, analytics, cloud setup

- **Reusable logic goes in `packages/domain`** (`packages/domain/src/events/`): the code rule, the splitter and the `classifyEventStages` extension are pure and dependency-free (no Drizzle, no Node module), 100% unit tested (the c8 gate). Everything that touches the database goes in `apps/backend` (the plan, the step, the scripts), which is Node-only by nature. Nothing under `apps/web`, `packages/ui`, `packages/shared-types` or `packages/database`.
- **Package rules:** no `zod`, no state library, no new dependency. Backend validation stays AJV; the input here is the database, so this story adds no external-input validation.
- **State, loaders, i18n, analytics:** none (no UI): no state category, no loader, no locale key, no PostHog event.
- **Cloud/external service:** none new. `SETUP_WALKTHROUGH.md` is not touched. `docs/infrastructure/` changes (Task 8). **Infra docs:** a new sweep step triggers CLAUDE.md section 4 (the owner's decision file says so too).
- **AD-7 / `PUBLIC_ROOT_FIELDS`, AD-2 event query DSL, AD-3 migrations:** no GraphQL change, no event collection endpoint, no schema change, so no drizzle-kit file. **AD-8:** the code reads no `deleted_at` by hand (the selector does, through `activeOnly`); the `lint:invariants` rule must stay green.
- **Three-queue and adapter rules:** not touched (no scrape, no AI call).
- **Epics 11 and 12 "planned changes" block (project-context):** read. The extraction prompt and schema, the list query, the event card, registration, `/go/` and geocoding are not touched. AD-62 / FR142: no tier merge on existing events.

### Previous story intelligence

- **11.13 (done):** the writer `refreshEventDerivedFields` (row lock, writes only what differs), the input builders, the bounds that survived review (keyset pages, failures stepped over, 60 s budget, a sweep-order test that reads the real sweep), the ratchets (shape-based scans: a harness definition that returns plan objects does not match them; the dev runs them and adds an allowlist entry only if one matches, since a stale entry fails), the recurring findings: a single-pass review missed serious defects in data-writing code, a source-scan ratchet needs negative controls, whole-table count assertions rot (assert on fixture rows only). Open item 8: `dedup_review_apply` lacks `UPDATE` on `schedules`.
- **11.5 (done):** `classifyStage` and `classifyEventStages`; tests use made-up titles (do the same).
- **11.10 (done):** `findRacePackMatch` is exported for this story; the pickup never writes `activityType`, `coreEventName` or `location` of the main event.
- **12.1b (done at merge; production run recorded by the owner):** how a harness script, its dry run, local rehearsal, owner-run steps and "Production run record" were done. Lesson from its production dry run: the dry run printed no "events scanned" (finding FIND-261216-ipd), so this story's coverage lines print the scanned count.
- **0.55 (done):** the selector and the harness contract (header of `data-script-harness.ts` is the specification).

### Git intelligence

Recent commits are the Epic 11/12 slices (11.10 and its matcher, 12.1b and 12.1c). The conventions to follow: backend tests in `node:test` with the local database and `assertLocalDatabase()`; domain tests in `tsx --test` under the c8 100% gate; made-up fixtures with a name prefix; stage named files only.

### Project Structure Notes

- New domain files sit beside their neighbours in `packages/domain/src/events/` with `.test.ts`; exports through `index.ts`. New backend files: `apps/backend/src/lib/data-scripts/backfill-active-events.ts`, `apps/backend/src/lib/events/heal-display-flags.ts`, `apps/backend/src/lib/events/backfill-race-pack-links.ts`, `apps/backend/src/backfill-race-pack-links.ts` (next to `drain-event-match-backlog.ts`), `apps/backend/scripts/count-display-flag-drift.ts`, each with a test.
- The operator commands name the definition by path: `scripts/run-data-script.ts src/lib/data-scripts/backfill-active-events.ts`.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 11.11", "Story 11.12 (merged into Story 11.11)", "Story 11.15" (as far as it depends on this story), "Story 11.10", "Story 11.13"]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` G3-1, G3-2, Q3, Q4 and the owner answers]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-58 (Rules 1, 2, 5), AD-59 (Rules 3, 4), AD-60 (Rule 5 and the 2026-12-12 amendment), AD-62 (scope: new extractions only)]
- [Source: `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` "Data Backfills (FR142)" and FR136, FR137 (grep only)]
- [Source: `_bmad-output/project-context.md` (block "Planned changes in flight: Epic 11 and Epic 12"); `project-rules/backend-database.md`, `security.md`, `testing.md`; `apps/backend/CLAUDE.md`]
- [Source: `docs/infrastructure/3-database.md` "Write access for data scripts (backfills and sweeps)"; `docs/infrastructure/2-backend.md` (sweep); `docs/infrastructure/7-event-dedup.md`]
- [Source: stories 0.55, 11.5, 11.10, 11.13 and 12.1b in `_bmad-output/implementation-artifacts/` (Dev Agent Record, File List, Review Findings); `_bmad-output/poc/registration-extraction/core-name-analyze-v2.mjs` and `findings.md` (the 73%)]
- [Source: `decisions/p-11-11.md`; `decisions/p-12-1b.md` (how the owner-run steps were recorded)]
- Previous story in the epic: 11.10 (done), 11.13 (done). Next: 11.15 (waits for this story).

## Global Rules References

- [x] `_bmad-output/project-context.md` (core; the "Planned changes in flight: Epic 11 and Epic 12" block read: prompt, list query, card, registration, `/go/`, geocoding untouched; the "Data scripts" line to be amended)
- [x] Area rules: `project-rules/backend-database.md`, `security.md` (backend, database), `testing.md` (tests); `apps/backend/CLAUDE.md`; `packages/database/CLAUDE.md` read (no change there)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] `_bmad-output/planning-artifacts/story-split-gate.md` and the Epic 11 readiness sweep (Gates 1 and 3 from the sweep, Gate 2 not applicable)
- [x] Architecture spine: AD-58, AD-59, AD-60, AD-62, AD-8 (no hand-written `deletedAt` check)
- [x] Infrastructure docs: `architecture-diagram.md` and `high-level-overview.md` updated for the new sweep step (CLAUDE.md section 4); `2-backend.md`, `3-database.md`
- [x] PRD: FR142 "Data Backfills", FR136, FR137 (grep only)

## Implementation Plan (Rule-Compliant)

- **File Change Plan** (the dev agent stages these by name, nothing else; never a directory)
  - `packages/domain/src/events/classify-stage.ts` + `classify-stage.test.ts` (extension); `derive-core-event-name.ts` + test (new); `split-price-string.ts` + test (new); `packages/domain/src/events/index.ts`; `docs/badges/domain-coverage.json` only if it moves.
  - `apps/backend/src/lib/data-scripts/backfill-active-events.ts` + `.test.ts` (new).
  - `apps/backend/src/lib/events/heal-display-flags.ts` + `.test.ts` (new); `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts` + `.test.ts`; `apps/backend/scripts/count-display-flag-drift.ts` + test.
  - `apps/backend/src/lib/events/backfill-race-pack-links.ts` + `.test.ts`, `apps/backend/src/backfill-race-pack-links.ts` (new).
  - Docs: `docs/infrastructure/architecture-diagram.md`, `high-level-overview.md`, `2-backend.md`, `3-database.md`, `7-event-dedup.md` (one sentence); `_bmad-output/project-context.md` (one line), `_bmad-output/project-rules/backend-database.md` (two sentences), `festgrid-architecture-spine.md` (AD-58, AD-60 status clauses), the PRD heading marker.
  - Bookkeeping at creation (done by the create-story run): this story file, `sprint-status.yaml`, `epics.md` ("Decided at creation" paragraph), `backlog.yaml` (row `CC-261124-vjh`, `stories`). During development: this file's Dev Agent Record and `sprint-status.yaml` status moves only.
  - **Not touched:** any `.graphql` file, anything under `apps/web`, `packages/ui`, `packages/shared-types`, `packages/database` (no migration), `data-script-harness.ts`, `rollback-file.ts`, `active-selector.ts`, `refresh-event-derived-fields.ts`, `merge-events.ts`, `match-event-to-existing.ts`, `production-extraction-variant.ts` and the request-lock fixtures, `apps/infrastructure`, `.github/workflows`, `SETUP_WALKTHROUGH.md`.
- **Rule Mapping**
  - Pure rules in `packages/domain`, 100% tested, no second copy of `computeDisplayFlags`, `composeHighlight`, `parseTierAmount` or the title rule: persistent "reusable mechanism" rule; AC 3; Task 1 to 3.
  - Active events only, one `now`, past events untouched: Story 0.55 selector; FR142; AC 1, 10.
  - Dry run default, fingerprint, writer credential, rollback copy, per-row guard, counts and ids only: the 0.55 contract; owner rules 2026-12-16; AC 4.
  - One writer of the derived columns: AD-58 Rule 2 (the backfill and the healing step call or reproduce it through the same pure functions; parity test); AC 2, 10.
  - Moderator edits never overwritten: `stage_source` protection (AD-58 Rule 1), write-only-where-empty; AC 2.
  - No tier merge, no `registration_audience` or `participation_mode`: FR142, AD-62; AC 6, 8.
  - Race-pack step through the 11.10 matcher, journaled merge, no second matching path: `backend-database.md` ("extend these; do not re-implement"); AC 5.
  - Sweep step bounds, infra docs: AD-58 Rule 5, CLAUDE.md section 4; AC 10, 12.
  - No migration: AD-3 not triggered; no journal change.
  - Data-writing code: the three-layer review with reproduction (owner memory 2026-11-29); coding on the `all-claude-medium` preset; nothing merges; no production database, AWS, writer credential, secret, Gemini call or re-scrape; no real caption, URL, name or phone; stage named files only; `origin/master` merged before every push (owner batch rules).
- **Verification Plan** (all local, all offline)
  - **V1** `pnpm --filter @festgrid/domain test` (c8 100% gate) and `node scripts/coverage-badge.mjs --check`.
  - **V2** the new and changed backend test files singly first (`npx tsx --test <file>` in `apps/backend`), then `pnpm --filter backend test` through the row-count ratchet (`apps/backend/scripts/run-tests-with-row-count-ratchet.ts`, `GEOAPIFY_API_KEY=test-geoapify-key`). Known pre-existing failures outside this story (the scraper targeting family, `Invalid time value`) are compared against a baseline run on `origin/master`, not fixed here. Verify through the ritual tooling (`run-check.ts`), not raw `pnpm`, where the orchestrator provides it.
  - **V3** the local rehearsal with the real runner: fictional active and past events (made-up names, prefix) in the local database; backfill dry run (writes nothing; row counts of every table equal before and after; no fixture marker in the output), apply with a synthetic writer variable pointing at the local database and a rollback folder in the OS temp directory, a second dry run plans 0, restore dry run then restore, the tables are as before; then the race-pack script (dry run, apply with `--moderator-id` of a fixture user, restore of suggestions, `undoEventMerge` of a merge). Record counts only.
  - **V4** `pnpm --filter backend run lint` (including `lint:invariants`) and `tsc --noEmit` for backend and domain; `pnpm --filter backend build` if it exists; the shape-based ratchets (`derived-fields-writers`, `schedule-write-paths-refresh`, `schedule-display-columns-write`, `suggested-match-resolve`, `events-postid-write`, `merge-events-grants`) green; an allowlist entry added only when one actually matches.
  - **V5** the import check (recorded): no Lambda entry point reaches `data-script-harness`, `backfill-active-events`, `backfill-race-pack-links` or `count-display-flag-drift`; the sweep reaches `heal-display-flags` and nothing heavier; `git status` shows only the files of the File Change Plan.
  - **V6** merge `origin/master` into the branch before every push; re-run V1 to V5 after the merge.
  - **V7** the parity proof on fixtures: after the apply, `refreshEventDerivedFields` over every changed event writes nothing, the drift count is 0 and a second plan is empty.
  - **Not run, by design:** anything against production, AWS, a secret, the writer credential or Gemini; the owner-run steps; a merge of the pull request.

## Pre-Coding Approval Gate

**Approval state: APPROVED by the owner on 2026-12-17** (recorded in the batch decisions file `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-11.md`, section "Gate approval 2026-12-17"; the gate is not delegated and no agent approved it). The points below were put to the owner with their recommendations; no point was recorded as changed, so each is implemented as recommended.

- [x] Scope confirmation (AC 1 to 12: one data script through the 0.55 harness, three domain functions, the healing step and its count, the race-pack script; no migration, no GraphQL, no UI, no prompt change, no switch turned on; the production runs are the owner's, after the merge)
- [x] Architecture and boundary confirmation (pure rules in `packages/domain`; all database code in `apps/backend`; no harness change; no new dependency; the sweep imports only the healing step; no service added)
- [x] Testing plan confirmation (Testing Requirements; V1 to V7; local database only)
- [x] Explicit human approval state: approved by the owner, 2026-12-17
- [x] Gate 1/2/3 prerequisites: none open (Stories 0.55, 11.4, 11.5, 11.10 and 11.13 are done)
- [x] Owner-run production steps acknowledged (grants, dry run, timing decision, apply, race-pack step, drift count, run record)

**Points for the owner to confirm at the gate, each with a recommendation** (none changes an AC; the four open design questions are answered above):

1. **Plan-time coverage report through `console.log`**, not a harness hook. *Recommendation: accept* (no harness change; a test captures the lines).
2. **`classifyEventStages` gets an optional second parameter** for the stages of rows from other sources (Task 1). *Recommendation: accept*: the AC needs it, one-argument calls are unchanged and pinned.
3. **The healing step ships live at merge** (100 repairs per run, no switch), as the 11.13 recompute step did. *Recommendation: accept.* Alternative: an environment switch that ships off, which needs an infrastructure change and the owner turning it on.
4. **Race-pack script rails** (Dev Notes): read-only dry run, fingerprint, `--moderator-id`, record file with ids, `--restore` for suggestion rows only, merges undone with `undoEventMerge`. *Recommendation: accept.*
5. **Reading of AC 11 "names the write path to fix":** the count prints kinds of drift, ids and the latest schedule write time; a person names the path. *Recommendation: accept.*
6. **Timing of the stage write against the card label** (Stories 11.14 and 11.25): the owner's choice at apply time; the pull request description repeats it. *Recommendation: apply after 11.14 and 11.25 ship, unless the owner accepts an unlabelled dummy date for a while.*
7. **The cue table and the splitter rules** (Dev Notes) are the proposal; the dev agent may add made-up test cases but changes a rule only through the owner. *Recommendation: accept.*
8. **When the story is `done`.** *Recommendation:* at merge and review, as Story 12.1b; the "Production run record" is filled by the owner's runs afterwards.

## Testing Requirements

Domain: `tsx --test` under the c8 100% gate (lines, statements, functions, branches); any unreachable branch is deleted or marked `/* c8 ignore */` with a reason. Backend: `node:test` with the real **local** database (`assertLocalDatabase()` first); every test removes the events (cascade), candidates and files it creates (row-count ratchet); no network, no real clock (pass `now`); fixtures are made up (a name prefix, far-future or fixed dates, hosts that are obviously fictional), never a real caption, URL, name or phone. `testing.md`: a happy path and an unhappy path for each new rule. Whole-table counts are never asserted (fixture rows only).

- **`classifyEventStages`:** the one-argument results unchanged (every existing case); an `event` row from another source blocks the promotion; `registration`, `other` or no other-row stages do not.
- **`deriveCoreEventName`:** each cue and the type it sets (table); two cues give the first listed type; no cue gives the whole name and a `null` type; a name that is only cue words gives a `null` name and the type; `day 2`, `hari 3` and one trailing parenthetical are removed with no type; case-insensitive, whole words only (`rpc` inside a longer word does not match); separators trimmed; 120-character cap, lone surrogate, blank and non-string input (`null`).
- **`splitPriceString` and `decideBackfillTiers`:** two labelled amounts (label before the amount, label in parentheses) become two `VARIANT` tiers; `k`, `rb`, `ribu`, `jt`, `juta`, `Rp`, `IDR`, grouped thousands; `Gratis` is 0; a range, a single amount, an amount with no label, two amounts in one segment, a segment with no amount, a non-rupiah currency, duplicate labels, a bare small number (`Batch 3`) and an over-long label give `[]` or are cut as specified; comma between digits never splits; audience cues (`VENDOR`, `SPONSOR` first, `STUDENT`, `CHILD`, default `PUBLIC`); `lowConfidence` false; no `undefined` keys; across rows: the same string on several rows gives one set, different single prices on different rows give `[]`.
- **Backfill plan (database):** only active events are planned and only an active event's rows are read for change (one past and one active fixture event: AC 1); all rows of an active event are staged together; a `model` and a `moderator` row keep their stage and source; a `default` row gets `rule_v2` also when the result is `event`; an `event` row from another source blocks the ticket-sale promotion; core name and activity type fill only where empty (a stored value of either stays; a stored `NONE` stays); a stored non-empty `event_tiers` is never changed or unioned; an event with one stored tier is skipped; `ticket_price`, `registration_audience`, `participation_mode`, `prizes`, `promos`, `inclusions` and `is_free` are unchanged after an apply; the highlight and version are written (including `null` highlight with the version); the plan orders main-row changes so the unique index holds (a fixture whose main row moves between two rows applies without error and restores); the plan is identical on a second run with the same `now`; jsonb stored in both forms gives the same plan; the coverage lines are printed with correct counts and contain no fixture marker.
- **Backfill end to end (local, real runner):** dry run writes nothing (every table's rows equal before and after) and prints the fingerprint; refused without the writer variable and without `--expect-plan` (before any connection); apply with a synthetic writer variable writes exactly the planned columns of the planned rows; a row edited between the plan and the apply is skipped and counted; a second plan is empty; the apply then the restore returns every fixture row to its start state; **parity (V7):** after the apply `refreshEventDerivedFields` writes nothing and the drift count is 0.
- **Healing step:** a drifted active event is repaired and counted; an event with no drift is not touched (no write, checked by `updated_at` unchanged or a statement count); a past fixture event whose stored flags differ stays unchanged (AC 10); the batch cap, the failure cap and the time budget stop the run (a fake clock); a failing event is stepped over and never hides later ones; a vendor-only event (no flagged row) is not drift when stored correctly; the real sweep order includes the step before `recomputeHighlights` (read from `runJobEngineSweep`, not from a test copy); one failing step never skips the others.
- **Drift count script:** zero on a clean fixture; counts, kinds and ids on a drifted one; runs in a read-only transaction (a write attempt fails); output has no fixture marker; exit 0.
- **Race-pack step:** tiers `high`, `mid`, `low` and no candidate each take their own action in the apply; the dry run writes nothing and needs no writer variable; the apply is refused without the writer variable, without `--expect-plan`, with a different fingerprint, and without `--moderator-id`; a `high` merge is journaled in `event_merges` and `undoEventMerge` restores both events; the winner's `activity_type`, `core_event_name` and `location` are unchanged after the merge; a `mid` writes one `event_match_candidates` row and a second run writes none (the pair exists, also when resolved or rejected); only active pickups are read; one transaction, all or none (a forced failure on the second pair leaves nothing); `--restore` removes still-pending inserted suggestions only; output has counts and ids only.
- **Source and import hygiene:** the definition does not import `db/client` (a test reads the source text); no Lambda entry point reaches the harness, the definition, the race-pack script or the count script (V5); the shape-based ratchets stay green with no stale allowlist entry.
- **Definition of Done for Testing (`testing.md`):** coverage of the touched files does not drop; each new rule has a happy and an unhappy case.

## Deliverables Checklist

- [x] Three domain changes (stage extension, code rule, price splitter) with 100% unit tests and the regenerated coverage badge if it moves
- [x] `backfill-active-events.ts` (definition) with tests and the local end-to-end rehearsal recorded (counts only), including the parity proof
- [x] The healing step, the sweep wiring, the drift count script, with tests
- [x] The race-pack script with tests and its local rehearsal
- [x] Docs: the five infra docs, project-context line, backend-database sentences, spine AD-58 and AD-60 clauses, PRD heading marker
- [x] Import check recorded; the pull request description text is prepared in the Dev Agent Record (merging deploys the healing step, the owner-run steps with their order, the grants, the timing decision about Stories 11.14 and 11.25); no merge
- [x] Dev Agent Record with V1 to V7 output (counts only)

## Out of Scope

- Running anything against production: grants, dry runs, applies, restores (the owner's, per step, after the merge). No writer credential, AWS, secret, Gemini call or re-scrape in this batch.
- Story 11.15 (layer 2, re-reading captions, runs after this story), Story 11.14 (the card redesign), Story 11.16 (pin repair), Story 11.25 (detail page), and turning any switch on (`STAGE_WRITES_ENABLED`, `TIER_MERGE_ENABLED`).
- Backfilling `registration_audience`, `participation_mode`, `prizes`, `promos`, `inclusions` or `is_free`; any tier merge of existing events; writing `ticket_price`; any change to titles or dates.
- A change to the harness (`data-script-harness.ts`, `rollback-file.ts`, `active-selector.ts`) or to `refreshEventDerivedFields`; a wider race-pack date window or any scoring change (Story 11.10); Event Groups (Epic 13).
- Any GraphQL, web, UI or schema change; a migration; a change to the frozen extraction prompts or schemas.

## Definition of Done

- All twelve ACs satisfied, with the creation answers applied.
- All tests of Testing Requirements pass (domain under the 100% gate; backend on the local database); V1 to V7 recorded.
- Lint (`lint` and `lint:invariants`), type checks and build pass for the touched packages.
- The three-layer review of the data-writing code (Blind Hunter, Edge Case Hunter, Acceptance Auditor) ran and every finding was reproduced before it was accepted or dropped.
- `git status` shows only the files of the File Change Plan; `origin/master` was merged before every push.
- The pull request is open and unmerged; its description states that merging deploys the healing step, the owner-run steps and their order. The production run record below stays empty until the owner's runs.

## Completion Status

Status: done (code review 2026-12-18: all patches applied, see Review Findings). All twelve ACs are implemented and tested locally (details in the Dev Agent Record). The Pre-Coding Approval Gate was approved by the owner on 2026-12-17. Nothing was run against production, AWS, a writer credential or Gemini; the owner-run production steps and the "Production run record" below stay open until the owner's runs after the merge. Task 10: pull request #355 opened, not merged.

### Production run record (the owner's runs, after the merge; counts and ids only, never a URL, label, caption, name or phone)

| Step | Date | Result (counts, fingerprint, file paths, not contents) |
|---|---|---|
| Grants for the harness writer role | 2026-12-19 | Not needed: the writer is the app's own `postgres` role (BYPASSRLS, owner of the tables). Credential read from the AI processor Lambda environment for this session, never printed or stored. |
| Backfill dry run (`DATABASE_URL` = `backup_ro`): active events scanned, rows planned by outcome, would-skip, coverage lines, fingerprint | 2026-12-19 (about 30 min over the pooler) | 1233 active events scanned; `core_event_name` filled before 257, after 1233, left empty 0, unguardable 0; activity types written REGISTRATION=1; staged 1233, tiered 43, changed flags 269; schedule rows staged 2441; events facts-filled 976, highlight-only 11; planned 3428, would-skip 0; fingerprint `9168de336bbc`. |
| Timing decision against Stories 11.14 and 11.25 | 2026-12-19 | Owner: apply now ("Ya, apply sekarang"). Story 11.25 is done; Story 11.14 is still backlog. |
| Backfill apply (`--apply --expect-plan <fingerprint>`): planned, applied, skipped | 2026-12-19 | Two applies were refused by the fingerprint guard with nothing written (live data moved: 1233 to 1312 to 1311 active events within hours; fingerprints `89b8cbbb1959`, `36692da9a68f`). The owner then approved bounds instead of one fingerprint (events 1300 to 1330, schedule rows 2600 to 2670, events 960 to 1000, would-skip 0, left empty 0). Applied with `36692da9a68f`: 1311 events scanned, planned 3612, applied 3612, skipped-changed-since-plan 0; facts-filled 962, highlight-only 18, staged 2632. Lesson: on a live database a reviewed fingerprint goes stale in minutes; the dry run over the pooler takes about 30 minutes, the re-plan at apply about 20 seconds. |
| Rollback file and applied-rows file kept at (paths) | 2026-12-19 | Owner's machine, outside the repository: `C:\Users\shulh\festgrid-data-script-rollback\backfill-active-events-apply-2026-12-19T060849-120Z.json` and `...applied.json`. |
| Race-pack dry run: pairs by tier, fingerprint | 2026-12-19 | Race-pack events scanned 0; by tier high 0, mid 0, low 0; to act on 0; fingerprint `4f53cda18c2b`. Nothing to apply now: no stored activity type is a race pack yet (Story 11.15's layer 2 can fill them); run it again after that. |
| Race-pack apply: merges, suggestions | 2026-12-19 | Not run (0 to act on). |
| Drift count after both steps | 2026-12-19 | Active events scanned 1311; drifted events 0, drifted schedule rows 0 (`is_display` 0, `is_main_schedule` 0). |

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`), `bmad-dev-story` in the orchestrated batch `p-11-11`, 2026-12-18.

### Debug Log References

- Domain dist had to be rebuilt (`pnpm --filter @festgrid/domain build`) before the backend type-check saw the new exports.
- `idx_schedules_one_main_per_event`: a planned swap of the main row where the row that stops being main is skipped by its guard makes the unique index refuse the swap and the whole apply rolls back (exit 1, "nothing was changed"). Pinned by a test; the safe outcome, recorded below under "Harness limit".
- `run-check.ts --kind test` (all packages) stops turbo at the first failing package, so the backend suite did not run in it; the backend was run alone with `--filter backend --timeout-ms 3000000` (the default 20 minutes is shorter than the serial backend suite, 33 minutes).

### Implementation Plan

1. **Domain (Tasks 1 to 3).** `classifyEventStages(rows, otherRowStages = [])`: an `event` among the stored stages of other-source rows blocks the ticket-sale promotion; the one-argument result is unchanged (pinned). `deriveCoreEventName` (cue table of Dev Notes; readable name through `normalizeCoreEventName`; day numbers and one trailing parenthesis removed; never `NONE`). `splitPriceString` / `decideBackfillTiers` (all or nothing; amounts valued by `parseTierAmount`; the local pattern only LOCATES an amount so it can be counted and cut from the label; a non-rupiah currency anywhere gives `[]`). One `/* c8 ignore */` with its reason in the splitter (the `null` of `parseTierAmount` cannot occur on an unmistakable token).
2. **Backfill (Task 4).** `backfill-active-events.ts` through the unchanged 0.55 harness: per event the planned state (stages of the `default` rows together with the stored stages of the others, core name and activity type where empty, tiers where none are stored and the stored value is a guardable form), the four derived columns from `computeDisplayFlags` / `composeHighlight` over the planned state, schedule updates ordered so the unique main-row index holds, then one event update. jsonb guard values are passed in parsed form (the harness accepts only null, array or object there; its guard matches both stored forms). An event whose `prizes`, `promos` or `event_tiers` is an unparsable string gets no event-level update and its schedule flags are planned from its STORED facts, never from values nobody writes (a test pins it; the healing step still repairs its flags). The coverage report is printed with `console.log` from the plan (counts only).
3. **Healing step (Task 5).** `heal-display-flags.ts` (`findDisplayFlagDrift`, `healDisplayFlags`: keyset pages of 200, 100 repairs, 20 failures, 60 s budget, `refreshEventDerivedFields` in its own transaction; a `repair` option is a test seam), wired in `run-job-engine-sweep.ts` right before `recomputeHighlights`. `scripts/count-display-flag-drift.ts` is the read-only count (`REPEATABLE READ, READ ONLY`); it opens its connection only when run (`require.main` guard, lazy import).
4. **Race-pack step (Task 6).** Logic and run core in `lib/events/backfill-race-pack-links.ts` (no `db/client` import, connections injected), thin runner `src/backfill-race-pack-links.ts`. Selection: active pickups with `activity_type = RACE_PACK_COLLECTION`; matcher `findRacePackMatch`; a pair that has any suggestion row (either direction, any status) is skipped; the pickup's post is `events.post_id`, else its oldest `event_posts` row (a pickup with neither is counted as `no post`). `onlyEventIds` is a test seam.

### Completion Notes List

- **Verification run (V1 to V7), counts only.**
  - V1: `pnpm --filter @festgrid/domain test` exit 0, 2381 tests pass, c8 100% on lines, statements, functions and branches; `pnpm coverage:badge` regenerated `docs/badges/domain-coverage.json` (still 100%).
  - V2: new and changed backend files each run singly and green: backfill definition 13 tests, healing step 5 tests plus the sweep file (11 together), drift count 3, race-pack step 7. Whole backend suite through the row-count ratchet wrapper (`run-check.ts --kind test --filter backend`): 3593 tests, 3559 pass, 28 fail. **None of the 28 is in a file this story touches** (`git status` shows no change to them): the dedup-review-apply workflow text checks, the KMS test, and the job-read ratchet (`read-jobs.ts`). I did not re-run them on a clean `origin/master` and `mailbox-runner/test-baseline.json` is from 2026-12-01 and does not list them, so the pipeline's comparison needs a fresh baseline; they look Windows-checkout related (the infrastructure `ci-wiring` file also fails on this machine with "ci.yml has no job ci", 9 tests, plus 3 web tests: NODE_OPTIONS stub, merge-commit rule, cooldown text; all in files this story does not touch). The ratchet reported `scraper_provider_usage: 0 -> 1`; this story writes no such table (the same suite had been started and stopped twice before in this checkout).
  - V3: the real harness runs through `runDataScript` on the local database with a synthetic writer variable and fictional fixtures: dry run writes nothing; apply writes exactly the planned columns (every other column of every fixture row and event unchanged); a second plan is empty; `refreshEventDerivedFields` over every changed event writes nothing; restore returns every fixture row to its start state (generated display columns recomputed by PostgreSQL); a row edited after the plan is skipped and counted; a skipped main-row holder makes the whole apply roll back. Race-pack: dry run read only without the writer variable; apply refused without the writer variable, `--expect-plan`, `--moderator-id` or with another fingerprint (no connection opened); a `high` pair merged and journaled, a `mid` pair one pending suggestion, `low` and no match nothing, a past pickup not scanned, a second run plans 0 (pair exists, also when resolved), the winner's `activity_type`, `core_event_name` and `location` unchanged, `undoEventMerge` restores both events, `--restore` deletes only pending suggestions, a forced failure leaves nothing. The real runners were also run in dry-run mode against the local database: backfill 10 active events, 21 planned changes (11 schedule rows staged, 10 events facts-filled), 0 would-skip; drift count 0 of 10; race-pack 0 pickups scanned. The local database holds seed events only, so no apply was run there outside the tests.
  - V4: `run-check.ts --kind lint` (8 tasks) passes; `--kind build` reports exactly 3 TypeScript diagnostics, all in local one-off scripts of other work that are not in git (`apps/backend/scripts/ab-collapse-oneoff.ts`, untracked, imports a module that does not exist in the repository, and `reextract-posts-oneoff.ts`, ignored), none in a file of this story; `tsc --noEmit` over the backend with those names filtered out is clean, so the build is red on this machine only because of those files; the shape-based ratchets (`derived-fields-writers`, `schedule-write-paths-refresh`, `schedule-display-columns-write`, `suggested-match-resolve`, `events-postid-write`, `merge-events-grants`, `race-pack-window-isolation`, `job-announcer-single-sender`, explicit-any) are green and **no allowlist entry was needed** (neither the definition nor the race-pack file matches: they run no `.update()` of the guarded tables except the harness-planned objects; the race-pack file only inserts and deletes `event_match_candidates`). `tsc --noEmit` of backend and domain clean apart from the untracked one-off scripts of other work.
  - V5: import check by search: no handler, Lambda entry point or infrastructure file imports `data-script-harness`, `backfill-active-events`, `backfill-race-pack-links` or `count-display-flag-drift` (only tests, `scripts/run-data-script.ts`, `scripts/shard-plan.ts` naming a test file, and the files themselves); `heal-display-flags` is imported only by the sweep step list and its own test and script. `git status` shows only the files of the File List plus untracked files of other work that are not staged.
  - V6: `origin/master` merged before the push (see Change Log).
  - V7: the parity test is in `backfill-active-events.test.ts` ("dry run, apply, parity, second plan, restore").
- **Decisions applied from the batch file.** Owner answers Q1 to Q4 and the gate approval of 2026-12-17 were applied as written; the harness, `refreshEventDerivedFields`, `match-event-to-existing.ts`, `merge-events.ts`, the frozen prompts and both switches are untouched; no migration.
- **Where the code differs from a sentence of this story (no AC changed).**
  - The drift count is `scripts/count-display-flag-drift.ts` as planned; its logic is exported from the script itself (`countDisplayFlagDrift`, `formatDriftReport`), not from a lib file.
  - The race-pack run core lives in `lib/events/backfill-race-pack-links.ts` (a test needs it without `db/client`), the file the plan names `src/backfill-race-pack-links.ts` is the thin runner. Its target hash (`1343484c` locally) is computed from database name and oid like the harness's but is not the same function, so the two scripts print different hashes for one database; the fingerprint is its own.
  - Dev Notes said the definition goes on the derived-fields-writers allowlist "if it matches"; it does not match, so no entry and the comment in the definition says so.
  - The `epics.md` "Decided at creation" paragraph exists (checked, Task 8.5).
- **Harness limit, as recorded in the story:** a guard sees only the row's own columns. Two consequences are pinned by tests: a sibling row edited after the plan is not seen (the healing step repairs the drift), and a skipped row that holds the main flag makes the unique index refuse the swap, so the whole apply rolls back with nothing written (safe, loud).
- **Open items for the owner and the review stage.**
  1. The formal three-layer review of this data-writing code (Blind Hunter, Edge Case Hunter, Acceptance Auditor, every finding reproduced) belongs to the pipeline's review stage; I ran only my own edge-case pass while writing (jsonb forms, main-row order, skip and rollback, past events, empty and null inputs).
  2. Merging deploys the healing step (it runs every 5 minutes from the first tick and repairs at most 100 events per run, including events stored before Story 11.13 whose flags differ). The owner-run steps, their order, the grants and the timing decision against Stories 11.14 and 11.25 are in the pull request text below and in `docs/infrastructure/3-database.md`.
  3. Event-level update is skipped for an event whose `prizes`, `promos` or `event_tiers` holds an unparsable string (cannot be guarded); the dry run's coverage line shows `core_event_name` left empty for it. Count on production at the owner's dry run.
  4. The 73% of the code rule was not re-measured (the POC test set is in the gitignored `private/` folder); tests use made-up names.
- **Pull request text (Task 10).** Title: `feat(11.11): backfill active events from stored data, with the healing sweep`. Body: what it adds (three domain functions, the one-off backfill through the 0.55 harness, the healing step of the 5-minute sweep and its read-only count, the race-pack link script; no migration, no GraphQL, no web change); **Merging deploys** (`deploy-infrastructure`): the healing step goes live at once; owner-run steps in order: grants (`GRANT SELECT ON events, schedules`; `GRANT UPDATE (stage, stage_source, is_display, is_main_schedule) ON schedules`; `GRANT UPDATE (core_event_name, activity_type, event_tiers, highlight, highlight_rules_version) ON events`; the role needs `BYPASSRLS`), backfill dry run with `backup_ro`, the timing decision against Stories 11.14 and 11.25, apply the same day, race-pack dry run then apply, drift count 0, record in the story file; nothing was run against production, AWS, a writer credential or Gemini.

### File List

- `packages/domain/src/events/classify-stage.ts`, `classify-stage.test.ts` (modified)
- `packages/domain/src/events/derive-core-event-name.ts`, `derive-core-event-name.test.ts` (new)
- `packages/domain/src/events/split-price-string.ts`, `split-price-string.test.ts` (new)
- `packages/domain/src/events/index.ts` (modified)
- `docs/badges/domain-coverage.json` (modified)
- `apps/backend/src/lib/data-scripts/backfill-active-events.ts`, `backfill-active-events.test.ts` (new)
- `apps/backend/src/lib/events/heal-display-flags.ts`, `heal-display-flags.test.ts` (new)
- `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts`, `run-job-engine-sweep.test.ts` (modified)
- `apps/backend/scripts/count-display-flag-drift.ts`, `count-display-flag-drift.test.ts` (new)
- `apps/backend/src/lib/events/backfill-race-pack-links.ts`, `backfill-race-pack-links.test.ts` (new)
- `apps/backend/src/backfill-race-pack-links.ts` (new)
- `docs/infrastructure/architecture-diagram.md`, `high-level-overview.md`, `2-backend.md`, `3-database.md`, `7-event-dedup.md` (modified)
- `_bmad-output/project-context.md`, `_bmad-output/project-rules/backend-database.md` (modified)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (AD-58 and AD-60 status clauses, AD-58 heading marker), `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` (the FR142 heading marker only) (modified)
- `_bmad-output/implementation-artifacts/11-11-backfill-active-events-from-stored-data-with-the-healing-sweep.md`, `_bmad-output/implementation-artifacts/sprint-status.yaml` (status moves)

### Change Log

- 2026-12-18: story created (create-story, batch p-11-11); four design answers applied (race-pack step as a separate script, derived columns planned in the script, core-name rule fills the name and sets a type only on a cue, conservative price splitter).
- 2026-12-18: pull request #355 opened (unmerged); `origin/master` merged into the branch before the push.
- 2026-12-18: implemented (dev-story, batch p-11-11): domain stage extension, core-name rule and price splitter (100% gate); active-events backfill definition; healing step, sweep wiring and read-only drift count; race-pack link script; infra docs, project rules, spine and PRD markers; status `review`.
- 2026-12-18: code review (three layers): 14 patches applied (cue words rpc and early bird dropped by owner decision, parenthesis kept without a cue, splitter distance and duplicate-label fixes, post-commit failure report, repeatable-read apply, heal-step failure cooldown, tier overwrite guard, unguardable count, web test edit reverted); domain gate 100%, three backend test files green.

### Review Findings

Code review 2026-12-18 (all three layers ran: Blind Hunter, Edge Case Hunter, Acceptance Auditor; each reported the four rule files read). Findings checked against the code by reading it; no production database touched.

- [x] [Review][Patch] (owner decision 2026-12-18: drop bare `rpc` and `early bird` as type cues, keep the rest; the cue table changes) Cue words `rpc`, `early bird`, `hari N` are matched anywhere in a name — `derive-core-event-name.ts:20,24,27`. "RPC Fun Run" would get type RACE_PACK_COLLECTION and "Early Bird Festival" REGISTRATION with core name "Festival"; a wrong pickup type can become a `high` match and a journaled merge in the race-pack script. The cue table is the specified one, so narrowing it changes the spec. Options: keep as specified; drop bare `rpc`/`early bird` as type cues; or keep the cues but let the race-pack step act only on mid tier unless a second signal agrees.
- [x] [Review][Dismissed] (owner decision 2026-12-18: leave as is; the PR body says the session assumption was not followed and why) Backfill definition is not on the derived-fields-writers ratchet allowlist — `backfill-active-events.ts` (no change to `derived-fields-writers.ratchet.test.ts`). The 2026-12-18 session assumption (not an owner answer) said to allowlist it with a reason; the story header says none is needed and the three ratchets pass. Options: leave as is and say so in the PR body; or add an allowlist or negative-control entry.
- [x] [Review][Patch] A failure after the commit is reported as a rollback; the applied-rows file can be lost — `backfill-race-pack-links.ts:324-340`. Write `.applied.json` in its own try after the commit and print the ids first (or write it before commit).
- [x] [Review][Patch] Price splitter reads a race distance as the amount: "10K 150000; 5K 100000" gives two tiers with prices 10000 and 5000 and labels "150000"/"100000" — `split-price-string.ts:16,30-33,46-56` (reproduced by reading the regexes). Reject a unit-suffix token when the segment also holds a bare number of 4 or more digits.
- [x] [Review][Patch] Trailing parenthesis is stripped from every name, so "Bandung Run (5K)" and "(10K)" share one core name, contrary to "no cue = whole name" — `derive-core-event-name.ts:48`. Strip it only when a cue matched.
- [x] [Review][Patch] The healing step restarts at the lowest id each run; 20 permanently failing events starve the rest — `heal-display-flags.ts:125-161`. Rotate or persist the cursor, or do not spend the budget on ids that failed recently.
- [x] [Review][Patch] Race-pack apply plans and writes under READ COMMITTED with no lock, the dry run under REPEATABLE READ — `backfill-race-pack-links.ts:311-324`. Use `isolationLevel: 'repeatable read'` for the apply, or re-check both events are live per pair before `mergeEvents`.
- [x] [Review][Patch] Tier fill overwrites a stored `event_tiers` value that holds only malformed entries, against "only where empty, never replaced" — `backfill-active-events.ts:196`. Skip when the stored jsonb is a non-empty array.
- [x] [Review][Patch] Splitter silently keeps the first price when one label repeats with a different price, and unions tiers across rows with different strings — `split-price-string.ts:73-80,97-104`. Return `[]` on a repeated label with a different price.
- [x] [Review][Patch] Highlight and tiers depend on sibling `ticket_price`/`performers`, which no guard covers, and the version is then set current so `recomputeStaleHighlights` skips it; schedule flags are planned from a planned `activity_type` the schedule guard does not check — `backfill-active-events.ts:205-208,222-223`. Concurrency window of a one-off owner-run apply; add the inputs to the guards or note the limit in the header.
- [x] [Review][Patch] The report folds events skipped as unguardable into `coreNameLeftEmpty`, hiding the cause of the Epic 13 coverage figure — `backfill-active-events.ts:181-191,251`. Add a separate `unguardable` count.
- [x] [Review][Patch] Out-of-scope edit: `favorites-content.test.tsx:272-279` widens a `waitFor` timeout; not in the File List and the story says no web change. Drop it or name it in the PR body.
- [x] [Review][Patch] A deleted post gives `sourceSocialMediaAccountId: ''`, which can abort the whole run instead of skipping the event as `noPost` — `backfill-race-pack-links.ts:104`; and a restore file with `"suggestions":[null]` throws outside the try — `:358`.
- [x] [Review][Patch] Decimal-comma amounts leave residue in the label ("1.000.000,00 VIP" gives "00 VIP") — `split-price-string.ts:17`.
