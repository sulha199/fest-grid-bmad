# RC replay gate: event-count part (W2) and fresh caption set (W3), plan prepared 2026-12-07

Status: inputs prepared, nothing run. No Gemini call was made while preparing this (the dry run builds requests offline). This file holds counts only: no post ids, captions, names or caption numbers. The real inputs are in `private/` (gitignored).

## 1. Gate set (11 posts)

| Group | Posts |
|---|---|
| Multi-event posts (stored event count 2 or more) | 9 |
| Single-event controls | 2 (1 flyer-only without caption, 1 with caption) |
| Flyer-only (no caption) in total | 5 (4 multi-event, 1 single-event) |
| With caption in total | 6 (5 multi-event, 1 single-event) |
| Carousels (2 to 7 images stored, at most 6 sent) | 9 |
| Single-image posts | 2 |
| Fragile posts (production arm itself unstable in the 2026-12-07 tests) | 2 |
| Posts reused from the smoke, pilot and fragile runs (images already local) | 6 (the 2 fragile ones plus 4) |
| New posts read from production on 2026-12-07 | 5 (3 multi-event, 2 single-event controls) |

Stored event counts across the 11 posts: 1 (2 posts), 2 (1), 3 (4), 5 (2), 6 (1), 8 (1).

Substitution to note: the plan asked for two new posts with exactly 4 stored events. No live post with a downloadable image has exactly 4 stored events (live multi-event posts have 2, 3, 5, 6, 8 or 9), so the two slots went to one 8-event post with a caption and one 3-event flyer-only post; the asked-for extra 3-event post (with caption) is the third new multi-event post. A 9-event post and a 5-event reel were rejected after looking at their images (a recap card, and a title card of a video). The Samsat-style flyer and the two excluded posts are not in the set (the Samsat image link expired on 2026-11-10); flyer-only multi-event coverage comes from 4 flyer-only multi-event posts instead.

Images: all 11 posts have local copies in `private/img` (40 files, all non-empty), built by the same logic as production (cover plus slides, de-duplicated, at most 6 sent). The 5 new posts were downloaded on 2026-12-07 from the stored links: 0 failures.

## 2. Run design

- Arms A (production) and RC, 8 runs each, interleaved with the arm order rotated per run (`ab-rc.ts`).
- Model: `gemini-3.5-flash-lite`, written on every request and output line (owner decision R5).
- Request budget: 11 posts x 2 arms x 8 runs = 176 planned requests, plus a 30% reserve for 503 "high demand" retries (18 of 68 requests, about 26%, were 503 in the 2026-12-07 tests) = about 230. Hard stop `--max-requests 230`.
- Daily quota counter at preparation time: 84 of 440 used for the Pacific day 2026-12-07, 356 left. A launch tomorrow morning (WIB, before 15:00) is still the same Pacific day, so 84 + 230 = 314 of 440 fits. After 15:00 WIB the counter resets.
- Time: pacing is 4.2 s per request, so 230 requests take about 16 minutes plus retry waits.

Launch (from `_bmad-output/poc/registration-extraction`, one replay process at a time; first rename the old `private/rc-raw` folder, because raw answers are written as post/arm/run/attempt and would overwrite the ones from the earlier tests):

```
npx tsx ab-rc.ts --posts private/rc-gate-posts.json --rows private/rc-live-now.jsonl,private/rc-gate-now.jsonl --arms A,RC --runs 8 --max-requests 230 --out private/rc-gate-runs.jsonl
```

If it stops early, add `--resume` with the same `--out` to continue. Dry run done today (`--dry-run`, same arguments): all 11 posts build for both arms (system 22,625 characters for A and 26,189 for RC, `maxOutputTokens` 8192, local images only, no network).

Scoring (offline, no model call): `node private/rc-gate-analyze.mjs` (add `--detail` to see post ids). It reads `private/rc-gate-runs.jsonl` and applies the rule below. Tested today on the older run file only to check that it runs.

## 3. Pass rule (owner decision R4, 2026-12-07)

Reference answer per gate post = the most frequent event count among all OK A calls on that post (tie: the stored count).

1. Per gate post: the number of RC calls with fewer events than the reference must not exceed A's number by more than one.
2. Pooled over all gate posts: RC must not be worse than A (RC total of "fewer than reference" calls at most A's total).
3. Zero output-cap hits (all attempts).
4. `stage` present on every schedule row of every RC call.
5. No parse errors.

Failed attempts (503 and similar) are retried by the harness and are not counted as "fewer"; a post/arm cell with no OK call is listed and reviewed before the verdict. The verdict, the model name and the request count go into the gate report (findings, W6).

## 4. If RC fails

The split arms `RC-stage` and `RC-facts` run only if RC fails, on the failing posts, to assign the failure to the stage half or the facts half (separate budget, to be sized then). If RC passes they are not run.

## 5. Fresh caption set for the composer-precision part (W3)

- 60 fresh single-event captions in `private/captions-set4.jsonl`, none of them in any earlier set (post ids and caption hashes of all earlier private files were excluded; 569 candidates were left of 1,600; 526 of those published in the last 21 days, and all 60 are from the last 21 days).
- Chosen by a fixed order (hash of the post id) inside type groups, not by reading: promotion 14, competition 9, seminar and talk 10, performance and festival 10, workshop and class 7, fair, bazaar and exhibition 6, gathering, civic and fundraiser 4. Kids and family content is spread inside these groups (no stored kids type exists).
- 20 of the 60 were drawn from captions without any prize, offer, free, speaker or similar cue word, so that a share of about a third has nothing to highlight.
- Labels `private/labels-set4.json` (U01 to U60), written blind to any composer or model output, from the caption text only. 60 labels: 36 with a highlight (15 guest, 9 discount, 5 free, 4 benefit, 3 prize) and 24 with none. 8 are marked ESCALATE and listed one by one in `private/labels-set4-escalate.md` for the owner. The composer is run on this set only after the owner's answers are applied or the open ones are counted as open.

## 6. RC8 re-gate with a verified reference (owner decisions R7 and R4 v2, 2026-12-10)

Why: the first gate measured against the most frequent A count, which hides posts where A is consistently short, and the stored count is production's own earlier answer. The owner and the assistant checked the images of all 11 posts (findings 12.10 to 12.12); the verified counts are in `private/rc-gate-truth.json` (counts only; 3 posts differ from the stored count). Image 7 of 7 on three posts is never sent (6-image cap, unchanged; the stepped path for 7+ images is not measured).

Arm: **RC8** (RC with the eight stage values, rc-prompt-spec 11.1), 8 runs on each of the 11 posts = 88 requests, plus a reserve for 503 retries. Hard stop `--max-requests 120`. A and RC come from the earlier gate file (same model, run on 2026-12-08, 8 runs planned per cell), so the comparison crosses days; a model-side drift between the days is not controlled.

Pass rule R4 v2, scored offline by `rc8-gate-analyze.mjs` (the old R4 rule is kept for the record in section 3):
1. Per post: RC8 calls with fewer events than the verified count must not exceed A's number by more than one.
2. Pooled: RC8 fewer-than-verified calls not above A's.
3. Zero output-cap hits.
4. `stage` on every schedule row of every RC8 call, all values among the eight.
5. No parse errors.
More-than-verified, exact and zero-event counts, tokens and finish reasons are reported, not gated.

Extra arm (owner decision 3): the counting-call trigger ("count first, re-extract when the count is higher, at most two more calls, keep the largest") is scored offline from the RC8 runs and the 88 counting-call runs already collected (`private/count-call-v2-runs.jsonl`, `count-call-analyze.mjs`), so it costs no new request; it is reported next to the gate and does not decide it.

Launch from this folder, one replay process at a time (copy `private/rc-raw` first):
```
npx tsx ab-rc.ts --posts private/rc-gate-posts.json --rows private/rc-live-now.jsonl,private/rc-gate-now.jsonl --arms RC8 --runs 8 --max-requests 120 --out private/rc8-gate-runs.jsonl
node rc8-gate-analyze.mjs --detail
```
