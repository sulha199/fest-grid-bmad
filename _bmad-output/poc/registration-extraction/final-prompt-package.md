# Final prompt package for Epic 11 and the Event Groups epic (2026-12-10, owner decisions R7, A, ladder position and guest recall; main and second call prompts final)

Purpose: one list of what is final, what is code instead of prompt, and what can still change the prompt, so that the epics only build backend and UI. Written for the planning agents who run `bmad-architecture` and `bmad-correct-course` next. No real post data here (that stays in `private/`). Evidence: `findings.md` sections 12.13 to 12.18.

## 1. Decisions taken (owner, 2026-12-10)

| Decision | Result |
|---|---|
| R7 stage values | **Six** (event, registration, submission, announcement, preparation, other). RC8 with eight values rejected (12.14: 11 of 40 calls lost events against 3 of 40 for RC on the same day). No migration of `schedules_stage_check`, no `ScheduleStage` change, no AD-58 rule 1 or AD-13 rule 5 amendment. `qualification` stays `event`; `supporting` stays an `event` row. |
| Program lineup (post with several named items in about a week) | **A: one event plus a highlight list of the item names** (IDEA-261209-pgh). Items do not become separate events inside a programme; PRD 3.20 of PR 87 needs this amendment when it is renumbered. The main prompt does not change for this. |
| Parallel branches (post with one activity at several places) | One event per place, grouped as a series (list card shows count and names of the locations). Already what RC returns (#3: 8 of 8 exact). |
| Main-call prompt | **RC**, gate R4 v2 passed (12.17): fewer-than-verified 3 of 88 (A 12 of 82), zero cap hits, stage valid on every row, no parse errors. |

## 2. The frozen output contract (what the backend and UI may rely on)

- Per event: `eventName`, `types`, `categories`, `schedules[]`, `location`, facts (`prizes`, `promos`, `inclusions`, `isFree`), `performers` filled by the speaker item.
- Per schedule: `title`, `eventStartDate`, `eventEndDate`, `stage` (six values, required), `isMainSchedule` (the model's value is not trusted; `computeDisplayFlags` derives `is_main_schedule` and `is_display` in code).
- Second call (text only, AD-60): `locations[]`, `options[]` (one-event posts), `coreEventName`, `activityType` (NONE, RACE_PACK_COLLECTION, REGISTRATION, TECHNICAL_MEETING, AWARDING, ANNOUNCEMENT, SIDE_ACTIVITY, OTHER). Neither is displayed.
- Gated fingerprints (sha256, system text plus schema, first 16 hex): RC main `85f1129049f7bb5d+7df66da1030dea3f`; second call S `964dd6426f473569+67b952d6da36fd1a`; X `17cc05919e6cf153+ff0ba84580594f77`. Proposed guard (not in the plan today): a ratchet test fails when the production main or second-call prompt or schema differs from the fingerprint recorded by the last passed gate, so a prompt cannot change without a gate run.
- Rule: a new field never goes into the main call; it goes into the second call (text only) or into code.

## 3. Highlight mechanism (AD-59, Story 11.7, 11.14): what is final and what is open

Final (code): the highlight is composed in code from the typed facts per event-type ladder and stored whole (`events.highlight`, `highlight_rules_version`); the card shows the first item, the detail page shows the full ordered list from the same function; schedule names are never part of it, except the new item-name fact below.
Measured (12.3, text-only, 60 fresh captions): presence precision 1.00, recall 0.743 (earlier release 0.86 and 0.85; criterion A4 on precision met, recall not gated); kind agrees on 22 of 26.

Open, none of them blocks the frozen contract:
1. **Guest recall: accepted by the owner 2026-12-10 (recall 0.743, best effort; the prompt wording stays).** The composer is deterministic (event-type ladder over typed facts); the loss is in the model step: the speaker item fills `performers` in about half of the guest cues (8 of 15 runs), and seven of the nine missed highlights are guest labels (one discount, one prize). Four more highlights are present but of another kind than the label. Accept as is (best effort), or tune the speaker wording (a prompt change: needs a new fresh caption set, labels before output, and a gate run). An unmeasured code-only alternative exists (cue words in the caption as a fallback when `performers` is empty; it can only produce a highlight without names); not part of this package.
2. **Item-name fact (decision A).** A new kind of highlight fact derived in code from schedule titles (3 or more named items within about 7 days, or 2 or more with speakers; sequence labels such as day and session numbers stripped). Code only; the main prompt is untouched.
3. **Ladder position for programme events: decided by the owner 2026-12-10.** The item list sits first in the ladder of an event that meets its trigger (3 or more named items within about 7 days, or 2 or more with speakers), so the card shows "items (N): ...". Events that do not meet the trigger keep their ladder. Code and display only; the main prompt is untouched.
4. **Facts on image-only flyers** are unmeasured: the composer sets used text-only captions; the live image check found 1 missed ticket price in 80 posts (12.5).

## 4. Event grouping mechanism: what is final and what is open

Final (prompt): the production grouping rules (a, a2 parallel venues become separate events, b, c up to about 7 days under one umbrella is one event with `program-lineup`, d, e roundup, f) are unchanged in RC and passed the gate on the 11 verified posts, including the parallel-branch post (#3) and the programme-lineup post (#9).
Final (code design, from `epic-11-12-pr-alignment-2026-12-10.md` section 3a): Event Groups detection from `coreEventName`, `activityType`, dates and place (12.16): normalise the core name in code, "part of" link on containment, kind by activity type then same dates and place (programme or duplicate) else series, Discovery collapse only on an exact core name of a series. On 131 pairs: 35 of 35 pairs called series were right, no programme or unrelated pair called series, 42 of 57 same-family pairs linked (after the label triage of 2026-12-10), 46 of 48 repeats gave the same core name.
Owner decision 2026-12-10 (P06): the same promo at the same place and dates is one card; the code needs a shared-promo-part test and a way to keep "Umbrella - Activity" programme siblings apart (not yet measured). Open (code, no prompt): branches of a shop inside one post and programmes without an "Umbrella - Activity" title were barely sampled; cross-account series on a larger set; the PRD 3.20 amendment for decision A; epic number and story cutting after the PR renumbering.

## 5. Not adopted, and why

- **Counting-call trigger** (12.18): about 2.2 calls per post on the gate set, and 96.4% of prod posts are single-event, so it roughly doubles extraction calls to help 3.6% of posts; "over" counts rise. Optional pipeline add-on later; changes no schema.
- **Title-only merge of qualification or supporting events in code** (12.15): precision about 0.21.
- **Eight stage values** (12.13, 12.14).
- **Image cap change**: a configuration, default 5 slides plus the cover (10 on moderator re-extract); 5.6% of event posts list 7 or more images (16% of multi-event posts); one live probe (post #7) shows no effect. Not part of the prompt gate.

## 6. What can still change the prompt

Model or vendor change (a gate run, about 100 to 150 requests); a production finding that cannot be fixed in code (gate run); a decision to tune the speaker wording (new fresh set plus gate); a later decision to split programme lineups into events (main-call grouping change plus gate). Everything else is code or second call.

## 7. Update 2026-12-11: second call v3 (candidate, replay evidence in findings 12.21)

The decisions of 2026-12-11 (EventTier, vendor and sponsor registration, PRD amended) change the **second call**, not the main call. Candidate prompts: arm S `76f66184e61f616e+7e78cd2e153b82ec`, arm X `df3f478a7717790c+499cd17302e245fa` (v2 fingerprints in section 2 stay the recorded gate until a gate run replaces them). Changes: tier `kind` VARIANT, TIME_WINDOW, OTHER; tier `audience` adds VENDOR and SPONSOR; unpriced variants (two or more) are options; per-event `registrationAudience` (PUBLIC, VENDOR, SPONSOR, MIXED). Result: registrationAudience 39 of 40, vendor recall 10 of 10, 0 of 29 public posts flagged; naming and locations inside repeat noise (A/A control); not yet covered: a blind fresh set, vendor or sponsor tier with a stated price, prices from images. Per-event tier call v3 (multi-event posts) added the same day, fingerprint `b1c3e3ce67c8617f+bfacd2f54dd6ec37` (findings 12.22): regression benign, no junk option from event names on 16 real posts, vendor and sponsor tiers with a stated price proven on fictional posts only. Code rules still to write: repeated option label (a price range split in two), MIXED handling, the tier merge (findings 12.20).

## 8. Update 2026-12-11 (later): second call v4 adds participationMode (findings 12.23)

Owner decision: compete = separate events, move and spend = tier (one event); the second call returns a per-event `participationMode` (compete, move, enjoy, learn, spend, other). Candidate prompts: arm S `3bd6da4070ff18cb+159dd9255bc2d937`, arm X `fcab594fe65d8479+198d082ed20a5fa7` (v3 in section 7 is superseded by these for S and X; the per-event tier call v3 `b1c3e3ce67c8617f+bfacd2f54dd6ec37` stands). Result: 157 of 168 scored events exact, 0 of 108 compete events read as move or spend (errors only go towards "separate"), stability 104 of 111, naming and registration audience near v3. The units of a tier family do not share a core name (2 of 10 posts), so the tier merge keeps the structural umbrella test and adds the mode condition (majority mode of the post's events is move or spend). Still open: blind fresh set, the registration-date rule (owner: registration dates belong to participants by default; vendor or sponsor only when a tenant registration date is stated explicitly, so a title rule on the schedule plus the pure VENDOR or SPONSOR label), and the gate.

## 9. Update 2026-12-12: second call v4 frozen after the blind gate (findings 12.24)

Owner decision: **v4 is frozen unchanged** (arm S `3bd6da4070ff18cb+159dd9255bc2d937`, arm X `fcab594fe65d8479+198d082ed20a5fa7`, per-event tier call v3 `b1c3e3ce67c8617f+bfacd2f54dd6ec37`; no v5). Blind gate result (78 unseen single-event posts plus 14 fictional multi-event posts, 2 runs each, 0 failed requests): hide-type guard passed (0 of 64 non-logistics posts read as a hideable type, logistics recognised 14 of 14 with the exact type 14 of 14); wrong-merge guard passed on the fictional set only with the same-place condition (0 wrong in both runs, 1 wrong without it); competition guard **failed** on 1 of 12 (one competition post read `spend` in both runs, so the line in section 8 "0 of 108 compete events read as move or spend" no longer holds on fresh posts). Mode accuracy 53 of 60 strict (88%), 56 to 57 of 60 with acceptable alternatives; stability between runs: mode 75 of 78, activityType 76 of 78, core name 75 of 78. Multi-distance runs where every category has a podium are read `move`, so they merge as tiers when they appear as separate events (owner intent: "3K and 5K are tiers").

The residual risk is closed in code, not in the prompt: a contest-word veto (lomba, kompetisi, competition, contest, tournament, turnamen, championship, kejuaraan, cup, league; not "race"), the same-place condition, age and gender class tokens in the closed-class list, and VENDOR or SPONSOR audience counted as `spend` for the merge. These need no new prompt gate while the prompt text and schema stay identical. Real unseen multi-event data does not exist (all 241 multi-event posts were already seen), so the merge switch stays OFF until a **shadow run** (log what the merge would do on new multi-event posts, label a sample before reading the log) shows 0 wrong merges. Accepted gap: single-event posts whose caption has no prices produce no VARIANT tiers (3 of 11 run-type posts). The registration-date rule is already decided as a code title rule on schedule rows (PRD FR136 item 7), not a prompt line, so it needs no prompt gate; it still has to be built. Still open: the hidden-event expiry period, the ACTIVITY window value (to be measured), the minimum shadow-run sample.
