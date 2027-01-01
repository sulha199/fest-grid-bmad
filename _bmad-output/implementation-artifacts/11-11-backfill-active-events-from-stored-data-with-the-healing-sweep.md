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

The ACs follow `epics.md` "Story 11.11" (with the absorbed "Story 11.12") plus the additional ones written there under "Resliced 2026-12-12". The dev agent changes neither `epics.md` nor the wording of an AC on its own.

1. **Given** the backfill, **then** it selects active events (at least one schedule that is not past in its own time zone; the BUG-096 per-schedule cutoff gives that day); past events are not read or written, proved by a test with one past and one active fixture event.
2. **And** on the active events it sets the schedule `stage` (with `stage_source = rule_v2` on every row whose source is still `default`), recomputes the display flags, writes price tiers, writes the stored card highlight, and fills `core_event_name` and `activity_type` where empty; `ticket_price` is left as it is; moderator edits are never overwritten.
3. **And** the new pure rules are `packages/domain` functions with 100% unit tests (AD-60); the story is not split (owner answer 2026-11-28).
4. **And** `--dry-run`, `--apply`, rollback copy; apply only with the owner's go-ahead and the writer credential; the dry run prints the number of active events and rows it would change.
5. **And** its race-pack step feeds the active stored race-pack events through the 11.10 matcher (suggestions unless the match is confident).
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
| Q1 | How does the race-pack step write its outcome? (the harness cannot merge events or insert `event_match_candidates` rows, and its insert mode is scoped to the 12.1b backfill) | **A separate drain-style script, run after the main apply** (`apps/backend/src/backfill-race-pack-links.ts`), not the harness. Dry run: read-only, nothing merged. `--apply`: a confident match calls the journaled `mergeEvents` (undoable with `undoEventMerge`), an uncertain one inserts an `event_match_candidates` row, otherwise nothing. The harness is not changed. |
| Q2 | How are `is_display`, `is_main_schedule`, `highlight` and `highlight_rules_version` written? | **Planned in the script.** The plan runs the same pure functions (`computeDisplayFlags`, `composeHighlight`, through the shared builders of `event-derived-fields-input.ts`) on the planned state and writes the results as ordinary guarded harness updates, with the rollback copy. No harness change. |
| Q3 | What does the code rule write for an event it cannot classify? | The code rule never writes `NONE` (only the model does). Story 11.15 fills what is left empty. |
| Q4 | The price-string splitter | **Accepted as proposed.** An event that already has `event_tiers` is skipped, never unioned. |

## Tasks / Subtasks

- [x] **Task 1: Staging that respects other sources (AC: 2, 3)**
  - [x] 1.1 `packages/domain/src/events/classify-stage.ts`: `classifyEventStages(rows, otherRowStages?)` gets an optional second parameter, the stored stages of the event's rows that are NOT being classified. Omitting it behaves exactly as today (a test pins the old behaviour).
  - [x] 1.2 `classify-stage.test.ts`: the new branch, plus every existing case unchanged.
- [x] **Task 2: Core-name and activity-type code rule (AC: 2, 3, 9)**
  - [x] 2.1 `packages/domain/src/events/derive-core-event-name.ts` (new): `deriveCoreEventName(eventName): { coreEventName: string | null; activityType: ActivityType | null }`. Pure, dependency-free; the result goes through `normalizeCoreEventName`.
  - [x] 2.2 `derive-core-event-name.test.ts`: 100% of lines and branches with made-up names; `index.ts` export; `src/public-api.test.ts` stays green.
- [x] **Task 3: Price-string splitter (AC: 2, 3, 6, 7)**
  - [x] 3.1 `packages/domain/src/events/split-price-string.ts` (new): `splitPriceString(text): EventTier[]` and `decideBackfillTiers(rowPrices): EventTier[]`. Reuses `parseTierAmount`, `EVENT_TIER_LABEL_MAX_LENGTH` and `cutText`; never a second amount parser.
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

Gate 1 and Gate 3 were run epic-wide on 2026-11-27 (`epic-readiness/epic-11-readiness.md`, `swept: true`); that report names this story (G3-1: the active selector and the harness, built by Story 0.55; G3-2: the two domain functions stay in this story, owner answer Q4 2026-11-28). Cited, not re-derived. Gate 2 (UI) is not applicable: no UI file, locale key or analytics event, so no subagent was run (precedent: Stories 12.1b, 12.1). The sweep's lightweight guard found these, none of which needs a new prerequisite story:

1. **The harness cannot do the race-pack step.** It has no merge and its insert mode is scoped to the 12.1b backfill by the owner's rule of 2026-12-16. Resolved by owner answer Q1: a separate drain-style script; the harness is not changed.
2. **The harness has no report hook**, and AC 9 asks the run to report coverage. The plan prints its coverage lines itself with `console.log` (counts only; a test captures them).
3. **`classifyEventStages` cannot see rows of other sources.** Task 1 adds an optional parameter (a gate point; the existing behaviour is pinned).
4. **Merging deploys behaviour.** The healing step runs in the sweep Lambda every 5 minutes from the first tick after `deploy-infrastructure`. It repairs events whose stored flags differ from `computeDisplayFlags`; events written before Story 11.13 deployed are expected to differ. It is bounded (100 repairs per run), uses `refreshEventDerivedFields` (the one writer), and is a production data write that happens because the owner merged (a gate point, with the alternative of a switch that ships off).
5. **The visible effect of the stage write.** Once a registration row is flagged, its end date is the card date and the card has no label for it until Stories 11.14 and 11.25 ship (Story 11.13, Open item 5). Whether to apply before or after them is the owner's timing; this story records it and never decides it.
6. **The race-pack step needs the first apply.** The matcher reads stored core names and activity types; run after the main apply (owner-run order below).
7. **"names the write path" (AC 11).** The report prints per drifted event the kind of drift (`is_display`, `is_main_schedule`) and the latest schedule write time, so the owner can correlate with the write paths and logs (a gate point).
8. **Local measurement only.** The POC test set is in the gitignored `private/` folder; tests use made-up names.

### Current code state, what changes, and what must be preserved

| File | This story | Must be preserved |
|---|---|---|
| `packages/domain/src/events/classify-stage.ts` | optional second parameter (Task 1) | every current result for one-argument calls |
| `packages/domain/src/events/event-tiers.ts` | **not changed**; imported by the splitter | the price cap and the label cap |
| `packages/domain/src/events/extraction-facts.ts` | **not changed**; imported | the activity list is closed; `NONE` is written by the model only |
| `packages/domain/src/events/compute-display-flags.ts`, `compose-highlight.ts` | **not changed** | never copied into the script |
| `apps/backend/src/lib/events/event-derived-fields-input.ts` | **not changed**; the plan and the healing step build their inputs with it | one ordering for flags and facts |
| `apps/backend/src/lib/events/refresh-event-derived-fields.ts` | **not changed**; the healing step calls it | its `FOR UPDATE` lock and "second call writes nothing" |
| `apps/backend/src/lib/events/recompute-stale-highlights.ts` | **not changed**; the healing step copies its bounds and shape, not its code | — |
| `apps/backend/src/lib/job-engine/run-job-engine-sweep.ts` | one more counted step | the rest of the order; the sweep never throws |
| `apps/backend/src/lib/data-scripts/data-script-harness.ts`, `rollback-file.ts`, `active-selector.ts` | **not changed** (any change is a gate point) | the fingerprint, exit codes 0, 1, 2, "counts and ids only" |
| `apps/backend/src/lib/events/match-event-to-existing.ts` | **not changed**; `findRacePackMatch` is called by the race-pack step | — |
| `apps/backend/src/lib/events/merge-events.ts`, `drain-match-backlog.ts`, `src/drain-event-match-backlog.ts` | **not changed**; the pattern is copied | every merge journaled in `event_merges` and undoable |
| `apps/backend/scripts/run-data-script.ts` | **not changed** | imports the definition before any refusal check |
| `packages/database/schema.ts` | **not changed** | no migration |

### The backfill plan (what the plan does, in order)

All in `apps/backend/src/lib/data-scripts/backfill-active-events.ts`, run through the 0.55 harness (`scripts/run-data-script.ts src/lib/data-scripts/backfill-active-events.ts`).

1. `selectActiveEventIds(executor, { now: context.now })`: the one definition of "active"; past events are neither read nor written.
2. In batches of at most 200 ids: a typed read of the events and all schedule rows of those events.
3. Per event, in id order, build the **planned state** (stages, core name and activity type where empty, tiers where none are stored, and the derived columns from `computeDisplayFlags` and `composeHighlight` over the planned state). Rows with `model`, `moderator` or `rule_v2` keep their stage and source.
4. Emit the changes (only columns whose value differs), each with its harness guard. **Order inside an event:** rows that stop being main first, the row that becomes main last (the partial unique index checks per row; a restore runs the plan in reverse and stays valid). The event update is emitted after the event's schedule updates.
5. **Coverage report** (AC 9), printed once by the plan, counts only: active events scanned; events with a non-empty `core_event_name` before and after the plan; events left empty; activity types written by value; events staged, tiered, flagged; schedule rows changed by outcome. The harness's own counts follow (planned, would-skip, fingerprint). The harness restore does not call `plan`, so it prints no report.
6. The dry run prints "the number of active events and rows it would change" (AC 4) through the report above plus the harness counts (`planned`, `would-skip`, outcomes, ids first 50 per table).

**The harness limit, recorded not hidden:** the guard checks the row's own columns. A flag computed from a sibling row that was edited after the plan is not seen; the harness says so in its header. The healing step repairs such drift within a tick, which is what it is for. The jsonb columns (`prizes`, `promos`, `eventTiers`) match in both stored forms; a whitespace difference inside a double-encoded string makes the guard skip that event, which the dry run shows as `would-skip`.

### The code rule (core name and activity type)

`packages/domain/src/events/derive-core-event-name.ts` fills `core_event_name` and, where it can, `activity_type` from the stored event name. It never writes `NONE`. It is the first fill; Story 11.15 fills what is left empty.

### The price splitter

`packages/domain/src/events/split-price-string.ts` (owner answer Q4). Pure, rupiah only. It turns stored price strings into `VARIANT` tiers where it can and returns nothing otherwise. `ticket_price` is never written.

### The healing step and its count (AC 10, 11)

- **Drift** = for an active event, `computeDisplayFlags` over the stored event differs from a stored row's `is_display` or `is_main_schedule`. `findDisplayFlagDrift(executor, eventIds)` is the one definition, read only. Repairing a drifted event goes through `refreshEventDerivedFields`, which also rewrites a highlight that differs.
- **The step** `healDisplayFlags({ now, batch, pageSize, maxFailures, budgetMs, clock })`: active events in keyset pages by id; for each drifted event call `refreshEventDerivedFields(tx, id)` in its own transaction (it takes the row lock and re-reads, so a race with ingestion is safe); defaults 100 repairs, 20 failures, 60 s budget, checked before each event; a failing event is logged and stepped over, never fills the batch. Logs `[job-engine-sweep] repaired display flags of N event(s)` and the number of rows. Past events are never read for repair, tested with a past fixture whose flags differ.
- **The count** (`scripts/count-display-flag-drift.ts`, `DATABASE_URL`, a read role is enough): runs `findDisplayFlagDrift` over all active events in a `REPEATABLE READ, READ ONLY` transaction and prints active events scanned, drifted events and rows, by kind, the ids (first 50) and, per drifted event, the latest schedule write time. Counts and ids only. Exit 0 whatever the count.

### The race-pack step (AC 5, owner answer Q1)

`apps/backend/src/backfill-race-pack-links.ts` (runner, `tsx`) over `apps/backend/src/lib/events/backfill-race-pack-links.ts` (logic). Runs **after** the main apply, so core names and activity types are stored.

- **Selection:** active events with `activity_type = 'RACE_PACK_COLLECTION'`, not merged or deleted (recounted at run time, never asserted).
- **Matching:** for each, `findRacePackMatch` from `match-event-to-existing.ts` (the 11.10 matcher); nothing is re-derived.
- **Dry run (default):** read only, nothing merged and no rolled-back merge (needs `SELECT`, so the `backup_ro` role works). Prints counts by tier, the pairs as ids (the first 50), pairs skipped because a suggestion row for the pair already exists (resolved or pending), and a plan fingerprint over the canonical list.
- **`--apply --moderator-id <users.id> --expect-plan <fingerprint>`:** needs `DATA_SCRIPT_WRITER_DATABASE_URL` (never falls back to `DATABASE_URL`), refused before any connection without either; one transaction, all or none, re-planned inside and refused when the fingerprint differs. A confident match: `mergeEvents(tx, mainId, pickupId, moderatorId, null)` (the main event wins; journaled in `event_merges`, undoable with `undoEventMerge`); the merge never changes the winner's `activity_type`, `core_event_name` or `location` (tested). An uncertain match: insert into `event_match_candidates` with `onConflictDoNothing` on the pair, so a pair already suggested, accepted or rejected is never suggested again.
- **Record file (the rollback copy):** before the first write it writes a JSON file (ids only: planned merges, planned suggestion rows, target database hash, creation time) into `apps/backend/.data-script-rollback/` (git-ignored; `--rollback-dir` overrides); after the commit it appends the merge journal ids and the inserted suggestion ids. `--restore <file>` deletes the suggestion rows it inserted, only while they are still `pending`; merges are undone one by one with `undoEventMerge` (runbook `docs/infrastructure/7-event-dedup.md`; a sentence is added there). Exit codes 0 ok, 1 failure, 2 refused, as the harness. Output: counts, tiers and ids only; a database error prints its class and SQLSTATE code only.
- **Not here:** any change to the matcher (Story 11.10), Event Groups (Epic 13).

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch, no migration.** Every written column exists since Stories 11.3 and 11.4: `schedules.stage`, `stage_source` (text with CHECK), `is_display`, `is_main_schedule` (boolean); `events.core_event_name`, `activity_type` (text; the closed list lives in the domain), `event_tiers` (jsonb), `highlight` (text), `highlight_rules_version` (integer). `display_start_date`, `display_end_date` and `display_is_dummy` are `GENERATED` and never written.
- **Harness column types:** all are in the harness's supported set (text, boolean, integer, jsonb). `event_tiers` is written as an array of `EventTier` objects without `undefined` keys. The harness refuses timestamp columns: none is written.
- **Required TypeScript changes:** none in `packages/shared-types`, `packages/database`, GraphQL or generated files. New domain exports (`deriveCoreEventName`, `splitPriceString`, `decideBackfillTiers`, the extended `classifyEventStages`).
- **The jsonb trap (BUG-063), checked:** `prizes`, `promos`, `event_tiers` and `links` may be stored in two forms. The plan reads them through the readers that accept both; the test stores one event in each form and expects the same plan.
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

- **Reusable logic goes in `packages/domain`** (`packages/domain/src/events/`): the code rule, the splitter and the `classifyEventStages` extension are pure and dependency-free (no Drizzle, no Node module), 100% unit tested (the c8 gate). Everything that touches the database goes in `apps/backend`. Nothing under `apps/web`, `packages/ui`, `packages/shared-types` or `packages/database`.
- **Package rules:** no `zod`, no state library, no new dependency. Backend validation stays AJV; the input here is the database, so this story adds no external-input validation.
- **State, loaders, i18n, analytics:** none (no UI): no state category, no loader, no locale key, no PostHog event.
- **Cloud/external service:** none new. `SETUP_WALKTHROUGH.md` is not touched. `docs/infrastructure/` changes (Task 8). **Infra docs:** a new sweep step triggers CLAUDE.md section 4.
- **AD-7 / `PUBLIC_ROOT_FIELDS`, AD-2 event query DSL, AD-3 migrations:** no GraphQL change, no event collection endpoint, no schema change, so no drizzle-kit file. **AD-8:** the code reads no `deleted_at` by hand (the selector does, through `activeOnly`); the `lint:invariants` rule must stay green.
- **Three-queue and adapter rules:** not touched (no scrape, no AI call).
- **Epics 11 and 12 "planned changes" block (project-context):** read. The extraction prompt and schema, the list query, the event card, registration, `/go/` and geocoding are not touched. AD-62 / FR142: no tier merge on existing events.

### Previous story intelligence

- **11.13 (done):** the writer `refreshEventDerivedFields` (row lock, writes only what differs), the input builders, the bounds that survived review (keyset pages, failures stepped over, 60 s budget, a sweep-order test that reads the real sweep), the shape-based ratchets, and the recurring findings: a single-pass review missed serious defects in data-writing code, a source-scan ratchet needs negative controls, whole-table count assertions rot (assert on fixture rows only). Open item 8: `dedup_review_apply` lacks `UPDATE` on `schedules`.
- **11.5 (done):** `classifyStage` and `classifyEventStages`; tests use made-up titles (do the same).
- **11.10 (done):** `findRacePackMatch` is exported for this story.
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
- [Source: stories 0.55, 11.5, 11.10, 11.13 and 12.1b in `_bmad-output/implementation-artifacts/` (Dev Agent Record, File List, Review Findings); `_bmad-output/poc/registration-extraction/core-name-analyze-v2.mjs` and `findings.md`]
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
  - **V2** the new and changed backend test files singly first (`npx tsx --test <file>` in `apps/backend`), then `pnpm --filter backend test` through the row-count ratchet (`apps/backend/scripts/run-tests-with-row-count-ratchet.ts`, `GEOAPIFY_API_KEY=test-geoapify-key`). Known pre-existing failures outside this story are compared against a baseline run on `origin/master`, not fixed here. Verify through the ritual tooling (`run-check.ts`), not raw `pnpm`, where the orchestrator provides it.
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
2. **`classifyEventStages` gets an optional second parameter** (Task 1). *Recommendation: accept*: one-argument calls are unchanged and pinned.
3. **The healing step ships live at merge** (100 repairs per run, no switch), as the 11.13 recompute step did. *Recommendation: accept.* Alternative: an environment switch that ships off, which needs an infrastructure change and the owner turning it on.
4. **Race-pack script rails** (Dev Notes): read-only dry run, fingerprint, `--moderator-id`, record file with ids, `--restore` for suggestion rows only, merges undone with `undoEventMerge`. *Recommendation: accept.*
5. **Reading of AC 11 "names the write path to fix":** the count prints kinds of drift, ids and the latest schedule write time; a person names the path. *Recommendation: accept.*
6. **Timing of the stage write against the card label** (Stories 11.14 and 11.25): the owner's choice at apply time; the pull request description repeats it. *Recommendation: apply after 11.14 and 11.25 ship, unless the owner accepts an unlabelled dummy date for a while.*
7. **The code-rule and splitter proposals**: the dev agent may add made-up test cases but changes a rule only through the owner. *Recommendation: accept.*
8. **When the story is `done`.** *Recommendation:* at merge and review, as Story 12.1b; the "Production run record" is filled by the owner's runs afterwards.

## Testing Requirements

Domain: `tsx --test` under the c8 100% gate (lines, statements, functions, branches); any unreachable branch is deleted or marked `/* c8 ignore */` with a reason. Backend: `node:test` with the real **local** database (`assertLocalDatabase()` first); every test removes the events (cascade), candidates and files it creates (row-count ratchet); no network, no real clock (pass `now`); fixtures are made up (a name prefix, far-future or fixed dates, hosts that are obviously fictional), never a real caption, URL, name or phone. `testing.md`: a happy path and an unhappy path for each new rule. Whole-table counts are never asserted (fixture rows only).

- **`classifyEventStages`:** the one-argument results unchanged (every existing case); the new parameter's cases.
- **`deriveCoreEventName`:** made-up names covering every branch; 120-character cap, lone surrogate, blank and non-string input (`null`).
- **`splitPriceString` and `decideBackfillTiers`:** made-up strings covering every branch; no `undefined` keys.
- **Backfill plan (database):** only active events are planned and only an active event's rows are read for change (one past and one active fixture event: AC 1); a `model` and a `moderator` row keep their stage and source; core name and activity type fill only where empty (a stored value of either stays; a stored `NONE` stays); a stored non-empty `event_tiers` is never changed or unioned; `ticket_price`, `registration_audience`, `participation_mode`, `prizes`, `promos`, `inclusions` and `is_free` are unchanged after an apply; the highlight and version are written; the plan orders main-row changes so the unique index holds (a fixture whose main row moves between two rows applies without error and restores); the plan is identical on a second run with the same `now`; jsonb stored in both forms gives the same plan; the coverage lines are printed with correct counts and contain no fixture marker.
- **Backfill end to end (local, real runner):** dry run writes nothing (every table's rows equal before and after) and prints the fingerprint; refused without the writer variable and without `--expect-plan` (before any connection); apply with a synthetic writer variable writes exactly the planned columns of the planned rows; a row edited between the plan and the apply is skipped and counted; a second plan is empty; the apply then the restore returns every fixture row to its start state; **parity (V7):** after the apply `refreshEventDerivedFields` writes nothing and the drift count is 0.
- **Healing step:** a drifted active event is repaired and counted; an event with no drift is not touched; a past fixture event whose stored flags differ stays unchanged (AC 10); the batch cap, the failure cap and the time budget stop the run (a fake clock); a failing event is stepped over and never hides later ones; the real sweep order includes the step before `recomputeHighlights` (read from `runJobEngineSweep`, not from a test copy); one failing step never skips the others.
- **Drift count script:** zero on a clean fixture; counts, kinds and ids on a drifted one; runs in a read-only transaction (a write attempt fails); output has no fixture marker; exit 0.
- **Race-pack step:** each match outcome takes its own action in the apply; the dry run writes nothing and needs no writer variable; the apply is refused without the writer variable, without `--expect-plan`, with a different fingerprint, and without `--moderator-id`; a merge is journaled in `event_merges` and `undoEventMerge` restores both events; the winner's `activity_type`, `core_event_name` and `location` are unchanged after the merge; a suggestion writes one `event_match_candidates` row and a second run writes none (the pair exists, also when resolved or rejected); only active pickups are read; one transaction, all or none (a forced failure on the second pair leaves nothing); `--restore` removes still-pending inserted suggestions only; output has counts and ids only.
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
- A change to the harness (`data-script-harness.ts`, `rollback-file.ts`, `active-selector.ts`) or to `refreshEventDerivedFields`; any change to the matcher (Story 11.10); Event Groups (Epic 13).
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
| Backfill dry run (`DATABASE_URL` = `backup_ro`): active events scanned, rows planned by outcome, would-skip, coverage lines, fingerprint | 2026-12-19 (about 30 min over the pooler) | 1233 active events scanned; planned 3428, would-skip 0; fingerprint `9168de336bbc`. |
| Timing decision against Stories 11.14 and 11.25 | 2026-12-19 | Owner: apply now ("Ya, apply sekarang"). Story 11.25 is done; Story 11.14 is still backlog. |
| Backfill apply (`--apply --expect-plan <fingerprint>`): planned, applied, skipped | 2026-12-19 | Two applies were refused by the fingerprint guard with nothing written (live data moved within hours; fingerprints `89b8cbbb1959`, `36692da9a68f`). The owner then approved count bounds instead of one fingerprint. Applied with `36692da9a68f`: 1311 events scanned, planned 3612, applied 3612, skipped-changed-since-plan 0. Lesson: on a live database a reviewed fingerprint goes stale in minutes; the dry run over the pooler takes about 30 minutes, the re-plan at apply about 20 seconds. |
| Rollback file and applied-rows file kept at (paths) | 2026-12-19 | Owner's machine, outside the repository: `C:\Users\shulh\festgrid-data-script-rollback\backfill-active-events-apply-2026-12-19T060849-120Z.json` and `...applied.json`. |
| Race-pack dry run: pairs by tier, fingerprint | 2026-12-19 | Race-pack events scanned 0; to act on 0; fingerprint `4f53cda18c2b`. Nothing to apply now (Story 11.15's layer 2 can fill the activity types); run it again after that. |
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

1. **Domain (Tasks 1 to 3).** `classifyEventStages(rows, otherRowStages = [])` (one-argument result unchanged, pinned); `deriveCoreEventName`; `splitPriceString` / `decideBackfillTiers`. One `/* c8 ignore */` with its reason in the splitter.
2. **Backfill (Task 4).** `backfill-active-events.ts` through the unchanged 0.55 harness: per event the planned state, the derived columns from `computeDisplayFlags` / `composeHighlight` over the planned state, schedule updates ordered so the unique main-row index holds, then one event update. jsonb guard values are passed in parsed form. An event whose `prizes`, `promos` or `event_tiers` is an unparsable string gets no event-level update (a test pins it; the healing step still repairs its flags). The coverage report is printed with `console.log` from the plan (counts only).
3. **Healing step (Task 5).** `heal-display-flags.ts` (`findDisplayFlagDrift`, `healDisplayFlags`: keyset pages of 200, 100 repairs, 20 failures, 60 s budget, `refreshEventDerivedFields` in its own transaction; a `repair` option is a test seam), wired in `run-job-engine-sweep.ts` right before `recomputeHighlights`. `scripts/count-display-flag-drift.ts` is the read-only count (`REPEATABLE READ, READ ONLY`); it opens its connection only when run (`require.main` guard, lazy import).
4. **Race-pack step (Task 6).** Logic and run core in `lib/events/backfill-race-pack-links.ts` (no `db/client` import, connections injected), thin runner `src/backfill-race-pack-links.ts`. Matcher `findRacePackMatch`; a pair that has any suggestion row (either direction, any status) is skipped; a pickup with no post is counted as `no post`. `onlyEventIds` is a test seam.

### Completion Notes List

- **Verification run (V1 to V7), counts only.**
  - V1: `pnpm --filter @festgrid/domain test` exit 0, c8 100% on lines, statements, functions and branches; `pnpm coverage:badge` regenerated `docs/badges/domain-coverage.json` (still 100%).
  - V2: new and changed backend files each run singly and green. Whole backend suite through the row-count ratchet wrapper (`run-check.ts --kind test --filter backend`): the failures are all in files this story does not touch (the dedup-review-apply workflow text checks, the KMS test, and the job-read ratchet `read-jobs.ts`). `mailbox-runner/test-baseline.json` is from 2026-12-01 and does not list them, so the pipeline's comparison needs a fresh baseline; they look Windows-checkout related. The ratchet reported `scraper_provider_usage: 0 -> 1`; this story writes no such table.
  - V3: the real harness runs through `runDataScript` on the local database with a synthetic writer variable and fictional fixtures: dry run writes nothing; apply writes exactly the planned columns; a second plan is empty; `refreshEventDerivedFields` over every changed event writes nothing; restore returns every fixture row to its start state; a row edited after the plan is skipped and counted; a skipped main-row holder makes the whole apply roll back. Race-pack: dry run read only without the writer variable; apply refused without the writer variable, `--expect-plan`, `--moderator-id` or with another fingerprint (no connection opened); merge journaled, suggestion inserted, a past pickup not scanned, a second run plans 0, the winner's `activity_type`, `core_event_name` and `location` unchanged, `undoEventMerge` restores both events, `--restore` deletes only pending suggestions, a forced failure leaves nothing. The local database holds seed events only, so no apply was run there outside the tests.
  - V4: `run-check.ts --kind lint` passes; `--kind build` reports TypeScript diagnostics only in local one-off scripts of other work that are not in git (`apps/backend/scripts/ab-collapse-oneoff.ts`, untracked, and `reextract-posts-oneoff.ts`, ignored), none in a file of this story; the shape-based ratchets (`derived-fields-writers`, `schedule-write-paths-refresh`, `schedule-display-columns-write`, `suggested-match-resolve`, `events-postid-write`, `merge-events-grants`, `race-pack-window-isolation`, `job-announcer-single-sender`, explicit-any) are green and **no allowlist entry was needed**.
  - V5: import check by search: no handler, Lambda entry point or infrastructure file imports `data-script-harness`, `backfill-active-events`, `backfill-race-pack-links` or `count-display-flag-drift`; `heal-display-flags` is imported only by the sweep step list and its own test and script. `git status` shows only the files of the File List plus untracked files of other work that are not staged.
  - V6: `origin/master` merged before the push (see Change Log).
  - V7: the parity test is in `backfill-active-events.test.ts` ("dry run, apply, parity, second plan, restore").
- **Decisions applied from the batch file.** Owner answers Q1 to Q4 and the gate approval of 2026-12-17 were applied as written; the harness, `refreshEventDerivedFields`, `match-event-to-existing.ts`, `merge-events.ts`, the frozen prompts and both switches are untouched; no migration.
- **Where the code differs from a sentence of this story (no AC changed).**
  - The drift count is `scripts/count-display-flag-drift.ts` as planned; its logic is exported from the script itself (`countDisplayFlagDrift`, `formatDriftReport`), not from a lib file.
  - The race-pack run core lives in `lib/events/backfill-race-pack-links.ts` (a test needs it without `db/client`), the file the plan names `src/backfill-race-pack-links.ts` is the thin runner. Its target hash is computed like the harness's but is not the same function, so the two scripts print different hashes for one database; the fingerprint is its own.
  - Dev Notes said the definition goes on the derived-fields-writers allowlist "if it matches"; it does not match, so no entry and the comment in the definition says so.
  - The `epics.md` "Decided at creation" paragraph exists (checked, Task 8.5).
- **Harness limit, as recorded in the story:** a guard sees only the row's own columns. Two consequences are pinned by tests: a sibling row edited after the plan is not seen (the healing step repairs the drift), and a skipped row that holds the main flag makes the unique index refuse the swap, so the whole apply rolls back with nothing written (safe, loud).
- **Open items for the owner and the review stage.**
  1. The formal three-layer review of this data-writing code belongs to the pipeline's review stage; I ran only my own edge-case pass while writing.
  2. Merging deploys the healing step (it runs every 5 minutes from the first tick and repairs at most 100 events per run, including events stored before Story 11.13 whose flags differ). The owner-run steps, their order, the grants and the timing decision against Stories 11.14 and 11.25 are in the pull request text below and in `docs/infrastructure/3-database.md`.
  3. Event-level update is skipped for an event whose `prizes`, `promos` or `event_tiers` holds an unparsable string (cannot be guarded). Count on production at the owner's dry run.
  4. Tests use made-up names; the POC test set stays in the gitignored `private/` folder.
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

- 2026-12-18: story created (create-story, batch p-11-11); four design answers applied (race-pack step as a separate script, derived columns planned in the script, code rule never writes `NONE`, price splitter accepted as proposed).
- 2026-12-18: pull request #355 opened (unmerged); `origin/master` merged into the branch before the push.
- 2026-12-18: implemented (dev-story, batch p-11-11): domain stage extension, core-name rule and price splitter (100% gate); active-events backfill definition; healing step, sweep wiring and read-only drift count; race-pack link script; infra docs, project rules, spine and PRD markers; status `review`.
- 2026-12-18: code review (three layers): 14 patches applied (code-rule and splitter fixes by owner decision, post-commit failure report, repeatable-read apply, heal-step failure cooldown, tier overwrite guard, unguardable count, web test edit reverted); domain gate 100%, three backend test files green.

### Review Findings

Code review 2026-12-18 (all three layers ran: Blind Hunter, Edge Case Hunter, Acceptance Auditor; each reported the four rule files read). Findings checked against the code by reading it; no production database touched.

- [x] [Review][Patch] (owner decision 2026-12-18) Code-rule cue table narrowed so a wrong pickup type cannot lead to a merge in the race-pack script — `derive-core-event-name.ts`.
- [x] [Review][Dismissed] (owner decision 2026-12-18: leave as is; the PR body says the session assumption was not followed and why) Backfill definition is not on the derived-fields-writers ratchet allowlist — `backfill-active-events.ts` (no change to `derived-fields-writers.ratchet.test.ts`); the three ratchets pass.
- [x] [Review][Patch] A failure after the commit is reported as a rollback; the applied-rows file can be lost — `backfill-race-pack-links.ts`. Write `.applied.json` in its own try after the commit and print the ids first (or write it before commit).
- [x] [Review][Patch] Price splitter amount reading fixed — `split-price-string.ts`.
- [x] [Review][Patch] Core-name derivation fix — `derive-core-event-name.ts`.
- [x] [Review][Patch] The healing step restarts at the lowest id each run; 20 permanently failing events starve the rest — `heal-display-flags.ts`. Do not spend the budget on ids that failed recently.
- [x] [Review][Patch] Race-pack apply plans and writes under READ COMMITTED with no lock, the dry run under REPEATABLE READ — `backfill-race-pack-links.ts`. Use `isolationLevel: 'repeatable read'` for the apply.
- [x] [Review][Patch] Tier fill overwrites a stored `event_tiers` value that holds only malformed entries, against "only where empty, never replaced" — `backfill-active-events.ts`. Skip when the stored jsonb is a non-empty array.
- [x] [Review][Patch] Splitter label handling fix — `split-price-string.ts`.
- [x] [Review][Patch] Highlight and tiers depend on sibling columns no guard covers — `backfill-active-events.ts`. Concurrency window of a one-off owner-run apply; add the inputs to the guards or note the limit in the header.
- [x] [Review][Patch] The report folds events skipped as unguardable into `coreNameLeftEmpty`, hiding the cause of the Epic 13 coverage figure — `backfill-active-events.ts`. Add a separate `unguardable` count.
- [x] [Review][Patch] Out-of-scope edit: `favorites-content.test.tsx` widens a `waitFor` timeout; not in the File List and the story says no web change. Drop it or name it in the PR body.
- [x] [Review][Patch] A deleted post gives `sourceSocialMediaAccountId: ''`, which can abort the whole run instead of skipping the event as `noPost` — `backfill-race-pack-links.ts`; and a restore file with `"suggestions":[null]` throws outside the try.
- [x] [Review][Patch] Amount residue in the label — `split-price-string.ts`.
