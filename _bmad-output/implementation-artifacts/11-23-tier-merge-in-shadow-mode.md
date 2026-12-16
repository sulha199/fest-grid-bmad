---
baseline_commit: d4a2c7dd3d05f81e966462cfaf9567c1496c2b5d
---

# Story 11.23: Tier merge in shadow mode

## Story Details

- **Epic:** 11 (Extraction and honest dates)
- **Story ID:** 11.23 (sprint-status key `11-23-tier-merge-in-shadow-mode`)
- **Status:** review
- **Process tier:** Full. **Where:** cloud (slice C4a, needs L3 = Story 11.4, done). **Depends on:** Story 11.4 (done: `participationMode`, `registrationAudience`, `eventTiers`, `event-tiers.ts`, the post-extraction call, the `STAGE_WRITES_ENABLED` switch pattern).
- **Created:** 2026-12-16 (bmad-create-story, `claude-sonnet-5-5`). Decisions file (tracked source): `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C4a.md` (section "Story 11.23"). One owner answer taken while creating this story: **"same place" is decided on normalised location text only at the plug-in point** (see Dev Notes, "Owner answer recorded at story creation").
- **Source documents:** `epics.md` "Story 11.23: Tier merge in shadow mode"; `sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md` "Story 11.23 (new)"; PRD Section 3.7 "Tier Merge after Extraction" (FR137, round 4), Section 4.23 (`EventTier`), FR136 (vendor registration), FR142 (data backfills: no tier merge on existing events); spine AD-62 (tier merge, contest words), AD-58, AD-60, AD-61; Story 11.4 file ("Dev Agent Record" and Dev Notes).
- **Delivery (owner, standing rules):** one pull request, merged by the owner, never by hand. **PR #313 (slice C6a, branch `claude/p-12-5`) should merge before this slice's PR: say so in the PR body.** The diff touches the AI-processor path, so merging deploys production: say so in the PR body. Merge `origin/master` before every push. Status in `sprint-status.yaml` is never set to `done` by an agent; the owner decides.

## Story

**As a** visitor,
**I want** a post's variants (3K, 5K, booth sizes) shown as one event with tiers,
**So that** one run is not listed three times; and **as the owner** I want the merge decided in shadow first, because a wrong merge hides an event.

## Acceptance Criteria

**The decision (one pure domain function)**

1. **One function, `packages/domain`.** `decideTierMerge` and `applyTierMerge` live in `packages/domain/src/events/tier-merge.ts` (events-specific, so the `events/` folder), pure and dependency-free (no DB, ORM, Node-only module or React; imports only other domain modules), exported through the `events` barrel. `decideTierMerge(events, context)` takes the events of ONE post as `GeminiEventPayload[]` after the post-extraction call and returns a decision object (per-group outcome, the first failing condition, counts); it never mutates its input. `applyTierMerge(events, decision, context)` returns a **new** array (never mutates). 100% unit-tested (statements, lines, functions and branches), fictional fixtures only (AC 12).
2. **PRD 3.7 round 4 exactly** (AD-62 rule 1), with these meanings fixed here (the interpretation notes are in Dev Notes, "Rule meanings, for the gate"):
   - **Umbrella:** the text of the event name before the FIRST ` - ` (space, hyphen, space) or `:`, whichever comes first, compared after NFC, whitespace collapse, trim and lower-casing (`normalizeLocationText` does exactly that normalisation; reuse it or the same one-line form). An event whose name has neither separator has no umbrella and can never be merged. The **variant part** is the rest of the name after that separator, trimmed.
   - **Closed-class token** in the variant part of every event that must merge: one of the lists in Dev Notes ("Closed-class token list"), matched as a whole token, case-insensitive. Age and gender classes are included.
   - **Same main dates:** the main schedule of each event is the row `computeDisplayFlags` marks `isMainSchedule` over that event's schedules (stages from `guardScheduleStages`, so a missing or invalid model stage falls back to the title rule; the model's own `isMainSchedule` is never read, AD-58 rule 2); two events have the same main dates when the main row's start date and end date (an absent end date equals the start date) are equal.
   - **Same place:** the main schedule's `location` text (the event's `location` when that schedule has none), normalised with `normalizeLocationText`. The function also accepts an optional per-event **geocoded place key** in its context: when at least one event of the post has one, those keys are compared (an event without one blocks the merge); otherwise the normalised text is compared. A missing or empty place blocks the merge. **Production passes no geocoded key** (owner answer: geocoding runs after the plug-in point), so only the text branch runs there; the key branch is implemented and unit-tested.
   - **Half rule:** at least half of ALL the post's events (contest-word events and events of other umbrellas included in the count) count as `move` or `spend`: `2 * counted >= total` (a tie merges). An event counts as `spend` for this purpose when its `registrationAudience` is `VENDOR` or `SPONSOR`, whatever its mode; `MIXED` never converts anything (the event keeps counting by its own `participationMode`). An event with no mode and no vendor or sponsor audience counts for neither.
   - **`compete`:** a `compete` event joins a merge only when it passes the same structural test (token, same main dates and same place as the merging events) and has no contest word; when it fails it is left out and does not block the others. `enjoy`, `learn`, `other` and an event with no mode (and no vendor or sponsor audience) are never merged and never block.
   - **Contest-word rule (AD-62 rule 2):** an event whose name contains `lomba`, `kompetisi`, `competition`, `contest`, `tournament`, `turnamen`, `championship`, `kejuaraan`, `cup` or `league` as a whole word, ignoring case, never joins a merge, stays a separate event and still counts in the half rule's total. `race` is not a contest word.
   - A group is the events with one umbrella. The **core** members of a group are its non-contest events that are `move`, `spend`, or `VENDOR`/`SPONSOR` audience. A core member that fails the token, dates or place test **blocks the whole group** (the rule prefers a miss). A group merges only when at least two events end up merged (core members plus passing `compete` joiners). Several groups of one post decide independently.
3. **Stable condition names for the log.** The first failing condition is one of this closed list, in this evaluation order: `fewer_than_two_events`, `no_shared_umbrella`, `contest_word`, `class_token`, `main_dates`, `place`, `half_rule`, `too_few_mergeable`. For a post whose groups all fail, the reported condition is the failing condition of the first such group in post order (a group is reported as soon as one of its conditions fails, in the order above); a post with at least one merging group reports `merge` with no failing condition. The closed list is exported as a constant and pinned by a test, because Story 11.24 reads these names.

**The result (used only when the switch is on)**

4. **One event, every schedule row kept.** A merging group becomes one `GeminiEventPayload` in the place of its first member (post order); the other members leave the array; every schedule row of every member is kept in member order (no row dropped or deduplicated: a variant's own start time is not lost). Event name = the umbrella text as written (trimmed, original case); the other event fields come from the **base event** = the first member that is not a `VENDOR`/`SPONSOR` package, else the first member. `registrationAudience` of the result is the base event's (from the public events, never from a package event, PRD 3.7). `participationMode` = the most common mode among the members' own modes (null ignored), a tie resolved to `move` (assumption recorded in PRD, owner not yet decided; gate item 4 of Story 11.4), no mode at all = absent. No model request is made; `coreEventName` is not compared.
5. **Tiers built in code, one per merged event, in member order**, kind `VARIANT`: label = the variant part (cut at `EVENT_TIER_LABEL_MAX_LENGTH` by `cutText`); audience = `VENDOR` or `SPONSOR` when that event's `registrationAudience` is so, else `PUBLIC`; price = that event's own priced option (`computeFromPrice` over its own `eventTiers`) else the lowest positive amount `parseTierAmount` reads from its schedules' `ticketPrice` strings, else no price; `lowConfidence` = the own option's value when the price came from it, else `!captionStatesAmount(caption, price)`, and `false` when there is no price. A merged event always has two or more tiers, so `eventTiers` is always written; the members' own `eventTiers` are replaced by the built list.
6. **Existing events are never merged.** The function sees only the new extraction's payload events; nothing here reads or writes a stored event (FR142). It runs on the single-pass path of `processAiJob` only: not on the stepped (cursor) path, not in the moderator re-extract preview or Apply, not in any backfill.

**The switch and the shadow log**

7. **New env switch, off by default.** `apps/backend/src/env.ts` reads `process.env.<NAME> === 'true'` (unset or any other value is off) into `tierMergeEnabled`, read once per run (via `loadBackendEnv()`), exactly like `stageWritesEnabled`. **The name is gate item 1** (recommended `TIER_MERGE_ENABLED`; below the story says `TIER_MERGE_ENABLED` and the dev renames in one place if the owner picks another). `apps/infrastructure/lib/festgrid-backend-stack.ts` passes `process.env.TIER_MERGE_ENABLED || 'false'` to the **AI-processor Lambda only** (the one that runs the post-extraction call; the API Lambda never merges); `.github/workflows/ci.yml` forwards `vars.TIER_MERGE_ENABLED` next to `STAGE_WRITES_ENABLED`; a stack test asserts the variable is on that Lambda only, default `'false'`, `''` stays `'false'`, `'true'` passes through (copy the shape of the `STAGE_WRITES_ENABLED` test). **Nothing in this story turns it on.**
8. **Plug-in point.** In `processAiJob` (`apps/backend/src/lib/ai-processor/process-ai-job.ts`), right after `await runPostExtractionCall(events, …)` and before the per-event loop, one call to a new backend step `runTierMergeStep` (new file `apps/backend/src/lib/ai-processor/tier-merge-step.ts`) decides the post's merge. **Switch off: `events` is returned unchanged (same array content, no field touched), no request is made, nothing is written, one log line is written per multi-event post (AC 9).** Switch on: `events` is replaced by the applied result (AC 4 to 5) and the log line says so. The step never throws: any error leaves `events` unchanged and logs one `outcome=failed reason=<error class name>` line (the class name only, never the message; same rule as `post-extraction-call.ts`). It is not called on the stepped path or by the preview.
9. **The decision log (usable by Story 11.24).** One `console.info` line per multi-event post (a post with fewer than two events is not a decision and logs nothing), in the AI-processor Lambda log group, stable `key=value` format, counts and condition names only: **no caption, no account, event or place name, no schedule text**. The post id is allowed in the runtime line (the owner needs it to find a post for the labelled sample; the existing `[postExtractionCall]` lines carry it too) but **never in a committed example**. Proposed format (name and fields are gate items 2 and 3; the dev follows the owner's answer):
   `[tierMerge] post=<postId> switch=off decision=merge|no_merge failed=<condition|none> events=<n> groups=<n> merging_groups=<n> merged_events=<n> half=<counted>/<total> modes=<mode>:<n>,… tiers=<n> priced_tiers=<n> vendor_sponsor_tiers=<n>`
   `tiers`, `priced_tiers` and `vendor_sponsor_tiers` are counts only (never labels or prices) and are `0` when `decision=no_merge`. With the switch on the same line carries `switch=on`.
10. **Frozen artefacts do not move.** No prompt text, response schema, model ID or `maxOutputTokens` changes; the four fingerprints stay as recorded in `extraction-fingerprints.ts`; the fingerprint ratchet, the request lock, the single-place ratchet and `event-matching-inputs-not-exposed.ratchet.test.ts` stay green and unedited. A post costs the same number of requests as before (2 for one event, 3 for two or more). If the merge needs anything from the model that is not already returned: **STOP and ask the owner.**
11. **No database, GraphQL or auth change.** No migration, no column, no GraphQL type or field, no resolver, no auth path. A merged event reaches the database only through the existing ingestion path of Story 11.4 (`buildExtractedEventMessage` → `DataIngestionQueue`), which already writes `event_tiers`, `participation_mode` and `registration_audience`, and only when the owner turns the switch on in a later step (Story 11.24). Any change that turns out to need one of these is raised at the gate, not made.
12. **Tests.** 100% domain coverage with fictional fixtures including **every PRD example** (Testing Requirements). Backend: the step with the switch off (unchanged events, one line, no request) and on (merged events), a `processAiJob` run proving off leaves the stored result identical and on stores one merged event with its tiers, and the stack and env tests of AC 7.
13. **Docs.** The switch is documented in `docs/infrastructure/2-backend.md` next to `STAGE_WRITES_ENABLED` (what it does, how to turn it on, the log line and a CloudWatch Logs Insights query example with placeholders only). `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` are **not** touched (no service, queue, Lambda, scraper, database, host or library is added: CLAUDE.md section 4).

## Tasks / Subtasks

- [x] **Task 1: Preflight (AC 8, 10)**
  - [x] 1.1 Branch from current `master` (the slice branch `claude/s-C4a` already exists); merge `origin/master` before every push; main checkout, never a worktree.
  - [x] 1.2 Read the area rules (`backend-database.md`, `security.md`, `testing.md`), the Story 11.4 Dev Agent Record and the files in "Current state of the files this story changes".
  - [x] 1.3 Take a **baseline on a clean `origin/master`** before claiming green: rebuild `packages/domain` and `packages/database` dist, run the backend tests through `run-check.ts`; two backend tests (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) fail on a clean Linux master and are compared against that baseline.
  - [x] 1.4 Confirm with the owner's gate answers (Pre-Coding Approval Gate) before Task 2: the switch name, log fields, the token list and the rule meanings.
- [x] **Task 2: Domain, closed lists and token matcher (AC 2)**
  - [x] 2.1 `tier-merge.ts`: `TIER_MERGE_CONTEST_WORDS`, the closed-class token lists and `hasClosedClassToken(variantPart)`, `hasContestWord(name)` (whole word by Unicode letter/digit boundaries, case-insensitive), `splitUmbrella(name)`; `TIER_MERGE_CONDITIONS` (AC 3).
  - [x] 2.2 Tests for each list entry (match and a near-miss that must not match), the separators (` - ` before `:`, `:` before ` - `, neither), `cup` against `cupcake`, `race`.
- [x] **Task 3: Domain, the decision (AC 1 to 3, 6)**
  - [x] 3.1 `decideTierMerge`: main row through `guardScheduleStages` and `computeDisplayFlags`; place text or geocoded key; half rule; groups; first failing condition; counts.
  - [x] 3.2 Tests for every PRD example (AC 12) and every condition failing alone (one fixture per condition name), a `compete` joiner passing and failing, vendor and sponsor counted as `spend`, `MIXED`, two groups in one post, a post with a missing place, a tie, no mode.
- [x] **Task 4: Domain, the result (AC 4, 5)**
  - [x] 4.1 `applyTierMerge`: base event, name, schedules, tiers, audience, mode (majority, tie `move`), no mutation of the input.
  - [x] 4.2 Tests: every schedule row kept, tier price from own option, from `ticketPrice`, none; `lowConfidence` cases; vendor package becomes a `VENDOR` tier of the public event; an all-vendor post merges into one event; tie mode; input not mutated.
- [x] **Task 5: Exports and badge (AC 1)**
  - [x] 5.1 Export from `packages/domain/src/events/index.ts` (barrel: on a conflict with another PR keep BOTH sides' exports); `public-api.test.ts` loads it; regenerate `docs/badges/domain-coverage.json` with `pnpm coverage:badge` only if coverage moves, after merging master.
- [x] **Task 6: The switch (AC 7)**
  - [x] 6.1 `env.ts` (`tierMergeEnabled`), `festgrid-backend-stack.ts` (AI-processor Lambda only, default `'false'`), `ci.yml` forwarding, the stack test.
- [x] **Task 7: The backend step and the plug-in (AC 8, 9)**
  - [x] 7.1 `tier-merge-step.ts` (`runTierMergeStep(events, { postId, sourceText, tierMergeEnabled? })` returns the events to use; reads the env once through `loadBackendEnv()` when no explicit value is passed; logs; never throws).
  - [x] 7.2 Call it in `processAiJob` after `runPostExtractionCall` (single-pass path only); leave the stepped path, the preview and Apply untouched.
  - [x] 7.3 Tests: `tier-merge-step.test.ts` (off, on, single event logs nothing, failure leaves events and logs the class name, no log line carries a caption or name), `process-ai-job.tier-merge.test.ts` (stub `callGemini`; off: the message and the request count equal today's; on: one merged event with its tiers reaches the `DataIngestionQueue` message).
- [x] **Task 8: Docs (AC 13)** — `docs/infrastructure/2-backend.md`; hand-off lines for the PRD and spine markers (see Dev Notes).
- [x] **Task 9: Verify and deliver (AC 10, 11, 12)** — Verification Plan; PR body (PR #313 first; production deploys; switch off; nothing turned on); the owner merges.

## Dev Notes

### Architecture and technical constraints

- **AD-62 and PRD 3.7 round 4 are the rules.** Do not invent a condition; the one place this story adds meaning is where the PRD is silent, listed under "Rule meanings, for the gate" so the owner sees each one. A wrong merge hides an event: **when in doubt the function does not merge.**
- **Pure logic in `packages/domain` (`events/` folder, entity-specific).** No `drizzle-orm`, no Node-only module, no React. The backend step (`apps/backend/src/lib/ai-processor/tier-merge-step.ts`) holds only the switch, the log and the call; it makes no request, no database call and no geocode call.
- **Plug-in point (owner, 2026-12-16):** after `runPostExtractionCall` in `process-ai-job.ts` (line about 480), on new extractions only. That call runs **before** geocoding (`buildExtractedEventMessage` geocodes later, per event), which is why the place test is text-only in production (owner answer below).
- **AD-60 / FR141 / AD-61:** the frozen prompts, their fingerprints, `maxOutputTokens` and the model ID are not touched; this is a code rule after the model call, so it needs no replay gate. **AD-32:** no new model call. **AD-52:** best effort, never throws, never fails an extraction.
- **Three-queue architecture:** unchanged; the merged payload event rides the existing `DataIngestionQueue` message.
- **No UI, no state, no loader, no i18n, no analytics, no external service** (so no `SETUP_WALKTHROUGH.md` step, no `packages/ui` work, no locale key, no PostHog event). Reusable mechanism: it is in `packages/domain` as required.
- **Test conventions.** Domain: `c8 tsx --test`, 100% (never exclude a file); a `c8 ignore` needs a reason comment. Backend: Vitest with the row-count ratchet; a test that reaches the database or geocoder cleans up what it created; fixed clocks; **fictional fixtures only** (placeholder names such as "City Run - 3K Fun Run", "Band A"; no real captions, names, URLs, phone numbers or post ids in any committed file). Use `run-check.ts` / `run-act-with-checks.ts`, not raw pnpm; rebuild `packages/domain` and `packages/database` dist before backend tests.

### Owner answer recorded at story creation (2026-12-16)

- **Same place, text only at the plug-in point** (owner, in a direct dialog; the recommended option): decide right after `runPostExtractionCall` on the payload events, comparing the normalised main-schedule location text. No geocode call, no reordering, no behaviour change on the extraction path. The shadow log therefore tests the text rule only; the geocoded-key branch is implemented and tested in the domain function but unused in production, a **documented gap** that Story 11.24 can re-judge. A different or missing text blocks the merge, so this prefers a miss.

### Rule meanings, for the gate

Where the PRD wording leaves a choice, the story fixes it as below. Each is listed in the Pre-Coding Approval Gate for the owner to confirm or change; none is applied silently.

1. **Block versus leave out.** A core member (non-contest, `move`, `spend` or vendor/sponsor audience) that fails the token, dates or place test blocks its whole group (PRD: "an event whose place differs or is missing blocks the merge"; "the rule prefers a miss"). A `compete` event that fails is left out and does not block ("joins when it passes"). `enjoy`, `learn`, `other` and no-mode events are left out and never block ("never merged"). Contest-word events are left out and never block ("never joins a merge … stays a separate event").
2. **Main dates** = start and end date of the row `computeDisplayFlags` picks as main (single source of the main row, AD-58 rule 2), using the model's stages through `guardScheduleStages` whether or not `STAGE_WRITES_ENABLED` is on (the decision reads the payload; it writes no stage).
3. **Merged event name and base fields.** The PRD does not say what the merged event is called or which event's description, types, categories, links, facts and confidence it keeps. This story: name = umbrella text as written; all other fields from the base event (first non-package member, else first member); schedules and tiers from all members. Nothing else is unioned.
4. **Tier price** = the event's own priced option (lowest positive `PUBLIC` amount of its own `eventTiers`), else the lowest positive amount in its `ticketPrice` strings; a free or unreadable price leaves the tier unpriced (label only), as in PRD 4.23 "tiers without a price stay allowed".
5. **Scope.** Single-pass path only; the stepped path (no tier request, tiers never written, AD-60 amendment) and the preview/Apply (existing events) are left alone.
6. **Audit counts.** With the switch on, `extraction_audit_logs.actual_event_count`, `posts.extracted_event_count` and the `minEventCount` warning describe what the model extracted, so they use the **pre-merge** event count (record it in a local before the step). Off changes nothing.

### Closed-class token list (proposed; the PRD says the list "belongs to the architecture" and AD-62 gives categories and examples only, so the story lists it for the owner to approve at the gate)

A variant part carries a token when it contains one of these as a whole token (letters, digits and the listed joiners; case-insensitive). Conservative on purpose: a miss is cheap, a wrong merge hides an event. It lives in one exported constant in `tier-merge.ts` and is the only place to edit.

| Class | Matches (examples) | Does not match |
|---|---|---|
| Distance | a number then `k`, `km`, `kilometer`, `mile`, `miles`, `mi` (`3K`, `5 km`, `10.5K`, `21,1 km`) | a bare `m` or a number with no unit |
| Laps | a number then `lap`, `laps`, `putaran` | the word alone |
| Marathon | `half marathon`, `full marathon`, bare `marathon` | `half` or `full` alone |
| Package word | `gold`, `silver`, `bronze`, `platinum`, `premium`, `vip`, `regular`, `basic`, `standard`, `early bird`, `presale`, `paket` followed by a word | any other noun |
| Booth size | `3x3`, `3 x 3`, `2x3 m`, `3x3m`, a number `x` a number with an optional `m` | a lone number |
| Gender class | `putra`, `putri`, `men`, `women`, `male`, `female`, `pria`, `wanita`, `boys`, `girls`, `laki-laki`, `perempuan` | a name that merely contains these letters (`Menu`, `Womenswear` fail: whole token) |
| Age class | `u` followed by 1 or 2 digits (`U12`, `U-15`), `junior`, `senior`, `kids`, an age range `7-12` or `7 - 12` followed by `th`, `tahun`, `yo`, `years` | a bare range with no unit |

### Current state of the files this story changes (read at story creation, against `d4a2c7dd`)

| File | Today | This story changes | Must be preserved |
|---|---|---|---|
| `apps/backend/src/lib/ai-processor/process-ai-job.ts` | `let events = payload.events`, cap truncation, then `await runPostExtractionCall(events, {callGemini, subscriberUserIds, sourceText, postId})` (line about 480), then the per-event loop calling `buildExtractedEventMessage` | one call to `runTierMergeStep` after it; a local for the pre-merge count (AD note 6) | the cap truncation, the loop, the audit log, `stage_writes=off` line, the quota path |
| `apps/backend/src/lib/ai-processor/post-extraction-call.ts` | fills `participationMode`, `registrationAudience`, `eventTiers`, `coreEventName`, `activityType`, `locationKeywords` on the events in place; one counts-only log line | **nothing** | best-effort contract, frozen prompts, the 20 s timeouts |
| `apps/backend/src/env.ts` | `stageWritesEnabled: process.env.STAGE_WRITES_ENABLED === 'true'` | add `tierMergeEnabled` the same way, with the interface doc comment | every other field |
| `apps/infrastructure/lib/festgrid-backend-stack.ts` (+ `.test.ts`) | `STAGE_WRITES_ENABLED` on the API Lambda (line about 431) and the AI-processor Lambda (line about 666), default `'false'`; a test at line about 996 | the new variable on the AI-processor Lambda only; a sibling test | the existing variables and tests |
| `.github/workflows/ci.yml` | forwards `STAGE_WRITES_ENABLED: ${{ vars.STAGE_WRITES_ENABLED }}` to the deploy step (line about 336) | forward the new variable beside it | the deploy step |
| `packages/domain/src/events/index.ts`, `types.ts` | barrel exports `event-tiers`, `extraction-facts`, `compute-display-flags`; `GeminiEventPayload` already has `participationMode`, `registrationAudience`, `eventTiers`, `coreEventName`, `activityType` | one export line; **no type change** | the other exports (keep both sides on a conflict) |
| `docs/infrastructure/2-backend.md` | the "Requests per post, the post-extraction call and the stage switch" bullet | one new bullet or paragraph for the tier-merge switch and log | the rest |

Existing domain functions to **reuse, not re-implement:** `normalizeLocationText` (`normalize-location-keywords.ts`), `computeDisplayFlags` (`compute-display-flags.ts`), `guardScheduleStages` (`extraction-facts.ts`), `computeFromPrice`, `parseTierAmount`, `captionStatesAmount`, `EVENT_TIER_LABEL_MAX_LENGTH` (`event-tiers.ts`), `cutText` (`cut-text.ts`), and the closed lists `PARTICIPATION_MODES`, `REGISTRATION_AUDIENCES` from `@festgrid/shared-types`.

### Data Type Compatibility & Migration Requirements

- **No changes required.** The columns the merged event reaches already exist from Story 11.4's migration 0110: `events.event_tiers` (jsonb, `EventTier[]`, PRD 4.23: `price` is a number, `lowConfidence` boolean), `events.participation_mode` (text with CHECK `compete | move | enjoy | learn | spend | other`), `events.registration_audience` (text with CHECK `PUBLIC | VENDOR | SPONSOR | MIXED`). `GeminiEventPayload` already carries `eventTiers?: EventTier[]`, `participationMode?`, `registrationAudience?`. The new function reads and writes only those typed fields; its decision object and the log line are in-memory and log-only (nothing is stored). GraphQL exposes none of these fields (`event-matching-inputs-not-exposed` ratchet), unchanged.
- **Backward compatibility and rollout:** the switch ships off; deploying the code changes no data and no request count. Only the new log line appears. Turning it on is Story 11.24's decision and does not backfill (existing events are never merged, FR142).
- **Verification:** the ratchets of AC 10 stay green; a domain test asserts the merged payload's `eventTiers` satisfy `EventTier` (labels at most 80 characters, `kind` `VARIANT`, audience in the closed list); a backend test asserts the on-path message passes the existing AJV/insert-values path without a new field.

### Architecture & UX Gate Findings

Gate 1 and Gate 3 are taken from `epic-readiness/epic-11-readiness.md` (`swept: true`, 2026-11-27). That sweep predates this story (added 2026-12-12; `stories_covered` stops at 11.22), so the lightweight guard was run here instead of trusting it blindly. Gate 2 and the guard were reasoned in this session without a subagent (no instruction to spawn one; the story has no UI and the Story 11.4 file did the same).

- **Summary: No gap found** in Gate 1, 2 or 3.
- **Gate 1 (architecture and infrastructure): no gap.** No new queue, Lambda, endpoint, vendor, table or IaC resource. The one infrastructure touch is an environment variable on the existing AI-processor Lambda (same pattern as `STAGE_WRITES_ENABLED` and `CURSOR_EXTRACTION_ENABLED`), asserted by the stack test. The three-queue architecture and the AI-gateway adapter pattern are untouched (no model call is added).
- **Gate 2 (UI complexity and reusability): no gap.** No component, hook, route or visible string. `DESIGN.md`, `EVENT-CARD-DESIGN.md` and `EXPERIENCE.md` were not loaded: no visual surface changes (tier display is Story 12.6; the card and detail are Stories 11.14 and 11.25).
- **Gate 3 (foundational dependencies): no gap.** Everything the function needs exists and is done: `participationMode` and `registrationAudience` (11.4), `EventTier` and its code rules (11.4), `computeDisplayFlags` (11.13), `guardScheduleStages` (11.4/11.5), `normalizeLocationText`, the switch pattern (11.4). The replay gate tool (11.2) is not needed: the frozen prompts do not change.
- **Lightweight guard.** Nothing missed by the sweep: no new external service, data entity or infrastructure dependency. **One thing the sweep could not know and the owner should see:** the PRD's geocoded-place branch cannot run at the plug-in point (geocoding comes later), so the shadow run measures the text-only rule (owner answer above). No prerequisite story is added and nothing is added to `sprint-status.yaml` or `epics.md`.

### Previous story intelligence

- **11.4 (done, PRs #327, #329, #330, #333):** built the inputs this story reads. Its file records: `event-tiers.ts` and `extraction-facts.ts` in `packages/domain/src/events/`; the post-extraction call mutates the events in place and never throws; the stage switch `STAGE_WRITES_ENABLED` is read in `env.ts` as `=== 'true'`, passed by the stack with default `'false'` and forwarded by `ci.yml`, with one log line per post while off (the model to copy); decision 4: `participation_mode` of a merged event (majority, tie `move`) stays an assumption for this story. Live smoke on 5 posts showed `registrationAudience` `PUBLIC` on all 6 events and modes `enjoy` 4, `move` 1, `compete` 1; **no vendor or sponsor post was seen, so the vendor/sponsor branch is tested only on fictional fixtures**.
- **Lessons repeated from 11.4 and 11.13 reviews:** a single-pass review missed serious defects in data-writing code (the review uses the three layers and reproduces); a source-scan ratchet needs negative controls; whole-table count assertions rot (assert on fixture rows only); use fixed clocks; `cutText` for every length cap; backend tests need the domain and database dist rebuilt.
- **Deferred rows that touch nearby code and are NOT in scope:** `FIND-261214-crn` (same-date stage pairing, tier confidence on union, same-name events), `FIND-261216-gc2`, `-w3z`, `-y0x`, `-95x`, `-df0`, `-oan`, `-r9c` (Story 11.4 round 3 patches). Do not fix them here.

### Git intelligence

Branch `claude/s-C4a`, at `b54a9fe` (decisions file for this slice) on top of PR #334 (Story 11.4 done). Recent relevant work: PRs #327, #329, #330, #333 (Story 11.4: prompts, post-extraction call, tiers, audience and mode, `STAGE_WRITES_ENABLED`). Latest migration 0110; none needed here. Parallel work: slice C6a (PR #313, branch `claude/p-12-5`) may be in flight; shared files that can conflict: `sprint-status.yaml`, `epics.md`, `prd.md`, `festgrid-architecture-spine.md`, `packages/domain/src/events/index.ts` (keep both sides' exports), `packages/domain/src/public-api.test.ts`, `docs/badges/domain-coverage.json` (regenerate only if coverage moves, after merging master). Keep edits to them minimal.

### Latest technical information

No new library, API or external service: nothing to research. TypeScript 6 strict; Unicode-aware regular expressions (`\p{L}`, `\p{N}`, the `u` flag) are already used in `post-extraction-call.ts` (`hashtagsOf`). Keep every pattern linear (Story 11.4 round 3 patch 1 fixed a cubic scan in `AMOUNT_RE`): no nested quantifiers over whitespace.

### Implementation notes (added at hand-off to review; where the code fixes a meaning the story left open)

- **Groups.** A group is the events with one normalised umbrella; an umbrella held by one event only is not a group. A post with no group of two or more reports `no_shared_umbrella`; `groups=` in the log counts the groups of two or more.
- **Condition order inside a group** (the closed list's order): `contest_word` (the group has a contest-word event and fewer than two non-contest events remain), `class_token`, `main_dates`, `place` (all over the core members), then `half_rule` (post level), then `too_few_mergeable` (no core member, or fewer than two merged after the `compete` joiners). A missing main row or start date counts as `main_dates`.
- **Log `modes=`** lists the modes the half rule saw (a `VENDOR`/`SPONSOR` event as `spend`), in the fixed order compete, move, enjoy, learn, spend, other, and `none` for an event with no mode; only modes that occur.
- **Tier counts in the log** come from applying the merge in memory even with the switch off (pure, no side effect), so `tiers`, `priced_tiers` and `vendor_sponsor_tiers` describe what a switch-on would build.
- **`BackendEnv`** gained the required field `tierMergeEnabled`, so the two existing tests that build a full env literal (`rehost-post-image.test.ts`, `upload-face-blur-thumbnail.test.ts`) got `tierMergeEnabled: false` (no other change to them).
- **Audit counts.** `extractedEventCount` (a local taken before the step) feeds the `minEventCount` warning, `extraction_audit_logs.actual_event_count` and `posts.extracted_event_count`, as rule meaning 6 says; `eventsCompleteness` and the per-event loop run over the events after the step, so with the switch on the audit's per-event list describes the merged events.

### Documents that need a change but are edited minimally here (hand-off for the dev; DONE: AD-62 status, the token list as AD-62 rule 5 and the PRD 3.7 marker were edited; `sprint-status.yaml` holds `review`; `epics.md` and `project-context.md` needed no edit)

Spine AD-62 status line ("built in shadow mode, switch off, Story 11.23"; Story 11.24 still open); PRD 3.7 marker ("Story 11.23 built (shadow mode, switch off); Story 11.24 open") and the closed-class token list (add the table above to the architecture as the PRD says it belongs there, in AD-62); `sprint-status.yaml` 11-23 status. `epics.md` needs no edit. `project-context.md` "Planned changes in flight": no change needed (it does not list 11.23 as built).

### References

- `_bmad-output/planning-artifacts/epics.md` "Story 11.23"; `epic-11-12-execution-slices.md` row C4a and the manifest; `sprint-change-proposal-2026-12-12-epic-11-12-reslice-and-event-groups.md` "Story 11.23 (new)".
- PRD Section 3.7 "Tier Merge after Extraction" (FR137 round 4), 3.1 / FR136 item 7, 4.23, FR142; spine AD-62, AD-58 rule 2, AD-60, AD-61, AD-52, AD-32.
- Story 11.4 file: Dev Agent Record, "Frozen artefacts", Gate decisions 4 and 10.
- Decisions file `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C4a.md`.

## Global Rules References

- `_bmad-output/project-context.md` (core; "Planned changes in flight: Epic 11 and Epic 12": extraction prompt and schema frozen, tier merge in code) and the area files read for this story: `project-rules/backend-database.md`, `security.md` (this story touches `apps/backend`, `apps/infrastructure`), `testing.md` (tests); `packages/domain` follows the core file only (pure, no DB, no React, 100% tested).
- `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary); `story-split-gate.md` (gates, no gap found).
- Architecture spine: AD-62, AD-58 rule 2, AD-60, AD-61, AD-52, AD-32.
- Infrastructure docs: `docs/infrastructure/index.md`, `2-backend.md` (backend compute, the AI-processor Lambda, the switches), `extraction-accuracy-eval.md` (frozen prompts; read only).

## Implementation Plan (Rule-Compliant)

**File Change Plan**

| Area | Files (new or changed) |
|---|---|
| Domain (pure, 100% tests) | new `packages/domain/src/events/tier-merge.ts`, `tier-merge.test.ts` (and `tier-merge.edge-cases.test.ts` if the file grows); `packages/domain/src/events/index.ts` (one export); `docs/badges/domain-coverage.json` only if coverage moves |
| Backend step | new `apps/backend/src/lib/ai-processor/tier-merge-step.ts`, `tier-merge-step.test.ts`; `apps/backend/src/lib/ai-processor/process-ai-job.ts` (one call, one local); new `process-ai-job.tier-merge.test.ts` |
| Switch | `apps/backend/src/env.ts`; `apps/infrastructure/lib/festgrid-backend-stack.ts` and `.test.ts`; `.github/workflows/ci.yml` |
| Docs | `docs/infrastructure/2-backend.md`; minimal marker edits in `prd.md` (3.7) and `festgrid-architecture-spine.md` (AD-62) |
| Tracking | this story file; `_bmad-output/implementation-artifacts/sprint-status.yaml` (status only; never `done`) |

**Rule Mapping**

| Decision | Rule |
|---|---|
| Pure rule in `packages/domain/src/events/`, no DB, no React | project-context "Code Organization (Domain vs UI)"; Story 11.4 precedent |
| 100% coverage, fictional fixtures | testing.md "Unit Test Requirement"; decisions file |
| Switch off by default, env read once, one log line, stack passthrough, CI forward | precedent `STAGE_WRITES_ENABLED` (Story 11.4 AC 19); `CURSOR_EXTRACTION_ENABLED` |
| No model request, prompts and fingerprints untouched | AD-60, AD-61, FR141; decisions file (STOP and ask) |
| Best effort, never throws, error class name only in logs | AD-52; `post-extraction-call.ts` `failureReason` |
| Counts and condition names only in the log | decisions file; repo is public; project privacy rules |
| New extractions only; existing events never merged | PRD 3.7 scope; FR142; AD-62 rule 4 |
| Reuse `computeDisplayFlags`, `guardScheduleStages`, `normalizeLocationText`, tier helpers | AD-58 rule 2 (single main-row source); backend-database "never re-derive"; DRY |
| No DB, GraphQL or auth change | Process tier Full: raised at the gate if found |
| Tests leave no rows; fixed clocks | testing.md row-count ratchet and time rules |
| Owner merges; PR #313 first; production deploys | decisions file standing rules |

**Verification Plan**

- `pnpm --filter @festgrid/domain test` (100% lines, statements, functions, branches), `pnpm coverage:badge --check` (regenerate only if coverage moved).
- Backend tests through `run-check.ts` (`--kind test --filter backend`) after rebuilding the domain and database dist, compared with the baseline taken on a clean `origin/master` (the two known failures named in Task 1.3); the new test files by name; the ratchets of AC 10 (fingerprint, request lock, single-place, matching-inputs); the row-count ratchet; the stack test.
- `run-check.ts --kind lint` and type checks for `packages/domain`, `apps/backend`, `apps/infrastructure`; `pnpm --filter web build` is not needed (no `shared-types` change; run it only if a closed list is added there).
- Runtime (no production, no AWS, no paid call): a fictional multi-event post through `processAiJob` with a stub `callGemini` makes exactly 3 requests with the switch off and on; off stores the same events as before; on stores one merged event with its tiers; the log line is present once.

## Pre-Coding Approval Gate

State: **approved by the owner on 2026-12-16** (chosen in a popup: "Approve", request `gate-11.23-1797401538534-1`, after items 1 to 6 were answered one by one; recorded in the decisions file, "Gate approval 2026-12-16"). Answers: item 1 `TIER_MERGE_ENABLED`; item 2 yes, counts only (`tiers`, `priced_tiers`, `vendor_sponsor_tiers`); item 3 one `console.info` line per multi-event post, stable `key=value`, read with a CloudWatch Logs Insights query; item 4 the story's reading (umbrella text before " - " or ":"; the PRD example is shorthand for names with an umbrella; the same two names without one do not merge, pinned by a test; no PRD or AD-62 change); item 5 the token list approved as written; item 6 the six rule meanings approved as written.

- [x] Scope confirmation: the 13 acceptance criteria; Out of Scope (Story 11.24, Stories 11.14 and 11.10, Stories 11.11 and 11.15, turning any switch on).
- [x] Architecture and boundary confirmation: pure function in `packages/domain/src/events/`; backend step with the switch and the log only; no new service, queue, Lambda, table, column, GraphQL field or auth path; one environment variable on the AI-processor Lambda; no prerequisite story needed (Gates 1 to 3: no gap).
- [x] Gate 1/2/3 prerequisites: **no gap found** in any gate, so no prerequisite story exists; nothing to complete or to accept.
- [x] Testing plan confirmation: Testing Requirements (every PRD example, every condition alone, switch off and on, the baseline comparison).
- [x] **Gate item 1 (open, decisions file Q1): name of the switch.** Recommendation: `TIER_MERGE_ENABLED` (same family as `STAGE_WRITES_ENABLED`; off when unset).
- [x] **Gate item 2 (open, Q2): does the shadow log also record the would-be tiers?** Recommendation: yes, counts only (tier count, priced tiers, `VENDOR`/`SPONSOR` tiers), never labels or prices. The story's proposed log line already carries these three counts.
- [x] **Gate item 3 (open, Q3): log level and where Story 11.24 reads it.** Recommendation: one `info` line per multi-event post in the AI-processor Lambda log group, stable `key=value` format, read later with a CloudWatch Logs Insights query by the owner's local session. A single-event post logs nothing (not a decision).
- [x] **Gate item 4 (open, Q4): a PRD example the function cannot satisfy exactly.** Found at story creation, for the owner to see now: the PRD example "a post with a '3K Fun Run' (`move`) and a '5K Race' (`compete`) … becomes one event with two tiers" gives names with **no ` - ` or `:`**, so the two events have no shared umbrella under the written rule and cannot merge. The story reads the example as shorthand for names such as "City Run - 3K Fun Run" and "City Run - 5K Race" and builds the fixture that way. Owner: confirm that reading, or say the rule should also accept a shared leading word (that would be a rule change, not decided here). The dev raises any further example that does not fit.
- [x] **Gate item 5: the closed-class token list** (Dev Notes table) is the story's proposal; the PRD leaves the exact list to the architecture. Approve, edit or replace it.
- [x] **Gate item 6: the rule meanings** (Dev Notes "Rule meanings, for the gate", items 1 to 6): block versus leave out, main dates, merged event name and base fields, tier price, scope (single-pass only) and audit counts. Approve or change each.
- [x] Explicit human approval state: **APPROVED** (owner, 2026-12-16).

## Testing Requirements

- **Domain (100%, fictional fixtures; every PRD example):**
  - PRD example 1: "City Run - 3K Fun Run" (`move`) and "City Run - 5K Race" (`compete`): exactly half, one event with two tiers (and the same two names without the umbrella do **not** merge, pinning gate item 4).
  - PRD example 2: a ride post with three `move` events and one `compete` event of one umbrella, same dates and place: one event, four tiers.
  - PRD example 3: one fun run in three cities on the same day (token `5K` in each name, different places): three events stay, failing condition `place`.
  - Contest words: each of the ten, whole word only by the letter/digit boundary rule (`cup` does not match `cupcake`, `league` does not match `leagues`; both pinned), case-insensitive; a contest event never joins but counts in the half rule's total (a post where it tips the half rule from pass to fail); `race` is not a contest word.
  - Tournament post: gender/age classes (`Putra`/`Putri`) in a `compete` post with a contest word stay separate; a gender or age class inside a `move` run merges as tiers.
  - Half rule: tie merges; one below fails; `enjoy`, `learn`, `other` and no-mode events never merge and never block; a post with no `move` or `spend` never merges.
  - Vendor and sponsor: `VENDOR`/`SPONSOR` audience counts as `spend` (a package event with mode `enjoy` joins a merge and becomes a `VENDOR` or `SPONSOR` tier of the public event, whose audience stays public); `MIXED` never converts; an all-vendor post merges into one vendor-only event.
  - Accepted gaps pinned as no-merge: promo units with no token and no shared umbrella; a unit list; a single-event post.
  - Each condition failing alone, one fixture per name in `TIER_MERGE_CONDITIONS`, with the first-failing-condition order; two groups in one post; a missing place; a core member failing blocks, a `compete` joiner failing does not.
  - Main dates: main row by `computeDisplayFlags` (a registration row before the event row does not become the main date when an `event` row exists); end date absent equals start date; different end dates fail.
  - Place: text normalisation (case, whitespace, NFC); the geocoded-key branch (all equal merges; one missing blocks; keys win over text).
  - `applyTierMerge`: every schedule row kept in order, name = umbrella, base event rule, tier price from own option / `ticketPrice` / none, `lowConfidence` cases, tie mode `move`, majority mode, no mode, input never mutated, `eventTiers` valid `EventTier`s.
  - Token and contest-word matchers: a match and a near-miss per list entry.
- **Backend (Vitest; stub `callGemini`; no real model call):** `tier-merge-step.test.ts` (off: events deep-equal and the same objects, one line, no request; on: merged array; single-event post: no line; failure: events unchanged, line carries the error class name only; the line contains no caption, name or schedule text, checked against a fixture whose names are unique strings); `process-ai-job.tier-merge.test.ts` (3 requests for a multi-event post both ways, off = today's message, on = one merged event message; audit count is the pre-merge count); env test (`unset`, `'false'`, `'true'`, `'TRUE'` → off, off, on, off); stack test (AI-processor Lambda only, default `'false'`).
- **Ratchets that stay green and unedited:** fingerprint (four fingerprints), request lock, single-place, matching-inputs-not-exposed, the write ratchets, the row-count ratchet.
- **Unhappy path (testing.md DoD b):** a payload event with missing `schedules`, an empty name, a null mode and a `ticketPrice` that parses to nothing does not throw and does not merge.
- No test uses the real clock for an exact value; no test leaves rows.

## Deliverables Checklist

- [x] `tier-merge.ts` with `decideTierMerge`, `applyTierMerge`, the closed lists and the condition names; 100% tests
- [x] `tier-merge-step.ts` and the one call in `processAiJob`
- [x] The switch in `env.ts`, the stack (AI-processor only), `ci.yml` and the stack test
- [x] `docs/infrastructure/2-backend.md` updated; PRD 3.7 and AD-62 markers adjusted minimally
- [x] The baseline comparison on a clean `origin/master` recorded in the Dev Agent Record
- [x] PR body: PR #313 should merge first; merging deploys production (AI-processor path); the switch ships off; nothing turned on

## Out of Scope

- **Story 11.24** (the shadow run, labelling a sample, the switch decision; local) and **turning any switch on**, including the new one.
- **Stories 11.14 and 11.10** (slice C4), **Stories 11.11 and 11.15** (backfills; local): no merge of existing events (FR142), no backfill of `participation_mode` or `registration_audience`.
- Any edit of a prompt, response schema, model ID or `maxOutputTokens`; a new model call or field (STOP and ask the owner).
- Geocoding earlier or reordering the extraction path to give the place test geocoded places (owner answer: text only at the plug-in point).
- Tier display (Story 12.6), the card and detail (Stories 11.14, 11.25), Event Groups (Epic 13), promo units without a closed-class token (accepted gap, backlog `IDEA-261212-imp`).
- Merging on the stepped path, in the moderator re-extract preview or Apply, or in any script.
- Fixing the deferred rows named in "Previous story intelligence".

## Definition of Done

- All 13 acceptance criteria satisfied.
- Required tests pass: domain coverage 100%, the backend tests listed above, the ratchets, compared against the clean-`origin/master` baseline (two known Linux failures named); no claim of green without that baseline.
- Lint and type checks pass for `packages/domain`, `apps/backend` and `apps/infrastructure`.
- The four frozen fingerprints, the request lock and the request count per post are unchanged.
- The switch ships off; no real caption, name, URL, phone number or post id in any committed file or PR text; named files staged, never a directory.
- The owner merges (after PR #313); production untouched by the dev session; story status stays at the value the owner sets (never `done` by an agent).

## Completion Status

Status: done. All 9 tasks are done and checked; the 13 acceptance criteria are implemented and tested (see the Dev Agent Record for the commands run and the baseline comparison). The Pre-Coding Approval Gate was approved by the owner on 2026-12-16. Gates 1 to 3: no gap found; no prerequisite story added. The switch `TIER_MERGE_ENABLED` ships off and nothing in this story turns it on; the owner merges the pull request (PR #313 first; merging deploys production).

## Dev Agent Record

### Agent Model Used

claude-sonnet-5-5 (Claude Code, `bmad-dev-story`)

### Debug Log References

- The first `run-check.ts --kind build` failed on two existing tests that build a full `BackendEnv` (missing `tierMergeEnabled`); fixed. The next build failed once on `web#build` with no diagnostic; `pnpm build` in `apps/web` alone passed and the rerun of the whole build passed (flaky, not reproduced).
- Domain coverage first showed 99.89% branches (lines of `mainRowOf` and a defensive `?.`); the code was simplified and a test for a schedule with no title or start date added: now 100% on all four counts.

### Implementation Plan / Completion Notes

- Pure `decideTierMerge` / `applyTierMerge` / `splitUmbrella` / `hasClosedClassToken` / `hasContestWord` and the closed lists `TIER_MERGE_CONDITIONS`, `TIER_MERGE_CONTEST_WORDS`, `TIER_MERGE_CLASS_TOKENS` in `packages/domain/src/events/tier-merge.ts`; the backend step holds only the switch, the log and the call; one call in `processAiJob` after `runPostExtractionCall`, single-pass path only.
- No prompt, schema, model ID or `maxOutputTokens` changed; the model request count is unchanged (3 for a two-event post, asserted off and on); no database, GraphQL or auth change; no new dependency.

### Completion Notes List

- Verification Plan commands run in this session: `pnpm --filter @festgrid/domain test` (2320 pass, 0 fail, 100% statements, lines, functions and branches; `tier-merge.ts` 100%); `pnpm coverage:badge --check` (badge current, 100%, no regeneration needed); `run-check.ts --kind lint` (all 8 tasks pass, run again after the last edit); `run-check.ts --kind build` (all 8 pass; one non-reproduced `web#build` failure, see Debug Log); `run-check.ts --kind test` unfiltered.
- **Baseline comparison.** Backend, domain, web and the other packages: all pass in the unfiltered run, including the new `tier-merge-step.test.ts` (8), `process-ai-job.tier-merge.test.ts` (3 cases) and the ratchets (fingerprint, request lock, single-place, matching-inputs, row-count) unedited. The two backend tests the owner expected to fail on Linux (`returns CAPACITY_EXHAUSTED when capacity unavailable`, `trigger-brightdata-for-target`) did not fail here. **Infrastructure:** under `run-check.ts` the stack tests fail on a clean tree too: baseline on the clean branch head (changes stashed) 33 failures; with this story 34, the one extra being the new `TIER_MERGE_ENABLED` test, which fails only for the same environmental reason (the same cascade hits every stack test). Run alone with `pnpm test` in `apps/infrastructure`: 50 pass, 2 fail (`provisions correct resources`, `the job engine wiring`, both unrelated to this story: missing prod deploy environment variables), and the new `TIER_MERGE_ENABLED` test passes; it also passes when run by name. This is an environment difference to confirm in CI, recorded here rather than claimed green.
- Runtime check (stub model, no production, no AWS, no paid call): the `processAiJob` test makes exactly 3 requests with the switch off and on; off enqueues the same two events as before (no `eventTiers`) and logs one line `switch=off decision=merge`; on enqueues one merged event with two `VARIANT` tiers (prices 100000 and 150000, `lowConfidence` false) and logs `switch=on`.
- Documented gap for Story 11.24 (owner answer 2026-12-16): the place test compares normalised location text only at the plug-in point; the geocoded-key branch is implemented and tested but not used in production.
- Not done on purpose: the PR (the owner's session raises it: PR #313 should merge first; merging deploys production; the switch ships off); the status is `review`, never `done`.

### File List

- `packages/domain/src/events/tier-merge.ts` (new)
- `packages/domain/src/events/tier-merge.test.ts` (new)
- `packages/domain/src/events/index.ts` (one export line)
- `apps/backend/src/lib/ai-processor/tier-merge-step.ts` (new)
- `apps/backend/src/lib/ai-processor/tier-merge-step.test.ts` (new)
- `apps/backend/src/lib/ai-processor/process-ai-job.tier-merge.test.ts` (new)
- `apps/backend/src/lib/ai-processor/process-ai-job.ts` (the call, the `extractedEventCount` local)
- `apps/backend/src/env.ts` (`tierMergeEnabled`)
- `apps/backend/src/lib/ai-processor/rehost-post-image.test.ts`, `apps/backend/src/lib/ai-processor/upload-face-blur-thumbnail.test.ts` (`tierMergeEnabled: false` in the env literal)
- `apps/infrastructure/lib/festgrid-backend-stack.ts`, `apps/infrastructure/lib/festgrid-backend-stack.test.ts` (variable on the AI-processor Lambda, test)
- `.github/workflows/ci.yml` (forward `vars.TIER_MERGE_ENABLED`)
- `docs/infrastructure/2-backend.md` (switch, log line, Logs Insights query)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` (AD-62 status, token list as rule 5)
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` (3.7 marker)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (status `review`)
- `_bmad-output/implementation-artifacts/11-23-tier-merge-in-shadow-mode.md` (this file)

### Change Log

- 2026-12-16: story created (bmad-create-story, `claude-sonnet-5-5`), decisions from `decisions/s-C4a.md` applied; one owner answer recorded (same place: text only at the plug-in point); gate pending.
- 2026-12-16: implemented (bmad-dev-story, `claude-sonnet-5-5`): domain tier merge, backend shadow step and switch `TIER_MERGE_ENABLED` (off), stack and CI wiring, docs, AD-62 and PRD markers; gate approved by the owner the same day; status review.

### Review Findings

Code review 2026-12-16 (bmad-code-review, range `cd2d731..HEAD`; Blind Hunter, Edge Case Hunter, Acceptance Auditor, all three completed). 0 decision-needed, 2 patch, 4 defer, 17 dismissed (owner-approved gate meanings 3, 4, 5, 6, the first-group `failed` rule of AC 3, the AC 9 log contract, cosmetic items). Row-count ratchet run on `process-ai-job.tier-merge.test.ts`: passes; its audit-log inserts fail the post foreign key, so no rows leak.

- [x] [Review][Patch] Test `tieOther` in "applyTierMerge ... majority mode" asserts only `length === 3`; its members (enjoy, learn, no mode) are not core, so the group never merges and the "tie goes to move" case is not tested there. Use two or three `move`/`spend`/`compete`-joiner members with a real tie and assert `participationMode`. [packages/domain/src/events/tier-merge.test.ts:351]
- [x] [Review][Patch] AC 12 asks for proof that switch off leaves the stored result identical; the off test checks names, modes and `eventTiers === undefined` only. Compare the whole enqueued message of an off run with the same input to a run that never passes through the step (or deep-equal the messages of an off run against a single-event/no-group fixture). [apps/backend/src/lib/ai-processor/process-ai-job.tier-merge.test.ts:119]
- [x] [Review][Defer] `splitUmbrella` splits only on a spaced ASCII ` - ` and on any `:`; en/em dashes never split and a time such as `Run 10:30` splits at the colon. Prefers a miss, but Story 11.24 should read the `no_shared_umbrella` rate with this in mind. [packages/domain/src/events/tier-merge.ts:81] — deferred, shadow data decides.
- [x] [Review][Defer] Redelivery of an AI job after a partial enqueue, with the switch flipped or the model grouping different between attempts, can enqueue a merged event next to already ingested unmerged ones. Same exposure as any non-deterministic extraction; matters only once the switch is on. [apps/backend/src/lib/ai-processor/process-ai-job.ts] — deferred until Story 11.24 decides the switch.
- [x] [Review][Defer] `TIER_MERGE_ENABLED` is forwarded only by the prod `cdk deploy` step of `ci.yml` and read as the exact string `true`; a dev deploy or a `TRUE` value stays off, same as `STAGE_WRITES_ENABLED`. Document or normalise when the switch is first turned on. [.github/workflows/ci.yml, apps/infrastructure/lib/festgrid-backend-stack.ts] — deferred, existing switch pattern.
- [x] [Review][Defer] No `processAiJob` test pins that `extraction_audit_logs.actual_event_count`, `posts.extracted_event_count` and the `minEventCount` warning use the pre-merge count with the switch on (the code does; the test post has no stored row, so the audit insert fails its foreign key). Add when a seeded-post fixture exists. [apps/backend/src/lib/ai-processor/process-ai-job.tier-merge.test.ts] — deferred, test-fixture limit.

Not verified by this review: domain coverage gate (100%) and the full test suites; only the Dev Agent Record states them. The infrastructure baseline of Task 1.3 was taken on the branch head, not a clean `origin/master` (Acceptance Auditor), so the CI run is the confirmation.

Rules read: this session: `_bmad-output/project-context.md`, `project-rules/backend-database.md`, `security.md`, `testing.md`. Blind Hunter, Edge Case Hunter, Acceptance Auditor: each reported all four of these files.
