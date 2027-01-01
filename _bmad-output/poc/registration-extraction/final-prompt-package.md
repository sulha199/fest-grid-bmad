# Final prompt package for Epic 11 and the Event Groups epic (2026-12-10, owner decisions R7, A, ladder position and guest recall; main and second call prompts final)

Shortened.

## 1. Decisions taken (owner, 2026-12-10)

The schedule `stage` keeps six values (event, registration, submission, announcement, preparation, other): no migration of `schedules_stage_check`, no `ScheduleStage` change.

## 2. The frozen output contract (what the backend and UI may rely on)

- Per event: `eventName`, `types`, `categories`, `schedules[]`, `location`, facts (`prizes`, `promos`, `inclusions`, `isFree`), `performers`.
- Per schedule: `title`, `eventStartDate`, `eventEndDate`, `stage` (six values, required), `isMainSchedule` (the model's value is not trusted; `computeDisplayFlags` derives `is_main_schedule` and `is_display` in code).
- Second call (text only, AD-60): `locations[]`, `options[]` (one-event posts), `coreEventName`, `activityType` (NONE, RACE_PACK_COLLECTION, REGISTRATION, TECHNICAL_MEETING, AWARDING, ANNOUNCEMENT, SIDE_ACTIVITY, OTHER). Neither is displayed.
- Gated fingerprints (sha256, system text plus schema, first 16 hex): RC main `85f1129049f7bb5d+7df66da1030dea3f`; second call S `964dd6426f473569+67b952d6da36fd1a`; X `17cc05919e6cf153+ff0ba84580594f77`. Proposed guard (not in the plan today): a ratchet test fails when the production main or second-call prompt or schema differs from the fingerprint recorded by the last passed gate, so a prompt cannot change without a gate run.
- Rule: a new field never goes into the main call; it goes into the second call (text only) or into code.

## 3. Highlight mechanism (AD-59, Story 11.7, 11.14): what is final and what is open

The highlight is composed in code from the typed facts and stored whole (`events.highlight`, `highlight_rules_version`); the card shows the first item, the detail page shows the full ordered list from the same function.

## 4. Event grouping mechanism: what is final and what is open

## 5. Not adopted, and why

## 6. What can still change the prompt

A model or vendor change, a production finding that cannot be fixed in code, or a change of prompt wording needs a gate run. Everything else is code or second call.

## 7. Update 2026-12-11: second call v3 (candidate, replay evidence in findings 12.21)

The second call gains tier `kind` values VARIANT, TIME_WINDOW and OTHER, tier `audience` values VENDOR and SPONSOR, and a per-event `registrationAudience` (PUBLIC, VENDOR, SPONSOR, MIXED).

## 8. Update 2026-12-11 (later): second call v4 adds participationMode (findings 12.23)

The second call returns a per-event `participationMode` (compete, move, enjoy, learn, spend, other).

## 9. Update 2026-12-12: second call v4 frozen after the blind gate (findings 12.24)

Owner decision: **v4 is frozen unchanged** (arm S `3bd6da4070ff18cb+159dd9255bc2d937`, arm X `fcab594fe65d8479+198d082ed20a5fa7`, per-event tier call v3 `b1c3e3ce67c8617f+bfacd2f54dd6ec37`; no v5). The tier merge switch stays OFF until a **shadow run** (log what the merge would do on new multi-event posts, label a sample before reading the log) shows 0 wrong merges.

## 10. Update 2026-12-13: no slide index in the tier call, tier call v3 stays frozen (findings 11.23, 11.24)

The per-event tier call v3 `b1c3e3ce67c8617f+bfacd2f54dd6ec37` stays frozen. OCR is not a phone source: the caption detector (AD-56, Story 12.8) is the only phone source.
