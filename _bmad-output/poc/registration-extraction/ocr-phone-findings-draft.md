# OCR on slides: phone numbers and a slide-index hint (draft for findings.md, 2026-12-13)

Draft written by the OCR session; the supervising session moves it into `findings.md`. Aggregates only: no phone number, name, caption or URL appears here. Raw OCR text, per-image notes and the by-eye answers are in the gitignored `private/` folder. No Gemini, Apify, Bright Data or production database was used; there was no network access at all (the language files came from `private/tessdata`).

## Question

Owner order (2026-12-13): run OCR on the already cached slides, (a) pass the text through the existing phone detector and (b) try fuzzy event-name matching as a slide-index signal. Then, from the owner (relayed): what does it cost in time on AWS, where the AI-processor Lambda is 2048 MB, x86_64, 300 s timeout?

## Method

- **OCR:** `tesseract.js` 6, languages `eng+ind`, local files, 4 workers, first 10 slides of each post. Script `ocr-phone-poc.mjs`. Output `private/ocr-text.jsonl`.
- **Phones:** the existing `detectRegistrationPhones` (region ID, mobile only, registration cue near the number; recap suppression off because a poster is not a recap caption). Slides of a post are joined with a blank line. Numbers compared as E.164 in memory only. Script `ocr-phone-analyze.mjs`.
- **By eye:** every OCR hit image (55, all of them, so no sampling) and 60 recall images were opened and answered yes/no (a number printed; a registration or contact number rather than a donation, sponsor or shop line). Recall images: 40 chosen from posts the AI flagged as private contact whose caption has no detected phone (35 images from such posts, topped up with 5 random images because only 35 such posts are in the cache), plus 20 from posts whose caption phone is detected. One random slide per post, so most slides carry no number; recall is measured only on images where a number is printed. The 60 recall images were shuffled together and I judged them before looking at what OCR found; the 55 hit images were judged knowing they were OCR hits.
- **Slide index:** distinctive words of each event name, token-level edit distance (1 edit for words of 5 to 8 letters, 2 for 9 or more), OCR splits merged by joining up to 3 neighbouring tokens, one abbreviation rule (sex word plus singles/doubles word is also satisfied by the two-letter code, because findings 11.20 saw "DRAWING MS" against "Men's Singles"), a slide shows an event when at least 60% of its distinctive units match. Script `ocr-index-fuzzy.mjs`.
- **Threshold discipline (Part 2):** thresholds were looked at on the first 3 carousels only (`--tune`); nothing needed changing, so the settings above were frozen as first written. Then all posts were reported once. Those first 3 held only one multi-event post, so the tuning check was weak.
- **Timing:** `ocr-aws-measure.mjs`, run in a process pinned with `cmd start /affinity` to one logical core (mask 4) or two (mask C), by `ocr-aws-run.ps1`. The CPU-to-wall ratio logged in each run confirms the pinning (0.98 to 1.01 on one core, 1.73 to 1.81 on two busy workers).

## Data

- 555 posts (548 live plus the 7 fresh stage-2 posts), 1,208 images (first 10 slides each; 2.18 images per post on average; 316 of the 548 live posts have a single image).
- Image sizes (long side): 638 images (53%) are 640 px or smaller, 252 are 641 to 1,500 px, 318 are larger than 1,500 px (83 above 2,500 px).
- Caption set overlap: 185 of the 548 live posts are in the 2,992-caption set; 70 of those are AI-flagged as private contact; 35 of the 70 have no phone found in the caption.
- Run cost of the full OCR pass: 1,208 images in 1,290 s wall with 4 workers (about 1.07 s per image wall, about 4.3 s of worker time per image), main-process peak RSS 1,227 MB.

## Part 1: phone numbers on slides

### Counts (post level; "any" = reg or cp role, "reg" = registration cue)

| | All 555 posts | Live 548 |
|---|---|---|
| Caption detector finds a number | 70 any, 19 reg | 64 any, 18 reg |
| OCR + detector finds a number on the slides | 41 any, 17 reg | 38 any, 15 reg |
| Same number found by both | 23 | 21 |
| **OCR finds a number the caption lacks** | **22 any, 8 reg** | **20 any (3.6%), 6 reg (1.1%)** |
| Caption finds a number, OCR finds none | 45 | n/a |
| Posts with a phone-shaped digit run but no cue (detector gate drops it) | 63 | 59 |
| Digit repair arm (O to 0, l/I to 1) adds a post OCR-only | 2 | 1 |

AI-flagged-but-nothing-in-caption group (findings section 4), where shortcodes overlap: 185 live posts overlap the caption set, 70 flagged, 35 with no caption phone. OCR plus detector finds a phone in 4 of those 35 (11%), registration cue in 0; a digit run without a cue in 5.

### Precision (pre-registered: at least 90%)

55 OCR hit images in 41 posts, all checked.

| Check | Count | Share |
|---|---|---|
| A real number is printed on the image | 55 of 55 | 100% |
| ... and it is a registration or contact number | 52 of 55 | 94.5% |
| Printed but not a registration contact (2 sponsor-collaboration lines, 1 shop line) | 3 | |

Passes the 90% line. Caveat: the 55 images are clustered. A large share are repeated posters of a few organisers (the same contact line on many posters; I did not count the share), so the effective sample is smaller than 55.

### Recall (pre-registered: at least 70% of printed numbers found)

| Group | Images checked | Number printed | OCR + detector found | Share |
|---|---|---|---|---|
| AI-flagged, no caption phone | 40 | 13 | 2 | 15% |
| Caption phone detected | 20 | 13 | 7 | 54% |
| **Pooled** | **60** | **26** | **9** | **35%** |

Fails the 70% line. Where the detector fired, 0 of 34 images with no printed number produced a false hit.

Why numbers are missed (the 26 images with a printed number):

| Reason | Images |
|---|---|
| Found | 9 |
| OCR text has a phone-shaped run but the cue gate dropped it | 3 |
| OCR text has no phone-shaped run at all (the number was not read) | 14 |

Resolution is the main cause: of the 26 images, 16 are 640 px or smaller and OCR+detector found 3 of them (19%); the 10 larger ones were found 6 times (60%).

Post-hoc check (not pre-registered, not tuned on): the same 60 images OCR'd with the upscale arm. Printed-number images found: raw 9, upscaled 10, either 12 of 26 (46%). With the cue gate dropped: raw 12, upscaled 17 of 26 (65%). The precision of a cue-less detection was not measured, so 65% is an upper bound with an unknown false-hit cost (donation, sponsor and shop numbers have no registration cue).

### Pre-processing arm (150-image sample: grayscale, normalise, upscale to about 2,000 px long side, sharpen)

| | Raw | Pre-processed |
|---|---|---|
| Images with a detected phone | 4 | 8 |
| Distinct (post, number) found | 7 | 10 (5 only in pre, 2 only in raw) |
| Images with any phone-shaped run, no cue | 9 | 13 |
| OCR characters read | 50,127 | 73,024 |

A small gain in absolute terms (counts are small), at a higher cost: the 150 images took 262 s wall with 4 workers, about 7 s of worker time per image against about 4.3 s raw.

### Reading for phones

OCR finds a registration or contact number the caption lacks in 3.6% of live posts (20 of 548; 1.1%, 6 posts, with a registration cue). When it fires it is right (precision 94.5% as a contact number). It finds only about a third of the printed numbers, mainly because half of the cached images are 640 px or smaller and the digits are not read. Whether a production image would be larger than the cached one was not measured.

## Part 2: OCR as a slide-index signal

Reference: the model's stable slide maps (a slide-event pair is stable when it is in more than half of the runs): the 6 carousels of 11.13 (2 runs), the 7 fresh posts of stage 2 (4 runs), and as an extra set the 4 long carousels K1-K4 of stage 1 (4 runs). The maps cover the first 6 slides. Unstable pairs: A6 1, T6 3, T9 4 (the reference itself is noisy on those).

Events that the model gave a dedicated slide (multi-event posts only, 12 posts, 27 events):

| Set | Posts | Events with a model dedicated slide | OCR found it | OCR chose another slide | OCR missed |
|---|---|---|---|---|---|
| 11.13 carousels | 4 | 6 | 2 | 0 | 4 |
| Stage 2 fresh posts | 7 | 20 | 4 | 1 | 15 |
| Extra K set | 1 | 1 | 1 | 0 | 0 |
| **All** | **12** | **27** | **7 (26%)** | **1** | **19** |

On the 11.13 carousels alone OCR found 2 of 6 against the model's 6 of 6 (findings 11.20: 1 of 5 against 5 of 5). Per post: A2 1 of 2, A4 0 of 3, A6 1 of 1, T1 0 of 5, T2 1 of 4, T3 1 of 2, T5 1 of 2, T6 0 of 2 (+1 wrong slide), T9 1 of 5, K1 1 of 1; A5 and T4 have no event with a dedicated model slide.

False matches (a slide credited to an event the model does not list on it): 6 slide-event pairs in 4 posts, judged by eye on the disagreements. 1 is the known case of the event word printed in prize text of another event's poster (A2). 4 are one brand name in the footer of 4 slides credited to an event named after that brand (T6). 1 is an event name printed on a scam-warning slide (A6), which names the event but does not announce it. None of the 6 is a correct credit the model missed. Separately, on the multi-event posts OCR marks 8 slides as showing only one event where the model map does not list that slide as dedicated to it; only the 6 pairs above were judged by eye, these 8 were not.

Pre-registered reading: 4 or more of 5 with 0 false matches is usable alone; 2 to 3 of 5 is a hint; 1 or fewer is no. OCR found 26% (about 1.3 of 5) with false matches: **no**. Fuzzy matching moved the result only from about 1 of 5 to about 1.3 of 5. Most misses are slides where OCR returns little or none of the event name (display type, text on images, 640 px images): for T1 OCR matched 0 slide-event pairs of 10; for A4 0 of 6.

## Part 3: cost and fit (laptop, unpinned, then AWS-shaped)

Laptop (6 cores, 12 logical, 2.59 GHz base), unpinned, one worker, 30 random images:

| | Mean | Median | p90 | Max | Peak RSS |
|---|---|---|---|---|---|
| Raw | 3.37 s | 1.69 s | 8.69 s | 32.2 s | 257 MB |
| Downscaled to 1,500 px long side | 2.12 s | 1.58 s | 4.68 s | 8.3 s | 292 MB |

Downscaling to 1,500 px cuts the tail (max 32 s to 8 s) but reads less text (13,353 characters against 9,433 on the same 30 images; I did not check how much of the difference is real text and how much is noise).

### Part 3 (AWS): process pinned to 1 or 2 logical cores

Setup: the OCR step run in a process pinned with the affinity mask; the same 30 random images (set A, the corpus mix) and 6 carousels with 6 slides each (set B, 36 images, "post of 6"). Times are wall seconds per image (service time) and per post, resize included for the 1,500 px rows. One run per configuration; the set A mean moves by up to 30% between runs of the same CPU budget because a few very large images dominate it (one image alone takes 36 to 49 s raw), so differences smaller than that are noise. The two logical cores are hyper-thread siblings (like Lambda's vCPUs), not two physical cores.

1. Cold start (process start to a ready worker, `eng+ind` from the local cache):

| Workers | Process start to ready | Worker init only |
|---|---|---|
| 1 | 0.54 to 0.78 s over 3 runs | 0.43 to 0.63 s |
| 2 (created in parallel) | 0.67 to 0.78 s | 0.56 to 0.66 s |

Language data on disk: `eng` 5.20 MB + `ind` 1.78 MB = 6.98 MB. The WASM core: 3.47 MB (SIMD build 3.47 MB, LSTM builds 2.87 MB each); the whole `tesseract.js-core` folder is 29.9 MB with four variants, so a bundle can carry fewer. The import time of `tesseract.js` is folded into "process start to ready" (the harness imports it at start).

2. Per image and per post of 6 (seconds):

| Config | Set A mean | A median | A p90 | A max | B per image mean | B p90 | B max | Post of 6 mean | Post of 6 max |
|---|---|---|---|---|---|---|---|---|---|
| 1 core, 1 worker, raw | 4.70 | 2.60 | 11.66 | 48.33 | 1.74 | 2.71 | 4.78 | 10.45 | 15.96 |
| 1 core, 1 worker, 1,500 px | 2.42 | 1.79 | 5.66 | 9.24 | 1.58 | 2.81 | 3.17 | 9.47 | 15.99 |
| 2 cores, 1 worker, raw | 3.70 | 1.83 | 9.08 | 36.09 | 1.29 | 2.53 | 3.09 | 7.72 | 14.96 |
| 2 cores, 2 workers, raw | 5.46 | 2.65 | 15.92 | 45.38 | 2.11 | 4.43 | 5.47 | 7.01 | 13.39 |
| 2 cores, 2 workers, 1,500 px | 3.71 | 2.98 | 8.67 | 13.61 | 2.37 | 4.68 | 5.12 | 8.02 | 13.42 |
| 1 core, 2 workers, raw | 6.03 | 2.99 | 17.74 | 49.42 | 2.34 | 4.86 | 6.23 | 7.66 | 14.79 |

(For the 2-worker rows the per-image time is the service time with both workers busy; the wall time per image on set A is 3.21 s (2 cores, raw), 2.00 s (2 cores, 1,500 px) and 3.50 s (1 core, raw).) A second worker or a second core buys about 25 to 30% off the post time, not 50%, which fits two hyper-threads of one physical core.

3. Peak RSS (whole process, includes about 46 MB of bare Node plus `sharp` and `tesseract.js` imports):

| Workers | Peak RSS | After init |
|---|---|---|
| 1 | 274 to 280 MB | 99 to 105 MB |
| 2 | 348 to 374 MB | 145 to 147 MB |

One worker adds about 230 MB at peak over the bare process, a second one about 95 MB more. The 4-worker run on the full corpus peaked at 1,227 MB (large images included), about 300 MB per worker.

4. Back-of-envelope Lambda cost, 1-core raw numbers, **assumption: 2,048 MB (2 GB) billed memory, public x86 duration price 0.0000166667 USD per GB-second, request price and any free tier ignored, the worker initialised on every invocation (a warm container would save the 0.5 to 0.6 s), my laptop thread taken as one Lambda vCPU (a 2,048 MB Lambda has about 1.16 vCPU, so real times may be about 14% lower if the silicon is equal; the silicon ratio was not measured)**:

| Case | Added billed seconds | GB-s at 2 GB | USD per post | USD per 1,000 posts | Share of 300 s |
|---|---|---|---|---|---|
| Average post (2.18 images), raw, init + 2.18 x 4.70 s | 10.7 | 21.4 | 0.000357 | 0.357 | 4% |
| Average post, 1,500 px, init + 2.18 x 2.42 s | 5.9 | 11.8 | 0.000197 | 0.197 | 2% |
| Post of 6, raw, init + measured 10.45 s | 10.9 | 21.8 | 0.000364 | 0.364 | 4% |
| Post of 6, 1,500 px, init + measured 9.47 s | 10.1 | 20.2 | 0.000337 | 0.337 | 3% |
| 10 slides, raw, set B image mean (1.74 s) | 17.9 | 35.7 | 0.000596 | 0.596 | 6% |
| 10 slides, raw, set A image mean (4.70 s) | 47.5 | 94.9 | 0.001582 | 1.582 | 16% |
| 10 slides, raw, every slide at the set A p90 (11.66 s) | 117.1 | 234.1 | 0.003902 | 3.902 | 39% |
| 10 slides, raw, every slide at the set A max (48.33 s) | 483.8 | 967.5 | 0.016126 | 16.126 | 161% |
| 10 slides, 1,500 px, set A mean (2.42 s) | 24.8 | 49.7 | 0.000828 | 0.828 | 8% |
| 10 slides, 1,500 px, every slide at the p90 (5.66 s) | 57.2 | 114.5 | 0.001908 | 1.908 | 19% |
| 10 slides, 1,500 px, every slide at the max (9.24 s) | 93.0 | 186.1 | 0.003101 | 3.101 | 31% |

A 10-slide post fits in the 300 s timeout in every case except the artificial one where each of its 10 slides is as slow as the single slowest image seen (raw, 484 s). The share is the OCR step alone: the existing steps of the same invocation (not measured here) come on top, and the SQS visibility timeout is also 300 s. Downscaling to 1,500 px removes that tail (worst observed single image 48 s raw, 9 s downscaled) but I measured the text lost only in characters, not in numbers found.

5. Fit, from these numbers only: OCR is CPU-bound for about 5 to 11 s per average post (17 to 47 s for 10 slides) and about 230 MB per worker, while the existing stages are not measured here; so a separate step (its own queue message, memory and timeout) would keep that CPU time out of the 300 s window of the AI-processor Lambda, whereas inside the same Lambda the extra 230 MB on a process that already peaks about 1.2 GB (the figure relayed to me with the Lambda facts, not measured by me) is about +19%, which would not meet the QR-decoder style gate (at most 10% above the replay without it) unless its memory is freed first.

## Not measured

- Other fonts and layouts than the cached slides; video covers; slides beyond the tenth; languages other than `eng+ind` (slides in another script are not read by these language files; I did not count how many there are).
- Larger production images: whether the production request fetches larger images than the cached thumbnails. Half of the cached images are 640 px or smaller and that is the main cause of the low recall.
- Precision of a phone detection with the cue gate dropped (the 65% recall figure above).
- A Lambda run: the silicon ratio between the laptop thread and a Lambda vCPU, the real 2,048 MB CPU share, `tesseract.js` inside a Lambda bundle (zip size, `/tmp` use, worker threads on Lambda), and the real memory of OCR next to the face-blur stage in one process (only added in my head).
- More than one run per timing configuration; the second-order variance of the set A mean (up to about 30%).
- Image pre-processing other than grayscale, normalise, upscale, sharpen; other OCR engines.
- The share of events in production that are multi-event carousels (Part 2 says nothing about single-event posts, where there is no index to find).

## Files (all new; nothing existing edited)

`ocr-phone-poc.mjs` (OCR runner and cost modes), `ocr-phone-analyze.mjs` (Part 1), `ocr-index-fuzzy.mjs` (Part 2), `ocr-aws-measure.mjs` and `ocr-aws-run.ps1` (Part 3 AWS), this draft. Raw output in `private/` (`ocr-text.jsonl`, `ocr-text-pre.jsonl`, `ocr-eye-*`, `ocr-index-fuzzy-detail.json`, `aws-*.json`). The per-image `ms` in `ocr-text.jsonl` includes queue wait in the pool and should not be used; timings come from the cost and AWS runs.

## Part 4 (full-res): does a bigger image fix recall?

Owner's choice (2026-12-13, relayed): redo the recall check with full-resolution slides. The supervising session fetched the full-res images (one scrape, 26 posts requested); this session did not call any scraper. New scripts: `ocr-fullres-align.mjs`, `ocr-fullres-poc.mjs`, `ocr-fullres-run.ps1`, `ocr-fullres-analyze.mjs`. Raw output in `private/` (`fullres-*.json*`).

### Data

- Keys: the 26 images where the by-eye check (Part 1) saw a printed number (13 from the AI-flagged group, 13 from the caption-detected group). The by-eye answers were not redone.
- Full-res images exist for 21 of the 26 posts (3 posts not found by the scraper, 2 download errors). The 5 others are dropped; denominators below are 21 for every row (11 flagged-group keys, 10 caption-detected keys).
- Alignment (cached slide vs full-res slide of the same index): aspect ratio within 3% and a 32x32 grey-image correlation above 0.8. 21 of 21 aligned (lowest correlation 0.986, median 0.998), so no key needed a by-eye alignment decision.
- Long side, median (min to max): cached 640 px (640 to 1,800), full-res 1,800 px (1,248 to 2,880).

### Arms (fixed before the run, same detector as Part 1)

A = raw image. B = grayscale, normalise, resize to 2,000 px long side (up or down), sharpen. C = B plus a binarised pass (threshold 128 on the B image) and an inverted pass (negate of the B image); a key counts as found when any of the three passes yields a number. One worker, one pinned core. Each arm was run on the cached image and on the full-res image of the same slide.

### Recall (found / printed, same 21 keys on both sets)

| Arm | Cached (640 px median) | Full-res (1,800 px median) |
|---|---|---|
| A raw | 8 of 21 (38%) | 9 of 21 (43%) |
| B pre-processed | 9 of 21 (43%) | 9 of 21 (43%) |
| C B + binarised + inverted | 10 of 21 (48%) | **13 of 21 (62%)** |

By group (found / keys): AI-flagged group cached A 1, B 2, C 2 of 11, full-res A 2, B 3, C 5 of 11; caption-detected group cached A 7, B 7, C 8 of 10, full-res A 7, B 6, C 8 of 10.

Pre-registered line: the best arm reaches at least 70% pooled recall = pass. Best arm is C on full-res at 62% (13 of 21): **fail**. On the earlier runs the same 21 keys scored 10 of 21 (48%, raw or upscale arm).

Secondary (not the pre-registered measure): with the registration-cue gate dropped, cached A 9, B 12, C 13 of 21 (62%); full-res A 12, B 11, C 15 of 21 (71%). A cue-less detection also fires on donation, sponsor and shop numbers; its precision was not measured here.

Reading: resolution alone (A, cached to full-res) adds 1 key of 21; pre-processing alone adds 1 key on cached and 0 on full-res; the gain comes from the extra binarised and inverted passes (+4 on full-res over B). Most of the gain from full-res is in the AI-flagged group (2 to 5 of 11 on C), where the contact number is usually a small line on a coloured footer.

### New hits and number quality

3 keys were found in this run and not by the earlier raw or upscale runs (all on full-res: 1 found on every arm, 2 only by arm C). Opened by eye: 3 of 3 print a registration/contact number and the detector found it. In 1 of the 3 the detector also returned a second variant of the same number with one wrong digit.
Digits were not verified beyond those 3: on the full-res set, 7 of the 13 keys with a detection returned more than one distinct number across the arms (cached: 6 of 10). That can be a second real number on the poster or a misread digit; I did not tell the two apart. A story that stores a number from OCR would need that checked first.

### Time per image (pinned to 1 core, 21 images, seconds; the sample is posters that carry a number, not the corpus mix)

| Set | Arm | Mean | Median | p90 | Max |
|---|---|---|---|---|---|
| Full-res | A | 3.99 | 4.19 | 5.72 | 9.34 |
| Full-res | B | 5.11 | 5.21 | 7.20 | 10.00 |
| Full-res | C (3 passes) | 14.18 | 14.44 | 20.38 | 27.32 |
| Cached | A | 2.92 | 2.84 | 5.22 | 6.13 |
| Cached | B | 4.74 | 5.30 | 6.50 | 7.18 |
| Cached | C (3 passes) | 13.38 | 13.99 | 19.86 | 20.89 |

Peak RSS of the 1-worker process: 306 MB. Because B and C resize to 2,000 px, the cost barely depends on the source size (full-res B 5.1 s against cached B 4.7 s); C costs about 2.8 times B.

Lambda read-across (2,048 MB, 300 s timeout, 0.0000166667 USD per GB-s, init 0.5 s per invocation, laptop thread taken as one vCPU, same assumptions as Part 3):

| Case | Seconds | USD per 1,000 posts | Share of 300 s |
|---|---|---|---|
| Arm B, average post (2.18 images) | 11.6 | 0.39 | 4% |
| Arm B, 10 slides, mean image time | 51.6 | 1.72 | 17% |
| Arm B, 10 slides, every slide at p90 | 72.5 | 2.42 | 24% |
| Arm B, 10 slides, every slide at the max | 100.5 | 3.35 | 33% |
| Arm C, average post | 31.4 | 1.05 | 10% |
| Arm C, 10 slides, mean image time | 142.3 | 4.74 | 47% |
| Arm C, 10 slides, every slide at p90 | 204.3 | 6.81 | 68% |
| Arm C, 10 slides, every slide at the max | 273.7 | 9.12 | 91% |

Arm C on a 10-slide post leaves little margin in the 300 s window of a Lambda that also runs the other stages (not measured here), so it would need its own step or a cap on the number of slides.

### Not measured in Part 4

Whether production would fetch full-res (these 21 slides come from one separate scrape, and the original cached images were not scraped the same way, so the only difference I controlled for is the image itself, not the fetch path); digit-level correctness of every detection; arms with a better binarisation (adaptive threshold, other thresholds); other OCR engines; a precision measurement of cue-less detection; more than 21 keys (a difference of one key moves a share by about 5 points).
