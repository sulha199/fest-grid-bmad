---
backlog_id: CC-261212-ntt
date: 2026-12-12
trigger_story: none (owner request; inputs = epic-11-12-reslicing-plan-2026-12-06.md, POC final-prompt-package.md, epic-11-12-pr-alignment-2026-12-10.md, event-groups-plan-2026-12-10.md)
parent: CC-261124-vjh
scope: Moderate (backlog reorganization of two in-flight epics plus one new epic; no MVP goal changes)
mode: Batch draft, approved by the owner part by part (Parts A to H)
status: approved
approved: 2026-12-12
approved_by: owner (approval dialog in this session; column name confirmed in a follow-up question; supervising session 6810b4 relayed the same answers)
model: claude-opus-5-5 (planning only; no application code, no migrations)
---

# Sprint Change Proposal: reslice Epics 11 and 12, open Epic 13 (Event Groups)

## Reviewer summary

The extraction work of Epic 11 is no longer design work: the main prompt (RC, six stage values), the post-extraction call v4 (arms S and X) and the per-event tier call v3 passed their gates and are **frozen**; the tier merge, the registration-date rule and the activity hiding are **code rules** already written into the PRD (Sections 3.1, 3.7, 3.20). The open stories still describe the old step-by-step plan (one prompt change per story, each through its own gate). This proposal moves the gated artifacts into production with fewer, larger stories and a fingerprint ratchet, and opens Event Groups as its own epic.

**Owner principle (2026-12-12):** a story moves an artifact that already passed its gate (prompt, schema, fingerprint, PRD 3.7 code rule) into production plus a ratchet; it does not redesign. Stories that touch the same code or table are merged. As few stories as possible, without lowering the write-path safeguards (P1) and without reopening anything frozen.

| | Open stories before | Open stories after |
|---|---|---|
| Epic 11 | 15 (11.2, 11.4, 11.6, 11.7, 11.8, 11.10 to 11.16, 11.18z, 11.20, 11.21) | **11** |
| Epic 12 | 12 (12.1b, 12.2, 12.4a, 12.5, 12.5a, 12.6 to 12.10, 12.11z; 12.5 in flight; 12.5a from PR #313's split of 12.5) | **8** (plus 12.5b, done in PR #313) |
| Epic 13 Event Groups (new) | — | **5** |

**Approved 2026-12-12** (Part A with 11.15 kept separate; column renamed to `event_tiers`; see Section 7). Parts: A (Epic 11 stories) · B (Epic 12 stories) · C (Epic 13) · D (order and slices) · E (architecture) · F (PRD) · G (renumbering PR 87 and PR 315) · H (tracking files). Applied after approval (plan step S4).

## 1. Issue summary

- **Trigger.** The registration-extraction POC finished (plan `epic-11-12-reslicing-plan-2026-12-06.md`, log entries up to "lanjutan 23"): RC passed the formal gate (findings 12.17: fewer-than-verified 3 of 88 against production 12 of 82; zero cap hits; stage valid on every row); the post-extraction call v4 passed its blind gate with one failed guard closed by a code rule (findings 12.24); the owner froze both (final-prompt-package Sections 2, 6 to 9).
- **Problem.** Epics 11 and 12 hold 27 unfinished stories (26 on master plus 12.5a from PR #313's split of 12.5); the weekly budget covers about 3 to 4 stories, and most of the cost per story is process (create-story, gates, three-layer review, supervision), not code. Several open stories describe work that the POC already did (prompt design, measurement) or that is now one code rule.
- **Owner decisions this proposal carries** (plan Sections 3 to 8): R1 to R7, P1 (three process tiers with automatic escalation to Full for data writes, GraphQL schema changes and auth), Q1 (detail page body is a separate Epic 11 story after 12.5), Q2 (one prompt release, already happened), Q3 (tiers), Q4 (description only in the page body), decision A (programme lineup = one event plus a highlight list), the 2026-12-11 tier decisions, the round-4 PRD rules, and the 2026-12-12 answer on Story 11.2 (Section 3.1 below).

## 2. Impact analysis (checklist result)

| Checklist item | Status | Finding |
|---|---|---|
| 1. Trigger and context | [x] | POC complete, prompts frozen; plan S1 to S4 open. |
| 2.1 Current epic still completable | [x] | Yes, with fewer stories. |
| 2.2 Epic-level changes | [!] | Epic 11 and 12 resliced (Parts A, B); new Epic 13 (Part C). |
| 2.3 Future epics | [!] | PR 87 and PR 315 renumbered (Part G). |
| 2.4 Obsolete or new epics | [!] | 11.6, 11.7, 11.8, 11.12, 11.18z, 11.20, 11.21, 12.7, 12.9, 12.11z absorbed into other stories (11.15 stays its own story); three new stories (11.23, 11.24, 11.25). |
| 2.5 Order | [!] | S1 resolved: the main-call port and the derivations story are independent and run in parallel (Part D). |
| 3.1 PRD conflicts | [!] | FR141 wording (owner condition b), FR136 header stale, Section 4.4 stale, story markers "set by correct-course", three open parameters (Part F). |
| 3.2 Architecture conflicts | [!] | AD-58 to AD-61 amended; AD-62 (tier merge) and AD-63 (Event Groups) new (Part E). |
| 3.3 UX conflicts | [N/A] | No UX change in this proposal; detail body and card follow the existing approved UX; Epic 13 UX comes later. |
| 3.4 Other artifacts | [!] | `project-context.md` block, `epic-11-12-execution-slices.md`, `sprint-status.yaml`, backlog row (Part H). |
| 4. Path forward | [x] | Direct adjustment (Section 3). |
| 5. Proposal components | [x] | This document. |
| 6. Final review and handoff | [x] | Approved 2026-12-12 (Section 7). |

**Readiness carry-over (S2 check against `epic-readiness/epic-11-readiness.md` and `epic-12-readiness.md`):** every merged story keeps the AC corrections of the stories it absorbs. G1-1 (no story owned the GraphQL fields) is now owned: schedule display fields and `Event.highlight` plus the detail list by 11.13; tiers and `fromPrice` by 12.6; `coreEventName` never exposed. Story 0.55 (active selector) is done; Story 0.57 (trusted client IP) is done too (PR #318), so 12.10 is no longer blocked by it. No new Gate 1 or Gate 3 gap was found; Epic 13 needs its own `bmad-epic-readiness-check` before its first story.

## 3. Recommended approach

**Direct adjustment.** No rollback (nothing built is wrong), no MVP change. The merged stories keep every acceptance criterion of the stories they absorb; what disappears is repeated process, not safeguards.

### 3.1 Story 11.2 leaves the critical path (owner answer 2026-12-12, with two conditions)

- The first release of the frozen prompts is gated by the POC gates (findings 12.17 for the main call, 12.24 for the post-extraction call). The port must reproduce them byte for byte.
- **(a) Fingerprint ratchet:** a test fails when any of the following differs from the fingerprint recorded by the last passed gate: system text, response schema, model ID and `maxOutputTokens`, for each of the four frozen calls: main call RC (`85f1129049f7bb5d+7df66da1030dea3f`), post-extraction arm S (`3bd6da4070ff18cb+159dd9255bc2d937`), arm X (`fcab594fe65d8479+198d082ed20a5fa7`) and per-event tier call v3 (`b1c3e3ce67c8617f+bfacd2f54dd6ec37`), model `gemini-3.5-flash-lite`, `maxOutputTokens` as gated (8192 for the main call). The model ID is checked where production reads it (the `GEMINI_MODEL` default in `apps/backend/src/env.ts` and the value the infrastructure sets), so a model swap also fails the ratchet (R5).
- **(b) FR141 wording** (Part F): first release gated by the POC gate; any later prompt or schema change fails the ratchet until the gate runs and records new fingerprints; the gate tool (11.2) is built before the next prompt change or before 12.2, whichever comes first.

### 3.2 Process tiers (P1, P2)

| Tier | For | Flow |
|---|---|---|
| Full | data writes, extraction, auth, security, migrations, GraphQL schema | create-story, gate, dev, three-layer review |
| Light | display-only work on data already exposed | `bmad-quick-dev` with a spec, one review round |
| Small | fixes, backlog notes, measurement tasks | `bmad-quick-dev` directly |

A Light or Small story is escalated to Full automatically when it writes to the database, changes the GraphQL schema or touches auth (P1). P3: supervising sessions stay short, one per big decision.

### 3.3 Effort, risk, timeline

- 19 open stories instead of 27 (counted as open stories: done ones such as 12.5b are listed but not counted), plus Epic 13's 5 that were not planned before. On the critical path to visible honest dates and highlights: 11.4 and 11.13 (parallel), then 11.11. Roughly 5 to 6 weeks at 3 to 4 stories per week once 12.5 is done, with the tier-merge switch decided after its shadow run (months; it blocks nothing).
- **Risk:** merged stories are larger. Mitigation: the story-split gate still runs at `bmad-create-story`; Full stories keep the three-layer review; data-writing code keeps the layered review (memory note on single-pass reviews missing defects). The largest stories are 11.4 and 11.13; each is split into two pull requests where the deploy order needs it, not into two stories.

## 4. Detailed change proposals

### Part A: Epic 11 story set (11 open stories)

Done and unchanged: 11.1, 11.3, 11.5, 11.9, 11.19, 11.22. Story 11.17 stays reserved.

| # | Story (new title) | Absorbs | Tier | Where | Depends on |
|---|---|---|---|---|---|
| 11.4 | Port the frozen extraction prompts to production with the fingerprint ratchet | 11.4, 11.6, 11.8 | Full | local | none (Turunan in parallel) |
| 11.13 | Derive display flags and the highlight on every write path, expose them, and ratchet them | 11.13, 11.7, 11.18z, FR136 item 7 card-date rule | Full (two PRs: API, then web) | cloud | none (soft: reads tiers, `activityType`, `registrationAudience` when present) |
| 11.23 | Tier merge in shadow mode (switch off, decisions logged) | new (PRD 3.7 Tier Merge) | Full | cloud | 11.4 |
| 11.24 | Shadow run: label a sample before reading the log, decide the tier-merge switch | new | Small (owner checkpoint) | local | 11.23 plus the sample |
| 11.11 | Backfill active events from stored data, with the healing sweep | 11.11, 11.12 | Full | local (sweep step code is cloud-able) | 11.4, 11.13 |
| 11.15 | Backfill active events by re-reading captions in a local session (layer 2) | unchanged (owner, 2026-12-12: stays separate) | Full | local | 11.11 |
| 11.25 | Event detail page body: description, highlight list, dummy-date sentence, stage labels | new (Q1; detail part of 11.14) | Light | cloud | 12.5, 11.13 |
| 11.14 | Redesign the grid card (card part only) | 11.14 card part | Light | cloud | 11.13; prototype precondition |
| 11.10 | Match new race-pack posts into the main event | unchanged | Full | cloud | 11.4 |
| 11.16 | Pin repair: investigate wrong-city matches, clear online-only pins, re-geocode never-attempted pins | 11.16, 11.20, 11.21 | Full | local | none |
| 11.2 | Replay gate tool | unchanged content, off the critical path | Full | local | before the next prompt change or 12.2 |

(11.2 is listed last because it is off the critical path. 11.24 is a Small owner checkpoint, so Epic 11 holds 10 stories of real build work.)

**Why each merge holds (same code or same table):**
- 11.4 + 11.6 + 11.8: one ingestion write path (`apps/backend/src/lib/ai-processor`), one variant module (`production-extraction-variant.ts`), one request-lock test, one ratchet, one live smoke on real posts, the same `events` and `schedules` columns.
- 11.13 + 11.7 + 11.18z: both domain functions (`computeDisplayFlags`, `composeHighlight`) are called from the same write paths (ingestion, correction, merge, set primary post, re-extract apply, backfill, admin scripts); touching each path once is cheaper than twice; the ratchet ships with the functions it guards.
- 11.11 + 11.12: the same active-event selector and data-script harness (Story 0.55), the same columns, the same owner go-ahead. 11.15 (local Claude re-read with blur on the developer machine) stays separate by owner decision.
- 11.16 + 11.20 + 11.21: the same geocoding path and pin columns; 11.21 already waited on 11.20.

#### Story 11.4 (rewritten)

OLD title: "Require a stage per schedule row and keep the main flag derived in code" (plus 11.6 "Extract prizes, promos, inclusions, free flag and speaker performers" and 11.8 "Merge location keywords, tiers and core event name into one post-extraction call").

NEW: **Story 11.4: Port the frozen extraction prompts to production with the fingerprint ratchet**

**As a** developer, **I want** the gated main prompt and the gated post-extraction prompts in production exactly as gated, with a ratchet that fails on any drift, **so that** new posts get stages, facts, tiers, core names, activity types, registration audience and participation mode without a redesign and without an ungated prompt change.

Acceptance criteria (carry every AC of old 11.4, 11.6 and 11.8 that still holds, plus):
- **Main call.** `PRODUCTION_EXTRACTION_VARIANT` becomes RC (`_bmad-output/poc/registration-extraction/arms-rc.ts`, `private/prompts/RC.*` on the owner's machine): six stage values, typed facts (`prizes`, `promos`, `inclusions`, `isFree`), the speaker item for `performers`, no `evidence` field, explicit `maxOutputTokens` 8192, new instructions at the end. Its fingerprint equals `85f1129049f7bb5d+7df66da1030dea3f`. The request-lock fixtures change in this story with the gate references (findings 12.17).
- **Post-extraction call.** Arms S and X of v4 and the per-event tier call v3 replace the location-keywords call (AD-60 amended): one-event post 2 requests, multi-event post 3; stepped path unchanged and without a tier call. Fingerprints S `3bd6da4070ff18cb+159dd9255bc2d937`, X `fcab594fe65d8479+198d082ed20a5fa7`, tier v3 `b1c3e3ce67c8617f+bfacd2f54dd6ec37` (findings 12.24). The superseded v2 fingerprints listed in `final-prompt-package.md` Section 2 are not used.
- **Fingerprint ratchet** as in Section 3.1 (a): four calls, each over system text, schema, model ID and `maxOutputTokens`.
- **Writes.** `stage` with `stage_source = model` and the existing stage guard for a missing value; facts into the Story 11.3 columns; `core_event_name`, `activity_type`; tiers (`EventTier`, Section 4.23 of the PRD) into `events.event_tiers` (the Story 11.3 column `price_tiers` renamed in this migration; it is empty and nothing reads it; owner decision 2026-12-12); new nullable columns `events.registration_audience` (`PUBLIC | VENDOR | SPONSOR | MIXED`) and `events.participation_mode` (`compete | move | enjoy | learn | spend | other`) with CHECK constraints (one migration, with the rename). For a merged event (Story 11.23, when its switch is on) `participation_mode` holds the majority mode of its source events, a tie resolved to `move`; the per-event modes stay in the shadow and decision log (assumption, Section 6). Merge, `mergeSchedules` and the correction path carry `stage` and `stage_source`, never overwriting a moderator-set stage (old 11.4 AC). `normalizeExtractedTime` stays on every time (PR #268).
- **Code rules from the POC** (no prompt change): a tier whose price text is longer than 20 characters is rejected (a range written as one string); a location item that is not in the input is ignored; two options with the same label (a range split in two) collapse to one; `MIXED` never decides a card date; `VENDOR` and `SPONSOR` tiers never set `fromPrice`; tiers are written when an event has two or more tiers (PRD 4.23, replacing "two distinct amounts"); `lowConfidence` when the amount is not in the caption text.
- **Main flag.** The model's `isMainSchedule` is still read until 11.13 ships; 11.13 removes it as a source. (Moved from old 11.4 so 11.4 and 11.13 are independent.)
- **Live smoke**, not a gate: a handful of real posts through the production code path on the owner's key (stage present, facts stored, second call parts validated separately, no cap hit); requests counted with `quota-budget.mjs`.
- `coreEventName`, `activityType`, `registrationAudience` and `participationMode` are not exposed on any UI or GraphQL list field (ratchet in 11.13).
- Performer-contact guard (Story 3.6j) still runs on the wider performer rule; `ticketPrice` stays in the output and in `schedules.ticket_price`.

#### Story 11.13 (rewritten)

NEW title: **Derive display flags and the highlight on every write path, expose them, and ratchet them**

ACs: all ACs of old 11.13 (C6 rules, field map on display columns, the GiST index migration, the nine fixtures, `EXPLAIN`, the read-only allowlist of the 11.3 ratchet), all ACs of old 11.7 (composer port, count format, no "+N", recompute step of active events in the 5-minute sweep, property test card = first detail item), old 11.18z (source scan), plus:
- `computeDisplayFlags` is the only source of `is_main_schedule`; the model's value is ignored from this story on.
- **FR136 item 7 (registration-date rule):** a pure domain function labels a registration row whose title names a tenant, vendor or sponsor registration (tenant, booth, vendor, sponsor, UMKM; the exact list belongs to AD-58); `computeDisplayFlags` never flags such a row and never makes a dummy date from it; every other registration row is a participant registration. When `registrationAudience` is `VENDOR` or `SPONSOR`, no registration row of the event is flagged. A vendor-only event therefore has no flagged row and drops out of every reader of the display columns (list, search, account page, feed) through the existing choke point `buildDefaultEventVisibilityConditions`; moderators still see it. Computed, not stored.
- **Composer additions (FR135, decision A):** the `VARIANT` tier list ("<Label> (3): 3K, 5K, 10K") comes first in the ladder; programme item names (3 or more named schedule items within about 7 days, or 2 or more with speakers; sequence labels removed) come first for an event that meets the trigger; tier list before item names when both apply; `TIME_WINDOW`-only tiers and `VENDOR`/`SPONSOR` tiers never form a highlight.
- **GraphQL (readiness G1-1):** `Schedule.stage`, `isDisplay`, `displayStartDate`, `displayEndDate`, `displayIsDummy`; `Event.highlight` and a read-time detail list field, through the AD-17 field map. **Deploy order:** two pull requests (API, then web after `deploy-infrastructure` is green).
- Infra docs updated for the recompute step (CLAUDE.md Section 4).

#### Story 11.23 (new): Tier merge in shadow mode

**As a** visitor, **I want** a post's variants (3K, 5K, booth sizes) shown as one event with tiers, **so that** one run is not listed three times; **and as the owner,** I want the merge decided in shadow first, because a wrong merge hides an event.

ACs: implement PRD Section 3.7 "Tier Merge after Extraction" as written (round 4) in one domain function, after the post-extraction call, on new extractions only: same umbrella, closed-class token in every variant part (including age and gender classes), same main dates, same place (geocoded place, else normalised text), half rule on `participationMode` (tie merges; a passing `compete` event joins), contest-word rule (whole word, case-insensitive; list in AD-62), `VENDOR`/`SPONSOR` audience counted as `spend`, `MIXED` never; result = one event keeping every schedule row, tiers built in code (label = variant part, price = own option or `ticketPrice`, kind `VARIANT`, audience from `registrationAudience`). **Switch ships off:** with the switch off, every decision (merge, no merge and the failing condition) is logged per post without changing data; 100% unit tests with fictional fixtures including every PRD example. No extra model request. Existing events are never merged.

#### Story 11.24 (new): Shadow run and switch decision

Small, local, owner checkpoint. ACs: a labelled sample of would-merge decisions is written **before** the shadow log is read; minimum sample size per the open parameter (assumption in Section 6: 10 would-merge decisions, 0 wrong); the result is recorded in the story file; the switch goes on only with the owner's go-ahead. Post URLs stay in chat and in `private/`.

#### Story 11.11 (rewritten): Backfill active events from stored data, with the healing sweep

ACs of old 11.11 (layer 1: title rule stages per event, flags, tiers from stored price strings as `EventTier` `VARIANT`, stored highlight, `core_event_name` and `activity_type` by the code rule) and old 11.12 (the drift-repair step in the 5-minute sweep, read-only count, infra docs). Plus: no tier merge on existing events (PRD FR142); `registration_audience` and `participation_mode` are not backfilled (they only drive new-extraction rules); `core_event_name` coverage of active events is reported, because Epic 13 needs it.

#### Story 11.15 (amended)

ACs unchanged (layer 2 local re-read with blur on the developer machine, no thumbnails, re-scrape shortlist, curator captions not stored again), plus: tiers written as `EventTier` into `events.event_tiers`; `registration_audience` and `participation_mode` not backfilled; reports `core_event_name` coverage after the run (Epic 13 prerequisite). Depends on 11.11. Same `--dry-run`, `--apply`, rollback copy, owner go-ahead and writer credential; active events only.

#### Story 11.25 (new): Event detail page body

Light, cloud, after 12.5 and 11.13 (owner Q1, Q4). ACs: the page body shows the description (`events.description`, already exposed; Q4: only in the body, the side card keeps register, heart, calendar, share), the ordered highlight list, the full dummy-date sentence and per-schedule stage labels; each section shows only when it has data; EN and ID copy; `EXPERIENCE.md` accessibility floor (A-1 to A-10). Escalates to Full if it needs a GraphQL change (it should not: 11.13 exposes every field).

#### Story 11.14 (narrowed): Redesign the grid card

The card ACs of old 11.14 unchanged (stored highlight with ellipsis, short dummy-date label, `EVENT-CARD-DESIGN.md`, accessibility, 10px/12px rule); the detail-page AC moves to 11.25. Precondition (prototype update and owner approval) unchanged. Tier Light.

#### Story 11.16 (rewritten): Pin repair

ACs of old 11.20 first (reproduce the wrong-city case offline; add a city check only for a verified cause, measured on a read-only sample), then old 11.16 (clear pins of active online-only schedules) and old 11.21 (re-geocode never-attempted active schedules; counts by outcome before apply). Owner go-ahead and writer role for each apply.

#### Story 11.10, Story 11.2

11.10 unchanged except: it now depends on 11.4 only (core name and activity type written there). Note for Epic 13: a race-pack event that 11.10 merges into its main event joins no group.
11.2 unchanged in content; it is built before the next prompt change or Story 12.2 and records the new fingerprints the ratchet then checks.

### Part B: Epic 12 story set (8 open stories, plus 12.5b done)

Done: 12.1, 12.1a, 12.3, 12.4, and 12.5b (in PR #313). In flight: 12.5 (draft PR #313). PR #313 split the old 12.5 into 12.5b, 12.5 and 12.5a; their story blocks and sprint-status keys belong to PR #313 and are tracked there, not in this proposal's tracking edits.

| # | Story | Absorbs | Tier | Where |
|---|---|---|---|---|
| 12.5b | Bottom-bar slot in the app shell | done (PR #313) | Full | cloud |
| 12.5 | Action bar and side card | unchanged; finish UI fixes 2, 4, 5, 6, then the owner decides done | Full (in flight) | cloud |
| 12.5a | Read the registration options and show the Register call to action in the bar | unchanged (PR #313); after 12.5 and 12.1b | Full | cloud |
| 12.1b | Backfill registration options for active events | unchanged; priority raised (22 of 1,046 active events have options) | Full | local |
| 12.4a | Moderator page for the blocklist and kill switch | unchanged | Full (auth) | cloud |
| 12.6 | Sheet for several options, tiers and "from" price beside the buttons | 12.6, 12.7 | Full (GraphQL; two PRs) | cloud |
| 12.8 | Registration phones: deterministic detection, scrub, retention sweep | 12.8, 12.9 | Full | cloud |
| 12.10 | WhatsApp and phone actions, with the `/go/` ratchet | 12.10, 12.11z | Full (public mutation; two PRs) | cloud |
| 12.2 | QR decoding (last, behind the memory gate) | unchanged; needs 11.2 | Full | local |

12.6 amendments (from 12.7): tiers read as `EventTier`; `VENDOR` and `SPONSOR` tiers show only on the detail page (PRD 3.19), never beside the public buttons and never in `fromPrice`; tiers without a price show their label only. Depends on 12.5a and 11.4. The UI-slimming stage of the plan (Section 4) may still merge further; these rows are the floor of this proposal.

### Part C: Epic 13 Event Groups (new, 5 stories)

Source: PRD 3.20 and 4.24 (on master), `event-groups-plan-2026-12-10.md` (dispositions of PR 87's AD-36 and AD-38), findings 12.16. Detection design settled; normalisation, thresholds and windows measured inside the first story's local pre-step.

| # | Story | Tier | Where | Needs |
|---|---|---|---|---|
| 13.1 | Group schema, integrity and detectors behind switches, with moderator review actions | Full | cloud, plus a Small local pre-step | 11.11 and 11.15 (core names filled), duplicate sweep about 80% (PRD 3.20) |
| 13.2 | Hide logistics activities behind their main event in Discovery (switch off) and its blind check | Full | cloud + local check | 13.1 |
| 13.3 | Split existing multi-place events and backfill groups | Full | local | 13.1 |
| 13.4 | Discovery: series collapse, "(N lokasi)" card, group page, "part of" label | Full (GraphQL) | cloud | 13.1, ranked list, UX |
| 13.5 | One notification per group and source post | Full | cloud | 13.1, BUG-073 |

- **13.1** carries plan items 1, 2, 3 and 7: tables `event_groups` and `events.group_id`, kinds `SERIES | PROGRAMME | ACTIVITY` (ACTIVITY anchored on its main event through `anchor_event_id`, the anchor is not a member), one writer, locks, same-country rule, stub rule, per-detector switches, daily cap, nightly cross-account list; normalised core-name detector, containment link, kind by activity type then same date and place, "Umbrella – Activity" title detector; groups never merge and same-post siblings are never merged as duplicates; moderator detach, rename, change kind, dissolve. **Local pre-step (Small, read-only, no Gemini):** measure the normalisation function on the 12.16 set, the gap between editions for the 120/30-day series windows, and the ACTIVITY window (distance between logistics events and their main events in production); results set the constants in AD-63 before the story is created.
- **13.2** puts the narrow logistics rule into the single choke point `buildDefaultEventVisibilityConditions`: types `RACE_PACK_COLLECTION`, `TECHNICAL_MEETING`, `AWARDING`, `REGISTRATION`, `ANNOUNCEMENT` only; never `SIDE_ACTIVITY` or `OTHER`; active same-account anchor and the measured window required; **fail open** without an anchor; computed at read time; moderators can see and override; Discovery list and search only. Switch ships off and turns on only after a blind check with zero wrongly hidden events.
- **13.3** splits upcoming events whose schedules already carry the places, copies favorites to each result, never inherits location from a group (FR139 stays).
- Before 13.1 is created: `bmad-epic-readiness-check` on Epic 13, and `bmad-architecture` writes AD-63 into the spine (Part E).

### Part D: Order and execution slices (S1 resolved)

**S1.** The main-call port (11.4) and the derivations story (11.13) are safe in either order and run in parallel: before 11.13, readers still use real dates and the model's main flag, so stages and facts written by 11.4 change nothing visible; before 11.4, 11.13 composes highlights from today's facts (performers, ticket price) and flags every row as today. The recompute step of 11.13 fills highlights for facts written in between.

Order:
1. Finish 12.5 (PR #313 stays draft until the owner decides).
2. 12.1b (local), then 12.5a.
3. 11.4 (local) in parallel with 11.13 (cloud).
4. 11.25 detail body (after 12.5 and 11.13); 11.23 tier merge in shadow (after 11.4).
5. 11.11 backfill (after 11.4 and 11.13), then 11.15 and 11.14 card.
6. Epic 12 rest: 12.4a, 12.6, 12.8, 12.10; 11.10; 11.16 pin repair any time with the owner's go-ahead.
7. 11.2, then 12.2 last (after a small cold-start spike).
8. Epic 13 after 11.11 and 11.15 and the duplicate sweep.
9. 11.24 when the shadow sample is complete (months; blocks nothing).

Proposed `epic-11-12-execution-slices.md` table:

| Slice | Where | Stories | Needs |
|---|---|---|---|
| C6a Action bar | cloud | 12.5 (finish), then 12.5a | 12.5a needs L6 (12.1b) |
| L6 Registration backfill | local | 12.1b | — |
| L3 Extraction v2 | local | 11.4 | — |
| C3 Derivations | cloud | 11.13 | — |
| C3b Detail body | cloud | 11.25 | C6a, C3 |
| C4a Tier merge shadow | cloud | 11.23 | L3 |
| L4 Backfill | local | 11.11, then 11.15 | L3, C3 |
| C4 Card and race pack | cloud | 11.14, 11.10 | C3 (11.14), L3 (11.10) |
| L1 Pin repair | local | 11.16 | — |
| C6 Registration rest | cloud | 12.4a, 12.6, 12.8, 12.10 | C6a; 12.6 needs 12.5a and L3; 0.57 is done (PR #318) |
| L2 Gate and QR | local | 11.2, then 12.2 | before any new prompt change; memory gate |
| L7 Shadow decision | local | 11.24 | C4a plus the sample |
| E13 | cloud/local | 13.1 to 13.5 | L4, duplicate sweep, readiness check |

**Slice manifest (added after approval, 2026-12-12, after PR #319 merged):** `epic-11-12-execution-slices.md` now also holds a machine-read manifest (`# slice-manifest`, read by `mailbox-runner/src/resolve-slice.ts`). It is rewritten to the table above. The done slices C1, C2, C5 and C8 stay in the table and the manifest, marked done, because the tooling tests resolve them. Story 12.5a is added to C6a by PR #313, which owns its sprint-status key; the manifest test requires a key for every listed story. **Tooling-only change:** this PR also edits `_bmad-output/specs/ritual-session-orchestrator/mailbox-runner/src/resolve-slice.test.ts`: the slice-id and needs regexes accept ids such as C6a, C3b, C4a and E13, and the prose-cell exception moves from L5 to E13. It changes no `apps/` or `packages/` code.

### Part E: Architecture decisions (spine edits after approval)

- **AD-58 (amend).** Header: built parts named (11.3 columns, 11.5 title rule), rest planned for 11.4, 11.11, 11.13. Rule 2 gains the registration-date rule: a code title rule labels tenant, vendor or sponsor registration rows (word list here); such rows are never flagged; with `registrationAudience` `VENDOR` or `SPONSOR` no registration row is flagged; `MIXED` never acts; computed, not stored. A vendor-only event has no flagged row and therefore no place in any display-column reader. Story references: 11.13 instead of 11.12/11.13/11.z; 11.11 for the healing step.
- **AD-59 (amend).** Ladder: `VARIANT` tier list first, then programme item names (decision A, trigger as PRD FR135), then the type ladder; `TIME_WINDOW`-only, `VENDOR` and `SPONSOR` tiers never in a highlight. Story references: 11.13 (composer and recompute), 11.14 and 11.25 (display).
- **AD-60 (amend), the second call.** Shape: arm S (one-event post: location keywords, `EventTier` options, `coreEventName`, `activityType`, `registrationAudience`, `participationMode`), arm X (multi-event: per event location, core name, activity type, registration audience, participation mode) and the per-event tier call v3; fingerprints frozen (Section 3.1). Tiers: kinds `VARIANT | TIME_WINDOW | OTHER`, audiences add `VENDOR | SPONSOR`, price optional, written when two or more tiers exist. Storage: `events.event_tiers` holds `EventTier[]` (renamed from `price_tiers` in Story 11.4's migration, owner decision 2026-12-12). Code rules of Story 11.4 listed. `registrationAudience` and `participationMode` stored, never displayed. Story reference: 11.4.
- **AD-61 (amend).** First release gated by the POC gates (12.17, 12.24); the fingerprint ratchet (four calls, four parts each, model ID read where production reads it); a code rule that leaves prompt text and schema identical needs no gate; the gate tool (11.2) is built before the next prompt change or 12.2.
- **AD-62 (new): the tier merge runs in code after the post-extraction call, behind a switch decided by a shadow run.** Binds: one domain function, the ingestion path after AD-60, the switch, the decision log. Rules: exactly PRD 3.7 round 4 (umbrella, closed-class tokens with age and gender classes, same main dates, same place, half rule, contest words lomba, kompetisi, competition, contest, tournament, turnamen, championship, kejuaraan, cup, league as whole words, not "race"; `VENDOR`/`SPONSOR` = `spend`; result shape); new extractions only; switch off until Story 11.24 records zero wrong merges in a sample labelled before the log is read. Prevents: a merge in the prompt, a merged contest, a wrong merge shipping on design-set evidence. Enforced by: unit tests on the PRD examples, the shadow log, 11.24.
- **AD-63 (new): Event Groups.** Carries the dispositions of `event-groups-plan-2026-12-10.md` Section 3 (PR 87's AD-36 rules 1, 2, 4, 5, 7, 8, 10, 12 to 17 carried, rule 3 changed to the core-name anchor, rule 6 dropped, rule 9 not carried; AD-38 rules 1 to 6 carried), the core-name detection of 12.16, the ACTIVITY kind (anchor = main event, not a member), and the logistics hiding: one condition in `buildDefaultEventVisibilityConditions`, five hideable activity types only, same-account active anchor plus the measured window, fail open, read-time, switch off until its own blind check. Written by `bmad-architecture` before Story 13.1 is created; numbers AD-62 and AD-63 are the next free ones on master (AD-36 to AD-39, AD-42, AD-43 stay with PR 87, Part G).

### Part F: PRD edits (direct edit after approval)

- **FR141 (Section 5, Replay Release Gate), add after the round-4 sentence:** "**First release (amended 2026-12-12, owner decision):** the first production release of the main prompt RC and of the post-extraction call v4 with the per-event tier call v3 is gated by the POC gates (findings 12.17 and 12.24); no second gate run is required for it. From that release on, a fingerprint ratchet fails when the system text, the response schema, the model ID or `maxOutputTokens` of any of the four calls differs from the fingerprint recorded by the last passed gate, so any later prompt or schema change fails until the gate is run. The gate tool (Story 11.2) is built before the next prompt or schema change or before Story 12.2, whichever comes first." Header: "[Epic 11: seam built (Story 11.1); first release gated by the POC gates; fingerprint ratchet Story 11.4; gate tool Story 11.2, not yet built]".
- **FR136 header.** OLD "[PLANNED: Epic 11, Stories 11.3, 11.4, 11.5, 11.12 and 11.13; not yet built]" → NEW "[Epic 11: columns BUILT (Story 11.3), title rule BUILT (Story 11.5); stages written by Story 11.4, flags and card dates by Story 11.13, active events by Story 11.11; PLANNED]". Item 7 and "Vendor-Only Events Stay Hidden" markers: "story set by correct-course" → "Story 11.13 (card date and hiding), Story 11.4 (`registrationAudience`)"; expiry sentence: "(the exact retention is set by the story)" → the value of Section 6.
- **Section 4.4 (stale).** `stage` and `isDisplay`: "NOT YET BUILT" → "column BUILT (Story 11.3, migration 0106, default `event` / true); written by Stories 11.4 (stage) and 11.13 (flag)". Add the built fields `stageSource` (`default | model | rule_v2 | moderator`), `displayStartDate`, `displayEndDate`, `displayIsDummy` (generated, never written; AD-58 Rule 3). `isMainSchedule`: "Story 11.13" stays. `performers`: "Story 11.6" → "Story 11.4". `ticketPrice`: "Story 11.8" → "Story 11.4".
- **FR135 header** "Stories 11.6, 11.7 and 11.14" → "Stories 11.4 (facts), 11.13 (composer), 11.14 (card) and 11.25 (detail)"; the two "story set by correct-course" markers → "Story 11.13".
- **Section 3.7 Tier Merge** marker → "[PLANNED: Epic 11, Story 11.23 (shadow mode) and Story 11.24 (switch); not yet built]". Open parameters: shadow-run sample and vendor-only expiry set (Section 6); the activity window stays open, measured in Story 13.1's pre-step.
- **Section 3.8 Request Budget** markers "Story 11.8" → "Story 11.4".
- **Section 4.1** markers: Story 11.6 → 11.4; 11.7 → 11.13; 11.8 → 11.4; `registrationAudience` and `participationMode` "story set by correct-course" → "Story 11.4 (columns `events.registration_audience`, `events.participation_mode`)"; `groupId` → "Epic 13, Story 13.1".
- **Section 4.23** marker: "writing PLANNED: Story 11.8, shown by Epic 12, Story 12.7" → "writing PLANNED: Story 11.4 (and 11.23 for merged events), shown by Story 12.6"; the storage column is `events.event_tiers` (renamed from `price_tiers` by Story 11.4's migration) in 4.23, 4.1 and the AD-60 text.
- **Section 3.20, 4.24 and the top block:** "Event Groups epic, number not yet assigned" → "Epic 13".
- **FR142 header** stories → "Stories 11.11 (stored data and sweep), 11.15 (caption re-read) and 11.16 (pins)".

### Part G: Renumbering PR 87 and PR 315 (owner permission 2026-12-12, "lanjutan 23"; proposal first)

Master is the reference; nothing on master moves.

| Item | PR 315 (AI dedup autonomy) | PR 87 (audience insight, personalized discovery) |
|---|---|---|
| Epic | Epic 11 → **Epic 14** | no epic today; any epic it later forms takes the next free number (15+) |
| PRD section | 3.19 → **3.21** | 3.19 to 3.22 → its Event Groups section (3.20) is **dropped** (carried by master 3.20); the others become **3.22 onward** |
| FR | none | FR131 to FR140 → Event Groups FRs dropped (master FR143 to FR146); the others become **FR147 onward** |
| AD | uses existing ADs | AD-36 (Event Groups) and AD-38 (Event Identity) **dropped** (master AD-63); AD-37, AD-39, AD-42, AD-43 keep their numbers |
| Backlog ids | IDEA-121 to 127, FIND-129 re-minted with `scripts/backlog-new-id.py` (check 17) | IDEA-261019-hnl, -1pm, -wc7 move to master with Epic 13 (cited by 13.1 and 13.3); IDEA-261019-owq marked `skipped` (decision A); IDEA-261019-lfd stays with PR 87 |
| Amendment | Class C and the attended loop exclude same-post siblings and series members (alignment Section 4) | PRD 3.20 lineup-as-events (FR132, AD-38) dropped (decision A) |

The edits on the PR branches are done in separate sessions on those branches after this part is approved; this proposal touches no PR branch.

### Part H: Tracking files (applied only after Parts A to D are approved, plan step S4)

- `epics.md`: rewrite the Epic 11 and 12 story blocks per Parts A and B (absorbed stories keep a one-line "merged into 11.x" stub so old references resolve); add an "Epic 13: Event Groups" block per Part C; update the Order lines.
- `sprint-status.yaml`: absorbed keys removed with a comment naming the absorbing story; new keys `11-23-...`, `11-24-...`, `11-25-...`; renamed slugs for 11.4, 11.11, 11.13, 11.14, 11.16, 12.6, 12.8, 12.10; new `epic-13: backlog` with five keys.
- `epic-11-12-execution-slices.md`: table of Part D.
- `project-context.md` block "Planned changes in flight": taken numbers AD-55 to AD-63, epics 11 to 13; the fingerprint ratchet rule; the frozen fingerprints.

## 5. Implementation handoff

- **Scope: Moderate** (backlog reorganization; PRD and spine edits are corrections and recorded decisions, not new scope).
- **Owner:** approves Parts A to H one by one; confirms the assumptions in Section 6.
- **This planning session (after approval):** applies Parts F and H and the AD-58 to AD-62 edits by direct edit on a docs branch, opens a docs pull request, never merges it.
- **`bmad-architecture`:** writes AD-63 before Story 13.1 is created.
- **`bmad-epic-readiness-check`:** Epic 13 before its first story.
- **`bmad-create-story` / pipeline:** stories in the order of Part D; each merged story carries the ACs and readiness corrections of the stories it absorbs.
- **Separate sessions on PR branches:** Part G.
- **Success criteria:** 27 open stories across Epics 11 and 12 reduced to 19; every frozen fingerprint guarded by the ratchet from Story 11.4 on; no prompt or schema change reaches production without a gate; tier merge and logistics hiding stay off until their checks pass.

## 6. Assumptions and open items

Decided and assumed values (items 2 and 3 were left to these defaults by the owner on 2026-12-12; item 4 is an assumption):
1. **Column name (decided 2026-12-12):** `events.price_tiers` is renamed to `events.event_tiers` inside Story 11.4's migration (the column is empty and unread). `participation_mode` is stored as a column (owner, relayed by session 6810b4).
4. **`participation_mode` of a merged event (assumption, owner not yet decided):** the majority mode of its source events, a tie resolved to `move`; the per-event modes stay in the shadow and decision log.
2. **Shadow-run minimum sample:** 10 would-merge decisions labelled before the log is read, zero wrong (about 3 to 4 months at about one tier-like post every 12 days). Alternatives: 6 decisions and at least 8 weeks; or 8 weeks time-boxed with at least 3.
3. **Hidden vendor-only expiry:** the normal active rule (inactive once its last schedule is past in its own time zone, BUG-096 cutoff); no new parameter. Alternative: end of the last vendor registration plus 30 days.

Still open, decided later where noted: the ACTIVITY window (Story 13.1 pre-step); series windows and the 0.85 cross-account similarity (13.1 pre-step); the P06 promo-unit case (accepted gap, possible future main-prompt change through the gate); whether PR 87's group backlog rows land on master before PR 87 merges (proposed: with Epic 13, Part G).

## 7. Approval log

- 2026-12-12: owner answered on Story 11.2 (off the critical path, conditions (a) fingerprint ratchet over system text, schema, model ID and `maxOutputTokens` for the four calls, and (b) FR141 wording) and set the principle "fewest stories, move gated artifacts, no redesign".
- 2026-12-12: owner approved Part A with option 2 (11.15 stays a separate story: Epic 11 = 11 open stories) and Parts B+C, D+E and F to H as drafted. Column name: `price_tiers` renamed to `event_tiers` in Story 11.4's migration (follow-up question). `participation_mode` stored as a column (relayed by supervising session 6810b4 from the owner's chat). Shadow-run sample (10 would-merge decisions, 0 wrong) and vendor-only expiry (normal active rule) kept as drafted.
- 2026-12-12 (later, owner request relayed by 6810b4): Story 11.4's carried AC aligned with the main-flag rule; Stories 12.5a and 12.5b from PR #313 added to Part B (Epic 12: 8 open plus 12.5b done; total 19 open of 27); Story 0.57 done (PR #318).
