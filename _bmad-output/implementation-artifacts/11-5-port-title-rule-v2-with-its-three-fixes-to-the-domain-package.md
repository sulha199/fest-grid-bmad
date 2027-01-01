---
baseline_commit: ffb41de145735de84f0f2755717822ebd54ed3f1
---

# Story 11.5: Port title rule v2 with its three fixes to the domain package

## Story Details

- Epic: 11
- Story ID: 11.5
- Status: done

<!-- Backlog row: CC-261124-vjh (proposal, promoted by this story). Slice C2 (cloud), branch `claude/slice-c2` (`epic-11-12-execution-slices.md`). Never commit on master; the owner approves every merge. Owner answers to the four design points: `_bmad-output/specs/ritual-session-orchestrator/decisions/slice-c2.md`, section "Story 11.5". The Pre-Coding Approval Gate was approved by the owner on 2026-11-30 with two changes (to fix 2 and fix 3), applied below. -->

## Story

As a developer,
I want the POC's title rule v2 as a pure domain function, with its three fixes,
so that stored schedule rows get a stage by rule (Story 11.11 backfill) and new rows have a fallback when the model's stage is missing (Story 11.4 guard).

## Acceptance Criteria

1. **Function and input.** `classifyStage(row: ClassifyStageInput): TitleRuleStage` is a pure function in `packages/domain/src/events/classify-stage.ts`, exported through `@festgrid/domain/events` (`events/index.ts` gets one `export *` line). The same file exports the pure `classifyEventStages(rows: readonly ClassifyStageInput[]): TitleRuleStage[]` (rows of ONE event, stages in the same order; fix 1, AC 4).
   - `ClassifyStageInput` is `{ title: string | null; startDate: string | null; endDate: string | null }`. All three keys are **required** and nullable (a caller cannot forget the dates), dates are date-only strings (`YYYY-MM-DD`, as in `ScheduleInsertValues.eventStartDate` / `eventEndDate`).
   - `TitleRuleStage` is `Exclude<ScheduleStage, 'other'>`: the function returns one of `event | registration | submission | announcement | preparation` and **never `'other'`** (AD-58 keeps `other` for a moderator or the model). A `null`, `undefined` or empty title returns `event`.
   - The module also exports `TITLE_RULE_STAGES`, the five values in the POC's order (the POC's `STAGES_V2`), so a later caller and the tests can list them.
   - Nothing imports it in this story (no resolver, ingestion code, backfill or UI).

2. **Stage type.** `ScheduleStage` is a string-literal union of all six values, `'event' | 'registration' | 'submission' | 'announcement' | 'preparation' | 'other'`, exported from `packages/shared-types/src/index.ts` with a doc line (written by Story 11.3's column and Story 11.4; this story only reads the type). Story 11.3 reuses it. A type-level test in `packages/domain` fails to compile if `TitleRuleStage` gains or loses a member or if `ScheduleStage` stops being those six values (the lock method of Story 11.9's `LocationLadderStepName`).

3. **POC behaviour is kept, and proved.** The rule is the POC's (`_bmad-output/poc/registration-extraction/stage-classifier-v2.mjs`), changed **only** by the three fixes below. The unit tests carry at least one made-up title for **each alternative of each POC rule** and four named parity cases.

4. **Fix 1: a ticket-sale row with one date can be the event day, decided per event** (owner decision after the external review of PR #285, 2026-11-30). `classifyStage(row)` does not apply it: a ticket-sale row stays `registration`. `classifyEventStages(rows)` classifies each row with `classifyStage` and then applies fix 1 across the rows of the event. The function is not part of `computeDisplayFlags` (a flagged `registration` row is a dummy date under AD-58).
   - **Open question (owner, not decided):** an event with several ticket-sale rows.

5. **Fix 2: "collection" and "launch" in a product post are an event.** Decided from the title only, never from the event's types. Pickup rows stay `preparation` (the owner's change of 2026-11-30 widened the pickup wording; one more pickup row was added after the review of PR #285). Cases lock that a product launch never becomes a phase.

6. **Fix 3: an announcement mixed with a presentation or a prize-giving is the final day.** Such a title returns `event`; an announcement alone stays `announcement` (the owner's change of 2026-11-30 narrowed the companion wording). Only titles that returned `announcement` before can change. Cases in both languages.

7. **Tests: 100% coverage, bilingual.** `classify-stage.test.ts` (and `classify-stage.edge-cases.test.ts` for the null / empty / date boundary cases, the repo's convention) gives the file **100% statements, branches, functions and lines** (`pnpm --filter @festgrid/domain test`, `.c8rc.json`), Indonesian and English titles for every fix and every POC alternative, and a check that no case ever returns `'other'`. Fixtures are made-up titles that exercise each pattern; **no real caption, name or phone number** appears in any file.
   - **Deviation from the epic text, recorded here:** the epic says "with the POC's cases as fixtures (sample ids only)". The POC's hand-labelled titles are in the gitignored `private/` folder and are not in this repository, so they cannot be fixtures. The tests use the made-up titles above and do not claim to be the POC's cases. The re-check against the real labels is a hand-off (AC 8).

8. **Hand-off, recorded and not done in this story.** The Dev Agent Record carries a "Hand-off to the owner (local)" entry: the owner's re-check against the real hand labels is done before the per-event change. The private sample does have dates; fix 1 now lives in `classifyEventStages` and is scored on its own, per event, not on this title-only run. Nothing in this story reads or copies the private folder.

9. **No behaviour change anywhere else.** No migration, no GraphQL change, no UI, no backend change, no new dependency; production extraction and the list query behave exactly as before. `computeDisplayFlags` and the stage guard are not built here (Stories 11.13, 11.4), and the rule does not flag "mixed" titles.

10. **Docs.** `festgrid-architecture-spine.md` AD-58 gains one status line: the title rule (`classifyStage`, Story 11.5) is built in `packages/domain/src/events/classify-stage.ts`; the rest stays PLANNED. `docs/infrastructure/*` is not changed (no service, queue, Lambda, scraper, database, host or major library changes).

## Tasks / Subtasks

- [x] Task 1: Stage type in `packages/shared-types` (AC: 2)
  - [x] 1.1 Add `export type ScheduleStage = 'event' | 'registration' | 'submission' | 'announcement' | 'preparation' | 'other';` to `packages/shared-types/src/index.ts`, with a doc line (next to `LocationResolution`'s style).
  - [x] 1.2 No runtime export, no tuple (Story 11.3 may add one if its Drizzle column needs it).
- [x] Task 2: The rule (AC: 1, 3, 4, 5, 6)
  - [x] 2.1 Create `packages/domain/src/events/classify-stage.ts`: port the POC rule with the three fixes; keep the POC header comment's provenance as a short comment.
  - [x] 2.2 Implement the fix 1 helper (non-exported) and the per-event step.
  - [x] 2.3 Export `classifyStage`, `ClassifyStageInput`, `TitleRuleStage`, `TITLE_RULE_STAGES`; add `export * from './classify-stage.js';` to `packages/domain/src/events/index.ts`. Check with `grep -rn "classifyStage"` that no other symbol of that name exists in `packages/` or `apps/` (none today outside the POC `.mjs` files).
- [x] Task 3: Tests (AC: 3, 4, 5, 6, 7)
  - [x] 3.1 `classify-stage.test.ts`: made-up fixture titles, one `test` per group (POC parity per rule alternative and the four named parity cases, fix 1, fix 2, fix 3), bilingual titles.
  - [x] 3.2 `classify-stage.edge-cases.test.ts`: `null` / `undefined` / empty / whitespace title; start null, empty, whitespace; end null, empty, same day, same day with a time suffix, different day; no case returns `'other'`; `TITLE_RULE_STAGES` equals the five values.
  - [x] 3.3 Type-level lock (compile-time `Equal` check in the test file) for `TitleRuleStage` and `ScheduleStage`.
  - [x] 3.4 `pnpm --filter @festgrid/domain test` exits 0 with the 100% gate; `public-api.test.ts` still passes (barrel loads).
- [x] Task 4: One-off POC parity run (AC: 3)
  - [x] 4.1 Run the POC's `stage-classifier-v2.mjs` and the port on every fixture title (dates null) from a scratch script outside the repo; list every difference. Each difference must be explained by fix 2 or fix 3 (fix 1 lives in `classifyEventStages` and needs dates, so `classifyStage` cannot differ on it). Record the table in the Dev Agent Record. Not committed.
- [x] Task 5: Docs and hand-off (AC: 8, 10)
  - [x] 5.1 AD-58 status line in `festgrid-architecture-spine.md`.
  - [x] 5.2 Fill the Dev Agent Record hand-off entry (AC 8).
- [x] Task 6: Checks (AC: 9)
  - [x] 6.1 `tsc` and lint for `shared-types` and `domain`; `git diff --stat` shows no file outside the File Change Plan; no migration file, no `.graphql`, no `package.json` dependency change.

### Review Findings

Code review 2026-11-30 (the 5 defers are recorded in `deferred-work.md`, section "Deferred from: code review (2026-11-30)", and on backlog row FIND-261130-ebv; Blind Hunter, Edge Case Hunter, Acceptance Auditor; range 562b6eb..HEAD). Domain checks run: `pnpm --filter @festgrid/domain test` passes (100% on `classify-stage.ts`), `tsc --noEmit` and `eslint --max-warnings 0` clean. Acceptance Auditor: no AC or owner-decision violation (fix 2 and fix 3 regexes match the owner's text exactly). 0 decision-needed, 1 patch (applied), 5 defer, 20 dismissed.

- [x] [Review][Patch] (fixed, owner approved 2026-11-30; negative test added, 2021 tests pass) Two fix 3 companion words had no leading word boundary, so a longer word in an announcement title flipped it to `event` (low; add `\b`) [packages/domain/src/events/classify-stage.ts:34]
- [x] [Review][Defer] Some unanchored POC patterns match inside longer words — inherited verbatim from the POC, which the story says to port unchanged [packages/domain/src/events/classify-stage.ts:24,28] — deferred, pre-existing
- [x] [Review][Defer] Some separator and spelling variants fall to the default `event` — POC behaviour [packages/domain/src/events/classify-stage.ts:24-44] — deferred, pre-existing
- [x] [Review][Defer] Rule order is the POC's: some mixed titles take the earlier rule's stage (which also decides whether a row counts as an event row for `classifyEventStages`) [packages/domain/src/events/classify-stage.ts:55-59] — deferred, pre-existing
- [x] [Review][Defer] Two preparation-list words win over registration or submission rows — POC list [packages/domain/src/events/classify-stage.ts:28] — deferred, pre-existing
- [x] [Review][Defer] Test strength: two parity titles also match plain registration words, so they do not isolate the alternatives they target (AC 3, minor) [packages/domain/src/events/classify-stage.test.ts] — deferred, pre-existing

Dismissed (20), not written as items: owner-decided behaviour of the three fixes, `isOneDate` contract questions (time zones, non-ISO strings, non-string dates; the type and doc say date-only strings), duplicated keyword lists and dead alternatives, overlapping tests, the compile-time `Equal` lock (Auditor confirmed `tsc` compiles it), `String(title)` coercion, and the `ScheduleStage` comment.

## Dev Notes

### Architecture and technical constraints

- **Pure and dependency-free.** The function reads only its argument. It imports `type { ScheduleStage }` from `@festgrid/shared-types` (already a dependency of `packages/domain`; `shared-types` resolves to `./src/index.ts`, so no build step is needed for the type) and nothing else: no zod, no drizzle, no Node module, no React. It is safe for frontend and backend alike.
- **Reusable mechanism → `packages/domain`** (project-context Code Organization; 100% unit-test gate in `.c8rc.json`: lines, statements, functions, branches, `all: true`). The file sits in `events/` because it classifies a schedule row of an event and its consumers (11.4 guard, 11.11 backfill, 11.12 sweep) already import from `@festgrid/domain/events`. `ScheduleStage` is a shared type, so it sits in `shared-types`, where `EventType`, `EventCategory` and `LocationResolution` live and where `packages/database` (Story 11.3) and the web app can import it without importing domain logic.
- **No state, no async, no analytics, no i18n, no UI.** State-management categories (Server State / URL State / Client Global State), loader categories and PostHog events do not apply: this story has no state, no asynchronous process and no user interaction. No locale keys (no user-facing text).
- **No new external or cloud service**, so `SETUP_WALKTHROUGH.md` is not touched. No schema change, so no Drizzle migration (AD-3 does not apply). No event collection is retrieved (AD-1 / AD-2 do not apply).
- **Nothing calls the function.** Story 11.11 (backfill) and the extraction fallback (Story 11.4's code guard) come later. A function with no caller is intended here, not dead code: do not wire it into `build-event-insert-values.ts`, the mapper, the resolvers or any script.

### The rule, exactly

`classify-stage.ts` carries the POC rule with the three fixes; `classifyEventStages` applies fix 1 across the rows of one event. The unit tests are the specification.

### Fixture table (made-up titles; the tests must cover at least these)

The tests use made-up titles in Indonesian and English: one per alternative of each POC rule, the four parity cases, and cases for each fix, including the date boundaries of fix 1.

### Design Decisions

Owner answers (2026-11-30, `decisions/slice-c2.md`), applied without asking:

- **D1 Input.** `classifyStage({title, startDate, endDate})`, date keys required but nullable; fix 1 only for ticket-sale wording with one date; a one-date competition registration stays registration. **Changed by the owner after the review of PR #285 (2026-11-30):** `classifyStage(row)` keeps the same input and no longer applies fix 1; the new pure `classifyEventStages(rows)` (rows of ONE event) applies it.
- **D2 "collection".** Decided by title only, never the event's types (so the `EventType.PROMOTION` option was not taken); the owner's change of 2026-11-30 widened the pickup wording.
- **D3 Fix 3 words.** The owner set the companion words; an announcement word alone stays `announcement`. The owner's change of 2026-11-30 narrowed the list.
- **D4 Stage type.** `ScheduleStage`, all six values, in `packages/shared-types`, reused by Story 11.3.

Choices this story made inside those answers (mechanical or forced by them; the owner can overrule each at the Pre-Coding Approval Gate):

- **M1 Registration-word guard on fix 1.** Fix 1 does not apply to a title that reads as a registration.
- **M2 Ticket-sale list is exactly the owner's.** Extending the list needs evidence from the owner's local re-check.
- **M3 Fix 3 placement.** Fix 3 changes only titles that returned `announcement` before; the POC outcome is kept elsewhere.
- **M4 "launch" is not a rule word.** A product launch stays `event`; the story locks that with cases.
- **M5 Same-day test.** Date-only comparison; time zones are not interpreted.
- **M6 Fixtures.** Made-up titles instead of the POC's cases (AC 7 deviation, forced by the private folder).
- **M8 Fix 1 per event (owner, 2026-11-30).** Not in `computeDisplayFlags`: it is decided across the rows of one event.
- **M7 Word boundaries.** Set per word, in the POC's style.

### Architecture & UX Gate Findings

- **No gap found** (Gate 1, Gate 2 and Gate 3; no prerequisite story added to `sprint-status.yaml` or `epics.md`).
- Epic 11 readiness report exists with `swept: true` (`epic-readiness/epic-11-readiness.md`, 2026-11-27); Gate 1 and Gate 3 were not re-run. The report lists 11.5 only for the corrected POC path (applied to `epics.md`) and no prerequisite for it.
- **Gate 1 (architecture / infrastructure):** no gap. Pure domain function, no backend or API layer touched, no queue, vendor or IaC.
- **Gate 2 (UI complexity and reusability):** not applicable by inspection: no UI, hook or component. No Freya/Sally subagent was run because there is nothing to evaluate (a subagent call would only restate this).
- **Gate 3 (foundational dependency):** no gap. The stage type is the one shared dependency; it is created here, in the place Story 11.3 already expects (AD-58 binds the title rule and `ScheduleStage` consumers to domain / shared types). No i18n, analytics, shell or codegen dependency.
- Lightweight guard (scope the sweep may not have anticipated): no new service, no new data entity, no new infra dependency. The sweep stands.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: no mismatch. `schedules` has no `stage` column yet (Story 11.3 adds `stage` NOT NULL default `event` and `stage_source`); nothing in this story reads or writes it.
- Impacted fields/contracts: none in the DB or in GraphQL. New TypeScript only: `ScheduleStage` (shared-types), `ClassifyStageInput`, `TitleRuleStage`, `TITLE_RULE_STAGES` (domain). Dates are `string` / `null`, matching `ScheduleInsertValues.eventStartDate: string` and `eventEndDate?: string | null` (the caller maps `undefined` to `null`).
- Required DB migration changes: No changes required (no column, no index; AD-3 migration rule not triggered).
- Required TypeScript type changes: add `ScheduleStage` to `packages/shared-types/src/index.ts`. `ScheduleInsertValues`, `ProposedScheduleCorrection` and GraphQL types do **not** gain a `stage` here (Stories 11.3 and 11.4).
- Backward compatibility and rollout notes: additive export only; nothing consumes it, so there is no rollout. Story 11.3 must reuse `ScheduleStage` (its Drizzle `text('stage')` enum and the GraphQL enum have the same six values, in the same spelling) and 11.4's guard calls `classifyStage` with the row's dates.
- Verification checks: the type-level lock and the `Exclude` check compile in `tsc`; the tests assert the five returned values and that `'other'` is never returned.

### Current code state, what changes, and what must be preserved

- `packages/domain/src/events/`: no stage code exists; `grep` finds `classifyStage` and `ScheduleStage` only in `_bmad-output/poc/` scripts. `events/index.ts` re-exports each file with `export * from './x.js'` (add one line; keep the file's existing order and the constants at its end untouched).
- `packages/shared-types/src/index.ts`: `LocationResolution` (line 75) is the nearest precedent for a string-literal union with a doc line. The file's last line re-exports `event-category-definitions`; add the type above or beside `LocationResolution`.
- The POC file is the reference, **not** an import: do not import from `_bmad-output/`, do not copy the file, and do not edit it. Keep the POC's regex text and comments' meaning; rewrite as TypeScript.
- Preserve: `public-api.test.ts` (every barrel loads); the 100% gate (no `c8 ignore` hints are expected; if one seems needed, delete the branch instead).

### Project Structure Notes

- Files follow the kebab-case domain convention (`normalize-extracted-time.ts`, `match-scoring.ts`), with `*.test.ts` and `*.edge-cases.test.ts` beside them, run by `c8 tsx --test "src/**/*.test.ts"`.
- Test style: `node:test` with `node:assert` (see `normalize-extracted-time.test.ts`), not Vitest.
- No variance from the unified structure. The rule is event-row logic, not a generic cross-entity mechanism, so `events/` (not `query/`) is the right folder.

### Out of scope neighbours (so the dev does not drift)

- The stage guard that fills a missing stage (Story 11.4) and `computeDisplayFlags` (Story 11.13, AD-58 Rule 2).
- Flagging mixed titles for the model or a moderator queue (findings section 10.4 suggests it; not in the acceptance criteria).
- The `stage` / `stage_source` columns and the GraphQL enum (Story 11.3); the backfill that calls the rule with `stage_source = rule_v2` (Story 11.11); the extraction fallback (Story 11.4).
- Any change to the POC folder, `private/`, or the extraction prompt (AD-61 gate does not apply: no prompt or schema change).

### References

- [Source: `_bmad-output/planning-artifacts/epics.md` "Story 11.5" and Epics 11 and 12 header (readiness note, order)]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-58 (Rule 1 stage; Binds "title rule v2 in `packages/domain`"), AD-61 (not triggered)]
- [Source: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-11-24-registration-extraction.md` C6 (the six date rules, lines near 437-455) and "11.5 (Title rule v2)" (line near 981)]
- [Source: `_bmad-output/planning-artifacts/registration-extraction-correct-course-input-2026-11-24.md` C6, C10]
- [Source: `_bmad-output/poc/registration-extraction/stage-classifier-v2.mjs`; `findings.md` sections 10.3 and 10.4]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` (swept; 11.5 POC path correction)]
- [Source: PRD FR136 (`prd.md` §3.1 "Honest Card Dates", rule 6)]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/slice-c2.md` "For every story in this batch" and "Story 11.5"]
- [Source: `_bmad-output/project-context.md` Code Organization / Unit Test Requirement; "Planned changes in flight: Epic 11 and Epic 12" (applied: nothing here touches extraction, schedules in the DB, the list query, the card, registration, links or geocoding)]

## Global Rules References

- [x] `_bmad-output/project-context.md` (read; Epic 11 / 12 block applied; Unit Test Requirement 100%)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] Architecture spine (`festgrid-architecture-spine.md`, AD-58; AD-61 checked, not triggered)
- [x] Infrastructure docs: checked, no update needed (`docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` change only when a service, queue, Lambda, scraper, database, host or major library changes; none does)
- [x] PRD (`prd.md`, FR136)

## Implementation Plan (Rule-Compliant)

- **File Change Plan**
  - `packages/shared-types/src/index.ts`: `ScheduleStage` type and doc line.
  - `packages/domain/src/events/classify-stage.ts` (new): `classifyStage`, `ClassifyStageInput`, `TitleRuleStage`, `TITLE_RULE_STAGES`.
  - `packages/domain/src/events/classify-stage.test.ts` and `classify-stage.edge-cases.test.ts` (new).
  - `packages/domain/src/events/index.ts`: one `export *` line.
  - `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`: AD-58 status line.
  - `docs/badges/domain-coverage.json`: regenerate with `pnpm coverage:badge` **only if** coverage moves (CI checks it; the project-context says to commit it when it changes).
  - Story file, `sprint-status.yaml` and `backlog.yaml` move by the workflow tools.
  - **Not touched:** any migration, `.graphql`, `resolvers.ts`, `build-event-insert-values.ts`, the mapper, `apps/*`, `packages/ui`, `packages/database`, `package.json` files, the POC folder, `docs/infrastructure/*`, locale files, workflows.
- **Rule Mapping**
  - Reusable logic in `packages/domain`, 100% unit tested → AC 1, 7; project-context Unit Test Requirement.
  - Shared type in `shared-types`, reused by 11.3 → AC 2; AD-58 Binds.
  - Stage values and `other` kept out of the rule → AD-58 Rule 1 and Rule 3 (`display_is_dummy` reads stage `other`).
  - Date rule 6 → FR136 rule 6; AC 4.
  - Pure function, no new dependency, no cross-package leakage → package dependency rules (domain stays free of DB, Node-only and React code).
  - Planning isolation and batch rules: no real captions, names or phone numbers in any file; stage named files only; no production database, no AWS, no Gemini calls; never merge.
- **Verification Plan**
  - Unit: `pnpm --filter @festgrid/domain test` (100% gate on all four counters, `public-api.test.ts` green).
  - Static: `pnpm --filter @festgrid/domain build` (tsc, includes the type-level lock) and `lint`; `shared-types` tsc.
  - One-off parity run against the POC on the fixture titles (Task 4), difference table in the Dev Agent Record.
  - Diff check: `git diff --stat` shows only the files above; no migration, `.graphql` or `package.json` change.
  - Hand-off (not run here): the owner's re-check on the real labels (AC 8).

## Pre-Coding Approval Gate

- [x] Scope confirmation (the ten ACs; stage guard, `computeDisplayFlags`, mixed-title flagging and any caller stay out)
- [x] Architecture and boundary confirmation (domain function, shared type in `shared-types`, no DB, GraphQL, UI or backend change)
- [x] Testing plan confirmation (Tasks 3 and 4; made-up fixtures; hand-off for the real labels)
- [x] Choices M1 to M7 confirmed or overruled (M1 registration-word guard on fix 1, M2 ticket-sale list, M3 fix 3 placement, M4 "launch", M5 same-day test, M6 fixtures, M7 word boundaries)
- [x] Explicit human approval state (Default: pending approval): **approved (owner, 2026-11-30)**, with two changes (to fix 2 and fix 3); M1 to M7 approved as written; recorded in `decisions/slice-c2.md`, section "Story 11.5\"
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted (Gate 1 and 3: epic-11 sweep, no 11.5 prerequisite; Gate 2: not applicable, no UI)

## Testing Requirements

- [x] Unit tests: `classify-stage` (100% statements, branches, functions, lines), type-level lock, barrel load (`public-api.test.ts`).
- [x] Integration tests: none required (no database, no HTTP, no caller).
- [x] E2E tests: none required (no route, control or popup).
- [x] One-off parity run against the POC on the fixture titles (not committed).

## Deliverables Checklist

- [x] `ScheduleStage` exported from `@festgrid/shared-types`
- [x] `classifyStage` and `classifyEventStages` (with `ClassifyStageInput`, `TitleRuleStage`, `TITLE_RULE_STAGES`) exported from `@festgrid/domain/events`, 100% covered, no `'other'` output
- [x] Fix 1, fix 2 and fix 3 each proved with bilingual cases, and the four POC parity cases by name
- [x] AD-58 status line updated
- [x] Dev Agent Record: parity table and the hand-off to the owner (local re-check on the real labels, sample ids only)

## Out of Scope

- The stage guard (Story 11.4) and `computeDisplayFlags` (Story 11.13).
- Any caller: the layer-1 backfill (Story 11.11), the healing sweep (Story 11.12), the extraction fallback.
- Flagging mixed titles for the model or a moderator.
- The `stage` / `stage_source` columns, the GraphQL enum and any migration (Story 11.3).
- Using the event's types (`EventType.PROMOTION`) to recognise a product post (owner decision D2).
- The re-check on the real hand labels (a local step for the owner, AC 8).
- Any change to the POC folder or to `private/`.

## Definition of Done

- [x] All acceptance criteria satisfied
- [x] Required tests passing (`pnpm --filter @festgrid/domain test` with the 100% gate)
- [x] Lint and type checks passing for touched packages (`shared-types`, `domain`)
- [x] No GraphQL schema or codegen diff; no migration file; no dependency change
- [x] AD-58 status line updated in the same change
- [x] Committed on `claude/slice-c2` (never on master, never merged by the agent), with the sprint status moved by the workflow tools

## Completion Status

- [x] Implemented, in review (Pre-Coding Approval Gate approved 2026-11-30)

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5)

### Debug Log References

- Red phase: `classify-stage.test.ts` run before the module existed failed (module not found). Green: `pnpm --filter @festgrid/domain test` 2020 tests pass, 0 fail, 100% statements / branches / functions / lines (all files). `docs/badges/domain-coverage.json` unchanged (still 100%).
- First `tsc --noEmit` on `domain` flagged my test helper (a default `NO_DATES` made the `dates` parameter type `null`); fixed by typing the dates as `{ startDate: string | null; endDate: string | null }`.
- Two of my own draft cases were wrong and were fixed in the tests, not the rule.

### Completion Notes List

- Applied the owner's two gate changes to the story first (commit `ffb41de`), then implemented the changed fix 2 and fix 3 wording.
- `ScheduleStage` (six values) added to `packages/shared-types`; `classifyStage`, `ClassifyStageInput`, `TitleRuleStage`, `TITLE_RULE_STAGES` in `packages/domain/src/events/classify-stage.ts`, exported through `events/index.ts`. Compile-time `Equal` lock for `TitleRuleStage` and `ScheduleStage` in the test file. Nothing calls the function.
- Verification run, as the owner asked (domain package only; the repo-wide test, lint and build gate was deliberately not run, so the workflow's unfiltered run-check was skipped on the owner's instruction): `pnpm --filter @festgrid/domain test` exit 0 (2020 pass, 100% gate); `tsc --noEmit` clean for `shared-types` and `domain`; `eslint . --max-warnings 0` clean for both. `git diff --stat` shows no migration, `.graphql`, `package.json` or `apps/*` change.
- AD-58 status line added in `festgrid-architecture-spine.md`. `docs/infrastructure/*` unchanged.
- Task 4 parity run (scratch script outside the repo, not committed): the POC v2 and the port on every distinct fixture title (dates null). Every difference is explained by fix 2 or fix 3; fix 1 cannot differ on null dates.

### Hand-off to the owner (local, not done in this story)

The owner's re-check on the real hand labels (`_bmad-output/poc/registration-extraction/private/`, gitignored) is done before the per-event change. The private sample does have dates; fix 1 is now decided per event by `classifyEventStages` and is not part of that title-only count. Sample ids only, never titles, in any record.

### File List

- `packages/shared-types/src/index.ts` (modified)
- `packages/domain/src/events/classify-stage.ts` (new)
- `packages/domain/src/events/classify-stage.test.ts` (new)
- `packages/domain/src/events/classify-stage.edge-cases.test.ts` (new)
- `_bmad-output/implementation-artifacts/deferred-work.md`, `backlog.yaml` (review defers, FIND-261130-ebv); `_bmad-output/planning-artifacts/epics.md`, `prds/.../prd.md` (wording)
- `packages/domain/src/events/index.ts` (modified)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (modified, AD-58 status line)
- `_bmad-output/implementation-artifacts/11-5-port-title-rule-v2-with-its-three-fixes-to-the-domain-package.md` (this story)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status moved by the tool)

### Change Log

- 2026-11-30 (after the external review of PR #285): fix 1 moved from `classifyStage` to the new `classifyEventStages`; one pickup row added to the preparation list; 5 review defers recorded; planning text aligned.
- 2026-11-30: Gate approved by the owner with two changes (to fix 2 and fix 3); story updated to match. Implemented Story 11.5 (title rule v2 port, `ScheduleStage`, tests at 100%, AD-58 status line). Status: review.
