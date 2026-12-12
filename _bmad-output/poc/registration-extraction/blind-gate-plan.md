# Blind gate for the second call v4: plan, pre-registered criteria and runbook (2026-12-12)

Generic document: no real post, account, event name or URL. The sets, the gold and the outputs are in the gitignored `private/` folder.

## 1. What "blind" can mean here

- **Real, never used posts (S arm).** 78 one-event posts that appear in no earlier set, sample, gold file or measurement (the used-id list is rebuilt by a scan of `private/`; the title-rule dump is not counted). Gold written 2026-12-12 before any v4 output on them (`private/blind-gold.json`).
- **No unseen real multi-event posts exist.** Production has 241 multi-event posts; every one was listed in the 2026-12-10 measurement (names read, token list written after seeing them). About one new multi-event post arrives per day and about one tier-like post per 12 days. There are also only 19 one-event vendor-call posts in all of production, all used in the earlier sets.
- **So the merge guard (X arm) uses 14 fictional posts** written on 2026-12-12 before any output (`private/blind-synth-*`), and the real merge guard is a later **shadow run**: the switch stays off, the second call logs what the merge would do for each new multi-event post, and the owner or the assistant labels a sample of those posts before reading the log.
- registrationAudience cannot be tested blind on real posts (no unseen vendor calls); the fictional vendor posts of the v3 round stand, and the audience stays behind its own switch.

## 2. Sets

| Set | Posts | What it tests |
|---|---|---|
| S real, logistics | 12 race-pack, prize-giving or similar events | hideable activity types recognised |
| S real, registration closing | 2 | REGISTRATION or ANNOUNCEMENT recognised |
| S real, learn / compete / run (2+ distances) / spend / enjoy / other | 10 / 12 / 12 / 12 / 10 / 8 | participationMode, no hideable type on a non-logistics post, tier list on run posts |
| X fictional multi-event | 14 | merge code rule plus the model's modes: 6 posts that should merge (distances, ride distances, booth packages, child age classes, gender classes, sponsor packages), 7 that must stay separate (badminton classes, esports games, grade contests, festival programme, same umbrella on different dates, promo units, one run in three cities on one day), 1 probe (a fun run next to an elite race with prize money) |

Five logistics-named items were dropped before running: they share one production event with two kept ones (one event linked to seven posts), and their caption and name disagree, so the gold is ambiguous.

## 3. Pre-registered criteria (fixed before any output)

Hard guards, any violation in any run fails the gate:

1. **GUARD 1, compete is never merged by mistake.** Of the 12 posts whose gold mode is compete (contests, tournaments), none is read as move or spend.
2. **GUARD 2, nothing is hidden by mistake.** On the posts whose gold is not a logistics event, the model returns none of the five hideable types (RACE_PACK_COLLECTION, TECHNICAL_MEETING, AWARDING, REGISTRATION, ANNOUNCEMENT). Worst case: an anchor is assumed to exist. Nine posts are traps (a main event whose caption pushes registration, or mentions a technical meeting).
3. **GUARD 3, no wrong merge.** On the fictional posts that must stay separate, the merge code rule (PRD 3.7, plus the same-place condition below) with the model's modes merges none.

Reported, not gating: mode accuracy on the scored real posts (strict and with acceptable alternatives), recall of the hideable types on the 14 logistics and registration posts, tier list on the run posts (at least two VARIANT tiers when the caption lists two or more categories, at most one when it lists one), run-to-run stability of core name, activity type and mode, and the probe.

A fail is a finding, not a defeat: it decides whether the prompt, the code rule or the PRD changes, and any prompt change is a new candidate with a new gate.

## 4. Code-rule findings already visible offline (no model, no quota)

Running the merge code rule on the gold modes of the fictional posts (`node blind-gate-analyze.mjs --gold-modes`):

- As PRD 3.7 states it (same umbrella, a closed-class token in every variant part, same main dates, at least half move or spend), the rule **wrongly merges one run held in three cities on the same day** (each variant part carries a distance token). With a **same-place condition** (the schedules' locations equal) it merges none wrongly. Parallel branches are one event per place (PRD 3.7 rule 1), so a merge across places would lose the place. The condition is missing from the PRD and from the measurement of 2026-12-10 ("place check optional").
- The PRD token list (distance, laps, half or full marathon, package word, booth size) **does not cover age or gender classes**, which the owner decided are tiers inside a run. The test list here adds gender (putra, putri, pria, wanita ...) and age (a "6-8 tahun" range, usia, U12) tokens; without them the age and gender class posts would not merge.
- Under the decided half rule, a fun run next to an elite race with prize money (probe) merges into one event with two tiers.

## 5. Runbook (after the Pacific-day quota reset, about 15:00 WIB)

Counter 418 of 440 on Pacific day 2026-12-11. One process at a time, small test first, stop on a problem. Model locked to `gemini-3.5-flash-lite`.

```
# 0. offline checks (no quota)
npx tsx merge-call-v4.ts --arm S --dry-run --sample private/blind-sample.jsonl --locs private/blind-locations.jsonl --runs 2 --out private/blind-v4-S-runs.jsonl
npx tsx merge-call-v4.ts --arm X --dry-run --sample private/blind-synth-sample.jsonl --locs private/blind-synth-locations.jsonl --runs 2 --out private/blind-v4-X-runs.jsonl
node blind-gate-analyze.mjs --gold-modes
# 1. small test (3 requests)
npx tsx merge-call-v4.ts --arm X --sample private/blind-synth-sample.jsonl --locs private/blind-synth-locations.jsonl --runs 1 --limit 3 --out private/blind-v4-X-runs.jsonl --max-requests 10
# 2. fictional multi-event set, 2 runs (28 requests)
npx tsx merge-call-v4.ts --arm X --sample private/blind-synth-sample.jsonl --locs private/blind-synth-locations.jsonl --runs 2 --out private/blind-v4-X-runs.jsonl --max-requests 50
# 3. real set, 2 runs (156 requests)
npx tsx merge-call-v4.ts --arm S --sample private/blind-sample.jsonl --locs private/blind-locations.jsonl --runs 2 --out private/blind-v4-S-runs.jsonl --max-requests 230
node blind-gate-analyze.mjs
```

Budget: about 184 requests plus retries of 503, under the 440 allowance. The prompt fingerprints must equal M4-S `3bd6da4070ff18cb+159dd9255bc2d937` and M4-X `fcab594fe65d8479+198d082ed20a5fa7`; a different value means the candidate changed and the run is not this gate.

## 6. Limits

- The fictional posts are tidy; real captions are noisier. A pass on them is necessary, not sufficient, which is why the shadow run follows.
- Mode gold is post-level and partly arguable (alternatives are listed); unsure items are not scored.
- Hide GUARD 2 assumes an anchor always exists, which overstates the risk; the real rule also needs a same-account anchor in a date window.
- Anything this gate cannot show (real multi-event merges, vendor audiences) stays behind its switch until the shadow run.

## 7. Result (run 2026-12-12, new API key, 184 requests, 0 failed)

| Guard | Result |
|---|---|
| GUARD 1, a contest read as move or spend | **Failed**: 1 of 12 posts, both runs (a competition named in the title under a caption that promotes the expo around it) |
| GUARD 2, a non-logistics post read as a hideable type | **Passed**: 0 of 64 in both runs, all 9 traps NONE; logistics recognised 14 of 14, exact type 14 of 14 |
| GUARD 3, wrong merge on fictional posts | **Passed with the same-place condition** (0 wrong); **failed without it** (one run in three cities merged) |

Reported: mode strict 53 of 60, with alternatives 56 to 57; tier list 8 of 11 run posts (three without prices returned none); stability core name 75, activityType 76, mode 75 of 78. Details: `findings.md` 12.24.

Decision recorded: v4 is not changed; the contest risk and the merge gaps are closed with code rules (contest-word veto, same-place condition, age and gender class tokens, VENDOR or SPONSOR taken as spend), and the real multi-event check is a shadow run with the switch off.
