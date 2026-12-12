# Release-candidate (RC) extraction prompt and schema: specification (W1, 2026-12-06)

Status: assembled and measured offline only (no Gemini call, no database, no network). Nothing under `apps/` or `packages/` was changed. The exact texts are in `private/prompts/RC.system.txt` and `private/prompts/RC.schema.json` (gitignored; regenerate with `npx tsx dump-rc.ts` from this folder). This file contains no real captions, names, numbers or URLs; examples are invented.

Sources: the plan `_bmad-output/planning-artifacts/epic-11-12-reslicing-plan-2026-12-06.md` section 3 (R1 to R6), Stories 11.2, 11.4, 11.6, 11.8 in `epics.md`, AD-58 and AD-61 in the architecture spine, and `findings.md` sections 10 and 11 (referred to below as "F" plus the number).

## 1. What RC is

RC is the main extraction call of the release candidate. It is the production request (built by `buildGeminiExtractionRequest`, the Story 11.1 builder, model unchanged: the lite model) plus, all at the END of the system instruction:

- the per-schedule `stage` (required field);
- the typed facts per event: `prizes[]`, `promos[]`, `inclusions[]`, `isFree`;
- an item that fills the schedule `performers` array from speaker lines (Story 11.6);
- an explicit request-level `maxOutputTokens`;
- no `evidence` copy field anywhere (decision 9).

The main-schedule flag is derived in code and never trusted from the model (F10.1: 11% of main-flag rows sat on a registration, announcement or preparation row). Price tiers are not in this call (section 6). The highlight is composed in code from the typed fields (Story 11.7) and is never written by the model.

Build code: `arms-rc.ts` (`rcRequest`, `rcArmRequest`), dump and comparison: `dump-rc.ts`.

## 2. Which POC arms RC is built from

| POC arm | File | What it carries | Findings |
|---|---|---|---|
| A | production builder | production prompt and schema | all |
| D (stage) | `arms-stage.ts`, `ab-stage.ts` | `stage` required on every schedule; instruction as a bullet list at the end (item 15). Arm E adds in-call tiers (not used) | F10.1, F10.2 |
| F-end (facts, END placement) | `arms-placement.ts` (`ARM_SPECS['F-end']`), `ab-highlight.ts` | `prizes[]`, `promos[]`, `inclusions[]`, `isFree` as items 12 to 15 before the closing line | F11.2, F11.3 |
| **G-end (stage + facts, END placement)** | `arms-placement.ts` (`ARM_SPECS['G-end']`), `ab-highlight.ts --mode live` | **Already combines stage and facts in one call**, stage as item 16 | F11.1, F11.2, F11.5 |
| G-inline, F-inline | `arms-placement.ts` | same content, inline placement; not used (F11.2: end was at least as good) | F11.2 |
| F, G (old) | `arms-highlight.ts` | earlier version of the same idea (numbering clash between stage item 15 and facts 12 to 15); marked superseded, not used | F11 intro |
| Separate stage call | `classify-titles-call.ts` | text-only stage call over schedule titles; not used in RC (equal to the title rule: 254 of 260 each) | F11.4 |
| Highlight text arms B/C | `arms.ts` | model-written highlight and registrations; not used (the highlight is composed in code) | F5, F9 |

So the answer to "which arm is stage, which is facts, and did the POC combine them": D is the stage arm (original wording), F-end is the facts arm at END placement, and G-end is the combined arm, replayed live on 53 posts with real images (F11.1). RC is G-end with four deliberate changes.

## 3. How RC differs from G-end (all unmeasured; the gate measures RC itself)

1. **No `evidence` on prizes and promos.** Removed from the schema and the two sentences "evidence is the exact source text (at most 120 characters)." removed from items 12 and 13 (decision 9; F11.7 found the free-text copy fields are what ran away and glued text on, in the tier call). The POC composer read `promo.evidence` as part of the promo cue (`compose-highlight.mjs`, `promoText`). Offline check, no model call: re-composing the stored G-end and F-end outputs with the evidence field stripped changes the composed highlight on 8 of 365 events (2.2%; 2 of them lose their highlight, none gains one), on four stored sets (live G-end 1 of 52, captions F-end 0 of 60, fresh set 4 of 104, held-out set 3 of 149). This only shows the composer's dependence; the model would also answer differently without the field. Estimated saving about 14 output tokens per post (about 3% of G-end's 473).
2. **Six stage values, not eight.** The database CHECK (`schedules_stage_check`, migration 0106) and `ScheduleStage` in `packages/shared-types` accept `event, registration, submission, announcement, preparation, other`. The POC enum also had `qualification` and `supporting`. F10.4 found both count as event days, so they add nothing to the date logic. RC folds them into `event` in the instruction text ("event ... this includes a qualifying round ... and a side programme ...") and states that the main flag belongs to `event` only. `rcRequest(request, { stageValues: 'eight' })` gives the POC enum back (code would then map the two extra values to `event`).
3. **New item 17 for speaker names** in `schedules[].performers` ("Bersama", "Pembicara", "Pemateri", "Narasumber", "Speaker", "Guest", "Host"; one entry per person, copied as written, never invented; the contact-detail and photo rule of production item 8 stays). Not tested anywhere in the POC: the composer only read the `performers` the production prompt already returned.
4. **Explicit `maxOutputTokens`.** RC sets 8192 explicitly. That is the value every POC replay already ran with (the builder default of `GEMINI_MAX_OUTPUT_TOKENS`; the runaway calls ended at 8,175 to 8,176 tokens), so it is the measured configuration, not a tuned one. See open point 3.

## 4. Schema additions (RC against A)

Compared with `dump-rc.ts` output (path, type, required or optional, enum):

| Path | Type | Required | Notes |
|---|---|---|---|
| `events[].schedules[].stage` | STRING enum | **required** | `event`, `registration`, `submission`, `announcement`, `preparation`, `other` (six, the database values) |
| `events[].prizes[]` | ARRAY of OBJECT | optional | item: `kind` (required, enum MONEY, ITEM, SCHOLARSHIP, DOORPRIZE, CERTIFICATE, OTHER), `value` (required, string as written), `isTotal` (optional boolean) |
| `events[].promos[]` | ARRAY of OBJECT | optional | item: `kind` (required, enum PERCENT_OFF, AMOUNT_OFF, BUY_GET, FREE_ITEM, BUNDLE, CASHBACK, OTHER), `value` (required, as written), `conditions` (optional, at most 80 characters by instruction) |
| `events[].inclusions[]` | ARRAY of STRING | optional | at most 6 entries of at most 40 characters, by instruction |
| `events[].isFree` | BOOLEAN | optional | true only when the source states the event itself costs nothing |

Nothing else changes: `isMainSchedule` and `eventStartDate` stay required on a schedule exactly as in production (see open point 4), `ticketPrice` stays, there is no tier field, no `evidence`, no `highlight`. The five event-level fields are optional by design: the model leaves them absent when the source states nothing.

Where code guards fill a missing or wrong value (to be built; none exists yet):

| Value | Guard |
|---|---|
| `stage` missing or not one of the six | Title rule v2 (`classifyEventStages`, Story 11.5, `stage_source = rule_v2`), else `event` with `stage_source = default`. A model-provided stage is written with `stage_source = model` (Story 11.4). F10.1: when the field was only optional the model dropped it on a whole post; 85 of 551 rows lacked it when required (28 of 259 runs); 0 of 191 in G-end live. |
| main flag | Never read from the model: `computeDisplayFlags` (AD-58 rule 2). |
| `isFree` | The composer ignores `isFree: true` unless the caption contains a free cue (`composeHighlight(event, { caption })`; F11.8). The flag has no evidence field, so this guard is the only check. |
| promo cue | The composer needs a discount or offer cue in `value` or `conditions` (it must not read `evidence` any more). |
| bounded shapes | Entry counts and lengths (6 inclusions, 40 characters, 80 characters of `conditions`) are only instructions in the POC; Story 11.6 has to enforce them in code. |
| contact details in facts and performers | The 3.6j leakage guard on performers stays; the instruction forbids phone, email and link in facts, a code check for facts is still to be added. |

## 5. Where the new instructions sit

All new text is in one block inserted right before the closing line "Strictly adhere to the provided JSON schema. ..." of the production prompt (the closing line and everything after it are unchanged; the production text before it is unchanged, verified by `dump-rc.ts`). The block starts at character 22,486 of 26,189 (86% of the RC prompt), is 3,564 characters long and has three parts in this order: "WHAT MAKES THIS EVENT WORTH ATTENDING" (items 12 to 15: prizes, promos, inclusions, isFree), "SCHEDULE STAGE" (item 16), "SPEAKER NAMES" (item 17). Production items 1 to 11 are not rewritten (F11.2: no sign that the per-event section has to be rewritten; the end placement extracted as much or more than inline; two more runs to confirm were not done).

## 6. Second call (not part of RC's main call)

Prices are not in the main call (F10.2: a single price became a tier in 3 of 16 control runs, output +23%, 2.2% runaway). Story 11.8 and plan R1:

- **Single-event post (the large majority): one text-only call** that returns location keywords, priced options, `coreEventName` and `activityType`. POC: `merge-call.ts` (arm M = location prompt plus per-event tier prompt in one request) scored by `merge-analyze.mjs` (F11.12: same emit decision on 58 of 59 posts, same amounts on 56; location keyword differences minor; saves a request, not tokens: 1,281 prompt and 146 output tokens against 281 and 65 for the location call alone). The tier part reads the caption plus the `ticketPrice` string the main extraction returned per event, no images (`tier-input.ts`, `tier-input-analyze.mjs`, F11.22: 67 of 68 amounts, 2 false, against 32 of 68 for caption only). The core name was measured only as a separate call (`core-name.ts`, F11.21: 88% of same-series pairs, precision 1.00, 29 of 30 repeats) and **not yet inside the merged call**.
- **Post with two or more events: the location call (with `coreEventName` and `activityType` per event, AD-60) plus a separate per-event tier call.** POC: `tier-call-event.ts` (event enum plus GENERAL, code rule `decideTiersPerEvent` in `tier-options.mjs`; F11.10) and `tier-call.ts` variant C (single-event shape, F11.7, F11.9). The merged call put options on the wrong events in 1 of 7 multi-event posts (F11.12), hence the separate call.
- Common rules: price string at most 20 characters, no evidence field, output cap 1,500 for the tier part, tiers only when an event has two distinct amounts, `fromPrice` = lowest positive PUBLIC amount, `lowConfidence` when the amount is not in the caption (code). Not run on the stepped path of 7 or more images (F11.18, decision 6). Images variant (`tier-call-image.ts`, F11.9, F11.22 option B) is a fallback only (`IDEA-261124-ofm`).

## 7. Offline size comparison (chars, `dump-rc.ts`; tokens estimated as chars/4)

| | A (production) | G-end (POC) | RC (six stages) | RC8 (eight stages) |
|---|---|---|---|---|
| System instruction, chars | 22,625 | 25,854 | 26,189 | 26,230 |
| Response schema, chars | 2,595 | 3,392 | 3,305 | 3,334 |
| Schema nodes | 51 | 67 | 65 | 65 |
| Schema enum values | 52 | 73 | 71 | 73 |
| `maxOutputTokens` | 8192 | 8192 | 8192 | 8192 |
| Added vs A, chars/4 | | +1,007 | +1,069 | +1,086 |

Reading the token figure. The POC measured +773 prompt tokens per post for G-end on 53 live posts (7,183 to 7,956; F11.1, "about +770", F11.5). The same chars/4 estimate gives +1,007 for G-end, so chars/4 overstates by about 30% (the measured tokens per character are lower than 4 chars each). Scaled by that ratio, RC is about +820 prompt tokens, which is consistent with the POC figure (RC adds the speaker item and removes two evidence sentences against G-end). The mismatch is a calibration of the estimator, not a discrepancy in the prompt; the exact number needs a token count of the real request at the gate. Output tokens: the POC measured +76 per post (397 to 473); RC should land a little lower on the evidence saving (about -14) and higher by whatever the speaker item adds (not measured).

## 8. Known risks

- **Grouping regression, 3 events to 1.** One post of three shop promos returned 3 events under A in 2 of 2 samples and 1 event under D and E in 2 of 2 samples; both G arms also gave 1 (F10.1, F11.1). One post is not a rate; it is a consistent change from added instructions.
- **Samsat-style collapse.** Adding one schema field and one rule to the one-call extraction collapsed a multi-event flyer to 1 event in 17 to 50% of runs while production gave the full set in 10 of 10 (project note 2026-11-10; plan R4). Not reproduced on any POC arm: F9.2 (11 multi-event posts, 66 runs per arm, one cover image each) showed no collapse from the registration or highlight addendum, but F9.2 itself says that does not clear the change, and the findings do not record the flyer being in the F10 or F11 sets. The silent kind of loss (valid JSON, fewer events) is what the gate must catch. The production arm is itself unstable on two multi-event posts (F9.2), so the gate must compare each arm with A's usual answer on the same post, not with a presumed truth.
- **Runaway generation at the output cap.** 6 of 279 D and E calls (2.2%) ran to the 8,192 cap with unparsable JSON against 0 of 139 for A; 1 of 41 F-end caption calls and 1 of 126 held-out F-end calls; 0 of 53 G-end live calls. It is a visible failure (a failed call), not a silent loss, and needs retry and fallback handling.
- **Missing `stage`.** 28 of 259 runs (85 of 551 rows) in D and E although the field was required; 191 of 191 filled in G-end live. Keep the code guard.
- **Main flag disobeyed.** 4 of 191 G-end rows had the main flag on a registration, announcement or preparation row, and 3 events had no main row. RC still carries the model's flag; the code derivation is mandatory.
- **Legitimate long answers.** Production arm A on the multi-event set had completed answers up to 5,164 output tokens; RC adds fields per event, so a cap well below 8,192 would truncate real answers.
- **Schema size.** RC adds 14 nodes and 19 enum values to the production schema. No offline ceiling exists for Gemini's complexity limit; a 400 at the gate counts as a failure (AD-61).
- **Unmeasured RC changes**: evidence removal on model behaviour, six-value stage text, the speaker item (section 3).
- **Precision of facts on live posts** is unmeasured (no labels for the live set); composer precision figures from the POC are optimistic because rules were written after reading those captions (F11.15, F11.16).

## 9. Pass criteria (A4, Story 11.2 and AD-61) and what the gate must measure

Pass (owner-accepted 2026-11-26): the new arm loses events or schedules on no gate post more often than the production arm; first-look composer precision on the fresh set is not worse than the previous release on its own fresh set (the first release with the no-limit composer sets the new baseline; 0.86 was measured with the 40-character rule); zero output-cap hits. Interleaved A/B on real posts with images, six or more runs, a fresh never-read caption set per release with labels written before the composer output is read. The gate set must contain the Samsat-style flyer and the multi-event posts, including the 3-to-1 post (plan R4). The model name is written explicitly and recorded in the report (R5).

The gate report must carry:

1. Events and schedules per post, RC against A, per run (loss on any gate post more often than A fails the release); zero-event runs; events with a changed count.
2. Output-cap hits (must be zero), finish reasons, parse failures; stage filled count; rows whose stage the guard had to fill; main flags on a non-event row (informational, code derives it).
3. Composer first-look precision and recall on the fresh set, and the same composer run on the stored outputs with `evidence` stripped (to separate the field's effect from the composer's).
4. Prompt and output tokens per post against the POC (+773 and +76 for G-end), measured, not estimated.
5. Schema acceptance (no Gemini 400) and `measureExtractionVariantSize` figures.
6. Reported, not gated: ticket prices visible on the images of 40 fresh posts that the main extraction did not return (two or more trigger option B), missing or extra tiers on multi-event posts, core name and activity type inside the merged call against the separate-call POC (88% pairs, precision 1.00, 29 of 30 repeats), performer and prize variance, speaker names filled by item 17 (new).
7. Per R1, the stage arm and the facts arm are also run separately inside the gate so a failure can be assigned to one of them (`F-end` exists in `arms-placement.ts`; a stage-only END arm does not and has to be added to the gate scripts).

## 10. What remains to port to production

Story 11.4 (stage):
- `stage` required per schedule in a candidate `ExtractionVariant` (`production-extraction-variant.ts` seam, never inline in `build-gemini-request.ts`), with the variant's own AJV `validationSchema` and the six values from `ScheduleStage`;
- write `schedules.stage` with `stage_source = model`; missing or invalid stage filled by title rule v2 (Story 11.5) else `event`/`default`; main flag only from `computeDisplayFlags`; `normalizeExtractedTime` path unchanged.

Story 11.6 (facts):
- `prizes[]`, `promos[]`, `inclusions[]`, `isFree` in the variant schema and validator, items 12 to 15 and the speaker item at the end of the prompt, no `evidence`, request-level `maxOutputTokens`, bounded shapes enforced in code, store in the Story 11.3 columns (`events.prizes`, `promos`, `inclusions`, `is_free`);
- performers from speaker lines with the 3.6j guard on the wider rule; `ticketPrice` stays;
- refresh `build-gemini-request.request-lock.test.ts` fixtures only in the story that changes the prompt on purpose, with the gate report; the composer (Story 11.7) must not read `evidence`.

Story 11.8 (second call):
- single-event merged call (locations, options, `coreEventName`, `activityType`) with the tier part reading the caption and the stored `ticketPrice` strings; multi-event location call plus per-event tier call; code tier rules (two distinct amounts inside one event, PUBLIC `fromPrice`, `lowConfidence`); parts validated separately, a failed part leaves the others; not on the stepped path; gate item 6.3.

Story 11.2 (gate): the report items of section 9; Story 11.1 seam is built, the gate is not.

## 11. Assumptions and open points for the owner

1. **Six or eight stage values: DECIDED by the owner on 2026-12-09: eight (arm `RC8`).** The gate part A ran RC (six); RC8 is unmeasured. Consequences to carry into the stories (not done here): the database CHECK `schedules_stage_check` (migration 0106, Story 11.3, done) and `ScheduleStage` in `packages/shared-types` (Story 11.5, done) hold six values, so eight needs a new migration and a type change, and AD-58 Rule 1 and the AD-13 Rule 5 amendment name six; the main-flag text in RC8 is the POC one (`isMainSchedule` only on event, qualification or supporting, computed by code). RC8 must be measured at the gate (stage on every row, valid values, event counts) before it ships; the dissection arms `RC-stage` and `RC-facts` still carry six values.
2. **Evidence removal and the composer.** The 2.2% offline change is a lower bound on the effect; whether precision holds is for the gate.
3. **The output cap value.** Decision 9 says "a request-level `maxOutputTokens`" but gives no number; the production default is already 8192 per request. RC keeps 8192 because it is the only value measured and because legitimate multi-event answers reached about 5.2K tokens under A; a lower cap saves only the cost of a runaway call.
4. **`isMainSchedule` stays in the schema and instruction.** Story 11.4 says the model's flag is never used. Dropping the field would rewrite production rule 4 and is unmeasured, so RC keeps asking for it.
5. **Speaker item wording and keyword list** are mine, not from the POC.
6. **Core name inside the merged call** has no POC measurement (separate-call figures only); the merged-call prompt for Story 11.8 does not exist yet in final wording (`merge-call.ts` has location plus tier only).
7. **Tokens** are chars/4 estimates calibrated to the POC; the number to report at the gate is a measured one.
8. **Stage-only END arm** for the separate gate arms does not exist in `arms-placement.ts` (tracked file, not edited here).

## 12. Reproduce (offline)

`cd _bmad-output/poc/registration-extraction && npx tsx dump-rc.ts` prints the size table, the insertion position and the schema differences, and writes `private/prompts/A.*` and `private/prompts/RC.*`. It needs the production builder to import (it reads the local backend env loader but makes no call and prints no value). Evidence-stripping check: re-compose the stored `private/ab-highlight*.jsonl` outputs with `compose-highlight.mjs` with and without `evidence` on prizes and promos.
