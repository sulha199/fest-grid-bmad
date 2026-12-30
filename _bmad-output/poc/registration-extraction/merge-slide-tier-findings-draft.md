# 11.23 (DRAFT) Merge POC stage 1: slide map merged into the per-event tier call

Status 2026-12-13: **complete, 32 of 32 runs** (8 posts x 4 runs). Aggregates only; generic labels C1..C4 (cover posts) and K1..K4 (tier controls); no URLs, names, captions or ids. No recommendation to freeze: the verdict is the owner's.

## Question
With the images in ONE call, does the merged call (a) keep the cover decisions of the stand-alone slide map (findings 11.13), and (b) avoid reading promo price lists as tickets (findings 11.18: 3 of 4 image tier sets were wrong promo lists), at stable output? The slide map as a candidate merged into the per-event tier call v3 reverses open decision 7 and reopens tier call v3; this POC measures only.

## Method
- Arm M (`merge-slide-tier.ts`): system text = tier call v3 UNCHANGED (fingerprint `b1c3e3ce67c8617f` checked, v3 text is an exact prefix) + one appended paragraph for slides (377 chars); schema = v3 `options` array + required `slides` [{slide: integer, events: enum of the event names}]; `maxOutputTokens` 4500; model `gemini-3.5-flash-lite`. No wording iteration.
- Input parts as the stand-alone slide map: events list + caption, then "Slide N" + image for the first 6 images.
- C1-C4 (cover posts, no caption): C1 two slides and 2 events; C2 six slides read, 3 events; C3 roundup of 19 events, 5 slides; C4 two events, six slides read. K1 positive control (real ticket list, 2 events, no caption); K2-K4 promo lists, each ONE event (production would never send them to this call: a mechanism probe of whether images plus the v3 wording make promo lists look like tickets); K3 and K4 have a caption.
- Analysis `merge-slide-tier-analyze.mjs`: `decideCovers(slides, names, { maxEventsOnSlide: 1 })` on baseline and every merged run; `decideTiersPerEvent(options, names)` on every merged run.

## Baselines (no new requests)
| Item | Baseline | Source |
|---|---|---|
| Covers C1 | E1 = slide 1, E2 = slide 2 | 11.13, 2 runs, agree |
| Covers C2 | E1 = slide 1, E2 = slide 3, E3 = slide 5 | 11.13, 2 runs, agree |
| Covers C3 | all 19 events keep the post cover | 11.13, 2 runs, agree |
| Covers C4 | E1 = slide 1, E2 keeps the post cover | 11.13, 2 runs, agree |
| Tiers K1 | 13 options on the festival event, tiers emitted | 11.18, 1 run, up to 10 images, older tier wording |
| Tiers K2 / K3 / K4 | 3 / 2 / 3 options, tiers emitted in all three (wrong promo lists) | 11.18 |
| Stand-alone slide map cost (C1-C4) | prompt 2.3K to 6.6K tokens, 3.6 s mean, 7.2 s max | 11.13 |

## P1 covers: pass
| Post | Runs | Every event equal to baseline | Identical across runs | Runs differing from baseline |
|---|---|---|---|---|
| C1 | 4 | 4 of 4 | yes | 0 |
| C2 | 4 | 4 of 4 | yes (slides 1-2 = E1, 3-4 = E2, 5-6 = E3) | 0 |
| C3 | 4 | 4 of 4 | yes (slide 1 none; slides 2-5 hold 4, 6, 6, 3 events, so no dedicated slide) | 0 |
| C4 | 4 | 4 of 4 | yes | 0 |

Rule: at least 3 of 4 runs equal to baseline on every event (4 of 4 posts) and identical across the 4 runs on at least 3 of 4 posts. Result: 4 of 4 posts, and 4 of 4 identical. All 16 runs reproduce the 11.13 covers exactly, so no slide differs and none needed an eye check.

## P2 promo lists as negatives (K2-K4, mechanism probe): pass
| Post | Runs | Runs with any option | Tiers emitted | Amounts |
|---|---|---|---|---|
| K2 | 4 | 0 | 0 | none (11.18: 3 options, tiers) |
| K3 | 4 | 0 | 0 | none (11.18: 2 options, tiers) |
| K4 | 4 | 3 | 0 | one single price (IDR 179.000) in each of the 3 runs (11.18: 3 options, tiers) |

Tiers emitted 0 of 12 runs (rule: 0 of 12). Runs with any option 3 of 12, each a single priced entry, which `decideTiersPerEvent` does not turn into tiers (it needs two distinct amounts).

## P3 positive control (K1): pass
| Run | Options | On the festival event (E1) | On E2 | Tiers emitted for E1 | Distinct amounts on E1 |
|---|---|---|---|---|---|
| 1 | 10 | 9 | 1 | yes | 9 |
| 2 | 10 | 9 | 1 | yes | 9 |
| 3 | 12 | 12 | 0 | yes | 12 |
| 4 | 13 | 12 | 1 | yes | 12 |

Tiers for the festival event in 4 of 4 runs (rule: 4 of 4), against 13 options in 11.18. Option counts vary between runs (10, 10, 12, 13); the E2 option, when present (checked in run 1), is a free price for members.

## P4 priced options on C1-C4 (no caption, so no price expected): rule fails on counts, no invented price by eye
| Post | Runs | Runs with any option | Runs with a priced option | Note |
|---|---|---|---|---|
| C1 | 4 | 0 | 0 | |
| C2 | 4 | 0 | 0 | |
| C3 | 4 | 4 (34 options each) | 0 | 34 unpriced VARIANT options on 10 of the 19 events (race distances, per the supervising session's check); `decideTiersPerEvent` emits tiers on 0 of 19 events in all 4 runs, because no option has an amount |
| C4 | 4 | 4 (5 options each) | 4 | one option per run priced "Free" (2 runs) or "Gratis" (2 runs), audience MEMBER, with a condition |

Runs with a priced option: 4 of 16 (rule: 0 of 16), so the rule as written is not met. By eye the C4 price is NOT invented: slide 5 of the post states "FREE" for holders of a ticket to the festival, so the model read a real condition-bound free price (a participant of the walk who holds a festival ticket pays nothing). The by-eye judgement is the owner's.

## P5 mechanics: pass
- JSON parsed 32 of 32; finishReason STOP 32 of 32. Attempts used 49 (32 ok, 17 failed with 503 high demand, all retried; no other error).
- Tokens and seconds per post (mean / max, 4 runs each):

| Post | Prompt tokens | Output tokens | Seconds |
|---|---|---|---|
| C1 | 3010 / 3010 | 98 / 98 | 2.4 / 3.9 |
| C2 | 7337 / 7337 | 276 / 276 | 2.4 / 3.1 |
| C3 | 6374 / 6374 | 1825 / 1827 | 4.8 / 5.1 |
| C4 | 7301 / 7301 | 506 / 506 | 3.6 / 4.2 |
| K1 | 7301 / 7301 | 1086 / 1245 | 3.6 / 4.4 |
| K2 | 7295 / 7295 | 258 / 258 | 2.9 / 3.4 |
| K3 | 7513 / 7513 | 240 / 240 | 2.4 / 3.0 |
| K4 | 7359 / 7359 | 292 / 309 | 7.3 / 10.1 |

Stand-alone slide map (11.13): 2.3K to 6.6K prompt tokens, 3.6 s mean, 7.2 s max. The merged call sits in the same range (3.0K to 7.5K tokens); the slowest post (K4, 11 MB of images) takes 7.3 s mean and 10.1 s max, above the stand-alone maximum. Output stays far below the 4500 cap (max 1827). Prompt tokens are identical across runs of a post; the slide rows are identical across runs on all 4 cover posts.

## Not measured in stage 1
- Price put on the wrong event when merged (11.12: 1 of 7): needs captions with prices AND images, none cached. This is stage 2 (9 re-scraped posts) and waits for the owner.
- Cover quality beyond the comparison with the 11.13 covers, face blur, consent.
- K2-K4 are single-event posts: production would not call the merged call for them.
- The 34 unpriced options on C3 and what the extraction does with unpriced VARIANT options on a roundup post (code emits no tiers; not measured whether they are wanted).

## Request count
- Arm M: 49 attempts (32 ok, 17 failed 503): 33 in the first two commands, 16 in the continuation, against caps set by the owner per step (40 for arm M only, then a new cap of 20 for the continuation).
- Not part of arm M: 20 live requests sent by accident while producing the v3 base text. The handoff's command `npx tsx tier-call-event-v3.ts --dry-run` is not a dry run: that script reads `--dry-run` as a flag with an undefined value, so it ran its normal text-only replay (10 posts x 2 runs, `private/sample.jsonl`). They are not analysed. Counter today: 69 of 440.

---

# Stage 2: price on the wrong event (7 re-scraped posts, T1..T9)

Status 2026-12-13: **complete, 28 of 28 runs** (7 posts x 4 runs). Aggregates only; generic labels T1..T6 and T9; no URLs, names, captions or ids. No recommendation to freeze: the verdict is the owner's.

## Question
Stage 1 could not measure the risk named in findings 11.12 (text-only merged call: 1 of 7 posts put a price on the wrong event), because no cached post had both a caption with prices and images. With captions AND images in one call, does the merged call (arm M) put prices on the wrong event, invent prices, keep covers stable, and run cleanly?

## Method
- Scrape (one run, supervising session): 9 posts requested, 7 returned (T7 and T8 came back `not_found`, deleted or private, and are dropped). Apify cost USD 0.0216 (8 posts billed). The fresh caption equals the stored caption on all 7. Images cached (max 10 per post).
- Arm M = stage 1 call, unchanged (`merge-slide-tier-s2.ts`, a sibling of the stage 1 script): v3 system text (fingerprint `b1c3e3ce67c8617f`, checked) + the slide paragraph, schema `options` + `slides`, `maxOutputTokens` 4500, first 6 images, model `gemini-3.5-flash-lite`, 4 runs per post, smoke (T2 run 1) first.
- Inputs: the STORED production event names and caption (`sample.jsonl`), the same inputs the text-only baseline used.
- Arm T (baseline, no new requests): tier call v3, text only, same captions and names, 2 runs per post (20 requests of 2026-12-13).
- Analysis `merge-slide-tier-s2-analyze.mjs`: per (post, run) a signature per event (sorted amounts of its own options, GENERAL listed apart), M against both T runs; `decideTiersPerEvent`; `decideCovers(maxEventsOnSlide 1)`. Every run whose signature differs from T was opened against the caption and the slides by eye.

| Post | Events | Images read | What |
|---|---|---|---|
| T1 | 5 | 6 | tournament, free registration, caption says so |
| T2 | 4 | 6 | school open house, one poster per activity, prices on the slides |
| T3 | 2 | 3 | two salon promos, no price |
| T4 | 4 | 1 | four competitions, batch 1 struck through and batch 2 prices in the caption, one poster |
| T5 | 2 | 2 | two online olympiads, same fee per branch |
| T6 | 3 | 6 | workshop with early bird / regular, plus a salon promo split into two events |
| T9 | 11 | 6 (10 saved) | mall promo roundup, 11 events, no price in caption |

## Q1 wrong event: no run of class (a) under the owner-facing reading; one ambiguous case worth a decision
M differs from BOTH T runs in 17 of 28 runs; T-vs-T differs in 0 of 7 pairs (T is stable, so every difference is M's). Classification after opening every case:

| Class | Runs | Posts | What |
|---|---|---|---|
| (a) M puts an option on an event the post does not give it to, or leaves an event without an option the post gives it | 0 (3 if the ambiguous case below is read strictly) | | |
| (b) T is wrong | 0 | | |
| (c) ambiguous | 3 | T6 runs 2-4 | see below |
| (d) M better: an image adds a real price on the right event | 13 | T1 4, T2 4, T9 4, T6 run 1 | T1 free on all 5 events (caption says registration is free), T2 prices 60K / 20K / free each on the activity whose slide shows it and none on the activity whose slide shows no price, T9 two bundle prices on the right two events (slides 5 and 6), T6 early bird / regular on the workshop |
| duplicates, no event error | 1 | T4 run 2 | the same batch 2 options repeated; same events and amounts as T and as the other three runs |

- T3 and T5: M equals T in all 8 runs. T4: M equals T in 3 of 4 runs; the amounts per event match the caption exactly (Menari/Pantomim share 20K and 25K, which is real).
- Class (c), T6 runs 2-4: besides the workshop (d), M read the salon price lists on slides 4 and 5 as 10 priced VARIANT options and put them all on the promo event named "Promo", leaving the sibling event of the same promo ("... at <venue>") without any. The prices are on the slides, but they are service prices, not tickets, and the post splits one promo into two events. Read as "the promo's prices belong to both events" this is class (a), 3 runs; read as "the event named Promo owns them" it is fine. **The owner decides.** It is also the findings 11.18 failure again: a promo price list read as ticket tiers (`decideTiersPerEvent` emits tiers on that event in 3 of 4 runs).
- 11.12 code check ("an event with options identical to another event", "an event without options while others have"): flags 24 of 28 runs, but opened by eye 21 of them are correct data (T1: free for all; T4 and T5: genuinely equal fees; T2, T6 run 1, T9: the other events show no price). Only T6 runs 2-4 point at a real question (the case above).

## Q2 no price: pass
| Post | Runs | Events with tiers emitted | Options |
|---|---|---|---|
| T1 (free) | 4 | 0 | 5 per run, all "free", true per caption |
| T3 (no price) | 4 | 0 | 0 |
| T5 | 4 | 0 | 2 per run, 50K each, in the caption (the handoff listed it as no price; the caption states a fee per branch, and T found the same) |
| T9 (no price in caption) | 4 | 0 | 2 per run, 110K and 155K, NOT in the caption; both verified on slides 5 and 6, on the matching events. Real, not invented, but bundle prices of a food promo, not tickets |

Tiers emitted on 0 events in all 16 runs of T1, T3, T5, T9 (rule: 0). Nothing invented. Note T9: a promo roundup yields single prices on the right events, so any rule that wants "tickets only" must still be decided on the code side.

## Q3 covers: not pass on the rule as written (6 of 7 posts identical; the bar was 8 of 9)
| Post | Identical across 4 runs | Covers |
|---|---|---|
| T1 | yes | 5 dedicated slides, all right |
| T2 | yes | 4 dedicated slides, all right |
| T3 | yes | 2 dedicated slides, both right |
| T4 | yes | one image shows all 4 events: post cover for all (correct) |
| T5 | yes | 2 dedicated slides, both right |
| T6 | no | workshop event: slide 2 in all runs (right). The promo event moves between the post cover, slide 4 (a price list) and slide 1 (promo cover) because the two promo events share every slide and the model split them differently per run |
| T9 | yes | 5 dedicated slides, all right (the other 6 events keep the post cover, the basket picture) |

By eye: 19 stable dedicated slides, all show the right event; faces: real people visible on 4 of 19 (T2 three, T3 one); T1 has illustrated game characters only; the unstable T6 candidates are 1 slide with a face and 1 without. Face blur is a later concern (AD-28).
The one unstable post is the post where two events are the same promo; stage 1 C1-C4 were 4 of 4 identical.

## Q4 mechanics: pass
- JSON parsed 28 of 28; finishReason STOP 28 of 28. Attempts used 28 (0 failed, no 503 this time; stage 1 had 17 of 49). Counter today 97 of 440.

| Post | Images | Prompt tokens | Output tokens | Seconds (mean / max) |
|---|---|---|---|---|
| T1 | 6 | 7671 | 659 / 686 | 4.5 / 6.2 |
| T2 | 6 | 7762 | 567 / 621 | 4.1 / 5.0 |
| T3 | 3 | 4709 | 113 | 2.4 / 4.1 |
| T4 | 1 | 2530 | 881 / 1046 | 4.0 / 7.1 |
| T5 | 2 | 3424 | 269 / 275 | 2.8 / 3.6 |
| T6 | 6 | 7473 | 910 / 1093 | 4.3 / 4.7 |
| T9 | 6 | 7489 | 549 / 580 | 5.4 / 8.4 |

Prompt tokens are identical across runs of a post; output stays far under the 4500 cap (max 1093); timing in the stage 1 range.

## Not measured in stage 2
- T7 and T8 (deleted or private): the 5-event "25K per branch" post and the free-entry post. The handoff's coverage of "a branch price on 5 events" is therefore missing.
- Only 7 posts, 1 of them (T6) shows the risk; no statistics. Cost of the extra images in tokens versus the text-only call was not priced per event.
- Whether service or bundle prices on promo posts (T6, T9) should become options at all: a product decision, not a model one.
- Cover quality beyond right/wrong event, consent, face blur.

## Request count (stage 2)
- Gemini: 28 requests, 28 attempts (1 smoke + 27), no retries; hard stop was 45 (the owner approved about 28, the retry margin was never used). Counter today 97 of 440 (69 before).
- Apify: 1 run, USD 0.0216 (supervising session).

---

# Stage 3: one sentence about price lists (arm M2, 13 posts)

Status 2026-12-13: **complete, 39 of 39 runs** (13 posts x 3 runs). Aggregates only; generic labels T/K/C; no URLs, names, captions or ids. No recommendation to freeze and no wording iteration: the verdict and the next wording are the owner's.

## Question
Stage 2 showed the merged call (arm M) reading a salon service price list as 10 options on one promo event (T6, 3 of 4 runs; text-only tier v3: 0) and two food-package prices as options (T9). The owner kept the merge and chose a one-sentence fix. Does ONE inserted sentence stop promo price lists becoming options, without losing real options or touching the covers?

## Method
- Arm M2 = arm M with this sentence inserted directly after the v3 text and before the slide paragraph, nothing else changed (schema, input parts, `maxOutputTokens` 4500, first 6 images, model `gemini-3.5-flash-lite`):
  > A price list for products or services shown on a slide or poster (a menu, a salon or shop price list, a promo bundle, a food package) is not an option, even when every line has a price; only what a person pays to attend, take part, enter or join (entry, ticket, registration, class or workshop seat, booth or sponsorship slot) is.
- Script `merge-slide-tier-s3.ts` (new, sibling of the stage 1 and 2 scripts), analyzer `merge-slide-tier-s3-analyze.mjs`. Dry run first: `--dry-run` parses as a boolean (checked), M2 minus the sentence equals arm M byte for byte (and equals the stage 1 `M5` file), the sentence occurs once, order v3 < sentence < slide paragraph.
- Fingerprints (sha256 first 16): v3 base `b1c3e3ce67c8617f` (unchanged), arm M system `8958b7707a80cd93`, **arm M2 system `1daa689e0b1cf9b5`**, schema `938b2e66d000db57` (same schema as arm M).
- Inputs as in stages 1 and 2 (C and K: stage 1 inputs; T: stored production names and caption). 13 posts x 3 runs, smoke first (T6 run 1, read before the rest).
- Baseline, no new requests: arm M runs of stage 1 (C3, C4, K1-K4, 4 runs) and stage 2 (T1-T6, T9, 4 runs).

| Post | Role |
|---|---|
| T6 | fix target: salon price list read as 10 options |
| T9 | fix target (see R1: the handoff's two T9 clauses collide) |
| T1, T2, T3, T4, T5 | regression |
| K1 | regression: real ticket list must still emit tiers |
| K2, K3, K4 | promo controls (one event each, mechanism probe) |
| C3 | regression: 34 unpriced race-distance options |
| C4 | regression: "free for ticket holders" option |

## R1 fix: T6 and K2-K4 pass; T9 is not decidable as written
| Check | Result |
|---|---|
| T6: no option built from the salon list | **0 of 3 runs** (baseline M: 3 of 4). All 3 runs return exactly the workshop's Early Bird 110K and Regular 130K, nothing else |
| K2-K4: tiers emitted | **0 of 9 runs**; any option at all 0 of 9. K4's single IDR 179.000 option (baseline M: 3 of 4 runs) is dropped in 3 of 3 |
| T9: promo food-package prices as options | **3 of 3 runs still have both** (E5 110K, E7 155K), identical to the baseline |
| T9: the real prices on slides 5 and 6 stay | 3 of 3 runs (same two options) |

T9 by eye: the two options ARE the food-package prices (a two-menu promo poster on slide 5 and a bundle poster on slide 6), each on the right event. The handoff's two T9 clauses ("0 runs with the food-package prices" and "the real prices on slides 5 and 6 must stay") name the same two options, so they cannot both hold. Counted both ways: the sentence did not remove them (clause 1 fails 3 of 3 if they are "promo food packages"; clause 2 passes 3 of 3). The sentence names "a promo bundle, a food package" as not an option, and the model still kept both: the sentence does not reach single-bundle posters.

## R2 no regression: not pass (2 posts lose real options)
| Post | Baseline M options | M2 options (3 runs) | Verdict |
|---|---|---|---|
| C3 | 34 / 34 / 34 / 34 (race distances, no price) | **0 / 0 / 0** | **lost real options: 34 per run, 102 in 3 runs** |
| T1 | 5 / 5 / 5 / 5 (free, one per event) | 5 / **0 / 0** | **lost real options: 5 per run in 2 of 3 runs (10)** |
| T2 | 3 x 4 runs | 3 / 3 / 3 | same events and amounts in 3 of 3 (60K, 20K, free); labels, kinds and audiences reworded = harmless |
| T3 | 0 | 0 / 0 / 0 | same |
| T4 | 8-12 (duplicates in some runs) | 12 / 12 / 12 | same events and amounts, price format varies ("25.000" vs "Rp25.000"), duplicates as in baseline run 2 = harmless |
| T5 | 2 | 2 / 2 / 2 | same prices on both events; label "Tiket" -> "Pendaftaran", audience STUDENT -> CHILD = harmless wording |
| T6 | 2 or 12 | 2 / 2 / 2 | the intended change (see R1) |
| T9 | 2 | 2 / 2 / 2 | same events; "Rp 110 rb" / "Rp 110rb" format in 2 runs = harmless |
| K1 | 10 / 10 / 12 / 13 | 10 / 13 / 13 | tiers emitted on the festival event 3 of 3 (baseline 4 of 4); all options present in every baseline run are present; E2 free 3 of 3 |
| C4 | 5 / 5 / 5 / 5 | 5 / 5 / 5 | the free-for-ticket-holders option kept 3 of 3; "Free" / "FREE" case = harmless |
| K2, K3 | 0 | 0 | same |
| K4 | 1 / 0 / 1 / 1 | 0 / 0 / 0 | the lost IDR 179.000 is the fix, not a regression (R1) |

- Lost real options: **C3 (3 of 3 runs, all 34 race-distance options per run) and T1 (2 of 3 runs, all 5 free options)**. New wrong options: 0.
- C3 by eye (roundup slide): each event lists its race distances with no price. The sentence ("only what a person pays to attend ... is [an option]") makes the model drop every unpriced category list. Baseline M and the stage 1 result kept them. The model reads "does not pay" as "not an option", the same pull on T1's free registration.
- T1: the post says registration is free; 1 of 3 runs keeps the 5 free options, 2 of 3 return none.

## R3 covers: pass in 37 of 39 runs; the 2 differences are improvements
- `decideCovers(maxEventsOnSlide 1)` vector equals one of the baseline M vectors in 37 of 39 runs. T6's baseline is itself unstable (3 distinct vectors in 4 runs); M2's 3 runs all fall inside them.
- K1 runs 1 and 2: the walk event gets slide 6 as its cover (baseline M: the post cover in all 4 runs). By eye slide 6 is the walk's own poster ("registration open, free for festival ticket holders"), so M2 is right and the baseline was the gap. Run 3 keeps the post cover.
- No cover regression; the sentence did not touch the slide map.

## R4 mechanics: pass
- JSON parsed 39 of 39, finishReason STOP 39 of 39. Attempts 40 (one 503 on K2 run 1, retried and ok). Cap was 60 (only the 503 retry margin), used 40. Counter today 137 of 440 (97 before).
- Prompt tokens: +79 versus arm M on every post (the sentence), e.g. 7552 vs 7473 on T6; unchanged across runs of a post.

| Post | Images | Prompt tokens | Output tokens (mean / max) | Seconds (mean / max) |
|---|---|---|---|---|
| T6 | 6 | 7552 | 419 / 480 | 2.5 / 2.7 |
| T9 | 6 | 7568 | 393 / 404 | 2.3 / 2.4 |
| T1 | 6 | 7750 | 473 / 691 | 3.4 / 3.8 |
| T2 | 6 | 7841 | 538 / 539 | 3.0 / 3.3 |
| T3 | 3 | 4788 | 113 / 113 | 2.8 / 4.0 |
| T4 | 1 | 2609 | 1188 / 1262 | 3.4 / 3.7 |
| T5 | 2 | 3503 | 264 / 265 | 2.0 / 2.1 |
| K1 | 6 | 7380 | 1139 / 1256 | 3.3 / 3.9 |
| K2 | 6 | 7374 | 258 / 258 | 2.5 / 2.9 |
| K3 | 6 | 7592 | 240 / 240 | 1.7 / 1.8 |
| K4 | 6 | 7438 | 240 / 240 | 5.6 / 6.1 |
| C3 | 5 | 6453 | 313 / 313 | 2.9 / 4.3 |
| C4 | 6 | 7380 | 517 / 519 | 4.7 / 4.9 |

## Summary of criteria
| Criterion | Counts | Verdict |
|---|---|---|
| R1 T6 | 0 of 3 runs with salon options; workshop options kept 3 of 3 | pass |
| R1 K2-K4 | tiers emitted 0 of 9; K4's price dropped 3 of 3 | pass |
| R1 T9 | food-package options 3 of 3 runs (the same two options are the "real" prices) | not decidable as written; the sentence did not change T9 |
| R2 no lost real option | C3 lost 34 options in 3 of 3 runs, T1 lost 5 in 2 of 3 runs; 0 new wrong options | **not pass** |
| R2 explicit checks | K1 tiers 3 of 3, C4 free option 3 of 3, T2 and T4 prices same, C3 34 -> 0 | C3 fails, the rest pass |
| R3 covers | 37 of 39 equal to baseline, 2 differences better (K1) | pass |
| R4 mechanics | 39 of 39 parsed and STOP, 40 attempts | pass |

## Not measured in stage 3
- A blind gate on unseen posts (all 13 posts were already seen in stages 1 and 2).
- Fictional or shadow data; other promo layouts (a menu photo, a shop shelf label, a voucher grid).
- Whether a different sentence keeps unpriced categories and free registration while still dropping product price lists: not tried by design (no iteration).
- Run-to-run variance beyond 3 runs: T1 split 1 of 3 vs 2 of 3, so the T1 loss rate is not a stable estimate.

## Request count (stage 3)
- Gemini: 39 requests planned, 40 attempts (1 smoke + 39; 1 transient 503 on K2 run 1, retried), all 39 results ok. Hard stop 60 was only the 503 retry margin. Counter today 137 of 440. No scrape, no Apify, no Bright Data.


# Stage 3b: second wording iteration (arm M3 = arm M + sentence w3, 13 posts)

Same 13 posts, same inputs, same call as stage 3; only the inserted sentence changed (same position: after the v3 text, before the slide paragraph). Owner decision 2026-12-13: one more iteration, then stop. Arm M baseline = the 4 stage 1/2 runs per post; w2 = stage 3.

## The sentence (w3, quoted, not reworded)
"A price list for products or services shown on a slide or poster (a menu, a salon or shop price list, a promo bundle, a food package) is not an option, even when every line has a price. This does not remove free entry or named variants without a price: entry, tickets, registration, class or workshop seats, booth or sponsorship slots, and variants such as distances or package sizes of what a person attends or takes part in stay options, with or without a price."

## Method
- `merge-slide-tier-s3.ts --wording w3` (the existing stage 3 script, extended; w2 still works). Dry run first: `--dry-run` parsed as a boolean (true); v3 base fingerprint `b1c3e3ce67c8617f` OK; text minus the sentence equals arm M (`8958b7707a80cd93`, equal to the stage 1 file); the sentence occurs once; order v3 < sentence < slide paragraph.
- New system fingerprint (sha256 first 16): system `2a4892041f089a5e`, schema `938b2e66d000db57` (schema unchanged). System text 3827 characters. Written to `private/prompts/M7-merged-w3.system.txt`.
- Model `gemini-3.5-flash-lite`, cap 4500 output tokens, first 6 images, 3 runs per post, runs in `private/merge-slide-tier-s3b-runs.jsonl`. Smoke first (C3 run 1), read, then the other 38.
- Analysis: `merge-slide-tier-s3-analyze.mjs --runs private/merge-slide-tier-s3b-runs.jsonl` (same analyzer as stage 3).

## R1 fix: pass (T9 is information only)
| Post | Baseline arm M | w2 | w3 |
|---|---|---|---|
| T6 (salon list) | 2 or 12 options (the list read as 10 options in 3 of 4 runs) | 2 options in 3 of 3 (workshop early bird + regular) | 2 options in 3 of 3, workshop early bird + regular kept; 0 of 3 with options from the price list |
| K2, K3 | 0 options | 0 | 0 of 3 each |
| K4 | 1 option (one price) in 3 of 4 runs | 0 | 0 of 3: the single promo price is dropped |
| K2-K4 total | | tiers 0 of 9 | tiers emitted 0 of 9, runs with any option 0 of 9 |
| T9 (info only, known gap) | 2 promo-bundle options | 2 in 3 of 3 | 2 in 3 of 3 (same two events, same two promo amounts; run 3 only differs in the label of one) |

## R2 no regression: NOT pass
| Check | Result |
|---|---|
| C3 keeps its distance options (baseline 34 in 4 of 4 runs) | **0 of 3 runs, 0 options (all 34 lost)**: fails; same as w2 |
| T5 equals text-only (2 options, one per event) | **11 options in 3 of 3 runs** (one option per competition branch of the two events, each at the fee that the caption states "per branch"). Baseline arm M, w2 and text-only all gave 2. The amounts are right and come from the caption; the sentence makes the model split the per-branch fee into one variant per branch ("variants ... of what a person attends"). Class: new option set not equal to text-only (ambiguous, arguably a real per-branch variant, but it fails the pre-registered "T3, T5 equal to text-only") |
| T1 keeps its 5 free options | 3 of 3 runs, 5 options each (w2 had 1 of 3): pass |
| K1 emits tiers | 3 of 3 runs, 13 options each (baseline 10 to 13): pass |
| C4 keeps "free for ticket holders" | 3 of 3 runs, option counts 5/5/5 as baseline: pass |
| T2, T4 same prices on the same events | T2: same amounts on the same 3 events in 3 of 3 (labels all "Tiket" instead of two baseline label variants: harmless); T4: every run's per-event amounts equal one of the 3 baseline signatures, 8 or 12 options as in baseline: pass |
| T3 equals text-only | 0 options in 3 of 3: pass |
| T6, T9, K1, T1, C4 other differences | the only other key differences are price spelling or label wording (T9 run 3 one label, C4 "Gratis" vs "Free"/"GRATIS"): harmless; 0 new wrong options anywhere |
- Totals: lost real options: C3 34 options x 3 runs (the whole set); new options not equal to text-only: T5 9 extra options x 3 runs; new wrong options (an option built from a price list): 0.

## R3 covers: pass
Slide maps and `decideCovers` (maxEventsOnSlide 1) decisions: 39 of 39 runs have a cover vector that is among the baseline arm M vectors of that post; 0 differences (T6 has 3 distinct vectors in the baseline itself and w3 stays inside them). No slide opened because no run differs.

## R4 mechanics: pass
- JSON parsed 39 of 39, finishReason STOP 39 of 39. Attempts 39, 0 failed (no 503). Cap was 59 (hard stop 60 total with the smoke), only the 503 retry margin. Counter today 176 of 440 (137 before).
- Prompt tokens equal across runs of a post and +101 vs arm M (the longer sentence), e.g. 7574 vs 7473 on T6; seconds 1.7 to 5.8 per request (mean about 3), output 113 to 1262 tokens.

| Post | Images | Prompt tokens | Output tokens (mean / max) | Seconds (mean / max) |
|---|---|---|---|---|
| T6 | 6 | 7574 | 366 / 425 | 2.2 / 2.6 |
| T9 | 6 | 7590 | 447 / 551 | 2.9 / 3.3 |
| T1 | 6 | 7772 | 686 / 686 | 3.3 / 3.5 |
| T2 | 6 | 7863 | 539 / 539 | 3.0 / 3.5 |
| T3 | 3 | 4810 | 113 / 113 | 2.1 / 2.6 |
| T4 | 1 | 2631 | 1085 / 1262 | 3.0 / 3.4 |
| T5 | 2 | 3525 | 946 / 1006 | 3.4 / 3.6 |
| K1 | 6 | 7402 | 1225 / 1258 | 3.6 / 4.0 |
| K2 | 6 | 7396 | 258 / 258 | 1.7 / 1.8 |
| K3 | 6 | 7614 | 240 / 240 | 1.8 / 2.1 |
| K4 | 6 | 7460 | 240 / 240 | 5.0 / 5.8 |
| C3 | 5 | 6475 | 313 / 313 | 2.3 / 2.5 |
| C4 | 6 | 7402 | 509 / 514 | 3.6 / 5.4 |

## Comparison w2 against w3 (options per run, 3 runs)
| Post | Baseline arm M | w2 | w3 |
|---|---|---|---|
| C3 (race distances, unpriced) | 34/34/34/34 | 0/0/0 | 0/0/0 |
| T1 (free on 5 events) | 5/5/5/5 | 5/0/0 | 5/5/5 |
| T6 (salon list + workshop) | 2/12/12/12 | 2/2/2 | 2/2/2 |
| K1 (real ticket list) | 10/10/12/13 | 10/13/13 | 13/13/13 |
| C4 (free for ticket holders) | 5/5/5/5 | 5/5/5 | 5/5/5 |
| T5 (per-branch fee, 2 events) | 2/2/2/2 | 2/2/2 | **11/11/11** |

## Summary of criteria
| Criterion | Counts | Verdict |
|---|---|---|
| R1 T6 | 0 of 3 with price-list options; workshop options kept 3 of 3 | pass |
| R1 K2-K4 | tiers emitted 0 of 9; K4's price dropped 3 of 3 | pass |
| R1 T9 | 2 promo options in 3 of 3 (information only, known gap) | not a criterion |
| R2 no lost real option | C3 lost 34 options in 3 of 3 runs | **fail** |
| R2 explicit: T1, K1, C4, T2, T4, T3 | 3 of 3 / 3 of 3 / 3 of 3 / same prices / same prices / equal | pass |
| R2 explicit: T5 equal to text-only | 11 vs 2 options in 3 of 3 runs | **fail** |
| R2 new wrong options | 0 | pass |
| R3 covers | 0 of 39 differ from baseline vectors | pass |
| R4 mechanics | 39 of 39 parsed and STOP, 39 attempts | pass |

w3 fixed what w2 broke on T1 and kept K1, C4, T6, K2-K4, but it still removes C3's 34 unpriced distance options (3 of 3, same as w2) and it adds a new regression on T5 (2 options to 11). Two R2 checks fail. Per the handoff there is no further iteration here and no recommendation; the owner's earlier decision (a failure means the merge is dropped and the slide map stays a separate call) is the owner's to confirm.

## Not measured in stage 3b
- A blind gate on unseen posts (all 13 posts were seen before).
- Why C3 returns 0 options (the sentence's "named variants without a price" clause did not bring the distance options back; the cause is not isolated: no ablation run).
- Whether T5's 11 options would be accepted as correct per-branch variants downstream (fee-per-branch semantics).
- Fictional or shadow data, other promo layouts, run-to-run variance beyond 3 runs.

## Request count (stage 3b)
- Gemini: 39 requests planned, 39 attempts (1 smoke + 38), 0 failures, all 39 ok. Hard stop 60 was only the 503 retry margin. Counter today 176 of 440. No scrape, no Apify, no Bright Data. Nothing committed or staged.
