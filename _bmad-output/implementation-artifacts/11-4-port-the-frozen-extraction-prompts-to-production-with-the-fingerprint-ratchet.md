---
baseline_commit: dbbe6db31e0a64294a7921dc35a8d71521114a61
---

# Story 11.4: Port the frozen extraction prompts to production with the fingerprint ratchet

## Story Details

- **Epic:** 11 (Extraction and honest dates)
- **Story ID:** 11.4 (sprint-status key `11-4-port-the-frozen-extraction-prompts-to-production-with-the-fingerprint-ratchet`). Absorbs Stories 11.6 and 11.8 (no keys of their own).
- **Status:** in-progress (code review 2026-12-14: patches 3 and 4 held for the owner)
- **Process tier:** Full. **Where:** local (slice L3; live smoke on real posts). **Depends on:** Story 11.3 (done), Story 11.5 (done), Story 11.13 (done, merged). Independent of Story 11.14 and 11.25: stage writes ship off behind a switch (AC 19) until the owner turns them on.
- **Revised 2026-12-14:** the Pre-Coding gate answers are recorded (Dev Notes "Gate decisions"); the one change to scope is the stage switch (AC 19, gate item 3). The gate is presented again and stays pending.
- **Source documents:** `epics.md` Story 11.4 (with the merged blocks 11.6 and 11.8); `sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md` "Story 11.4 (rewritten)"; spine AD-58, AD-60 (and its amendment), AD-61, AD-32, AD-30 Rule 5; `_bmad-output/poc/registration-extraction/final-prompt-package.md` sections 2, 7, 8, 9, 10; decisions file `_bmad-output/specs/ritual-session-orchestrator/decisions/p-11-4.md`.

## Story

**As a** developer,
**I want** the gated main prompt and the gated post-extraction prompts in production exactly as gated, with a ratchet that fails on any drift,
**So that** new posts get stages, facts, tiers, core names, activity types, registration audience and participation mode without a redesign and without an ungated prompt change.

## Acceptance Criteria

**The prompts (never edited, only ported)**

1. **Main call.** `PRODUCTION_EXTRACTION_VARIANT` becomes RC: six stage values (`event, registration, submission, announcement, preparation, other`; `stage` required per schedule), typed facts `prizes[]`, `promos[]` (items `{kind, value, ...}`, no `evidence` field), `inclusions[]`, `isFree`, the speaker item for `performers`, new instructions at the end, request-level `maxOutputTokens` 8192. Built for publish date `2026-12-10` and 10 events, its system text and compact `JSON.stringify(responseSchema)` hash to `85f1129049f7bb5d+7df66da1030dea3f` (gate: findings 12.17). The model's `isMainSchedule` stays in the schema and in `required` (the schema is frozen); it is ignored (AC 13). `build-gemini-request.request-lock.test.ts` fixtures change in this story, and only in this story, with the gate reference.
2. **Post-extraction call.** The location-keywords call (`generate-location-keywords.ts`) is replaced by arm S (a post with one event: locations, `options`, `coreEventName`, `activityType`, `registrationAudience`, `participationMode`), arm X (two or more events: locations plus per-event naming, audience and mode) and the per-event tier call v3 (multi-event posts only, `options` per event). Fingerprints (sha256, first 16 hex, system file + schema written with `JSON.stringify(schema, null, 1)`, placeholder event names `<event name 1>` and `<event name 2>` in the X and tier enums): S `3bd6da4070ff18cb+159dd9255bc2d937`, X `fcab594fe65d8479+198d082ed20a5fa7`, tier v3 `b1c3e3ce67c8617f+bfacd2f54dd6ec37` (gate: findings 12.24; the v2 fingerprints are superseded). Requests per post: one event 2 (main, S); two or more events 3 (main, X, tier). The call goes through the injected `callGemini` (`callVendor`, AD-32); no direct vendor call.
3. **Stepped path (7 or more images, flag still off).** Each step's new events use arm S (one new event) or arm X (two or more) and **no tier request**; the `options` part of an S answer is discarded there, so the stepped path writes no tiers (decision 6; owner 2026-12-14, gate item 10). `generate-location-keywords.ts` and its test are deleted: no ungated prompt stays in production (owner answer, this session).
4. **Fingerprint ratchet (owner condition a, AD-61).** A test fails when the system text, the response schema, the model ID (where production reads it) or `maxOutputTokens` of any of the four calls differs from the recorded fingerprint. Recorded in one constants file with the gate reference. Negative controls: a one-character change to each of the four system texts, each of the four schemas, the model default and each `maxOutputTokens` fails the test.

**Storage and writes**

5. **One migration (0110, renumber if another lands first, never edit in place).** `events.prizes` and `events.promos` `text[]` to `jsonb`; `events.price_tiers` renamed `events.event_tiers`; new nullable `events.registration_audience` (CHECK `PUBLIC | VENDOR | SPONSOR | MIXED`) and `events.participation_mode` (CHECK `compete | move | enjoy | learn | spend | other`). `events.inclusions` stays `text[]`. Drizzle-kit generated file, checked in; journal `when` strictly increasing; `migrations-journal-order.ratchet.test.ts` green.
6. **Stage.** Every schedule the extraction writes carries `stage` and `stage_source`: a valid model stage is written with `stage_source = 'model'`; a missing or invalid value is filled by the stage guard (AC 7). This holds **only while the stage switch is on** (AC 19); with it off no stage is written. Existing `normalizeExtractedTime` stays on every time (PR 268, `warnDroppedScheduleTimes`).
7. **Stage guard (pure, `packages/domain`).** For one event's rows, a row whose model stage is missing or not one of the six gets the title-rule stage (`classifyEventStages`, Story 11.5) with `stage_source = 'rule_v2'`; a row with a valid model stage is never changed by the guard. (Owner answer, this session.)
8. **Stage carry-over and protection.** The merge copy (`merge-events.ts`), `mergeSchedules` (`set-event-primary-post.ts`) and the correction path carry `stage` and `stage_source` and never overwrite `stage_source = 'moderator'`. `mergeSchedules` lets a new model stage replace a stored stage whose source is `default`, `model` or `rule_v2` (owner answer, this session); additive mode (stub repeat) replaces only a `default` source. With a merge test. A **new** schedule row inserted by the correction path gets the title rule with `stage_source = 'rule_v2'` (owner 2026-12-14, gate item 8); existing rows keep their stage and source (the correction UPDATE does not touch them); nothing writes `moderator` in this story, the protection is for its first writer. Copying a stored stage (the merge copy) is always on; every write of a **new** stage decision (model stage, guard fill, `mergeSchedules` patch, correction new row) is governed by the switch (AC 19).
9. **Facts.** `prizes` and `promos` are written as typed `jsonb` items exactly as the RC schema returns them, through Drizzle like `links`; `inclusions` as `text[]`; `is_free` from `isFree` with the free-cue check (owner 2026-12-14, gate item 1): `isFree: true` is stored only when the caption has a free cue (the POC `FREE_CUE` rule), otherwise `null`; a model `false` or absent value stays `null`. Read back with a reader that accepts both an array and the double-encoded string (BUG-063).
10. **Naming, audience and mode.** `core_event_name`, `activity_type`, `registration_audience`, `participation_mode` are written from the post-extraction call; an unknown value is stored as null, never guessed. They are enrichable like other event fields on a high-confidence match (new non-null value replaces unless a correction named the field; additive only fills). **Exception, `event_tiers`** (owner 2026-12-14, gate item 7): unioned by case-insensitive label, the stored price wins on a collision, left alone when a correction named `eventTiers`; additive mode only adds labels that are missing. A one-tier or empty new reading never removes stored tiers.
11. **Tiers (`EventTier`, PRD 4.23).** Written into `events.event_tiers` only when an event has two or more tiers. Code rules, no prompt change: a tier whose price text is over 20 characters is rejected; options with a repeated label collapse to one; `fromPrice` = lowest positive `PUBLIC` amount (`VENDOR`, `SPONSOR`, unpriced and non-positive never set it; derived by a pure function, not stored); `lowConfidence` when the amount does not appear in the caption text; a multi-event option named `GENERAL` counts for every event; `MIXED` audience never decides a card date (already enforced by `computeDisplayFlags`, test that the 11.4 wiring does not break it).
12. **Locations.** A location item the answer names that was not in the input is ignored. Keywords and country code are written as today (event and every schedule location are sent: owner answer, this session); the country-consensus fill and the keywords normalisation stay.
13. **`isMainSchedule`.** Nothing reads the model's value as a source of `is_main_schedule` or `is_display`; `computeDisplayFlags` stays the only source. A test proves a payload with every `isMainSchedule: true` produces the same stored flags as one with `false`.
14. **Never exposed.** `coreEventName`, `activityType`, `registrationAudience`, `participationMode` appear in no `.graphql` type, `packages/ui` or `apps/web` source (`event-matching-inputs-not-exposed.ratchet.test.ts` stays green; the moderator preview carries them as raw JSON only).
15. **Best effort.** Each part of the second call (locations, naming, audience and mode, tiers) is validated separately; a failed, timed-out or unusable part leaves the others and the extraction (AD-52); the function never throws; one greppable log line per call with counts only (no caption, name or URL).
16. **Moderator re-extract preview.** The preview job runs the same second call and carries its results in the raw events to Apply (as `locationCountryCode` already travels), so Apply (28 s, no model call) writes the same facts, names and tiers as ingestion.
17. **Live smoke (not a gate).** Runs with the stage switch on in the local run (the smoke checks the writes the switch guards) and reports the audience values for owner review before Task 7.2 wires them into the reader (gate item 2). A handful of real posts through the production path on the owner's key, after the owner's go-ahead naming the exact request count: stage present, facts stored, second-call parts validated separately, no output-cap hit, requests counted with `quota-budget.mjs`. Only counts are reported.
18. **Docs.** `docs/infrastructure/2-backend.md` (request count per post, the second call, the stage switch) and `docs/infrastructure/extraction-accuracy-eval.md` (prompt owner, fingerprint ratchet) updated in the same change (CLAUDE.md section 4 does not apply: no service, queue, Lambda or provider changes).
19. **Stage switch (gate item 3; decided by the supervising session under the owner's delegation, the owner may still correct it).** New posts keep stage `event` until the owner switches stage writes on.
    - **The switch:** environment variable `STAGE_WRITES_ENABLED`, read in `apps/backend/src/env.ts` as `process.env.STAGE_WRITES_ENABLED === 'true'` (field `stageWritesEnabled`), so **unset or any other value is off**; passed to the AI-processor Lambda and the API Lambda (the two that build or write schedules from an extraction or a correction) by `apps/infrastructure/lib/festgrid-backend-stack.ts` as `process.env.STAGE_WRITES_ENABLED || 'false'`, in the pattern of `CURSOR_EXTRACTION_ENABLED`; the owner switches it on by setting the repository variable and redeploying. The dev mirrors how the deploy workflow forwards the existing variable.
    - **Off:** the extraction message carries no `stage` and no `stageSource` (the model's stage values are discarded, the stage guard does not run), so insert, `mergeSchedules` and the moderator Apply write nothing and the columns keep their defaults (`event`, `default`); a correction-inserted row gets the defaults, not `rule_v2`. One log line per post with counts only (`stage_writes=off`, number of non-`event` model stages discarded), so the owner can see what a switch-on would change. No non-`event` stage is written by any path.
    - **On:** AC 6, 7, 8 as written.
    - **Not governed by the switch (unchanged):** copying a stored stage in `merge-events.ts`; the prompts and the main call (they still ask for `stage`, the schema is frozen); the facts, names, audience, mode and tiers writes; `computeDisplayFlags` and `refreshEventDerivedFields`; the fingerprint ratchet and the request lock.
    - **No backfill on switch-on:** posts extracted while it was off keep `event`; stored active events get stages from the Story 11.11 backfill (title rule), or by a moderator re-extract.
    - **Tests:** off writes no non-`event` stage on any path (insert, enrich with `mergeSchedules` insert and patch, merge copy of a default row, correction new row, Apply); an unset variable is off; on writes as AC 6 to 8 say; the stack test asserts the variable on both Lambdas with default `'false'`.

## Tasks / Subtasks

Pull request plan (owner, 2026-12-14, gate item 6): **PR A** = Tasks 1, 2, 3 and 7.1 (closed lists, pure domain functions, migration and schema, typed reader; no prompt change, no behaviour change on new posts). **PR B** = Tasks 4, 5, 6 (incl. 6.5, the switch), 8, 9, 10, 11, and Task 7.2 as a commit added only after the smoke review. The owner merges both and times B; B ships with the switch off.

- [x] **Task 1: Preflight (AC 1, 2, 4)**
  - [x] 1.1 Branch from current `master` (merge `origin/master` before every push). Work in the main checkout, never a worktree.
  - [x] 1.2 Read the arg parsers before running any POC script: `dump-rc.ts`, `rc-fingerprint.ts` take no arguments and make no Gemini call (offline). Never run `tier-call-event-v3.ts` or `merge-call-v4.ts` without reading the parser first (`--dry-run` handling differs; a trailing `--dry-run` once ran 20 real calls).
  - [x] 1.3 Re-verify offline the four fingerprints from the gitignored dumps `private/prompts/RC.*`, `M4-S.*`, `M4-X.*`, `M3-T.*` (done at story creation: S, X and tier match; RC matches once the dump's publish date `2026-11-20` is replaced by `2026-12-10`). Never regenerate the dumps by editing a prompt.
  - [x] 1.4 Read-only production counts (no writer credential): rows with a non-null `prizes` or `promos` (expected 0). Record counts only.
- [x] **Task 2: Shared types and domain (AC 7, 9, 10, 11, 12) in `packages/domain` and `packages/shared-types`**
  - [x] 2.1 Closed lists `REGISTRATION_AUDIENCES`, `PARTICIPATION_MODES`, `ACTIVITY_TYPES` (8 values), `PRIZE_KINDS`, `PROMO_KINDS` once (shared-types for the two columns' CHECK lists; extensionless relative imports; verify `pnpm --filter web build`).
  - [x] 2.2 `guardScheduleStages(rows)` (AC 7), 100% tests with made-up titles.
  - [x] 2.3 `EventTier` type, `decideEventTiers` (AC 11: 20-character price text, repeated label, two-or-more rule, `lowConfidence`, `GENERAL`), `computeFromPrice`, amount parser (`Rp 200.000`, `IDR 35K`, `Gratis`, ranges rejected by the 20-character rule). **Do not port `tier-options.mjs` as is**: it still has kind `CATEGORY` and no `VENDOR`/`SPONSOR` audience; the rules come from PRD 4.23 and this story.
  - [x] 2.4 Result validators for the second call (each part separately), `GeminiEventPayload` / `GeminiSchedulePayload` / `ExtractedEventMessage` / `EventInsertValues` / `ScheduleInsertValues` gain the new optional fields (absent keys keep old queue messages valid).
  - [x] 2.6 `isFreeSupportedByCaption(caption)` / the free-cue rule from the POC `FREE_CUE` (gate item 1), pure, tested with made-up captions (cue present, absent, `Rp 0`, a negated mention is out of scope and recorded).
  - [x] 2.5 Barrel exports and `public-api.test.ts`; coverage stays 100% (`pnpm --filter @festgrid/domain test`).
- [x] **Task 3: Migration and schema (AC 5)**
  - [x] 3.1 `packages/database/schema.ts`: `prizes`, `promos` jsonb; `eventTiers` replaces `priceTiers`; two new columns with CHECKs. Generate with `pnpm run generate` (a rename needs the interactive prompt; if drizzle-kit cannot express it, `--custom` with hand SQL and a snapshot that matches `schema.ts`: confirm a following `generate` reports no changes). No `--` before the flags.
  - [x] 3.2 SQL: `ALTER COLUMN prizes TYPE jsonb USING` a conversion that keeps any stored string as `{"kind":"OTHER","value":<text>}` (same for `promos`); `RENAME COLUMN price_tiers TO event_tiers`; add the two columns and named CHECK constraints. Header comment: table rewrite lock on `events`, the generated-columns note of 11.13 does not apply (no schedule column changes).
  - [x] 3.3 Apply to the local database twice (second is a no-op), record the timing in the Dev Agent Record. Update `refresh-event-derived-fields`, `event-derived-fields-input.ts`, `schedule-display-columns.test.ts` and every reader of `priceTiers` / `prizes` / `promos` (grep shows `event-derived-fields-input.ts`, `schedule-display-columns.test.ts`, `schema.ts`; re-grep).
- [x] **Task 4: Main prompt (AC 1)**
  - [x] 4.1 Replace the text and schema in `production-extraction-variant.ts` with the RC text. Source of truth for words: the tracked POC scripts `arms-rc.ts` (on `arms-placement.ts` arm `G-end`) and the local dump `RC.system.txt`. Keep the production interpolations (publish date, max events, glossary, enums). Match JSON key **order** of `RC.schema.json` (the compact serialization is order sensitive: the ratchet, not the eye, is the judge). `maxOutputTokens: 8192` on the variant.
  - [x] 4.2 Update `extracted-event.schema.ts` (AJV, `additionalProperties: false` is load-bearing: a new field not declared there is silently dropped): `stage` (string, optional; the guard validates the value), `prizes`, `promos`, `inclusions`, `isFree`.
  - [x] 4.3 Regenerate the request-lock fixtures (`__fixtures__/extraction-request-lock/*`) with the gate reference; the `GEMINI_MAX_OUTPUT_TOKENS=4096` case now yields 8192 (variant wins). Keep `extraction-variant-checks`, `extraction-prompt-single-place.ratchet.test.ts` and the eval workflow `paths` consistent (new prompt file added to both, AC 4).
- [x] **Task 5: Post-extraction call (AC 2, 3, 12, 15)**
  - [x] 5.1 New module(s) in `apps/backend/src/lib/ai-processor/`: frozen S, X and tier texts and schemas (committed source: `merge-call-v4.ts` and `tier-call-event-v3.ts`; copy, never reword), request builders (user content shapes as in `merge-call-v4.ts`), `maxOutputTokens` formulas (S `min(8192, 2048 + 200 * items) + 1500`, X `min(8192, 2048 + 200 * items) + 600`, tier 1500), country hint pinned to `ID` (owner 2026-12-14, gate item 11; `DEFAULT_COUNTRY_CODE` defaults to `ID`, another value renders an ungated sentence and the ratchet pins `ID`).
  - [x] 5.2 Orchestrator `runPostExtractionCall(events, context)`: arm choice by event count, tier call only for two or more events and never on the stepped path, per-part validation and application, best-effort, one log line, a **20 s timeout per call, tier call included** (owner 2026-12-14, gate item 12; a timeout counts as a failed part; measure the durations on the smoke posts and record them). Inputs: caption, event names, per-event `ticketPrice` strings (distinct schedule values), location items (event and schedule locations, as production sends today).
  - [x] 5.3 Replace the three callers (`process-ai-job.ts`, `process-extraction-step.ts`, `generate-reextraction-preview.ts`); delete `generate-location-keywords.ts` and its test; keep `fillCountryFromConsensus` behaviour (move with its tests).
  - [x] 5.4 Check the multi-subscriber quota path (`process-ai-job.multi-subscriber-quota.test.ts`) and the AI-processor Lambda timeout cover 3 sequential requests.
- [x] **Task 6: Writes (AC 6, 8, 9, 10, 11, 13, 19)**
  - [x] 6.1 `transform-gemini-response-to-event-info.ts`, `build-event-insert-values.ts`: stage, `stage_source`, facts, names, audience, mode, tiers through the message and into the insert values (queue messages without the keys stay valid).
  - [x] 6.2 `write-ingestion-decision.ts` / `insertEventWithPrimaryPost`: new columns written on insert (spread already carries them); `ENRICHABLE_EVENT_FIELDS` gains the new event fields (tiers: the union rule of AC 10, gate item 7); `mergeSchedules` stage rule (AC 8) incl. the insert branch; `merge-events.ts` schedule copy carries `stage`, `stage_source` (explicit column list); correction path (a new row gets `rule_v2`, AC 8; existing rows untouched).
  - [x] 6.3 Audit and test AC 13: `isMainSchedule` in `transform-gemini-response-to-event-info.ts`, `map-extraction-payload-to-proposed-correction.ts`, `build-reextraction-preview.ts`, `validate-correction-consistency.ts` (the preview form still carries it; it is ignored on submit): leave with a test, or stop passing it.
  - [x] 6.4 Moderator preview/Apply (AC 16): raw-event fields, `apply-post-reextraction.ts` pairing keeps stage rules.
  - [x] 6.5 **Stage switch (AC 19, gate item 3).** `stageWritesEnabled` in `env.ts` (`=== 'true'`); the one decision point where a message is built (`buildExtractedEventMessage` / the transform, shared by the AI processor, the stepped path and the moderator Apply) drops `stage` and `stageSource` and skips the guard when off, and counts the discarded non-`event` values for one log line; the `submitCorrection` new-row stage reads the same flag; `STAGE_WRITES_ENABLED` passed to the AI-processor and API Lambdas in `festgrid-backend-stack.ts` with default `'false'` (mirror how `CURSOR_EXTRACTION_ENABLED` is forwarded by the deploy workflow), stack test; tests off/on for every path of AC 19. Independent of Tasks 4 and 5: the ratchet, the fixtures and the prompts do not read the flag.
- [ ] **Task 7: Reader wiring (gate item 2, owner 2026-12-14, AC 9)**
  - [x] 7.1 (PR A) Forced by the migration: replace `stringsToPrizeFacts` / `stringsToPromoFacts` by a typed read of the jsonb items (array or double-encoded string).
  - [ ] 7.2 (PR B, added after the smoke review) Wire `registration_audience` and `event_tiers` into `buildDisplayFlagInput` and `buildHighlightFacts`, once the owner has seen on the smoke posts (counts and values only, no captions or names) that the audience values look right. Without the smoke go-ahead this task stays open and is listed in the Dev Agent Record. Note the effect: a `VENDOR` or `SPONSOR` audience removes the event from every list reader (AD-58 Rule 2), whether or not the stage switch is on.
- [x] **Task 8: Free-cue check (gate item 1, owner 2026-12-14)** apply the Task 2.6 rule when writing `events.is_free`: `true` only with a cue in the caption, otherwise `null`. The caption is available at message-building time (AI processor, step path, preview); the Apply path (no caption) carries the value the preview computed, as `childrensDataMatch` and the registration options already do.
- [x] **Task 9: Tests (all ACs)** see Testing Requirements; row-count ratchet clean.
- [ ] **Task 10: Live smoke (AC 17)** only after the owner's written go-ahead with the exact request count.
- [x] **Task 11: Docs and hand-off (AC 18)** infra docs; Dev Agent Record lists documents that need a change but are not edited here (spine AD-58/59/60/61 status lines, PRD markers 3.1, 4.1, 4.23, FR137/FR141, `project-context.md` "Planned changes" block, `backend-database.md` rule for the fingerprint ratchet); migration lock statement and timings; open items.

### Review Findings

Code review 2026-12-14 (`dbbe6db3..HEAD`, three layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor; each read the four rule files).

- [x] [Review][Decision] RESOLVED (owner 2026-12-14: accept the window; the owner merges PR A at low traffic and times it; no code change) Migration 0110 breaks the old Lambdas between the migration and the deploy (high) — `price_tiers` is renamed and `prizes`/`promos` change type, but `ci.yml` runs `db-migrate` before `deploy-infrastructure`, and the old bundle runs `db.select().from(events)` in 14 places (`merge-events.ts`, `resolvers.ts`, `set-event-primary-post.ts` and others), which lists every column. Until the new bundle is live those reads fail with "column price_tiers does not exist". Options: (a) accept the window of a few minutes and have the owner merge PR A when traffic is low; (b) expand then contract (add `event_tiers`, keep `price_tiers` one release, drop it in a later migration; the `text[]` to jsonb retype has no such path, so it would need new columns too). Nothing in the story records either choice. [packages/database/migrations/0110_extraction_facts_tiers_audience_mode.sql]
- [x] [Review][Defer] DEFERRED (owner 2026-12-14: defer to backlog) Model-written text is stored with no code check for contact data (medium) — the prompts say never write a phone number, email or link into prizes, promos, inclusions, tier labels or conditions, and `coreEventName`; the code only trims and caps. `carriesPhoneNumber` exists. Options: drop an item that carries a number or email, or leave it to the prompt (the prompt is frozen, so code is the only lever). [packages/domain/src/events/extraction-facts.ts, event-tiers.ts, transform-gemini-response-to-event-info.ts]
- [x] [Review][Decision] RESOLVED (owner 2026-12-14: the owner confirms on master before merging; no action here) Definition of Done: the Dev Agent Record lists 28 backend and 5 infrastructure test failures "in files this story does not touch"; one is `ci-wiring` ("ci.yml has no job ci"), and this diff edits `ci.yml`. Confirm they are red on `master` too, or fix. Not re-run by the review.
- [x] [Review][Patch] FIXED 2026-12-14 (`failureReason` logs the error class name; timeout error is named `TimeoutError`; new test) Failure logs carry error text (AC 15, counts only) — `String(error).slice(0, 160)` can hold a snippet of the model's unparseable JSON or an echoed request body. Log the error class name or a reason code. [apps/backend/src/lib/ai-processor/post-extraction-call.ts:271,323,334]
- [x] [Review][Patch] FIXED 2026-12-14 (both env values pinned and restored; root from `__dirname`; fingerprints unchanged; verified passing with `MAX_EXTRACTED_EVENTS_PER_POST=3` set) The fingerprint ratchet depends on the environment — the rebuilt main request embeds `MAX_EXTRACTED_EVENTS_PER_POST` (default 10, read from `process.env`), so a developer or CI value other than 10 gives a false fingerprint failure; `REPO_ROOT` uses `process.cwd()` and only works from `apps/backend`. Pin the env value inside the check (as `build-gemini-request.request-lock.cases.ts` does) and derive the root from `import.meta.url`. [apps/backend/src/lib/ai-processor/extraction-fingerprint-check.ts:52]
- [x] [Review][Patch] FIXED 2026-12-14 (owner decision: write path only, `boundExtractedFacts` in `extraction-facts.ts` keeps the first 6 prizes, promos and inclusions and cuts inclusions at 40, prize and promo values and promo conditions at 80 with `slice`; readers of stored rows unchanged; tests with before and after examples) Cap the model's list lengths and value lengths in code — prizes, promos and inclusions are bounded by the prompt only (6 entries, 40/80 characters). [packages/domain/src/events/extraction-facts.ts, transform-gemini-response-to-event-info.ts]
- [x] [Review][Defer] DECIDED 2026-12-14 (owner): look at the live smoke first; `event-tiers.ts` is not changed now. On the smoke (after the owner's go-ahead with the request count) count how many parsed tier amounts are below 1000 and how many tiers have `lowConfidence` wrongly false because a bare number such as a quota matched; apply the two changes only if any appear, and ask the owner before applying. Count recorded: not yet (smoke not run). If the smoke does not run before the PR, this stays an open item; the story stays in-progress until the count is recorded. Tier amount sanity (unverified by the review, confirm first) — a price text such as "Rp 50.00" or "Rp 1.5" can parse to 50 or 1.5 and become `fromPrice`; `captionStatesAmount` accepts any bare number in the caption ("5K", "100 peserta"), so `lowConfidence` can be wrongly false; `parseTierAmount` reads only the leading amount of a range. [packages/domain/src/events/event-tiers.ts]
- [x] [Review][Patch] FIXED 2026-12-14 (consensus counts and fills only the sent strings) `fillCountryFromConsensus` fills a country for locations beyond the 80-string cap that were never sent; iterate the sent entries only. [apps/backend/src/lib/ai-processor/post-extraction-call.ts]
- [x] [Review][Patch] FIXED 2026-12-14 (gate and deliverables boxes, Completion Status; the absent AC 11 `MIXED` wiring test is recorded here as belonging to the open Task 7.2) The story file is stale — Completion Status still says the gate is pending (the owner approved on 2026-12-14); the Pre-Coding gate and Deliverables Checklist boxes are unchecked although the tasks are done; and AC 11's test that the wiring keeps `MIXED` from deciding a card date is absent (it belongs to the open Task 7.2: record that). [this file: Pre-Coding Approval Gate, Deliverables Checklist, Completion Status]
- [x] [Review][Defer] A timed-out Gemini request is not cancelled (`withTimeout` only races a timer), so it still spends quota and the tier call can start while arm X is in flight — deferred, same pattern as the keywords call it replaces. [apps/backend/src/lib/ai-processor/post-extraction-call.ts]
- [x] [Review][Defer] Two events of one post with the same name get the same tier options, and a duplicate name repeats in the tier call's enum (the frozen schema builder does not dedupe, arm X's does) — deferred, rare and the tier schema is frozen. [apps/backend/src/lib/ai-processor/post-extraction-prompts.ts, packages/domain/src/events/event-tiers.ts]

Dismissed as noise or decided (13): Task 7.2 comment "not read yet" (the task is open on purpose, owner gate); stage replacement by a later post (owner decision 2026-12-13: default, model and rule_v2 may be replaced); repeated tier label collapse (owner rule); empty array as unfilled (handled by `isUnfilledValue`); image-only "Gratis" poster gets no `isFree` (owner gate item 1: null without a caption cue); deploy-supplied `GEMINI_MODEL` not seen by the ratchet (recorded, gate item 9); enrichment overwrite by weaker posts (by design, AD-30); `merge-events.ts` fact copy; arm S/X chosen by event count; `loadBackendEnv` per event; unescaped caption in the frozen prompt template (as gated); fixture newline and unrelated file noise; test-row cleanup (no evidence).

## Dev Notes

### Architecture and technical constraints

- **AD-61 / FR141:** a prompt or schema change needs the gate; this story ports gated prompts byte for byte. If production cannot match a fingerprint, **STOP and ask the owner**; never edit a prompt or schema to make a hash fit. A code rule that leaves text and schema identical needs no gate.
- **AD-60 (and its 2026-12-12 amendment):** S, X and tier v3 replace the keywords call; tiers are `EventTier`; storage `events.event_tiers`; `coreEventName` and `activityType` are matching inputs only. **AD-58:** stages are written here, flags by `computeDisplayFlags` (done, 11.13). **AD-32:** every Gemini call goes through the injected `callGemini` / `callVendor`. **AD-52:** best effort and failure recording. **AD-30 Rule 5:** grouping rule (4) unchanged.
- **Rule: a new field never goes into the main call** (package section 2). The slide map is NOT merged into the tier call (package section 10); no cover-per-event, no OCR phone or slide index; Story 11.17 stays unused; the caption detector (AD-56, Story 12.8) is the only phone source.
- **Package boundaries.** Pure logic (`guardScheduleStages`, `decideEventTiers`, `computeFromPrice`, validators, closed lists) in `packages/domain` (sub-folder `events/`, entity-specific) with 100% tests, no DB, ORM, Node-only module or React. DB writes, prompt texts, request builders and the orchestrator in `apps/backend`. The two closed lists the database CHECKs use live in `packages/shared-types`. ajv only in `apps/backend`; no zod; no state management; no `packages/ui` change.
- **Data scripts and harness:** not used (no backfill here; Story 11.11 backfills).
- **Three-queue architecture:** unchanged. The new fields ride on the existing `DataIngestionQueue` message (optional keys; a message enqueued before deploy stays valid).
- **No loader category.** No async UI. **State category.** None (no web change). **Analytics.** None (AD-5 not triggered). **i18n.** None (no user-facing string; no locale key). **External service.** No new service, so no `SETUP_WALKTHROUGH.md` step (the Gemini key and model already exist).
- **jsonb trap.** `events.links` is stored as a jsonb string holding the array (drizzle/postgres.js double encoding). `prizes`, `promos` and `event_tiers` written "through Drizzle like `links`" have the same shape: read them only through Drizzle and a tolerant reader (array or string); any raw SQL over them unwraps with `#>> '{}'` first (Story 11.11 needs this). The migration's `USING` conversion produces a real jsonb array: the reader accepts both.
- **Test conventions.** Backend tests: rebuild `packages/domain` and `packages/database` dist before running; run through `run-check.ts` of the ritual tooling when run by the orchestrator, never raw `pnpm`; the row-count ratchet fails the run if a test leaves rows. Fixed clocks where a clock is read. Fictional fixtures only (placeholder names such as "Event A", "Band A"; no real captions, names, URLs or phone numbers in any committed file).
- **Never merge by hand; a merge to master deploys production.** The diff holds a migration, so the owner merges. No production write, no writer credential, no AWS.

### Frozen artefacts (recorded 2026-12-13, verified offline at story creation)

| Call | Text source in git | Serialization hashed | Fingerprint | `maxOutputTokens` |
|---|---|---|---|---|
| Main RC | `arms-rc.ts` on `arms-placement.ts` (`G-end`), built on the production prompt | system text; compact `JSON.stringify` of the built request's `responseSchema`; publish date `2026-12-10`, 10 events | `85f1129049f7bb5d+7df66da1030dea3f` | 8192 |
| Second call, arm S | `merge-call-v4.ts` | system file; schema `JSON.stringify(schema, null, 1)` | `3bd6da4070ff18cb+159dd9255bc2d937` | formula, see Task 5.1 |
| Second call, arm X | `merge-call-v4.ts` | same, placeholders `<event name 1>`, `<event name 2>` | `fcab594fe65d8479+198d082ed20a5fa7` | formula |
| Tier call v3 | `tier-call-event-v3.ts` | same, placeholders and `GENERAL` in the enum | `b1c3e3ce67c8617f+bfacd2f54dd6ec37` | 1500 |

Model `gemini-3.5-flash-lite`. The model ID is read in `apps/backend/src/env.ts` (`GEMINI_MODEL` default) and passed by `apps/infrastructure/lib/festgrid-backend-stack.ts` (`GEMINI_MODEL: process.env.GEMINI_MODEL`, no literal). The ratchet scans those two files (and any workflow that assigns it); the value the deploy environment supplies is outside the repository. **Verified read-only by the supervising session on 2026-12-14 (gate item 9, not owner-confirmed):** no `GEMINI_MODEL` variable or secret exists in the GitHub Production or Preview environments or at repository level, so the deployed model is the code default `gemini-3.5-flash-lite` (`env.ts`, line 337), the frozen one. If a `GEMINI_MODEL` value is ever added, the repository ratchet cannot see it: say so in the Dev Agent Record. A per-call `model` override exists in `gemini-client.ts` (`request.model ?? env.geminiModel`): the four calls must not set one.

Facts found at story creation that the dev must respect:

- The dump `RC.system.txt` was built with publish date `2026-11-20`; the recorded fingerprint used `2026-12-10` (`rc-fingerprint.ts`). Both verified: swapping the date gives `85f1129049f7bb5d`. The ratchet test therefore builds the request with `publishedAt: '2026-12-10T00:00:00Z'` and the default 10-event cap.
- The glossary (`renderEventCategoryGlossary()`, `packages/shared-types/src/event-category-definitions.ts`) and the enums (`EventType`, `EventCategory`, `DayOfWeek`, `POST_GROUPING_REASONS`, `POST_PLAN_SLIDE_ROLES`) are inside the hashed text and schema. Changing any of them later fails the ratchet by design (a gate run is then needed).
- The frozen location prompt hard-codes the home country `"ID"`; production's builder interpolates `DEFAULT_COUNTRY_CODE` (default `ID`). Only the `ID` rendering matches the fingerprint.
- Production's keywords call used `Math.min(8192, 2048 + 200 * sent)` and a 10 s timeout; the gated second calls had no timeout in the POC; owner 2026-12-14: 20 s per call, tier call included.

### Current state of the files this story changes (read at story creation, against `c29689fe`)

| File | Today | This story changes | Must be preserved |
|---|---|---|---|
| `apps/backend/src/lib/ai-processor/production-extraction-variant.ts` | production prompt and schema, no `maxOutputTokens`, no stage or facts | RC text and schema, `maxOutputTokens: 8192` | env-lazy builder shape, `validationSchema` identity (asserted by test), glossary before publish date (AD-44 Rule 4) |
| `apps/backend/src/lib/ai-processor/build-gemini-request.ts` | builds request from the variant; image blur and fetch logic | nothing expected beyond what the variant implies | byte-exact request for same inputs (lock fixtures change on purpose) |
| `apps/backend/src/lib/ai-processor/generate-location-keywords.ts` | one batched text-only call; event and schedule locations; 10 s timeout; consensus country fill; never throws | **deleted**, replaced by the post-extraction module | best-effort contract, `normalizeLocationKeywords`, `normalizeCountryCode`, 80-string cap, log style |
| `apps/backend/src/lib/ai-processor/process-ai-job.ts` | calls `generateLocationKeywords(events, {callGemini: callGeminiSeam, subscriberUserIds, sourceText, postId})` after truncation | calls the new function (single/multi arm choice) | cap truncation, per-event loop, audit log, quota path |
| `apps/backend/src/lib/ai-processor/process-extraction-step.ts` | calls it per step for `fresh` events | S or X per step, no tier request, options discarded | lease, ordinal reservation, event dedupe by key |
| `apps/backend/src/lib/ai-processor/generate-reextraction-preview.ts` | keywords for preview events, always regenerated | the new call; raw events carry the results to Apply | write-free preview, caption never kept |
| `apps/backend/src/validation/extracted-event.schema.ts` | AJV, `additionalProperties: false`, no stage or facts | declare new fields | strict mode, no `maxItems` on `events` |
| `packages/domain/src/events/types.ts`, `transform-gemini-response-to-event-info.ts`, `build-event-insert-values.ts` | `isMainSchedule` passed to the message then ignored on insert; `normalizeExtractedTime` | new fields through message and insert values | `normalizeExtractedTime`, `isMainSchedule: false` on insert, privacy guards (children's data, private contact) |
| `apps/backend/src/lib/events/set-event-primary-post.ts` | `mergeSchedules` patches an explicit field list, inserts new rows with `isMainSchedule: false`; `ENRICHABLE_EVENT_FIELDS` has 8 fields | stage rule, new event fields | additive mode, protected fields, calendar-addition guard on delete, refresh at the end |
| `apps/backend/src/lib/events/merge-events.ts` | copies a loser schedule with an explicit column list (no stage) | adds `stage`, `stage_source` | explicit list, never writes `display_*`, undo writes no schedule |
| `apps/backend/src/schema/resolvers.ts` (`submitCorrection`) | updates and inserts schedule rows from the input; ignores `isMainSchedule`; calls refresh | a new row gets the title-rule stage when the switch is on (AC 8, 19) | auth guards, `locationKeywords` clearing, refresh in the transaction |
| `apps/backend/src/lib/events/refresh-event-derived-fields.ts`, `event-derived-fields-input.ts` | stored-row reader turns `text[]` into `OTHER` facts; audience `undefined`; tiers `[]` | typed read of jsonb; audience and tiers per gate item 2 | row lock, one-writer rule, idempotence |
| `packages/database/schema.ts` | `prizes`, `promos` `text[]`; `priceTiers` jsonb | see AC 5 | generated `display_*` columns declared as plain columns |
| `.github/workflows/extraction-accuracy-eval.yml`, `extraction-prompt-single-place.ratchet.test.ts` | cover the main prompt file | cover the new prompt file(s) | the ratchet's meaning |

### Data Type Compatibility & Migration Requirements

| Field | Source | Database | TypeScript | GraphQL |
|---|---|---|---|---|
| `schedules.stage`, `stage_source` | RC schema (six values); guard | exist (0106, CHECKs) | `ScheduleStage`, `ScheduleStageSource` | `Schedule.stage` exposed by 11.13; `stage_source` never |
| `events.prizes`, `promos` | RC items `{kind, value, isTotal?}` / `{kind, value, conditions?}` | `text[]` to **jsonb** (0110) | `PrizeFact[]`, `PromoFact[]` (domain, `highlight-facts.ts`) | not exposed |
| `events.inclusions`, `is_free` | RC | `text[]`, `boolean` (exist) | `string[]`, `boolean` | not exposed |
| `events.core_event_name`, `activity_type` | second call | exist, `text` | `string \| null`; `activity_type` closed list of 8 in domain, no CHECK | **never** |
| `events.registration_audience` | second call | **new** `text` + CHECK (4) | closed list in shared-types | **never** |
| `events.participation_mode` | second call | **new** `text` + CHECK (6) | closed list in shared-types | **never** |
| `events.event_tiers` | second call (`options`) + code | `price_tiers` jsonb **renamed** | `EventTier[]` (PRD 4.23: `price` is a number, `lowConfidence` boolean) | not exposed (Story 12.6 exposes) |

- **Mismatches found.** (a) `prizes`/`promos` are `text[]` but the frozen RC returns typed objects: the migration. (b) `price_tiers` name differs from the spine: the rename. (c) The RC schema's `isMainSchedule` stays required while production ignores it: no change possible (frozen). (d) `EventTier.price` is a number with no currency; the model returns text such as `Rp 200.000`: the parser keeps only IDR amounts and leaves a non-IDR amount without a price (assumption, listed for the owner with gate item 5 in the Dev Agent Record if the POC data shows another currency). (e) The moderator preview JSON carries the new keys; the GraphQL type for it is a JSON scalar (verify: no `.graphql` field named after a matching input).
- **Backward compatibility and rollout.** The migrator runs before the Lambdas deploy; old code never reads `event_tiers`, `registration_audience`, `participation_mode`, and its `prizes`/`promos` reads are the new reader after this story (nothing wrote them before). Old queue messages lack the new keys: absent keys mean "none". Web is unaffected (no field exposed). Table rewrite: `ALTER COLUMN ... TYPE` rewrites `events` under an ACCESS EXCLUSIVE lock; record the local timing and the production row count (read only) in the Dev Agent Record; the owner decides when to merge.
- **Verification.** Migration applied twice locally; `migrations-journal-order.ratchet.test.ts`; `USING` conversion test on a row holding a stored string; reader test for array and string forms; CHECK rejection tests; ratchets of AC 4 and 14.

### Architecture & UX Gate Findings

Gate 1 and Gate 3 are taken from `epic-readiness/epic-11-readiness.md` (`swept: true`, 2026-11-27) and not re-run by subagents; Gate 2 and the lightweight guard were reasoned in this session without a subagent (this session had no instruction to spawn one).

- **Gate 1 (architecture and infrastructure): no gap.** No IaC change: the call runs in the existing AI-processor Lambda through the injected `callGemini` (readiness: "the merged call reuses the injected `callGemini`, which already goes through `callVendor`"). No new queue, Lambda, endpoint or vendor. Carried corrections: AC-5 (the request-level `maxOutputTokens` already exists in `build-gemini-request.ts`: "re-size", not "add"); the `GEMINI_MODEL` stack passthrough is the one infrastructure touchpoint and is only scanned by the ratchet. One consequence to verify, not a gap: three sequential requests per multi-event post inside the Lambda's timeout (Task 5.4).
- **Gate 2 (UI complexity and reusability): no gap.** No component, hook, route or visible string; the moderator preview carries raw JSON only. `DESIGN.md`, `EVENT-CARD-DESIGN.md` and `EXPERIENCE.md` were not loaded because no visual surface changes. The card-date and label hazard (until Stories 11.14 and 11.25) is held back by the stage switch (AC 19), not by a UI split.
- **Gate 3 (foundational dependencies): no gap.** Dependencies exist and are done: the columns (11.3), the title rule (11.5), the seam (11.1), `computeDisplayFlags` and `refreshEventDerivedFields` (11.13), the data-script harness (0.55, unused here). The replay gate tool (11.2) is not needed: the first release is gated by the POC gates (AD-61 amendment), and the ratchet records its fingerprints.
- **Lightweight guard.** Nothing in this scope was missed by the sweep: no new external service, no new table (columns only), no new infrastructure dependency. The one new infrastructure touch is an environment-variable passthrough for the stage switch on two Lambdas (no new resource, queue or permission; same pattern as `CURSOR_EXTRACTION_ENABLED`), asserted by the stack test. The sweep-level hazard (card dates) is handled by that switch rather than split into a story.

### Owner answers recorded at story creation (2026-12-14)

1. **Location input:** keep production's (event location and every schedule location). The frozen location prompt text is unchanged; the item list can be a little longer than in the gated run.
2. **Stage guard:** a missing or invalid model stage is filled by the title rule with `stage_source = 'rule_v2'`.
3. **Re-extract:** a new model stage may replace `default`, `model` and `rule_v2` stages, never `moderator`.
4. **Stepped path:** arms S and X per step, no tier request; `generate-location-keywords.ts` is deleted.

### Gate decisions (owner, 2026-12-14; replaces the first version's "Open items for the owner")

Items 1 to 6 were the decisions file's "not decided" list; 7 to 12 were found while creating the story. All are decided except item 3 (decided by the supervising session under the owner's delegation, which the owner may still correct) and item 9 (verified, not decided).

| # | Decision | Effect on the story |
|---|---|---|
| 1 | **Apply the free-cue check, null when no cue** (owner). The POC `FREE_CUE` rule (`compose-highlight.mjs`: gratis, free, tanpa biaya, tidak dipungut, bebas biaya, cuma-cuma, no fee, `Rp 0`) runs when `events.is_free` is written: `isFree: true` is stored only when the caption has a cue, otherwise `null`. | AC 9; pure function in domain (Task 2.6), applied in Task 8. |
| 2 | **Wire `registration_audience` and `event_tiers` into the stored-row reader of `refreshEventDerivedFields` in this story, after smoke posts show the audience values look right** (owner). The typed jsonb read of `prizes`/`promos` is forced by the migration and lands first. | Task 7.1 (PR A), Task 7.2 (PR B, a commit added only after the smoke review). If the smoke go-ahead does not come, 7.2 stays undone and is listed in the Dev Agent Record. A `VENDOR` or `SPONSOR` audience then removes an event from every list reader (AD-58 Rule 2): a visible effect that the stage switch does not hold back. |
| 3 | **Stages are written behind a switch that stays off** (decided by the supervising session under the owner's delegation of item 3, from "follow the recommendation"; **the owner may still correct it**). New posts keep stage `event` until the owner switches it on, after Stories 11.14 and 11.25 or by their own call. | AC 19, Task 6.5, tests, PR B; the ratchet and fingerprint work are independent of it. |
| 4 | `participation_mode` of a merged event (majority, tie to `move`) **stays an assumption for Story 11.23** (owner). | None here: this story stores the event's own mode. |
| 5 | **`events.is_free` does not replace the `ticketPrice ILIKE` free filter** in `resolvers.ts` (owner). | Out of Scope. |
| 6 | **Two pull requests, A then B; the owner merges both and times B** (owner). | Implementation Plan, "Pull request plan". |
| 7 | **Tiers on a high-confidence match are unioned by case-insensitive label; the stored price wins on a collision, unless a correction named `eventTiers`** (owner). | AC 10, Task 6.2. No correction input names `eventTiers` today, so the exception is protection for the first writer. |
| 8 | **A new schedule row inserted by the correction path gets the title rule with `stage_source = 'rule_v2'`** (owner). Nothing writes `moderator` here. | AC 8, Task 6.2; only while the switch is on. |
| 9 | **Deployed `GEMINI_MODEL`: verified read-only by the supervising session, not confirmed by the owner.** No `GEMINI_MODEL` variable or secret exists in the GitHub Production or Preview environments or at repository level, and the code default (`apps/backend/src/env.ts`, line 337) is `gemini-3.5-flash-lite`, so the deployed model is the frozen one. | Frozen artefacts paragraph; the ratchet still scans the repository default and the stack passthrough. |
| 10 | **The stepped path writes no tiers** (owner); a one-event step uses arm S, its `options` discarded. | AC 3. |
| 11 | **Country hint pinned to `ID`** (owner). | Task 5.1; the ratchet pins the `ID` rendering. |
| 12 | **Second-call and tier-call timeout 20 s each** (owner); a timeout counts as a failed part. | Task 5.2, AC 15. |

Still the owner's: the live smoke go-ahead (the exact request count first) and any merge.

### Previous story intelligence

- **11.1 (done):** the seam and the request lock; the single-place ratchet and the eval-workflow `paths` check; the lock fixtures change only in the story that changes the prompt.
- **11.3 (done):** the columns and the display-write ratchet; `stage` and `stage_source` columns have defaults; owner decision: merge copy, `mergeSchedules` and the correction path carry stage and never overwrite a moderator stage.
- **11.5 (done):** `classifyStage` and `classifyEventStages` exist and nothing called them before this story; a ticket-sale row with one date becomes `event` only in the per-event function.
- **11.13 (done, two PRs):** `computeDisplayFlags` is the only flag source; `refreshEventDerivedFields` runs inside every schedule write path's transaction (ingestion insert, enrich, merge copy, correction); its stored-row reader awaits this story for typed facts, tiers and audience; code review findings to repeat on this story: a single-pass review missed serious defects in data-writing code (use the three layers and reproduce); a source-scan ratchet must carry negative controls and a stale-allowlist test; whole-table count assertions rot (assert on fixture rows only); the production role `dedup_review_apply` has only `INSERT` on `schedules` (owner-run grant for the refresh, documented in `3-database.md`; not touched here).
- **Recurring in this epic:** a prompt change collapsed events in 17 to 50% of runs once (this is why nothing is edited, only ported); the POC `--dry-run` hazard in section 1.2.

### Git intelligence

Branch `claude/p-11-4`, at `c29689fe` (decisions file for this batch) on top of PR 326 (docs). Recent relevant work: PR #268 (`normalizeExtractedTime`), PR #264 (face-blur memory logs), the Story 11.13 PRs (display flags, highlight, `refreshEventDerivedFields`, migration 0109). Latest migration is 0109 (`0109_schedule_display_range_gist.sql`); this story's is 0110, renumbered if another lands first.

### References

- `_bmad-output/planning-artifacts/epics.md` Story 11.4 (with 11.6 and 11.8 blocks); `epic-11-12-execution-slices.md` row L3; `sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md` "Story 11.4 (rewritten)"
- Spine AD-58, AD-59, AD-60 (amendment), AD-61, AD-62 (merge uses the stored audience and mode), AD-32, AD-30 Rule 5; PRD 3.7, 3.8, FR135 to FR142, 4.23
- `_bmad-output/poc/registration-extraction/final-prompt-package.md` sections 2, 7, 8, 9, 10; findings 12.17, 12.23, 12.24; POC scripts `arms-rc.ts`, `arms-rc-split.ts`, `merge-call-v4.ts`, `tier-call-event-v3.ts`, `rc-fingerprint.ts`, `compose-highlight.mjs` (`FREE_CUE`)
- `epic-readiness/epic-11-readiness.md` notes under Stories 11.6 and 11.8; `implementation-artifacts/11-13-...md` Open items 2, 5, 7 and "Documents that need a change"

## Global Rules References

- `_bmad-output/project-context.md` (core, "Planned changes in flight" block: extraction prompt and schema only through a variant; request lock; Epics 11 and 12 rules) and the area files read for this story: `project-rules/backend-database.md`, `security.md`, `testing.md` (this story touches `apps/backend`, `packages/database`, `packages/domain`, `packages/shared-types`, tests).
- `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary).
- Architecture spine: AD-58, AD-60, AD-61, AD-32, AD-30 Rule 5, AD-44 Rule 4 (glossary before the publish date), AD-52 (best effort); AD-3 (migration through drizzle-kit).
- Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md`, `3-database.md`, `extraction-accuracy-eval.md`.

## Implementation Plan (Rule-Compliant)

**File Change Plan**

| Area | Files (new or changed) |
|---|---|
| Shared types | `packages/shared-types/src/index.ts` (closed lists) |
| Domain (pure, 100% tests) | `packages/domain/src/events/`: stage guard, `event-tiers.ts` (type, `decideEventTiers`, `computeFromPrice`, amount parser), second-call result validators, `types.ts`, `transform-gemini-response-to-event-info.ts`, `build-event-insert-values.ts`, barrel and `public-api.test.ts` |
| Database | `packages/database/schema.ts`, `migrations/0110_*.sql`, `meta/_journal.json`, `meta/0110_snapshot.json` |
| Prompts | `apps/backend/src/lib/ai-processor/production-extraction-variant.ts` (RC); new `post-extraction-prompts.ts` (S, X, tier texts and schemas) |
| Call | new `post-extraction-call.ts` (+ tests); delete `generate-location-keywords.ts` and test; edit `process-ai-job.ts`, `process-extraction-step.ts`, `generate-reextraction-preview.ts` |
| Validation | `apps/backend/src/validation/extracted-event.schema.ts` |
| Writes | `apps/backend/src/lib/events/set-event-primary-post.ts`, `merge-events.ts`, `refresh-event-derived-fields.ts`, `event-derived-fields-input.ts`, `apps/backend/src/schema/resolvers.ts` (`submitCorrection` new-row stage), `lib/extraction/apply-post-reextraction.ts`, `build-reextraction-preview.ts` |
| Ratchets and fixtures | new `extraction-fingerprint.ratchet.test.ts` + `extraction-fingerprints.ts`; `__fixtures__/extraction-request-lock/*`; `build-gemini-request.request-lock.cases.ts`; `extraction-prompt-single-place.ratchet.test.ts`; `.github/workflows/extraction-accuracy-eval.yml` `paths` |
| Stage switch (AC 19) | `apps/backend/src/env.ts` (`stageWritesEnabled`), `apps/infrastructure/lib/festgrid-backend-stack.ts` and its stack test (`STAGE_WRITES_ENABLED` on the AI-processor and API Lambdas, default `'false'`), the deploy workflow's variable forwarding if the existing switch's pattern needs it, the message-building point and `submitCorrection` |
| Docs | `docs/infrastructure/2-backend.md` (incl. the switch and how to turn it on), `extraction-accuracy-eval.md` |

**Rule Mapping**

| Decision | Rule |
|---|---|
| Prompts only ported, ratchet pins them | AD-61, FR141, decisions file (never edit; STOP and ask) |
| Second call through injected `callGemini` | AD-32, AD-60, backend-database "Adapter pattern" |
| Pure rules in `packages/domain` | project-context Code Organization (no DB, no React) |
| Migration generated, journal order | AD-3, project-context "journal `when` strictly increasing" |
| jsonb written through Drizzle, tolerant reader | backend-database jsonb rule, BUG-063 |
| Matching inputs never exposed | AD-60 Rule 5, `event-matching-inputs-not-exposed` ratchet |
| Best effort, never throws | AD-52, AD-60 amendment 4 |
| Tests leave no rows; fixed clocks | testing.md rows and time rules |
| Stage writes behind a switch, default off | precedent `CURSOR_EXTRACTION_ENABLED` (env flag, stack passthrough); owner-delegated gate item 3; AD-58 hazard until Stories 11.14 and 11.25 |
| Owner merges; production read-only | decisions file, standing rules |

**Pull request plan (owner, 2026-12-14).** Two pull requests, merged in order by the owner, who times B. **PR A:** closed lists, pure domain functions (stage guard, tiers, free cue, validators), migration 0110 and schema, typed jsonb reader; no prompt change and no behaviour change on new posts. **PR B:** the RC variant, frozen second-call prompts and call, writes on every path, the fingerprint ratchet and request-lock fixtures, the stage switch (default off), docs; Task 7.2 (audience and tiers into the reader) is a commit added only after the smoke review. Merging B does not change card dates: stage writes stay off until the owner sets `STAGE_WRITES_ENABLED` to `true` and redeploys. The ratchet and fingerprint work do not depend on the switch.

**Verification Plan**

- `pnpm --filter @festgrid/domain test` (100% coverage), backend tests via the ritual tooling (`run-check.ts`), `pnpm --filter web build` (shared-types change), lint and type checks for touched packages, `migrations-journal-order.ratchet.test.ts`, the fingerprint ratchet (and its negative controls), the request-lock test with new fixtures, `extraction-prompt-single-place.ratchet.test.ts`, `event-matching-inputs-not-exposed.ratchet.test.ts`, the write ratchets (`schedule-display-columns-write-ratchet`, `events-postid-write-ratchet`), the row-count ratchet.
- Runtime: migration twice locally with timing; a fictional multi-event fixture through `processAiJob` with a stub `callGemini` counts exactly 3 requests (2 for one event), parts fail independently, stepped step makes no tier request; live smoke after the owner's go-ahead (AC 17).

## Pre-Coding Approval Gate

State: **approved by the owner on 2026-12-14** (decisions file `p-11-4.md`, "Gate approval 2026-12-14"). Revised 2026-12-14 to record the owner's gate answers. Items marked decided need no further answer.

- [x] Scope confirmation: the 19 ACs, the owner answers of 2026-12-14 and the four of story creation, and the exclusions in Out of Scope.
- [x] Architecture and boundary confirmation: no UI, no GraphQL exposure, domain/backend split, one migration, no new service; one small infrastructure touch (the switch's environment variable on the AI-processor and API Lambdas, same pattern as `CURSOR_EXTRACTION_ENABLED`).
- [x] Testing plan confirmation: Testing Requirements, including the fingerprint negative controls, the switch off/on tests and the smoke request count asked at the time.
- [x] Gate item 1: free-cue check applied to `events.is_free`, null when no cue (owner, 2026-12-14).
- [x] Gate item 2: wire `registration_audience` and `event_tiers` into `refreshEventDerivedFields` in this story, after the smoke posts show the audience values look right (owner, 2026-12-14).
- [x] **Gate item 3 (the one change to the story): stages are written behind a switch that stays off.** Decided by the supervising session under the owner's delegation, from "follow the recommendation"; **the owner may still correct it** (alternatives: write stages at once and accept unlabelled card dates until Stories 11.14 and 11.25; or order this story after them). The switch is `STAGE_WRITES_ENABLED`, default off; off: no non-event stage is written and the model's stage values are discarded (counted in one log line), on: as the ACs say.
- [x] Gate item 4: `participation_mode` of a merged event stays an assumption for Story 11.23 (owner, 2026-12-14).
- [x] Gate item 5: `events.is_free` does not replace the `ticketPrice ILIKE` free filter (owner, 2026-12-14).
- [x] Gate item 6: two pull requests, A then B; the owner merges both and times B (owner, 2026-12-14).
- [x] Gate item 7: tiers unioned by case-insensitive label, stored price wins, unless a correction named `eventTiers` (owner, 2026-12-14).
- [x] Gate item 8: correction-path new schedule row gets the title rule, `stage_source = 'rule_v2'` (owner, 2026-12-14).
- [x] Gate item 9: deployed `GEMINI_MODEL` verified read-only by the supervising session (no variable or secret in the GitHub Production or Preview environments or at repository level; code default `gemini-3.5-flash-lite`). Not owner-confirmed.
- [x] Gate item 10: stepped path writes no tiers (owner, 2026-12-14).
- [x] Gate item 11: country hint pinned to `ID` (owner, 2026-12-14).
- [x] Gate item 12: second-call and tier-call timeout 20 s each (owner, 2026-12-14).
- [x] **Explicit human approval: APPROVED** (owner, 2026-12-14). Still the owner's: the live smoke go-ahead (exact request count first) and any merge.

## Testing Requirements

- **Domain (100%):** stage guard (valid model stage kept and sourced `model`; missing and invalid values filled by the title rule with `rule_v2`; a ticket-sale row with one date; all six values); tiers (price text over 20 characters rejected, exactly 20 kept; repeated label collapses; one tier writes nothing, two write; `fromPrice` ignores `VENDOR`, `SPONSOR`, unpriced and zero; `lowConfidence` true/false against caption forms such as `200.000`, `200rb`, `200k`; `GENERAL` counts for every event; `MIXED`); validators (unknown audience, mode, activity type become null); amount parser cases.
- **Backend integration (real Postgres, far-future dates and a prefix, cleaned in `after`):** insert path writes stage, facts, names, audience, mode and tiers; enrich path replaces/fills per rules and keeps a correction-protected field; `mergeSchedules` stage rule for `default`, `model`, `rule_v2`, `moderator` and additive; `merge-events.ts` copy carries stage and source, never writes `display_*`; correction-inserted row gets `rule_v2`; payload with `isMainSchedule` all true equals all false (AC 13); `normalizeExtractedTime` still applied (a dot-time fixture, PR 268).
- **Second call (stub `callGemini`):** request count 2 and 3; X and tier use event names as enum; S answer with `options` on a stepped step discarded; unknown location id ignored; each part failing alone leaves the others; timeout; unparseable JSON; never throws; a log line without caption or names.
- **Stage switch (AC 19):** with the switch off (variable unset and `'false'`): a model stage `registration` on insert, on `mergeSchedules` insert and on its patch of an existing row, on a stepped step and on the moderator Apply is stored as `event` / `default`; the guard does not run; a correction-inserted row gets `event` / `default`; a merge copy of a stored row still carries its stage and source; the log line counts the discarded non-`event` values; with the switch on every path writes as AC 6 to 8 say. Stack test: the variable on both Lambdas, default `'false'`. Free cue (AC 9): `isFree: true` with and without a cue, `false` and absent. Tiers on enrich (AC 10): union by case-insensitive label, stored price wins, additive adds only missing labels.
- **Ratchets:** fingerprint (AC 4, with negative controls), request lock (new fixtures), single-place, matching-inputs, eval workflow `paths`, migration journal order, CHECK rejection for both new columns.
- **Unhappy path (testing.md DoD b):** a Gemini 400, a daily-quota error and a malformed answer leave the main extraction result intact.
- No test uses the real clock for an exact value; fictional fixtures only; the row-count ratchet stays clean.

## Deliverables Checklist

- [x] RC variant, frozen S, X and tier prompts, ratchet, fixtures
- [x] Migration 0110 and schema, applied locally twice, timing recorded
- [x] Domain functions with 100% coverage
- [x] Post-extraction call and the three callers; old keywords file deleted
- [x] Writes on insert, enrich, merge, correction and preview/Apply
- [x] Docs updated; hand-off list in the Dev Agent Record
- [ ] Live smoke (only with the owner's go-ahead naming the count), counts only

## Out of Scope

- Any edit of a prompt or schema; a v5; a new field in the main call (STOP and ask the owner).
- The tier merge (11.23, 11.24), `participation_mode` of a merged event, Event Groups (Epic 13).
- Display: card (11.14), detail body and stage labels (11.25), tier display (12.6), registration (Epic 12), phone scrub (12.8, AD-56).
- Backfill of stored events (11.11, 11.15); `registration_audience` and `participation_mode` are never backfilled.
- The slide map, cover per event, OCR phones (decided 2026-12-13); Story 11.17.
- Replacing the `ticketPrice ILIKE` free filter (owner 2026-12-14, gate item 5); the replay gate tool (11.2).
- Switching stage writes on, and any stage backfill or re-extract of posts extracted while the switch was off (the owner's call; Story 11.11 backfills stored events by the title rule).
- Editing the PRD, the spine, project-wide rule documents or other stories' `epics.md` blocks in this story file's session (they are listed for the dev hand-off).
- A fact-value scrub beyond the prompt's own instruction (phones: Story 12.8).

## Definition of Done

- All 19 acceptance criteria satisfied (AC 17 only with the owner's go-ahead; otherwise recorded as not run).
- Required tests pass: domain coverage 100%, backend tests, all ratchets, the row-count ratchet.
- Lint and type checks pass for `packages/domain`, `packages/shared-types`, `packages/database` and `apps/backend`; `pnpm --filter web build` passes.
- The fingerprint ratchet pins the four calls and fails its negative controls.
- No real caption, name, URL or phone number in any committed file; named files staged, never a directory.
- The owner merges; production untouched by the dev session.

## Completion Status

Status: in-progress (implemented 2026-12-14; review patches 3 and 4, the smoke and Task 7.2 are open for the owner). Earlier: ready-for-dev. Ultimate context engine analysis completed: comprehensive developer guide created. Revised 2026-12-14: gate items 1, 2, 4 to 8 and 10 to 12 are decided by the owner, item 9 is verified by the supervising session, and item 3 (the stage switch) is decided by the supervising session under the owner's delegation. The Pre-Coding Approval Gate was **approved by the owner on 2026-12-14**. Code review 2026-12-14: see Review Findings; patches 3 and 4 are held for the owner, so the story stays in-progress. Task 7.2 waits for the smoke review; the smoke and any merge are the owner's.

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (bmad-dev-story, local run, main checkout, branch `claude/p-11-4`; no worktree).

### Debug Log References

- Pre-Coding Approval Gate: approved by the owner on 2026-12-14 (decisions file, "Gate approval 2026-12-14").
- Task 1.3: the four fingerprints reproduce offline from the gitignored dumps (`85f1129049f7bb5d+7df66da1030dea3f` with the publish date `2026-12-10`, `3bd6da4070ff18cb+159dd9255bc2d937`, `fcab594fe65d8479+198d082ed20a5fa7`, `b1c3e3ce67c8617f+bfacd2f54dd6ec37`); the ratchet then reproduced all four from the production code, so the ported texts and schemas are byte for byte the gated ones.
- Task 1.4 (read-only production, `readonly_2`, no writer credential): `events` holds 6,738 rows; rows with a non-null `prizes`, `promos` or `price_tiers`: 0, 0, 0 (as expected).
- Migration 0110 applied twice to the local database: first run and second run (a no-op) each took about 2 s including process start; the `events` table rewrite is immeasurable locally. On production `events` has 6,738 rows, so the ACCESS EXCLUSIVE rewrite is short; the owner still decides when to merge. drizzle-kit `generate` after the hand edit reports "No schema changes". The `ALTER COLUMN ... TYPE ... USING` form cannot hold a subquery, so `prizes` and `promos` are rebuilt (new jsonb column, UPDATE, drop, rename); the conversion SQL was checked on a scratch table (strings become `{"kind":"OTHER","value":...}`, an empty array stays `[]`, NULL stays NULL).
- Local database was unseeded: `pnpm --filter @festgrid/database run seed` was run (as CI does) so the seeded-user tests run. The full backend run (`run-check.ts --kind test --filter backend`, 31 min) ended with 3,433 passing and 28 failing tests and a row-count ratchet report (see Completion Notes, "Not caused by this story").

### Implementation Plan / Completion Notes

**Implemented (PR A = commit `921808b0`, PR B = the next commit).**
- **PR A:** closed lists in `packages/shared-types` (`SCHEDULE_STAGES`, `REGISTRATION_AUDIENCES`, `PARTICIPATION_MODES`); `PRIZE_KINDS`/`PROMO_KINDS`; domain `event-tiers.ts` (`EventTier`, `parseTierAmount`, `captionStatesAmount`, `decideEventTiers`, `computeFromPrice`, `readStoredEventTiers`, `unionEventTiers`) and `extraction-facts.ts` (`ACTIVITY_TYPES`, the closed-list normalizers, `readEventNaming`, `captionHasFreeCue`/`decideIsFree`, `guardScheduleStages`, `readPrizeFacts`/`readPromoFacts`, `countNonEventModelStages`), all with tests at 100% coverage; optional fields on the payload, message and insert types; migration 0110 and `schema.ts`; the stored-row reader (`event-derived-fields-input.ts`) reads typed jsonb (array or double-encoded string); the AJV schema declares the new fields (strict `additionalProperties: false` would otherwise drop them). No prompt change and no behaviour change on new posts.
- **PR B:** (4) `production-extraction-variant.ts` is now the frozen RC (one inserted block of instructions, `stage`, typed facts, `maxOutputTokens: 8192`; the model's `isMainSchedule` stays in the frozen schema and is ignored); request-lock fixtures regenerated (the 4096 env case now yields 8192, the variant wins); size pins in `extraction-variant-checks.test.ts` updated on purpose; single-place ratchet and the eval workflow `paths` cover the new prompt files. (5) `post-extraction-prompts.ts` (S, X, tier texts and schemas, generated from the verified dumps; home country pinned to `ID`), `post-extraction-call.ts` (`runPostExtractionCall`: arm by event count, tier call for 2+ events and never on the stepped path, 20 s per request, each part validated and applied alone, never throws, one counts-only log line); `generate-location-keywords.ts`, its test and the historical `replay-keywords-oneoff2.ts` script are deleted; the three callers use the new function (the preview also applies the free-cue check before Apply, which carries the checked value). (6) Writes: the message and insert values carry stage, facts, names, audience, mode and tiers; `enrichAndPromoteEvent` enriches the new event fields and unions tiers by label (stored price wins, a correction naming `eventTiers` protects them); `mergeSchedules` follows the stage rule (default/model/rule_v2 replaceable, moderator never, additive replaces only default); `merge-events.ts` copies stage and source; `submitCorrection` gives a new row the title-rule stage (`rule_v2`) with the switch on; `previewDerivedFields` now receives the stage and facts the extraction would write. (6.5) The stage switch: `env.stageWritesEnabled` (`=== 'true'`), read in the one message-building point; off means no `stage`/`stageSource` on the message, no guard, and one log line per post or step (`stage_writes=off`, count of discarded non-`event` model stages); `STAGE_WRITES_ENABLED` passed (default `'false'`) to the AI-processor and API Lambdas and forwarded by the deploy workflow. (4.x ratchet) `extraction-fingerprints.ts` (one constants file with the gate reference), `extraction-fingerprint-check.ts` and `extraction-fingerprint.ratchet.test.ts` with negative controls for each of the four system texts, each of the four schemas, the main `maxOutputTokens`, each post-call output cap, the model default (read from `env.ts`), a literal `GEMINI_MODEL` in the stack file or a workflow, and a per-call `model` in the prompt modules.
- **Docs (AC 18):** `docs/infrastructure/2-backend.md` and `docs/infrastructure/extraction-accuracy-eval.md`.

**Decisions taken while implementing (for review).**
- A tier option whose price text is over 20 characters is rejected whole (the option is dropped, not only its price), because a range or a sentence is not a price; exactly 20 characters is kept.
- A new correction row gets `classifyStage` of its own title (the single-row title rule), not the per-event `classifyEventStages` over all rows: a correction's other rows are not re-read.
- On the stepped path an arm S answer's `options` are discarded and no tier request is made; the naming part still applies.
- `GENERAL`, and an event name that is not in the list, count for every event of the post.
- Lambda time: the AI-processor Lambda timeout is 300 s (queue visibility 300 s, unchanged); the post-extraction call adds at most 2 x 20 s to a multi-event post and 20 s to a one-event post or a step, so three requests fit. The multi-subscriber quota test stays green.
- Not changed, recorded: `ExtractedEventMessage.eventTiers` is written only with two or more tiers (also on merge, where `unionEventTiers` writes only a union of two or more).

**Verification run (Verification Plan).** `pnpm --filter @festgrid/domain test`: 2,266 passing, coverage 100% (`pnpm coverage:badge` writes the same JSON). Lint: `run-check.ts --kind lint` passes (8 of 8). `pnpm --filter web build` (via `run-check.ts --kind build --filter web`): passes. `tsc --noEmit` of `apps/backend` is clean except for two untracked local one-off scripts that are not in git (`scripts/ab-collapse-oneoff.ts`, and the git-excluded `scripts/reextract-posts-oneoff.ts`); they make `backend#build` fail on this checkout before and after this story. `packages/database` tests (vitest, 32) including `migrations-journal-order.ratchet.test.ts` pass. The fingerprint ratchet with negative controls, the request lock, the single-place ratchet, the matching-inputs ratchet and the write ratchets pass (146 of 148 ratchet tests; the two failures are the job-engine ones below). The stack test for `STAGE_WRITES_ENABLED` passes.

**Not caused by this story (28 backend and 5 infrastructure failures, all in files this story does not touch).** The dedup-review workflow text tests (reading workflow files with CRLF line endings on this Windows checkout), `kms.test.ts` (needs AWS), `inheritance-decision-point.test.ts` (Windows path separators), the two `job-engine` ratchets (`jobs-read-no-whole-json`, result_data helper; the known local-only failures), and five `ci-wiring` tests in `apps/infrastructure` ("ci.yml has no job ci", already failing before `ci.yml` was edited). The full-run row-count ratchet reported `scraper_provider_usage: 0 -> 1` from a scraper test (`brightdata`), unrelated to this story; the stray local row was deleted by hand.

**Still open (owner).**
1. **Task 10, live smoke (AC 17), not run.** No Gemini call was made. It needs your go-ahead naming the exact request count. A proposal: **12 requests** on 5 posts from the gitignored POC data through the production path with `STAGE_WRITES_ENABLED=true` locally (3 one-event posts x 2 requests, 2 multi-event posts x 3 requests), counted with `quota-budget.mjs`; only counts reported (stage present, facts stored, parts validated separately, no output-cap hit, the audience values for your review, durations per call for the 20 s timeouts).
2. **Task 7.2 (audience and tiers into the stored-row reader), not done:** it waits for the smoke review of the audience values (gate item 2). Effect to remember: a `VENDOR` or `SPONSOR` audience then removes an event from every list reader (AD-58 Rule 2), whether or not the stage switch is on. Nothing wires them yet, so merging B changes no card date.
3. **Merges.** The owner merges PR A, then PR B (times B). B ships with the stage switch off. `GEMINI_MODEL` is not owner-confirmed (gate item 9): the ratchet pins the repository default and the stack passthrough only; a value the deploy environment supplies is outside the repository.

**Documents that need a change but are not edited here (hand-off).** Spine: AD-58, AD-59, AD-60 and AD-61 status lines (built, switch off, ratchet in place) and a line for the stage switch; PRD: markers in 3.1, 4.1, 4.23 (EventTier written, column `event_tiers`), FR137 and FR141 (ratchet built), and 3.8 request budget; `project-context.md` "Planned changes in flight" block (Story 11.4 built; the single-place rule now covers `post-extraction-prompts.ts`); `backend-database.md` (a rule for the fingerprint ratchet and the post-extraction call replacing the keywords call); `epics.md` Story 11.4 block (done) and Story 11.13's "Documents that need a change" list; `docs/infrastructure/3-database.md` does not need a change (no new table; `dedup_review_apply` grants are table-level and `schedules` is already granted).

### Completion Notes List

- Verification Plan commands were run and recorded above (domain 100%, lint, web build, database tests, ratchets, targeted and full backend runs); the failures listed are in untouched files and are pre-existing on this checkout.
- Tests added or changed: domain (`event-tiers`, `extraction-facts`, `transform-extraction-facts`), backend (`post-extraction-call`, `extraction-fingerprint.ratchet`, enrich/merge/correction/Apply write tests, the stage-switch off/on tests, the stack test), and the fixtures and expectations the new request count changes (`process-ai-job`, cursor, preview, face-blur, lock, variant checks).
- Live smoke (AC 17) not run and Task 7.2 open, as the story prescribes without the owner's go-ahead.

### File List

PR A (commit `921808b0`): `packages/shared-types/src/index.ts`; `packages/domain/src/events/{highlight-facts.ts,index.ts,types.ts,event-tiers.ts,event-tiers.test.ts,extraction-facts.ts,extraction-facts.test.ts}`; `packages/database/{schema.ts,migrations/0110_extraction_facts_tiers_audience_mode.sql,migrations/meta/0110_snapshot.json,migrations/meta/_journal.json}`; `apps/backend/src/lib/events/{event-derived-fields-input.ts,refresh-event-derived-fields.test.ts}`; `apps/backend/src/schema/schedule-display-columns.test.ts`; `apps/backend/src/validation/extracted-event.schema.ts`.

PR B: `.github/workflows/{ci.yml,extraction-accuracy-eval.yml}`; `apps/backend/src/env.ts`; `apps/backend/src/lib/ai-processor/{production-extraction-variant.ts,post-extraction-prompts.ts,post-extraction-call.ts,post-extraction-call.test.ts,extraction-fingerprints.ts,extraction-fingerprint-check.ts,extraction-fingerprint.ratchet.test.ts,build-extracted-event-message.ts,build-extracted-event-message.test.ts,build-reextraction-preview.ts,generate-reextraction-preview.ts,process-ai-job.ts,process-extraction-step.ts}` and the changed tests `{build-gemini-request.request-lock.test.ts,extraction-prompt-single-place.ratchet.test.ts,extraction-variant-checks.test.ts,extraction-variant.test.ts,process-ai-job.cursor.test.ts,process-ai-job.face-blur-before-ai.test.ts,process-ai-job.test.ts,process-reextraction-preview.test.ts,rehost-post-image.test.ts,upload-face-blur-thumbnail.test.ts}`; fixtures `apps/backend/src/lib/ai-processor/__fixtures__/extraction-request-lock/*`; deleted `apps/backend/src/lib/ai-processor/{generate-location-keywords.ts,generate-location-keywords.test.ts}` and `apps/backend/scripts/replay-keywords-oneoff2.ts`; `apps/backend/src/lib/events/{set-event-primary-post.ts,set-event-primary-post.test.ts,merge-events.ts,merge-events.test.ts}`; `apps/backend/src/lib/extraction/apply-post-reextraction.test.ts`; `apps/backend/src/schema/{resolvers.ts,corrections.test.ts}`; `apps/infrastructure/lib/{festgrid-backend-stack.ts,festgrid-backend-stack.test.ts}`; `packages/domain/src/events/{build-event-insert-values.ts,transform-gemini-response-to-event-info.ts,transform-extraction-facts.test.ts,extraction-facts.ts,extraction-facts.test.ts}`; `docs/infrastructure/{2-backend.md,extraction-accuracy-eval.md}`; this story file; `_bmad-output/implementation-artifacts/sprint-status.yaml`.

Review patch 3 (2026-12-14): `packages/domain/src/events/{extraction-facts.ts,transform-gemini-response-to-event-info.ts,transform-extraction-facts.test.ts}`; this story file.

### Change Log

- 2026-12-14: story created (bmad-create-story, `claude-sonnet-5-5`), decisions from `decisions/p-11-4.md` applied; four owner answers recorded; gate pending.
- 2026-12-14: revised to record the Pre-Coding gate answers (items 1, 2, 4 to 8, 10 to 12 owner; item 9 verified by the supervising session); item 3 changes the story: stage writes ship behind `STAGE_WRITES_ENABLED`, default off (AC 19, Task 6.5, tests, PR B); PR plan A then B recorded; Task 7.2 after the smoke review; AC count 19; gate presented again, pending.
- 2026-12-14: implemented (bmad-dev-story, `claude-sonnet-5-5`): PR A (commit `921808b0`) and PR B (next commit); stage switch off by default; live smoke and Task 7.2 left open for the owner's go-ahead; status set to review.
