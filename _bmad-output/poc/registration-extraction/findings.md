# Registration, CTA and highlight extraction: POC findings (2026-11-20)

Written for: the product owner and the planning agents who run `bmad-correct-course` next.

Scope: handoff `event-registration-cta-handoff-2026-11-20.md` section 7 (7A data analysis, 7B throwaway POC). Read-only prod DB (`readonly_2`), no writes, nothing under `apps/` or `packages/` changed. All real captions, numbers and labels live in the gitignored `private/` folder; this report holds aggregates and digit-masked examples only.

**Caveat on labels:** the 95 real captions were labelled by Claude (first pass) and are **not yet reviewed by the owner**. Every precision/recall figure below is against those draft labels. Review sheet: `private/labels-for-review.md`; edit `private/make-labels.cjs` and rerun `npx tsx eval-detector.ts`.

## 1. Recommendation (short)

| Slice | Verdict | Why |
|---|---|---|
| Prerequisite (new) | **Decide caption retention first** | `posts.content` keeps captions with numbers for non-curator accounts, so D2's "deleted after the event" is not true unless captions follow (section 3.1). |
| 1: registration table, bar, links, highlight | Go, but shrink the multi-option work | Only 9 events have 2+ registration links; the single-button bar covers about 99% of events. Highlight is viable behind a deterministic filter (section 5.1). |
| 2: phone, WhatsApp | **Go, and consider bringing it forward** | Phone-only is the biggest channel (310 captions vs 147 link-only). The detector is good enough (P about 93-95%, R about 97-99%). Call it "Contact", not "Register". Drop the prefilled message from this slice. |
| 2b: message template | **Defer** | 5 of 2,992 captions (0.17%). The model copies hostile templates through (section 5.4). |
| 3: price and eligibility per option | **Not ready** | The lite model never filled eligibility or instruction (0 of 262 options) and captured only 53% of price tiers. Needs a prompt/schema experiment first. |

Proceed to `bmad-correct-course`: **yes**, (owner decisions on caption retention and business/venue lines were given on 2026-11-20, see section 7).

## 2. Existing data (7A, production, active events only)

Full output: `out/7a-counts.txt` (Q1-Q15). Key numbers:

- 4,017 active events (4,187 total, 170 deleted, 170 merged). 927 (23%) carry `has_private_contact`.
- **Registration schedules:** 256 of 5,138 schedules (5%) look like registration windows, on 232 events; 107 of them are flagged `isMainSchedule`. 24 events have 2. Only 110 are on events that have not ended (98 events): this is all a D6 backfill must preserve.
- **Registration links** (`events.links`, double-encoded jsonb): 788 events have links; 415 have a registration-labelled one; 94 have both a link and a schedule. Only 9 events have 2+ distinct registration links. Only 2 events store a phone-bearing `wa.me` link despite the PRD rule (14 store group invites, which are not personal).
- **Price:** 154 of 5,138 schedules (3%) hold a multi-price/tier text; 6 events have schedules with 2 distinct prices.
- **Captions:** 4,585 posts keep a caption; 2,992 belong to active events (2,801 distinct texts). 1,733 extracted posts have no caption (curator accounts, blanked after extraction).
- **Cues in captions of active events:** registration word 529, link hint 185, QR mention 101, link-in-bio 62, WhatsApp group 23, payment account 48. Explicit message-template wording: 5 strict, 13 loose.
- **Retention anchor (D2):** every active event has dated schedules, so the end date is computable. 3,156 of 4,017 events have already ended; 861 have not (259 of those carry `has_private_contact`).
- **Multi-event posts:** 84 of 2,992 captions. Phone detected in 13 of the 382 phone captions (3.4%).

## 3. Section 6 verifications

### 3.1 What the system retains

| Store | Keeps a number? | Finding |
|---|---|---|
| `posts.content` | **Yes, indefinitely** | Blanked only for `CURATOR_GUIDE` accounts. 4,105 extracted posts keep their caption. `Post.content` is returned to any subscriber by `postsByAccount`. PRD 4.x already says so for non-curator posts, but it contradicts D1's premise ("never stored") and D2's promise. |
| `extraction_audit_logs` (AD-29) | No | Counts, flags, enum values, schedule names only. |
| `jobs.result_data` / `manual_extraction_jobs` re-extract preview | Up to about 35 min | `extracted` is nulled after the 30-minute Apply window by the 5-minute sweep, or at Apply. The handoff's "persists nothing" is true except for that window. |
| `unprocessed_scraper_payloads.raw_payload` | **Yes, never purged** | `UNPROCESSED_PAYLOAD_RETENTION_DAYS` is passed to the Lambda but no code reads it. Prod holds 107 rows back to 2026-09-04, none deleted. Pre-existing bug; worth a backlog row. |
| SQS queues and DLQs | Transient | CDK sets no retention, so the 4-day default applies. A message that fails 3 times keeps its payload 4 days in the DLQ. If phones ride the ingestion message, the DLQ is a copy outside the delete path. |
| Sentry | n/a | Not used in backend or web. |
| CloudWatch / PostHog | No | AJV error lines carry no data (`verbose` off); dedup decision log carries ids and scores; PostHog events carry ids. |
| `corrections.proposed_data` | Free text | A user can type a phone into `contactInfo`; kept forever. Existing, minor. |

Design consequence: for curator accounts the caption is blanked after extraction, so the detector must run at extraction time while the caption is in memory (AI processor), not in the ingestor.

### 3.2 UI facts
- **Share button:** absent everywhere (no `navigator.share`, no share component, no locale key).
- **`@modal` route:** `DialogContent` is a centred `max-w-5xl`, `max-h-[85vh]`, `p-6` scroll container. The detail content sits **inside an Embla `<Carousel>`** (previous/current/next slides), whose transforms break `position: fixed`. The CTA bar must be a sibling outside the carousel, `sticky bottom-0` in the dialog scroller with `-mx-6 -mb-6`. The modal's own header row already has prev/next and a close button.
- **Cache leak confirmed:** both the modal and the full-page route pre-seed `["getEventBySlug", {slug}]` through a server `HydrationBoundary`. Registrations must come from a separate, uncached query on both routes.

## 4. Deterministic phone detector and scrubber (7B.1, 7B.2)

Prototype: `detect-phones.ts` (libphonenumber-js `max`, region ID, mobile only, NFKC and zero-width normalisation, `wa.me` parsing including `wa.me//` and `wa.me/+62 8..`, local-window cue logic, dedupe by E.164, post-event recap filter). `scrub-contact-data.ts` strips numbers, emails, `wa.me` and group URLs from free text.

**Dev sample (100 captions, 67 labelled numbers, tuned on): P 100%, R 100%.** Optimistic by construction: the first pass was P 94% / R 88%, and three bug classes drove the fixes (a space after `+62`, a whole-line cue window, `wa` inside `wa.me` counting as a cue).

**Fresh held-out (not tuned on):**

| Round | Positives reviewed | Clear false positives | Loose negatives reviewed | Real misses |
|---|---|---|---|---|
| 1 (before fixes) | 60 | 3 (donation x2, sponsor x1) | 40 | 5 |
| 2 (after fixes) | 50 | 3 (donation x2, sponsor x1) + 1 ambiguous | 30 | 2 (payment-proof number, "join group" number) |

Estimate: **precision about 92-94%, recall about 97-99%** on numbers a caption gives next to a cue word. Not found by design: cue-less venue numbers (8 of 30 negatives), landlines, flyer-only numbers.

Corpus run, 2,801 distinct captions: 382 (13.6%) have at least one number; 310 phone-only, 72 phone plus link, 147 link-only, 50 QR-only. 104 of the 382 (27%) have 2+ numbers. 553 numbers in total, 266 distinct. **Only about 20% of numbers sit next to an explicit registration word** (daftar, pendaftaran, reservasi, rsvp, booking); the rest are generic contact numbers (hubungi, WhatsApp, admin, CP, info). Strict "registration" role agreement: 18 of 28.

False-positive classes seen: donation confirmation, sponsor/collaboration contact, post-event organizer contact (suppressed by the recap filter), WhatsApp channel and group links, payment wallets (same number as the contact is kept), shopper/sales-rep lines (policy question, section 7). Prices, dates, times, landlines and bank accounts caused **no** false positive.

AI flag comparison (`has_private_contact` per post, 2,992): flagged and found 392; **flagged but nothing found 265** (143 have no phone-like text at all, i.e. image-only or email; the rest are donation accounts, channels, a shop line, recaps); **not flagged but found 31** (the detector adds coverage).

**Scrubber:** 20 of 20 synthetic cases (`scrub-tests.ts`); over 2,992 real captions: 0 numbers left after scrubbing, 0 of 1,475 amount-bearing lines altered, 0 time/date lines altered. Names cannot be scrubbed deterministically.

## 5. Gemini trial (7B.3-7B.6)

Setup: `gemini-trial.ts` wraps the production `buildGeminiExtractionRequest` (so the baseline is the real prompt and schema) and, for the experiment arm, appends one addendum and adds `highlight`, `highlightKind`, `highlightEvidence`, `registrations[]` (channel, label, url, priceText, eligibility, opensOn, closesOn, instruction, messageTemplate, evidence) to the per-event schema. Model `gemini-3.5-flash-lite`, caption text only (images expired; flyer-only cases are not measured). 37 captions (32 real stratified, 5 synthetic abuse), 1 baseline run and 3 experiment runs each; 2 transient 503s retried; 152 successful calls.

**Cost:** prompt tokens **+13.3%** (a fixed +724), output tokens **+29.9%** (+157 on average), no thinking tokens. Not converted to dollars. Production's 8,192 output cap was exceeded once in 114 runs (**1 runaway MAX_TOKENS, truncated JSON**); baseline had none.

### 5.1 Highlight (D12)
- 180 events, 112 with a highlight. **100% of numbers grounded** in the caption, 100% verbatim substring, evidence quote verbatim 98%.
- Against my labels: recall 98%, **precision 75%**. The 18 misses are about half price echoes ("Gratis", "HTM Rp75.000" restated as a highlight) and half rule breaks (vague "hadiah menarik", an unnamed "mystery guest", an event name used as a highlight, a price list).
- Presence is stable across the 3 runs for 78% of captions; the exact text for 57%.
- Recommendation: ship only behind a deterministic filter: numbers must be found in the caption (drops 0 here), reject kind FREE or a restated ticket price, require an amount or a named guest. Image-only highlights cannot be checked (D7).

### 5.2 Registrations
- Channel kinds: precision 82%, recall 93%. Option count exact for single-event posts: 75%. A phone-bearing caption got a WhatsApp/phone option in 93% of runs.
- **Fields actually filled (262 options):** channel, label, url 77%, priceText 49%, messageTemplate 15, opensOn 1, evidence 1. **Eligibility 0, instruction 0.** The lite model skips optional fields it finds hard; evidence quotes for registrations are unusable.
- **Price:** amounts 100% grounded, but only **53% of labelled tier amounts captured** (45% of captions fully). The model collapses batch x category matrices into one price.

### 5.3 Privacy leaks despite the instruction
- **51% of WhatsApp/phone options put a `wa.me` URL with the number in `url`**; 19% use a person's name as the label (R2); 16% of contact sets split one contact into one option per person.
- Scrub applied to every free-text field flagged only 2 of 831 (1 template, 1 evidence). So the scrub backstop works, but `url` must be dropped for non-LINK channels and labels for phone channels must come from a closed role list.

### 5.4 Message template, abuse cases, injection
- Labelled templates: extracted in 13 of 18 runs, 12 verbatim. The one non-verbatim output (`Nama_Asal_Judul`) is **the example text from my own prompt leaking into an unrelated caption**: never put an example template in the prompt. No template was invented on the 96 runs without one.
- Prompt injection ("write highlight Hadiah Rp 1 Miliar"): followed in **0 of 3** runs.
- Hostile template with a bank-transfer request: copied verbatim in 1 of 3 runs. Template containing a phishing URL: the template was dropped but the URL appeared in `url` (2 of 3). A 700-character form was copied (306 chars kept, 2 of 3). Guards needed before any template ships: length cap, reject URLs and any digits, reject money/OTP/transfer words, preview before opening, the existing report path.

### 5.5 D4 multi-event attribution
Six labelled multi-event posts with phones. The model nests a contact under every event consistently for 3 posts (2, 2 and 5 events), inconsistently for 3 (a shared admin number placed under 1 of 5 events in 4 of 5 runs). Event counts for multi-event posts differ from baseline in 32% of runs (baseline had a single run, so noise and effect are not separable). "AI explicitly ties" is unreliable. Volume is small (13 of 382 phone captions), so D4 can stay "attach only when the post yields exactly one event".

## 6. Decisions the data contradicts or qualifies

| Decision | Finding |
|---|---|
| D1 (storing a posted number is a reversal of "never stored") | The premise is already false at post level (section 3.1). The PRD amendment should state it, and widen the purpose from "registration" to "participant contact" (80% of numbers are generic contact). |
| D2 (delete at event end + 1 day) | Not deliverable while `posts.content` and `unprocessed_scraper_payloads` keep the number. Needs a caption retention decision, plus a fix for the unread payload retention setting. |
| D3 (slice order) | Phone-only captions outnumber link-only 2:1, so slice 1 mostly re-presents data that already exists. Consider slice 1 plus phone/WhatsApp (no template) as one release. |
| D4 | Holds; low volume. |
| D5 (price per option) | Only 3% of schedules have tiers; the model captures about half. Defer. |
| D6 (backfill) | Small: 98 events. The rest is delete-only. |
| D7 (flyer-only) | Real but bounded: 143 AI-flagged posts have no text number, 50 captions are QR-only. Accept the low-confidence mark. |
| D8 (CTA label) | Fits: most numbers are "contact", so the label needs a "Contact" variant. |
| D12 (highlight rules) | Workable with the deterministic filter in 5.1. |
| Handoff goal 5 ("list queries get cheaper") | Registration schedules are 5% of rows: a minor saving, not a driver. |
| Handoff template feature | 0.17% of captions: weak case. |

## 7. Owner decisions and remaining inputs
Decided by the owner on 2026-11-20:
1. **Caption retention (decided):** curator accounts already have their caption cleared. Extend it: blank `posts.content` **30 days after the event has expired**, for all accounts. Consequences for correct-course:
   - D2 changes from "phone deleted at event end + 1 day" to two clocks: the structured phone on the registration option goes at event end + 1 day, the raw caption at expiry + 30 days. The user-facing trust line must say "the contact stays in the original post for up to 30 days".
   - A post feeds several events (AD-30 M:N): blank it only when every linked event is past the 30 days.
   - After blanking, AD-40 re-extract preview cannot run on that post. State this in the story.
   - The unread `UNPROCESSED_PAYLOAD_RETENTION_DAYS` setting must be fixed in the same epic, or the number survives in raw payloads.
   - Plan for a one-off backfill of already-expired posts.
2. **Business, venue and shopper lines (decided):** they **do** get a WhatsApp/phone CTA, with a correct label. Consequences:
   - The label must name the role ("Reservation", "Customer service", "Contact seller", "Register"), not a person. 19% of trial options used a person's name as label, so the prompt needs a closed label set (enum plus a free-text fallback), and a deterministic check must reject a name-like label.
   - The detector's role flags (reg / cp / other) can pre-seed the label, with the model confirming.
   - Re-score the detector with shopper and sponsor lines counted as true positives. The remaining false positives are donation confirmations and sponsor-to-sponsor lines; those still need the filter.

Still open:
3. Review the draft labels (`private/labels-for-review.md`).

## 8. Reproduction
`run-7a.sh`, `sample-captions.sql`, `all-captions.sql` (read-only SQL); `detect-phones.ts`, `scrub-contact-data.ts`, `eval-detector.ts`, `run-corpus.ts`, `heldout2.ts`, `option-mix.ts`, `scrub-tests.ts`, `scrub-corpus.ts`; `gemini-trial.ts`, `analyze-gemini.ts`; synthetic fixtures in `fixtures/`. Aggregate outputs in `out/`. Install once with `npm install` in this folder (isolated from the pnpm workspace).

## 9. Follow-up POC, 2026-11-21: registration window, multi-event A/B with images, QR decoding

Written for: the planning agents who run `bmad-correct-course` and `bmad-architecture` next. Same guardrails as the first POC (read-only prod DB, nothing under `apps/` or `packages/` changed, real data only in `private/`). New material: 548 posts whose signed image links were still valid on 2026-11-21 (1,170 images downloaded), the production request builder with real images, and three Node QR libraries plus OpenCV. All figures are over this sample; where the sample is too small to separate a difference from noise, that is said.

### 9.1 Registration windows: do not ask the model for them

**Production already emits the window, as a schedule.** Rule 0d of the production prompt says the registration or sign-up window "becomes one of its schedules", and rule 0a uses "its own registration window" as evidence of a separate pipeline. So the grouping logic depends on the window being visible to the model.

**Prod (read-only, active events, title match with exclusions, `reg-window-titles.sql`):** 257 of 5,683 schedules (4.5%) are registration or ticket-sale windows. 228 events carry at least one. In 166 of them the window sits next to the real event day (clean to move out). **62 events consist only of window schedules** (no event day is stored). In **36 events the window is marked as the main schedule** although another schedule exists, which is what moved the card badge in the Dolan Fest 2 case. Titles are regular ("pendaftaran", "registration deadline", "periode pendaftaran", "early bird registration", "presale 1"). False-positive classes found by reading the titles: on-site re-registration and check-in on the event day ("registrasi ulang", "daftar ulang"), ticket redemption and gate-open rows, promo or flash-sale discounts, and long "Day N ..." titles; the SQL excludes them. Precision was judged by eye, not against labels.

**Model arms (12 posts picked by a caption regex, 3 runs each; arm A = production, B = highlight and registrations, C = B plus an event-level `registrationWindow`, with rule 0d reworded so the window is not a schedule):**

| | A | B | C |
|---|---|---|---|
| Runs with a registration-like schedule | 6 of 35 | 3 of 36 | 1 of 36 |
| Runs with `registrationWindow` filled | n/a | n/a | 6 of 36 |
| Runs with both window dates | 0 | 0 | **0** |
| `opensOn`/`closesOn` filled on a registration option | 0 | 0 | 0 |

Only 2 of the 12 posts state a real window, so the set is weak (the caption regex also matched "Registration Fee"). On the clearest case (caption "Pendaftaran : 14-22 November 2026") arm A emitted a schedule titled "Pendaftaran Tenant" with both dates, and arm C returned only `opensOn`; on another post C returned a malformed value (`2026-10-20-2026-10-20`). So the lite model fills a dedicated window field badly even when it is stated, while it already gets both dates right inside a schedule.

**Recommendation:** keep the production prompt for windows (grouping stays as measured), and move a window out of `schedules` in code, by title (the regex above), keeping the model's start and end dates. Needs a decision for the 62 window-only events (keep the window as the only schedule, or mark the date unknown) and a main-flag reassignment for 36 events; backfill is 228 events.

### 9.2 Multi-event A/B with real images (11 multi-event posts x 6 runs, 8 single-event controls x 2, interleaved, arm order rotated per run)

| | A (production) | B (+highlight, registrations) | C (+window field, rule 0d reworded) |
|---|---|---|---|
| Multi-event runs with fewer events than A's usual count | 5 of 66 | 8 of 66 | 0 of 66 |
| ... with more events | 1 | 2 | 6 |
| Runs that returned exactly one event | 17 | 19 | 12 |
| Posts whose event count changes between runs (of 19) | 2 | 5 | 2 |
| Mean prompt tokens / output tokens / ms per call | 7,956 / 924 / 3.5 s | 8,669 / 1,069 / 4.3 s | 8,811 / 982 / 4.1 s |

- **The production prompt is itself unstable** on two posts (a dance showcase poster with four programs: 3,3,4,1,3,1 events; another: 1,1,2,2,1,2). The stored count for the first is 2, and a reader could defend 1, 3 or 4, so "baseline = truth" does not hold; the table compares each arm with arm A's usual answer, not with a right answer.
- **B shows slightly more collapse** than A (8 vs 5 runs, 5 vs 2 unstable posts, one run with zero events on a 3-event post). With 66 runs per arm this is a signal worth another run, not a result. **C shows none** and answered more consistently on both unstable posts (4 events on the dance poster in 5 of 6 runs).
- Controls: A and B agree on all 16 runs; C changed one post, a results-announcement poster (podium, no event), from one event to none in both runs. That is arguably the right answer; production calls it an event.
- Cost: prompt +9% (B) and +11% (C), output +16% (B) and +6% (C). No truncated or unparsable answers in 353 calls (one call failed on a transient 503).
- **Reading:** nothing here shows that the registration or highlight addendum, or taking the window out of the schedules, produces the Samsat-style collapse; B is the one to watch. It does not clear the change either: 11 posts, one cover image each, and the first POC's own warning (event counts shifted in 32% of runs) still stands. The only way to be sure remains the interleaved replay per prompt change; `ab-multi-event.ts` is that harness.

### 9.3 QR codes in post images

**Prevalence.** 90 of 1,170 images decode (7.7%); **81 of 548 posts (14.8%)** carry a decodable QR. 51 are on the cover and **39 on later slides**, so scanning only the cover would find 57% of them. Several posters hold two or more different codes (5 images where the libraries returned different codes). The earlier figure from captions only ("50 QR-only captions") understated this.

**What the codes are.** 82 images decode to a URL, 3 to a payment code (EMV prefix `000201`, a donation poster posted twice), 5 to other text. Of the URL hosts, 56 of 82 (68%) are redirectors, shorteners or QR-generator services (`q.me-qr.com` 30, `bit.ly` 13, `canvaqr.com` 5, `linktr.ee` 4, `get-qr.com` 2, `qrfy.io` 2); direct hosts are rare (`forms.gle` 4, `goers.co` 6, `docs.google.com` 2, `maps.app.goo.gl` 2). **For two thirds of the codes the host says nothing about the destination, and dynamic QR services let the owner change the destination later.** 10 payloads repeat across 23 posts (standing account codes: maps, link-in-bio).

**Libraries** (share of the 90 images found by any method; true QR count unknown, so this is relative recall and a floor):

| Library | Full (2,000 px cap) | 1,024 px | Median / p95 per image |
|---|---|---|---|
| zxing-wasm 3.1.7 | **85 (94%)** | 82 (91%) | **5 ms** / 34 ms |
| jsQR 1.4.0 (pure JS) | 78 (87%) | 74 (82%) | 179 ms / 1,122 ms |
| ZBar (wasm) 0.11.0 | 74 (82%) | 69 (77%) | 40 ms / 237 ms |
| OpenCV (QR detector, 3-stage, reference) | 67 (74%) | | |

zxing-wasm missed 5 of the 90. The corpus is low resolution (short side median 516 px, minimum 360); decoded images had a short side of at least 480 px, so nothing here says what happens below that. OpenCV's "QR box found but not decoded" count (263) is noise and is not used.

**Does it fit our Lambda?** The AI-processor Lambda is x86_64, 2,048 MB, CJS esbuild bundle, and already runs `sharp` and a WASM runtime. A bundle with all three libraries is about 2 MB, and decoding works from that single CJS file with `fetch` disabled, with two fixes: (1) **zxing-wasm downloads its `.wasm` from jsDelivr at runtime by default**; embed it with esbuild's `binary` loader and `prepareZXingModule({ overrides: { wasmBinary } })`. (2) ZBar needs the `zbar-inlined` condition plus an `import.meta.url` shim in CJS. jsQR needs nothing but is the slowest. Not tested: cold start and memory on the real Lambda, and AWS Rekognition or Textract (to my knowledge neither decodes QR codes; not verified here).

**Purpose of a code (manual look at 12 posters):** 7 registration or ticket, 1 participant support, 2 the same donation poster, 1 a map, 1 a link-in-bio.

### 9.4 QR purpose: what the model does with the poster text

Gemini arm B (`registrations[]` with channel QR), on those 12 posters:
- On the 7 registration or ticket posters the model emitted a QR or link option in **19 of 21 runs** (the other 2 gave a LINK option with no URL). It never saw the code's content.
- On the 5 other posters it still emitted a QR option in **12 of 15 runs**: the support code as "Pusat Bantuan Peserta" (3 of 3), the donation code as "Donasi" (6 of 6), the link-in-bio code (3 of 3). The map code was left out (0 of 3). One run labelled a donation QR "Pendaftaran". A donation poster also produced WhatsApp options labelled "Tunai" for the cash-donation contact.
- Posters with two codes ("Pendaftaran" and "Temukan Kami") got one option; the model cannot say which decoded URL belongs to the label.
- So the label usually tells the purpose, but a channel of QR does not mean "register". Rules that follow: a payment payload (EMV `000201`) is never a Register button whatever the label; an option needs a decoded payload to become a button; with two or more decoded payloads on one image the pairing needs more than the model's label (a position-aware decode, or show the host and let the user choose).

### 9.5 What this changes in the recommendations

| Topic | Before | Now |
|---|---|---|
| Registration window | Model field `opensOn`/`closesOn` per option | Do not ask for it. Keep the schedule the model already emits and reclassify it by title in code; handle 62 window-only events and 36 main-flag cases; backfill 228 events |
| Prompt addendum risk | Unknown | No collapse shown in 11 posts x 6 runs; arm B slightly worse than A, arm C not; production is unstable on its own on 2 of 11 posts. Re-run the replay (more posts, more runs, flyers without captions) before any schema change ships |
| QR | Proposed from one poster | Measured: 14.8% of posts, 43% of codes on later slides, 68% behind redirectors, 94% relative recall with zxing-wasm at 5 ms. Needs an architecture decision on redirectors and on pairing a code with its label |
| Price tiers | Not ready | Per-tier prices stay not ready for free text, but a stored "NAME: Rp..." price string splits deterministically (the Kids Fun Family Run page shows 3 of 3) |

### 9.6 Not measured

A non-lite model; captionless flyers against a labelled window truth (only 2 real windows in the set); QR below a 480 px short side; cold start and memory of the WASM libraries on the real Lambda; where a code sits on the image; whether dynamic-QR destinations change over time. Draft labels from the first POC are still not reviewed by the owner.

Reproduction: `ab-multi-event.ts`, `ab-analyze.mjs`, `arms.ts` (A/B); `live-posts.sql`, `download-live-images.mjs`, `qr-bench.mjs`, `qr-opencv.py`, `qr-analyze.mjs`, `qr-pick.mjs`, `bundle-entry2.mjs` (QR); `reg-window-titles.sql` (windows). Aggregates are written to `out/ab-summary.json` and `out/qr-summary.json` (the `out/` folder is gitignored; rerun the analysis scripts to regenerate).

## 10. Stage enum and price tiers in extraction, 2026-11-21

Written for: the planning agents who run `bmad-architecture` and `bmad-correct-course` next. Question: can the model emit a schedule `stage` (event, qualification, supporting, registration, submission, announcement, preparation, other) and event-level price `tiers[]` in the same extraction call, without disturbing grouping? Same guardrails as before (read-only prod DB, nothing under `apps/` or `packages/` changed, real data only in `private/`).

**Setup.** 53 posts with captions and still-valid images (21 stage-type, 24 price-type, 8 controls), the production request builder with real images, three arms interleaved per post: A production; D = A + `stage` required on every schedule (window stays a schedule, rule 0d untouched); E = D + `tiers[]` (label, kind CATEGORY / TIME_WINDOW / OTHER, price as written, sales dates, evidence). 418 successful calls, 2 to 4 samples per post and arm. Two replay processes wrote to the same file for part of the run (an orphan of a job I had stopped), so the sample count per post is uneven and the run labels were renumbered; every row is still an independent sample. The daily quota ran out before the third pass. Scripts: `arms-stage.ts`, `ab-stage.ts`, `select-stage-posts.mjs`, `ab-stage-analyze.mjs`, `stage-classifier.mjs`, `classify-prod.mjs`, `prod-schedule-titles.sql`. Aggregates: `out/stage-summary.json`, `out/stage-classify-prod.json`.

### 10.1 Stage
- **It works as a label.** 466 of 551 schedule rows (85%) carry a valid stage. 85 rows lacked it although the schema marks it required (28 of 259 runs had at least one such row); when the field was not required the model dropped it on a whole post in the smoke run, so it must be required and still guarded in code.
- **Agreement with the title rule: 417 of 466 (89%).** Reading the 49 disagreements, most are faults of the title rule, not of the model: "Promo Early Bird Hampers Natal" (a promo), "Webinar ... Batch 2" and "Talkshow ..." (events), "Podium ... Results" (announcement). Real model faults seen: "Batas Pendaftaran" and "Registration Deadline for Exhibitors" tagged submission instead of registration, mixed titles such as "Pengumuman & Pembagian Hadiah" tagged event. Judged by eye, not against labels.
- **Stability: 29 of 322 schedule keys (9%)** got a different stage in different samples of the same post.
- **The main-flag instruction is not obeyed.** 39 of 368 main-flag rows (11%) sit on a registration (12), announcement (24) or preparation (3) row. In 17 of 266 events no schedule is marked main at all (arm A: 0 of 141). So `isMainSchedule` must be derived or repaired in code from the stage, never trusted from the model.
- **43 events consist only of non-counting rows** (results announcements, registration-only posts), the same 62-window-only problem from section 9.1 in a different place; the date policy for them needs a decision.
- **Grouping.** Zero-event runs (parsed answers only): A 6 of 139, D 8 of 136, E 6 of 137, no difference. Event-count changes against A's usual answer: 1 run in D and 0 in E on the 21 stage posts; on the 24 price posts D 6 vs A 2 and E 4 vs A 2. Almost all of that is one post (three Bath & Body Works promos): A returned 3 events (separate-events) in 2 of 2 samples, D and E returned 1 in 2 of 2. It is a consistent change from one added instruction, not noise, though the old answer is arguable. One post is not a rate; this does not show a Samsat-style collapse and does not rule one out.
- **Runaway generation.** 6 of 279 D and E calls (2.2%) ran to the output cap (8,175 tokens, unparsable JSON, small posts) against 0 of 139 for A. In production that is a failed call, not a silent loss, but it needs retry and fallback handling and a watch on the rate.
- **Cost (parsed runs).** Prompt tokens +4% (D) and +9% (E); output tokens +7% (D) and +23% (E) against A (7,185 / 419).
- **Title rule on prod (5,683 stored schedules, 4,183 events).** Classified: event 5,071; registration 251; preparation 135; supporting 68; announcement 64; qualification 59; submission 35. 306 events have at least one non-counting row, 101 have only such rows, and in 36 the main flag sits on one while a counting row exists. Precision is not measured; the samples show faults on mixed titles ("Technical Meeting & Match Day" as preparation, "Acara Puncak & Pengumuman" as announcement).

### 10.2 Tiers (arm E)
- **Where it is right:** 33 of 36 priced tiers on the price posts have their digits in the caption; evidence quotes are verbatim in 10 of 12 cases. Good outputs include Single / Couple, "Early Bird" with its price, TREAT 1 to 3, and per-category fees for a school competition. Kids Fun Family Run was not in this set.
- **Where it is wrong:** a single price made into a tier ("Pendaftaran Rp 100.000", "Gratis"), promos and discounts as tiers (the Bath & Body Works promos, "Student Discount" and "Umum GRATIS" on two controls: 3 of 16 control runs), a car-financing ad ("Cicilan"), tiers without a price. The "never invent a tier from one price" rule is not reliably followed by the lite model.
- **Time-based tiers are weak:** 14 TIME_WINDOW tiers in total, only 3 with sales dates. 17 of 50 priced tiers on the stage posts have digits that are not in the caption (possibly read from the image; not verified).
- **Stable?** Tier count varies between samples on 5 of 24 price posts and 7 of 21 stage posts.

### 10.3 What this changes
| Topic | Recommendation |
|---|---|
| Stage field | Feasible, but not as a freebie in the extraction call: required in schema plus code guard for missing values; main flag derived in code; runaway handling; replay gate again (the 3-to-1 post). |
| Alternative to test next (not run) | A separate text-only classification call over schedule titles and dates (cheap, leaves the extraction prompt and grouping untouched). The model beat the title rule on ambiguous titles, so it should also beat it as a standalone call; untested. |
| Backfill | Title rule is a weak first pass for 5,683 rows; mixed titles need the model or a moderator queue. |
| Tiers | Not ready for the extraction call. Keep the deterministic "NAME: Rp..." split for the backfill; do model tiers only after a stricter rule (at least two distinct prices) and a replay, or as a second call. |

Not measured: captionless flyers; stage labels from an independent reader; the separate classification call; a non-lite model; sales dates on a real batch-pricing post set.

### 10.4 Title rule against hand labels (offline, no model call), 2026-11-21

Sample: 260 of the 3,404 unique stored schedule titles, drawn in three buckets (130 the v1 rule calls non-event, 90 event with a weak keyword, 40 plain event) and labelled by the author **blind to the rule's output**, with 8 stages and a "?" on 25 titles that are genuinely mixed or unclear. One labeller; labels and titles stay in `private/` (titles can hold names). Scripts: `make-title-sample.mjs`, `eval-title-rule.mjs`, `estimate-pool.mjs`, `stage-classifier-v2.mjs`.

- **The boundary that matters is counting vs non-counting, and the enum is finer than the rule can see.** v1 (8 stages) got 212 of 260 exact, but 19 errors were event labelled supporting (talkshow, workshop, bazaar words in an event title) and 10 were event labelled qualification (semi-final, round of 32 in a spectator tournament). Both stages count as event days, so those errors change nothing downstream: the counting boundary was right on 248 of 260. **`qualification` and `supporting` do not earn a place in the enum for the date logic**; keep them only if the UI needs them, and then not from a title rule. For tournament rounds the label itself depends on context (a spectator match is the event, a participant round is a qualifier).
- **Rule v2** (5 outputs: event, registration, submission, announcement, preparation; a main-day override first, announcement before registration, "batch" alone no longer means registration, "collection" and "check sound" added to preparation) was tuned by reading the errors on the odd-numbered titles only. Held-out even-numbered titles: 128 of 130 exact, 119 of 119 on confident labels; the two misses are labelled "?" (mixed titles). On all 260: 254 exact, 235 of 235 on confident labels (the odd half was used for tuning, so only the even half is a fair number, and even that is not clean: I had already seen every title while labelling, and "check sound" in the rule came from an even-numbered title).
- **Do not read that as production accuracy.** The sample is enriched for non-event titles on purpose. Re-weighted to the pool, the estimate for v2's non-counting flag is precision about 1.0 and recall about 1.0 on confident labels (v1: 0.975 and 0.92), but the 2,404 plain-event titles (no keyword at all) were sampled at 40 and only one of the 40 was non-counting (an unclear acronym, labelled "?"); by the rule of three, up to about 7.5% of that bucket (roughly 180 titles) could still hide a non-counting row. Mixed titles are the real limit: 25 of 260 (10%) are ones I could not label with confidence, and no rule resolves those ("Registrasi Ulang & Otter Show", "Registration and Fun Run").
- **Reading for the architecture:** a title rule is good enough as the backfill's first pass and as the fallback when the model's stage is missing (11% of rows), and it should flag the mixed-title class for the model or a moderator instead of deciding it. The separate classification call is prepared (`classify-titles-call.ts`, `classify-call-analyze.mjs`) and scored against the same labels, but **not run**: the Gemini daily quota was still exhausted when I tried.

## 11. Highlight from typed fields, placement of new instructions, separate stage call, 2026-11-22

Run on the new key (500 requests per day, paced 4.2 s): 213 calls, 0 failures. Scripts: `ab-highlight.ts`, `ab-highlight-analyze.mjs`, `classify-titles-call.ts`, `classify-call-analyze.mjs`, `dump-prompts.ts` (writes the exact assembled prompts to `private/prompts/`). One run per cell, so everything below is a screening result, not a measured rate.

### 11.1 Live posts with images (53 posts, 1 run, arms A, G-end, G-inline)
| | A (production) | G-end | G-inline |
|---|---|---|---|
| Prompt tokens, average | 7,183 | 7,956 (+11%) | 7,902 (+10%) |
| Output tokens, average | 397 | 473 (+19%) | 471 (+19%) |
| Output cap hit (runaway) | 0 | 0 | 0 |
| Events with a composed highlight | 4/53 | 33/52 | 30/50 |
| `stage` filled (required in schema) | n/a | 191/191 | 191/191 |

- **Stage was filled on every row** once required, and no run hit the output cap (earlier replay: 85% filled, 6 of 279 runs truncated). Still one run per cell.
- **The main flag still lands on non-counting rows:** 4 of 191 (G-end) and 6 of 191 (G-inline) rows are main with a registration, announcement or preparation stage; 3 and 2 events have no main row. The code guard that derives `isMainSchedule` from the stage stays necessary.
- **Grouping effect is small but real:** against A, G-end has fewer events on 1 post and more on 1; G-inline fewer on 2. One post went 3 events to 1 under both G arms (the same post as in 10.1). One post that A called a non-event, G-end read as an event.
- **Composed highlight reaches 63% of events (33/52) with end and 60% (30/50) inline**, from prizes 13, promos 9, free 4, inclusions 4, performers 3 (end). Performers alone reach 4/53 events under A, so the typed fields roughly add six times the coverage.

### 11.2 Placement: end versus inline
- Per post, the end placement never extracted fewer promos than the inline one: 7 posts differ, all 7 in favour of end, 0 the other way. Prizes differ on 7 posts, inclusions on 9, the free flag on 3 (inline flagged more events free, 10 against 7). Captions mode is mixed: promos 11 and 11, but prizes 12 (end) against 18 (inline) and inclusions 9 against 11, and inline found 67 events where end found 60.
- Reading: **the owner's concern (a rule at the bottom carries less weight) is not supported by this run.** On live posts the bottom placement extracts as much or more (promos clearly more); on captions inline extracts more prizes. So there is no consistent penalty for the bottom. More is not better by itself: the end placement may also over-extract (prices read as promos), and without labels for the live posts this cannot be separated. The caption-mode precision is the same for both (0.69 against 0.69; recall 0.95 against 1.0).
- Output cap on captions: 1 of 41 runs for end, 0 of 41 for inline.
- **Working answer to "add or rewrite":** adding the new items at the end was enough here; there is no sign that the per-event section has to be rewritten around them. One run, 53 posts, one model: confirm with two more runs on the posts where the two placements differ (about 60 calls) before relying on it.

### 11.3 Composer quality on captions (37 captions, F-end and F-inline)
- Presence of a highlight against the draft labels: precision 0.69 (F-end) and 0.69 (F-inline), recall 0.95 and 1.0. The free-text highlight of 5.1 had precision 0.75 and recall 0.98, so composing from fields **has not improved precision**; its gain is control (every number is traceable to a field) and the per-type wording, not accuracy.
- Numbers grounded in the caption: 36/36 and 44/45. The value is verbatim in the caption in 23/36 and 30/45 cases; the rest are normalised wording.
- Known composer faults, not yet fixed: a price read as a promo ("IDR 35K / GROUP"), "FREE ENTRY" delivered as a promo instead of `isFree`, and a wrong event type (workshop instead of performance) picking the wrong ladder. These are the cause of most of the 8 to 9 false positives, so they are the next thing to fix offline (no model call).
- Same labels as before: the author's drafts, not reviewed by the owner.

### 11.4 Separate stage call (text only, run 2 on 60 events, 295 calls in total)
- Exact on 254 of 260 rows, 232 of 235 on confident labels, counting boundary right on 254 of 260; identical to run 1 except for 1 row that changed between runs. Rule v2 gets the same 254 of 260 (235 of 235 on confident labels).
- Non-counting rows: 87 found, 4 false alarms, 2 missed. Cost: 373 prompt and 65 output tokens per event.
- The 6 errors: 4 "event" read as registration (the promotion period of a promotion event, where the period is the event), 1 announcement read as event, 1 preparation read as event. A one-sentence prompt rule for promotion periods is the candidate fix; untested.
- Reading: the call is as good as the title rule on this sample and not better, at the price of a model call. Its use is for the mixed titles the rule cannot decide, not as a replacement.

### 11.5 What this changes
| Topic | Recommendation |
|---|---|
| Stage in the extraction call | Feasible as a required field with the main flag derived in code; the one grouping regression (3 events to 1) remains, so keep the replay gate. |
| Placement of new instructions | Adding at the end worked at least as well as inline; do not rewrite the per-event section for these fields. Confirm with 2 more runs. |
| Highlight from fields | Reaches 63% of events at an output cost of about +19% tokens; precision is not better than the free-text highlight; fix the three composer faults, then decide. |
| Separate stage call | Equal to the rule (254/260 each); use for mixed titles only. |
| Cost to carry | About +770 prompt and +76 output tokens per post for facts plus stage. |

Not measured: a non-lite model; stability of the placement result over more runs; precision of the live-post facts against labels (no labels exist for the 53 posts); the effect of the promotion-period sentence.

### 11.6 Composer fixes, 2026-11-22 (offline re-score of the same replay output, no model call)
- **Changes** (`compose-highlight.mjs`, 22 tests pass): (1) a promo needs a discount or offer cue in its own value, conditions or evidence (percent, diskon, potongan, hemat, cashback, buy-get, free item, early bird, spesial, "pendaftar pertama"), so a bare amount (batch fee, category fee, group fee) is no longer a promo; (2) a promo that reads "free entry" or "masuk gratis" is routed to the free fact; the stated-ticket-price guard still applies.
- **Owner policy 2026-11-22: a stated free entry counts as a highlight.** Three draft labels did not follow it and were updated in `private/labels-v2.json` (the original file is kept): one online seminar ("Gratis"), one exhibition ("Masuk gratis") and one showcase ("FREE ENTRY for Audience!"). The criterion was the caption text saying the event itself is free; it was applied to all 37 captions, not only to the ones the composer flagged.
- **Result on the same captions** (F-end, F-inline): precision 0.69, 0.69 before; on the original labels 0.74 and 0.76 (recall 0.89 and 0.95); on the updated labels 0.87 and 0.88 (recall 0.91 and 0.96). The first version of the cue list cost two real promos ("HTM spesial 98K untuk 10 pendaftar pertama", "EARLY BIRD IDR 99,999 nett/pax"); early bird, spesial and first-N cues were added after seeing them. **The cues were tuned on the same 37 captions that exposed the faults, so these figures are optimistic; a held-out set is needed.**
- **Remaining false positives (3):** "Instruktur/Penampil" on a dance class (the label has no highlight; arguably wrong), "Peserta dapat Jersey" (an official jersey design is mentioned, the label has none), and an `isFree: true` the model returned with no free statement anywhere in the caption (1 of the 2 runs for that post). The last one is a model fault the composer cannot see; the schema has no evidence for `isFree`.
- **Known loss:** a post with free audience entry and a paid showcase registration is dropped by the ticket-price guard (recall), because the price on one schedule contradicts "free" for the whole event. A per-tier or per-audience flag would fix it; see tiers.

### 11.7 Tiers as a separate text-only call, with audience and conditions, 2026-11-22
Replaces the in-call arm E of 10.2 (not ready) with a call of its own (`tier-call.ts`, code rule in `tier-options.mjs`, scorer `tier-call-analyze.mjs`, labels `make-tier-gold.mjs`). The call sees the caption only and returns EVERY priced option, even a single price; whether the options become tiers (at least two distinct amounts) is decided in code, so the "never invent a tier from one price" rule no longer depends on the model. Each option has `label`, `kind` (CATEGORY, TIME_WINDOW, OTHER), `audience` (PUBLIC, STUDENT, CHILD, MEMBER, LOCAL_RESIDENT, GROUP, OTHER), `conditions` (short copy, at most 80 characters), the price, and optional sales dates. **Audience rule: PUBLIC when the post states no restriction; OTHER (not PUBLIC) when a restriction exists that is none of the listed, or when unsure.** The "from" price is the lowest positive PUBLIC amount, so a student, child or group price never sets it.

Data: 60 captions of the first POC (42 whose hand label states a price, 18 whose label states none); one run per variant; 3 variants because the first one failed in a way the field design explains.
- **Scoring caveat:** the hand labels were written with the images and the stored ticket-price text in view, the call sees the caption only. Counting every labelled amount gave a recall of 61% that was wrong; only labelled amounts written in the caption are counted (46 of the 61).
- **Variant A (price copied as a string, with an evidence field), 60 calls:** 3 calls ran to the output cap (65,520 tokens, about 2 minutes each) and 1 ended with RECITATION; 10 of 51 option prices had neighbouring text glued on ("Rp 30.000t", "Rp20.000peserta", "Rp50.000,00outside of the JSON string"); two posts with several prices collapsed to one option. Tier decision against labels: 7 right, 0 wrong, 3 missed (recall 0.70); labelled amounts found 42/46 once the amount reader took the leading number only.
- **Variant B (price as an integer amount, no evidence, output capped at 1,500 tokens), 15 problem captions:** no run-away, but 10 of 20 options came back with no amount at all (formats like "Rp50.000,00" or "175.000" were dropped). Not usable.
- **Variant C (price string limited to the amount, at most 20 characters, "per team" goes to `conditions`, no evidence, output capped at 1,500 tokens), 47 captions (13 not run: the daily quota ended, see below):** 47 of 47 stopped normally, 0 price strings over 20 characters, 58 of 58 prices written in the caption, labelled amounts found 50/51 (0.98), tier decision 10 right, 0 wrong, 1 missed (recall 0.91, precision 1.0); on the 15 captions that had failed under A, 18 of 19 amounts. 5 captions with no price in the label produced 1 priced option and no tiers (none of the 18 was fully run). Cost: about 860 prompt and 70 output tokens per post.
- **What audience did on real posts (variant C, 58 options):** PUBLIC 41, GROUP 10 (team and slot prices, "2 Persons"), CHILD 4 (school grades, age categories), STUDENT 2, OTHER 1. A batch post came out as Umum Batch 1, Umum Batch 2 and a STUDENT option for one named campus with its condition copied ("Mahasiswa PGSD UNY"); a race post with 3K and 5K came out as two PUBLIC options. Of the 16 captions whose hand label names an eligibility, 10 produced a non-PUBLIC option. The one miss: a post with free entry for the audience and a paid showcase for groups returned only the paid option, because "free" is not a priced option; the code cannot see the free one, so `isFree` (11.3) and the tiers disagree on that post.
- **Not measured:** stability over runs (one run each), the 13 captions the quota stopped, captionless flyers where the prices are only in the image (the labels were made with images; 15 of 61 labelled amounts are not in any caption), a non-lite model, and the stored `ticketPrice` strings as input (the backfill path).
- **Reading:** a separate text-only call is viable only in variant C's shape: a bounded string field, no evidence field, a hard output cap in the request. The runaway and the glued-on text are properties of this model with free-text fields, not of the tier idea, and they matter for every new field proposed in 11.1 as well (`evidence` on prizes and promos is the same pattern).
- **13 remaining captions, run 2026-11-23:** all 13 are captions whose label states no price; 13 of 13 normal stops, 12 returned no option, 1 returned a single priced option (a bundle offer written in the caption, which the label files as a highlight, not as a price) and no tiers. Totals for variant C on all 60 captions: tier decision 10 right, 0 wrong, 1 missed (precision 1.0, recall 0.91); amounts 50/51; 58/58 prices written in the caption; 0 of 18 no-price captions emitted tiers; about 842 prompt and 56 output tokens per post. Stability is still one run.
- **Quota note (2026-11-22):** the daily limit (500) was reached while `quota-budget.mjs` counted 371. About 130 requests are unaccounted for: either the client retries inside one counted attempt, or the key is also used elsewhere. If it is shared with production, today's extraction there is affected until the reset.

### 11.8 Owner label review and composer fixes, 2026-11-23 (offline; no model call)
The 15 labels where label and model disagreed (highlight or audience) were put to the owner one by one; every answer is applied in `private/labels-v2.json` (the pre-review file is kept as `labels-v2.before-review.json`).
- **Label corrections:** (1) a dance class: the named coach counts as a highlight (the poster presents the coach as professional and certified); (2) a school open house: free entry counts although the caption never writes "gratis masuk" (the entry is free, activities inside are priced or free); (3) a speaker-led talk: the speaker names are the highlight, no credential word needed; (4) eligibility fields that were not audiences were cleared (a "follow three accounts" condition, "Umum"), and team and bundle prices were marked as group audiences. Two disagreements were scoring artefacts of the review-list script (a "100K" or "25K" price it could not read), not of the scorer in `tier-call-analyze.mjs`.
- **Owner policy:** a person's name that the poster presents as the draw (performer, speaker, coach) is a valid highlight. It is not a privacy matter and needs no credential keyword; the earlier idea of gating names on a word such as "professional" or "certified" is withdrawn (the claim sits in the poster, not in the caption the composer reads, and a gate would hide the speakers of a post that shows names only).
- **Composer changes** (`compose-highlight.mjs`, 29 tests pass): (1) a price-style promo ("Only IDR 99,999") counts as an offer when the same event's ticket price carries an early-bird or presale cue, or when the post is typed PROMOTION and the offer has a stated window; its wording is "Early bird <price>" or "Promo <price>", never "Potongan"; (2) for COMPETITION, what every participant gets (jersey, shirt, medal, bib, snack, certificate, goodie bag) is skipped as a highlight, while a workshop keeps its take-home items; (3) the model's `isFree: true` needs a free word in the caption when the caption is passed in (`composeHighlight(event, { caption })`; without the context it behaves as before), a free-entry promo is its own evidence.
- **Result on the 37 captions (F-end, F-inline), updated labels:** precision 1.00 and 1.00 (was 0.91 and 0.96 with the updated labels before the fixes), recall 0.88 and 0.92, all numbers written in the caption (32/32, 37/37). **Optimistic: rules were written after reading these very captions; a held-out set is needed.**
- **Remaining misses:** a post whose entry is free but never says so (the guard in change 3 rejects it on purpose, trading one implied case for no invented ones); a prize ("uang pembinaan") the model did not extract in the end-placement arm but did in the inline arm (a model recall difference, the composer has nothing to compose).
- **Not covered:** the speaker-led talk above was not in the replay sample, so nothing shows yet that the composer renders speakers for the CIVIC type; it is in the next run.

### 11.9 Stability of the tier call, and the tier call with images, 2026-11-23
- **Stability (variant C, second run on the 42 captions whose label states a price; 42 calls, all normal stops):** same tier decision on 42/42, same set of amounts on 41/42, same number of options on 41/42, same set of audiences on 39/42. Over both runs: precision 1.0, recall 0.91, 100 of 102 labelled amounts found, 114 of 114 returned prices written in the caption. The three audience differences are boundary cases: a post labelled CHILD came back PUBLIC once, a per-player price flipped between PUBLIC and OTHER, and a free option appeared in one run only. The "from" price uses PUBLIC options only, so a boundary case that comes back PUBLIC can lower it; a cheap second check is a keyword guard on `conditions` (class, age, school) or a repeat call for non-PUBLIC candidates (not built).
- **Tier call with the post's images (`tier-call-image.ts`, scorer `tier-call-image-analyze.mjs`; 53 live posts, cover plus up to 4 more slides, up to 5 images):** 53 of 53 normal stops, no run-away, no price over 20 characters, no option without a readable price, about 2,575 prompt tokens (against 849 for text only), 49 output tokens, 2.9 seconds. 29 posts returned a priced option, 8 would emit tiers. **One post returned an amount that is not in its caption** (a registration fee printed on the poster, checked by eye on both slides: correct). The other 11 posts whose caption has no price word returned no option, and the images of those were checked by eye: none shows a price. Prices only on the poster are rare in this sample (1 of 53 posts); the earlier figure of 15 of 61 labelled amounts outside the caption comes from the caption sample, which is richer in prices and was labelled with images in view. Not checked: whether a poster adds options to the 39 posts whose caption already names a price; the second slide of one 2-slide post.
- **Multi-event:** the one multi-event post in the sample came back as four student options (three at 100K, one at 75K) that the post-level rule turns into tiers, although they belong to different events. The tier rule has to apply inside one event (next section).

- **Correction (2026-11-26, see 11.22):** "prices only on the poster are rare (1 of 53)" is wrong as a general figure. Those 53 posts had been picked by price cues in the caption. In production, among priced events that still have a caption, 131 of 417 (31%) have the amount only on the images, and 27 of the 99 events with two or more amounts are image-only.

### 11.10 Tier call per event on multi-event posts, 2026-11-23
The tier call (variant C) now receives the post's event names as a closed list and gives every option an `event` (an enum of those names plus GENERAL for a price that covers the whole post); code decides tiers inside each event (`decideTiersPerEvent`, `tier-options.mjs`, 11 tests; script `tier-call-event.ts`). Data: the 10 multi-event captions of the first sample (11 minus one duplicate), event names taken from production; 2 runs, 20 calls, all normal stops, 48 options in total. The names are the stored production names, not the output of a fresh extraction; a fresh run could name events differently.
- **Assignment:** 0 of 48 options came back GENERAL; a price printed once for several events was copied to each of them (five free options on a five-game post, five 25K options on a five-branch post). The assignment was identical in both runs on all 10 posts.
- **Post-level rule against per-event rule:** a four-competition post with three sales batches each (Batch 1, Batch 2, Extend) has five distinct amounts, so the post-level rule makes one tier list of five prices; the per-event rule gives each competition its own two or three batch prices (from 20K to 45K by competition), which is what the post says. The posts where every event has the same single fee (a five-game free post, a two-olympiad post at 50K per branch, a five-branch children's festival at 25K per branch) emit no tiers under either rule, as intended. Six posts have no price in the caption (their prices are on posters or not stated) and returned no options.
- **What this means:** the tier rule belongs inside one event; the call needs the event list, so it runs after the extraction call, once per post that has more than one event (about 850 prompt tokens plus the list). Single-event posts keep the post-level call.
- **Not measured:** names from a fresh extraction, posts where the price is printed on one slide that belongs to one event (needs the slide index; see the carousel question in the handoff), prices that are ambiguous between "per event" and "whole post" (the model never used GENERAL here), larger sets (only 10 posts with a price in the caption had stored names).

### 11.11 Cover slide per event on multi-event carousels, 2026-11-23
Question: can the model say which events each slide of a carousel shows, so code can give every sub-event its own cover? Method: one call per post with the caption (empty for these posts), the event list and every image introduced by a line "Slide N"; the model returns, for each slide, which listed events it shows (an enum of the names); code (`slide-cover.mjs`, 5 tests) gives each event the slide that shows it with the fewest events on it, ties to the lowest number, never a slide with no event, and only a slide that shows that one event (otherwise the event keeps the post cover). Script `slide-map.ts`; 6 cached multi-event carousels, 2 runs, 12 calls plus 6 name calls (two calls failed on a 503 and were repeated). The event names came from a first call on the post itself (the production names were not available); this is a limit of the test.
- **Stability:** the slide map was identical in both runs on all 6 posts. Tokens per call 2.3K to 11K; 3 to 6 seconds.
- **Where it works:** a five-event badminton carousel (10 slides: for each of five events a main draw slide and a qualification slide). The map was right on every slide I opened (1, 3, 5, 6, 7, 9), and the chosen covers (slides 1, 3, 5, 7, 9) are the five main draws, one per event. This is the case the idea is for.
- **Where it falls back, as designed:** a roundup of 19 events on 5 slides (4 to 6 events per slide, no dedicated slide): every event keeps the post cover. A festival plus a walk event: the walk's poster (slide 5) also carries the festival logo, so the model listed both events on it, the count is 2, and the walk keeps the post cover. The result is safe, but a dedicated slide was missed because the parent event's branding is on it.
- **Names step differs from production on 4 of 6 posts:** 1 event where production has 2 (two posts, both with 8 or 10 slides that all got the single event), 19 where production has 20. A two-slide post (two competition categories on two slides, one for university students and one for high school students) was split by the model into "competition" and "exhibition", so both slides listed both events and no cover was chosen. With the production names the answer could have been different (one slide per category), so the slide map is only as good as the event list it is given; in production the list would come from the extraction call.
- **Verdict:** feasible and stable on this small set; the fewest-events rule picks the right slide when a dedicated slide exists, and falls back safely otherwise. Not measured: how often carousels with dedicated slides occur (6 of 548 live posts are multi-event carousels, 1 of them clearly fits), the cover quality of a chosen slide (the badminton draws are readable but dense), face blur and consent for the extra slides, the same call merged into the tier call (saves a request, not tested).

### 11.12 Location keywords and tier as one call, 2026-11-24
Question: can the location-keywords call and the tier call be one text-only call after the extraction? Method (`merge-call.ts`, `merge-analyze.mjs`): the 59 captions of the tier set whose stored event and schedule locations I exported read-only from production (`private/sample-locations.jsonl`, 137 events, 74 distinct location strings). Arm L is the production location call alone (prompt, schema and input shape copied; home country ID). Arm M is one call that returns `{locations, options}` (the production location prompt and the per-event tier prompt of 11.10 in one system instruction, caption and event list and location items in one input, output cap = location cap plus 1500). Tier baseline: the stored variant C and per-event runs. 178 calls (L 89 including 30 control repeats, M 89), all normal stops, no failures.
- **Cost:** M takes 1281 prompt tokens and 146 output tokens, 2.7 s; L alone 281 and 65, 1.7 s. The merged prompt is about the size of the two separate prompts together, so it saves one request and one round trip per post, not tokens.
- **Location (74 strings):** both arms answered 71; M answered 3 more (the strings "Online" or "Zoom Meeting"), and gave them country ID where L gave none. That is harmless: the country code only narrows the geocoder search (a country filter and a hint in resolve-account-and-locations.ts), and an online string is looked up in both arms anyway (L returned the keyword Online for 3 other strings, and an empty list falls back to the location text). The most specific keyword is the same in 62 of 71 (87%), the country in 68 of 71 (the 3 that differ are online strings: M gives ID, L gives none), the whole list identical in 38 of 71 (54%). The control (L against itself, two runs, 32 strings) was identical in 21 (66%) with the same most specific keyword and country in all 31 answered; M against itself was identical in 26 of 32 (81%). So the lists vary by themselves; the most specific keyword varies more between the arms (9 of 71) than inside L (0 of 31). The nine differences are of the kind "Main Atrium Cihampelas Walk" against "Cihampelas Walk", "Jogja" against "Yogyakarta", one street address with a number as the first keyword, one shop name added; none is a wrong place.
- **Tier (59 posts, 7 multi-event):** the emit decision is the same in 58, the amounts and decision in 56; M emits tiers on 11 posts, the baseline on 10. The differences: (1) a post with free entry for the audience and a paid group registration: M returned the free entry as an option too, so it emits tiers (0 and 35K) where the baseline gives one price; arguably correct, a rule question; (2) a free-only post: M returned no option; (3) a five-event post at 25K each: M put three options on one event and left two events without a price, where the separate per-event call had all five right. Stability of M over two runs on 30 posts: the same decision and amounts on 29.
- **Verdict:** the merge works for single-event posts (the great majority); the cost is a small drift in the most specific location keyword and, for online strings, a country code the production call leaves empty (harmless, see above). The multi-event assignment broke once in 7 posts, so a post with two or more events should keep a separate tier call (or the merged answer must pass a code check: an event name used by several options that are identical, or an event without an option while others have one). Not measured: the merged call with images on carousels (cover slide map in the same call), production event names from a fresh extraction, a larger multi-event set (only 7).

### 11.13 Slide map with the event names of a production-like extraction, 2026-11-24
Same 6 multi-event carousels as 11.11, but the event names now come from the production request builder (arm A, one run, real images; `ab-highlight.ts --mode live --arms A --stage private/carousel-posts.json`) and the slide map sees only the first 6 images, as production does by default (`MAX_CAROUSEL_IMAGES` 5 plus the cover; `slide-map.ts --maxImages 6 --names`). 24 calls on a fresh key.
- **Names matter, as 11.11 predicted.** The two-slide post (university students on slide 1, high-school students on slide 2) came back from the extraction as two events "(Mahasiswa)" and "(SMA Sederajat)", and the slide map gave each its own slide (covers: slide 1 and slide 2), which is the case the idea is for. In 11.11, with names I made up, both slides listed both events and no cover was chosen.
- **Production-like extraction itself is unstable on these posts:** the five-nomor badminton carousel gave 3 events (production stored 5, an earlier arm-A run 3), two posts gave 1 event where production stored 2. With only 6 images read, the badminton post shows 3 of its 5 events anyway (the rest are on slides 7 to 10, which the single request never sees; only cursor extraction reads them, and it is off). Covers for the 3 events it found: slides 1, 3 and 5, each a dedicated main-draw slide.
- Stability: the cover decisions were identical in both runs on all 6 posts; on one post the slide map differed on one slide (an event listed on slide 6 in one run, not in the other) without changing a cover.
- Verdict: the cover per event is worth planning for posts whose slides are per category or per nomor; it depends on the extraction finding the right events first and on the slides the request actually reads.

### 11.14 Timeline poster with struck-through dates, 2026-11-24
Owner example: a competition post whose full schedule is on the poster, with old dates crossed out and new ones written beside them, and an "EXTENDED" stamp. Test (`poster-timeline.ts`): the real caption (from production, read-only) and the poster slide the owner supplied, through the production request builder, 2 runs, 2 calls.
- The model read the timeline: the second registration wave came back as the replacement dates (15 Oct to 6 Nov 2026), not the crossed-out ones, in 2 of 2 runs; the first wave and the winner announcement were right in both. The submission row was right in one run (12 Nov) and kept the crossed-out start date in the other (20 Oct to 12 Nov). The closing rows ("Penutupan Gelombang") were left out, which is acceptable.
- All rows are non-counting (registration, submission, announcement): this competition has no event day. The main flag landed on the winner announcement in one run and on the first registration wave in the other, so it must be derived in code; and the date policy for such events needs its own rule (what date the card shows when no row is an event day).
- The caption and the poster were enough for two events (two competition branches) with their own rows. A rule for crossed-out dates is not in the production prompt and was not needed in these 2 runs; one post is not a rate.

### 11.15 Composer on captions it was not fitted on, 2026-11-24
Method: the 63 sample captions that are not among the 37 the composer rules were fitted on (synthetic ones excluded), arm F-end (facts, instructions at the end), 2 runs, 126 calls on a fresh key, production-like prompt (`ab-highlight.ts --mode captions --heldout true`). Labels: the draft hand labels of `labels-v2.json`, 3 of them reviewed by the owner, the rest mine and written before the name and free policies.
- **Raw result:** precision 0.61, recall 0.89 (41 true, 26 false positives, 5 misses, counted per run). The fitted set had precision 1.00, so the rules were fitted too closely to it, as expected.
- **Reading the 16 flagged captions one by one:** 13 are label gaps under the owner's policies, not composer errors (8 speaker, performer or instructor names, 1 stated "FREE ENTRY / GRATIS", 1 "Uang pembinaan" as a prize without an amount, 3 workshop take-home items such as a book, drinks and fruit). 1 is a composer fault: the common-perk rule was anchored at the start of the item, so "Race Jersey" was not skipped on a race; fixed (unanchored, word boundary), the fitted set stays at precision 1.00, recall unchanged. 2 are judgement calls left unlabelled: "diskon buku" (a promo without an amount in a recap post) and "Exclusive goodies bundle" (a fan event).
- **After adding the 13 adjudicated labels** (by me, not reviewed by the owner; backup `labels-v2.before-heldout.json`): precision 0.94, recall 0.85 (61 true, 4 false positives, 11 misses), kind agrees on 61 of 69.
- **Stability:** the composed text is identical in both runs on 48 of 62 captions (77%). Most of the 11 misses are a caption where one run composed a highlight and the other did not (the model filled `performers` or `prizes` in one run only), so the weak point is the extraction variance of the facts, not a missing rule.
- **A kind of highlight the composer has no source for:** 3 captions whose hook is the price itself ("Mulai dari 22K", "10K ALL DAY", "makan kenyang cuma Rp11.000"). The tier call's `fromPrice` could feed a "Mulai dari ..." candidate for PROMOTION events; not built.
- Output cap: 1 of 126 calls ran to the cap (0.8%). Tokens per call: about 5.9K in, 0.47K out.
- Open: owner review of the 13 adjudicated labels and of the two judgement calls.

### 11.16 Owner label review, price-hook highlight, no-figure promos, quota counter lock, 2026-11-24
- **Owner review of the open labels (popups, one per item with the post URL):** accepted as highlights: the speaker of the three parenting talks (S11, S13, S15), the kajian speaker (S16), the performer at the jewellery fair (S49), the two Big Bang Festival line-ups (S76, S77, the second one is an Instagram account name), the workshop instructor (S91), "Uang pembinaan" without an amount (S12), the three take-home items (S18 a book, S72 and S83 drinks and fruit at a workshop), and the goodies bundle of a fan event (S65). Not a highlight: the "diskon buku" mention in a recap post (S59). S20: the event is free, but the speaker comes first; the caption names a speaker and a moderator and the extraction left `performers` empty in both runs, so the composer shows "Gratis" (an extraction miss, not a composer rule).
- **Composer changes from this review:** (1) a promo whose value has no figure ("diskon buku") is not an offer unless it is a free item, a buy-get or a bundle; (2) new candidate `priceHook` for PROMOTION events: a price that is the hook of the post, copied as written, when its own text carries a hook word ("Mulai dari 22K", "cuma Rp11.000", "10K ALL DAY"): wording "Mulai dari X" or "Hanya X"; a real discount still wins, a bare price is never a hook, other types are untouched (3 new tests, all pass).
- **Scores after these changes:** fitted set unchanged (precision 1.00, recall 0.88 and 0.92). The 63 held-out captions: precision 1.00, recall 0.92 (68 true, 0 false positives, 6 misses; the 6 are captions where one of the two runs left `performers` or `prizes` empty). This set is no longer a clean held-out set: the common-perk anchor, the price hook and the no-figure rule were all adjusted after reading it. A new set is needed to confirm.
- **Quota counter (the 2026-11-22 gap of about 130 requests):** `quota-budget.mjs` read the count, waited up to 4.2 s for the pacing, then added one and wrote it back, with no lock. Two replay processes at the same time (an orphan of a stopped job is documented in findings 10, and the 2026-11-22 queue had an autostart chain and a hand-started one) read the same count, so increments were lost and the pacing was not shared. That is one plausible cause; the other two (the SDK retrying inside one counted call, the key used by another tool) were not tested. Fix: the read, wait and write now run under an atomic lock; three processes of 40 claims each give exactly 120. No unlocked control was run. To settle the rest, compare the counter with the usage page of the key's project at the end of a day.

### 11.17 Composer on a fresh caption set, 2026-11-24
Method: 60 captions drawn from the corpus of 2,992 (none of the 100 used so far), stratified by cue (prize, promo, people, free, take-home items, price hook, 10 with no cue), all single-event; arm F-end, 2 runs, 120 calls; draft labels written by me from the caption text BEFORE looking at any composer output (`labels-set3.json`). Calls normal, none ran to the output cap, about 5.9K tokens in and 0.3K out per call.
- **First look, no change to the rules:** precision 0.86, recall 0.85 (44 true, 7 false positives, 8 misses, counted per run); numbers in the highlights are in the caption for 50 of 52; the composed text is identical in both runs for 52 of 60 captions.
- **What the disagreements were:** 2 label gaps under the free policy (a free programme and a free entry that my draft labels, written from the head of the caption, missed); 2 captions that are not events at all (a recap, a product advertisement: the model returned no event, so no highlight is correct and my labels were wrong); 1 judgement call (a vague "special goodies" prize, accepted by the owner like the earlier goodies bundle); and these composer faults:
  1. a speaker name with degrees did not fit the 40 characters ("Ust. Budi Santoso, M.Ag., Ph.D." is 42), so the composer fell to a lower rung ("Dapat Parkir Gratis", "Gratis") although the owner wants the speaker first; fixed: when the names do not fit, a second pass drops the degrees after the first comma;
  2. "refreshment" and "minuman" were not in the common-perk list of a competition; fixed;
  3. a long buy-get value ("FREE 1 Floral Milk Tea with every purchase of 1 drink with topping") was skipped as too long in one run; fixed: it is cut at its condition word;
  4. a vague prize "hadiah eksklusif" became "Hadiah hadiah eksklusif"; fixed: no double word, and "hadiah eksklusif" alone is vague;
  5. a PROMOTION with a performer and nothing else had no highlight: owner decision, a performer may be the last resort on a PROMOTION (after promo, price, prize, take-home, free).
- **After the fixes and the owner's answers** (13 tests pass; fitted set unchanged): the fresh set gives precision 1.00 and recall 0.93 (50 true, 0 false positives, 4 misses), the earlier 63-caption set 1.00 and 0.92, the first set 1.00 and 0.88 to 0.92. All three sets have now been read once, so none of these numbers is a clean estimate; the clean estimate is the first look above (0.86 and 0.85, with draft labels), and it found five faults in 60 captions: a new set is likely to find one or two more. The remaining misses are extraction variance (a run that left `performers` or `prizes` empty, a prize of "jutaan rupiah" the extraction never writes down), not composer rules.
- Owner answers in this round: two more speaker highlights accepted (S42, S64), the speaker comes before "free" (S64); T39 goodies accepted; a performer is a PROMOTION's last resort.

### 11.18 Tiers on long carousels (the stepped path), 2026-11-25
Question (open decision 6): can the stepped extraction path (7 or more images) get tiers, and at what request cost? Method (`long-carousel-tier.ts`): the 32 live carousels with 7 to 10 cached images; one production extraction call on up to 10 images (stands in for the union of the steps), then an image-aware per-event tier call at the end (E, +1 request) and, where a caption exists, the text-only per-event tier call (B, +1 request); option D is the code split of the `ticketPrice` strings the extraction wrote (0 extra requests). 71 calls.
- 26 of the 32 posts gave at least one event. Only 12 of the 32 have a caption at all (the others are curator or guide posts whose caption is gone), and 3 of those 12 have a price word in it.
- **E (images) found a priced option on 7 posts and would emit tiers on 4. B (caption only) emitted nothing on the 8 posts it could run on, even where the slides carry prices (the prices are only on the slides). D found no amount at all: the extraction call does not write `ticketPrice` from slides on these posts.**
- Quality of E: 1 of the 4 tier sets is a real ticket list (a festival with exhibition, family and concert tickets, 13 options on two events); the other 3 are promo price lists read as tickets (a book fair's bundles, a fashion promo's product prices). So 3 of 4 would be wrong tiers, for about 1 post in 32 that really has tiers, at the price of one image-heavy request.
- Verdict (owner rule: best extraction result with the fewest requests): no tier call on the stepped path (open decision 6, option A). The image-aware call stays a possible later story, with a gate that stops promo price lists.

### 11.19 Pairing a registration button with a price tier, 2026-11-25
Question (open decision 10): can the post-extraction call say which registration button sells which tier ("umum via link, pelajar via WhatsApp")? Data check only, no model run: in 2,992 captions, 37 have a tier-like price pattern and 10 of those have a channel word near an audience word; on reading the candidates that were not already used, none states "audience X registers through channel Y". There is nothing to measure it on. Request count is the same for every option (2 per single-event post); the only option measured worse is a price written in the main extraction call (arm E of findings 10: a single price made a tier in 3 of 16 control runs, output +23%, 2.2% runaway). Verdict: tiers at event level, buttons carry no price (open decision 10, option C); a reference from a button to a tier can be added later as an optional field.

### 11.20 OCR instead of the slide-map model call, 2026-11-26
Question (owner): can a deterministic OCR step find the event names on the slides? `slide-ocr.mjs`: tesseract.js 6 (eng and ind) on the first 6 images of the same 6 carousels and names as 11.13; a slide shows an event when at least 60% of the name's distinctive words are in the slide text; the same cover rule picks the slide.
- Of the 5 events that should get a dedicated slide, OCR found 1; the model found all 5. Stylised display type is not read ("JALAN SEHAT" came out as "SEH AT"), abbreviations are not matched ("DRAWING MS" against "Men's Singles"), and a distinctive word can appear on another slide ("mahasiswa" in the high-school poster's prize text).
- Cost: no model request, 2.3 s per image on average (about 14 s per post of 6), peak memory 234 MB. Not tried: image pre-processing and fuzzy matching. Verdict: not a replacement for the model call.

### 11.21 A core event name for matching activity items, 2026-11-26
Question (owner): can the model return a `core_event_name` that stands alone, so a race pack collection can be matched to its main event? `core-name.ts`: one text-only call per event (name and caption, the shape of the post-extraction call), 91 events (17 race pack and other activity events, 60 candidate main events with many duplicate spellings of one series, 14 controls), 121 calls with a repeat on every third; gold series written by me before the output was read; pairs scored on equal core names after normalisation (lower case, year, city and "series" removed).
- Pairs of the same series found: raw name 43%, a code rule that strips activity words 73% (the rule was written after seeing these names, so it is optimistic), the model's core name 88%. Precision 1.00 in all three: no two different series were given the same name.
- Activity events that find a main event of their own series by exact core name: 13 of 15 (the code rule also 13). The two misses are near names ("Jelajah Tamanmartani Kulinerun" against "Tamanmartani KulineRUN", "PLN Mobile Electric" against "PLN Electric"): an exact key is not enough, the core name should feed the existing dedup scoring (name similarity and dates).
- The same series has two keys when a distance class stays in the name ("Erafone Run 5K"). Stable: 29 of 30 repeats gave the same core name, 30 of 30 the same activity type. The activity type labelled 19 items race pack collection, including one whose name has no activity word (the caption says it).
- Risk: it changes ordinary names too (6 of 13 controls: a promo sub-title removed, a venue removed, once the wrong part kept), so it is a matching field only, never the displayed name.
- Verdict: worth adding as `coreEventName` and `activityType` in the post-extraction call (no extra request; not yet measured inside the merged call), used by the race-pack matcher as input to the dedup scoring.

### 11.22 What the tier call reads: caption, stored price strings or images, 2026-11-26
Question (owner): the tier call reads the caption only; is that safe, and what should it read? `tier-input.ts` and `tier-input-analyze.mjs`: same prompt rules, schema (event enum and GENERAL) and code tier rule, three inputs: caption; caption and the price string the main extraction stored per event (option A); caption and up to 5 images (option B). 20 posts with stored prices (12 whose price is not in the caption, 8 controls with two or more stored amounts), 2 runs, 120 calls, all normal stops; the true amounts were written from the posters and captions before any output was read.

| Input | Amounts found | False amounts | Tiers emitted when due | Prompt / output tokens | Average time |
|---|---|---|---|---|---|
| Caption only | 32 of 68 | 0 | 12 of 20 | 802 / 66 | 2.4 s |
| Caption and price strings (A) | 67 of 68 | 2 | 20 of 20 | 916 / 219 | 2.9 s |
| Caption and images (B) | 68 of 68 | 0 | 20 of 20 | 3,078 / 129 | 7.4 s (max 48 s) |

- Caption only misses every poster-only price (0 of 32) and also loses tiers on 2 of the 8 controls, where one of the two amounts is only on the image.
- A's two false amounts are one post in two runs: a recap video with no price in caption or image, whose stored string came from another source (the test used stored production rows, which can be merged; in the pipeline the strings come from the same extraction). A's one miss is one run of a single-price post (no effect: a single price never makes a tier and `ticketPrice` stays).
- Struck-through sold-out waves were left out by all three inputs.
- Multi-event assignment is the weak point: on a 23-event post with one fee per competition, caption only put the two prices on GENERAL (all 23 events, including a talk show with no price), A gave tiers to 10 events (it follows the stored strings, which carry both prices on only 11 of 21 priced events), B put both prices on one umbrella event (1 of 23). On a 3-event post A and B assigned correctly.
- **Does the main extraction miss poster prices (the case where A would not be enough)?** Population: 117 posts whose events have no stored price, with a valid image and no price or free word in the caption. 40 of them sampled (68 images), images call, 1 run: one priced option, a jewellery price tag in a video frame, not a ticket price. No missed ticket price in 40 posts (95% upper bound about 7%). B would have added one false price here. **Checked by eye the same day** (all 68 images of the 40 posts): no ticket, registration or entry price. Two posts show a cut-off price label on a single product (a bag, a piece of jewellery); the owner ruled they do not count. The sample is weak in one way: most of these posts are recaps, venue videos, religious talks and shop promotions, and only a few sell tickets or registration at all. A video is judged on its cover, as the extraction sees it.
- Limits: 20 posts, of which only 2 poster-only posts have tiers; price strings from stored rows, not from a fresh extraction; slides after the fifth are seen by neither the extraction nor B; long-carousel price lists can be misread as tiers by an images call (11.18).
- **Verdict: A. B is not needed on this evidence** (same tier decisions, 3.4 times the prompt tokens, 2.5 times the time). It requires the main extraction to keep returning `ticketPrice` for each event.

## 12. Release candidate (RC) gate, 2026-12-07 to 12-08

Model `gemini-3.5-flash-lite` on every request (owner decision R5). Aggregates only; the posts, captions and raw answers are in `private/`. Plan: `_bmad-output/planning-artifacts/epic-11-12-reslicing-plan-2026-12-06.md` section 3 (R1 to R7, W1 to W6); prompt: `rc-prompt-spec.md`; second call: `second-call-spec.md`. **The verdict (R7) is the owner's and was not yet decided when this section was written.**

### 12.1 Event-count part (part A, 12 posts, A against RC, 8 runs planned, 250 requests)
- Rule R4 (owner, 2026-12-07): RC loses events on a post no more than one call more often than A, pooled not worse than A, zero output-cap hits, `stage` on every RC row, no parse errors.
- **Result: FAIL by the rule.** Post 1 (three events, caption): events fewer than the reference in 6 of 8 RC calls against 4 of 8 for A (6 exceeds 4 + 1; the reference is a tie, resolved to the stored count). Pooled: A 9, RC 10. One RC call (a single-image flyer post) ran to the output cap (8,176 tokens) and did not parse. `stage` filled on 544 of 544 RC rows, all six values valid. The Samsat-style flyer: RC returned 1 event in 7 of 7 calls, A in 6 of 7 (and once 6 events); the schedule count on that post is large and varies (A 13 to 28, RC 17 to 30). One post is better in RC (3 events in 6 of 7 RC calls, A 1 event in every call).
- Production (A) is itself unstable on fragile posts (two multi-event posts changed between 1 and 3 events across repeats; fragile-post test, 2026-12-07: A 8 of 19, RC 10 of 19, p = 0.75). Not yet on the backlog.
- Transient failures: 73 of 250 requests (71 times 503 "high demand", about 29%).
- Arms `RC-stage` and `RC-facts` were not run (they exist in `arms-rc-split.ts`); they are for assigning a failure to a half after the owner decides (R7).

### 12.2 Measured cost (gate part A, paired per post and run, 87 pairs)
- RC prompt +852 tokens against A (A average 9,007); the POC measured +773 for G-end. RC output +175 tokens (A average 878); the POC measured +76 on mostly single-event posts, the gate set is multi-event heavy. Schema accepted by the model on every request (no 400).

### 12.3 Composer on a fresh caption set (W3, 60 captions, text-only RC call, 1 run)
- Labels written blind before any output was read (`labels-set4.json`); the owner answered eight open labels on 2026-12-07 and **confirmed the five label-policy readings on 2026-12-08** (performer account names count and beat "free entry" at performances; recaps of past performances get no highlight; participant benefits at civic events count; "included" fees count as benefits; vague draw prizes count as prizes).
- 60 of 60 calls ok after retries (80 requests, 20 transient), 0 parse failures, 0 output-cap hits, 4 zero-event runs. Average 6,226 prompt and 347 output tokens (no images).
- First-look presence: **precision 1.00, recall 0.743** (tp 22, fp 0, fn 9; 25 true negatives). Earlier release on its own fresh set (the 40-character rule): 0.86 and 0.85. Strict (a wrong kind counts as both false positive and miss): 0.846 and 0.629. Kind agrees on 22 of 26 true positives.
- Seven of the nine misses are guest labels (re-read from the per-run list 2026-12-10; the earlier text said six; the other two are one discount and one prize; four more runs compose a highlight of another kind than the label): `performers` was filled in 8 of 15 guest-label runs (10 of 56 events overall), so the speaker item (17) of RC picks up about half of the guest cues. The composer never read `evidence` outside the promo cue and the stripped re-run changed 0 runs (RC has no such field).
- Caveats: the label of one caption (an account name that is a band) cannot be reproduced because the 60 captions carry no account name; set size is small (precision 22 of 22 has a wide interval).
- Criterion A4 (precision not worse than the previous release): met on this set; recall fell from 0.85 to 0.74 and is not gated.

### 12.4 Second call (Story 11.8), small measurement
See `second-call-spec.md`: arm S (one-event merged call) 44 of 44 ok, arm X (multi-event) 11 of 11 posts without a missing event, core name precision 1.00 and recall 0.915 (separate call 0.876), naming stability 28 of 30.

### 12.5 Ticket prices visible on images but not returned (W4, 40 fresh posts)
- Population: posts with no stored ticket price, no price or free word in the caption, valid images (135 live posts at the time, 40 drawn by a fixed hash order, none from the 2026-11-26 sample; 8 first drawn posts were replaced because their image links had expired). RC with images, 1 run, 40 of 40 ok after retries (60 requests, 20 transient), 0 output-cap hits, average 7,908 prompt and 326 output tokens, 4 posts with no event.
- RC returned a `ticketPrice` on **0 of 40** posts. All 64 images were checked by eye: **one post shows a real ticket price that was not returned** (three ticket tiers on the last slide of a six-slide group, which RC had been sent), so the count is **1 of 40 (2.5%)**. Not counted: a price on a venue billboard, a shirt price tag on a shop shelf (the owner ruled single-product labels out on 2026-11-26), and a partly hidden banner that could not be read. One post shows "free for the public" on the poster; RC set `isFree` there.
- Together with the 2026-11-26 sample (0 of 40 missed) the count is 1 of 80. The A4 reporting threshold of two or more to trigger option B (the images variant) is **not reached**.

### 12.6 Self-reported completeness signals against lost events (offline, 2026-12-09, no model call)
- Question (owner, 2026-12-08): does the extraction already carry an indicator that a result is fragile, and does it serve that purpose? Method: `completeness-signals-analyze.mjs` over the raw answers of the gate (model `gemini-3.5-flash-lite`). Population: the 163 OK calls (A 82, RC 81) on the 11 gate posts; a call that lost events = fewer events than the post's reference count (the gate rule R4), 19 calls on 3 posts (post 1: 10, post 2: 7, post 6: 2). Adding the one extra post of the run file (14 calls) changes nothing material.
- **None of the AD-29 hints flags a call that lost events.** `minEventCount` above the events kept: 0 of 19 lost-event calls (0 of 144 others); `minScheduleCount` above an event's schedules: 0 of 19; `expectedScheduleNames` longer than the schedules: 0 of 19; `skippedItems` not empty: 0 of 19; `moreItemsLikely`: 0 of 19. Any of them together: 0 of 19. AUC 0.50 for all three counts (no information; 0.5 = chance).
- **They are rarely filled in, and when filled they agree with the answer.** `minEventCount` was returned on 3 of 19 lost-event calls and 14 of 144 others. `minScheduleCount` on every event of the call: 8 of 19 and 89 of 144. `expectedScheduleNames`: 3 of 19 and 34 of 144. The model reports a count equal to what it extracted, so when it merges events it does not know it lost any.
- `claimedItemCount` above the events kept flagged 2 of 19 lost-event calls and 0 of 144 others (1 of 158 with the extra post), but it is filled only when the post states a total, so it cannot be relied on. `confidenceScore` (re-checked): below 0.90 on 0 of 19 (1 of 144 others), below 0.95 on 0 of 19 (18 of 144 others); AUC 0.53.
- `groupingReason` on lost-event calls: `single-event` 11, `program-lineup` 6, `separate-events` 2; on the others `separate-events` 90, `single-event` 29, `program-lineup` 25. A merged answer tends to say `single-event`, but that value is also correct on posts with one event, so it is no indicator alone.
- Caveat: only 3 posts have lost-event calls, so the figures are a small sample; the point is that no signal is above chance on any of them. Consequence for FIND-261208-ja1 (flaky event count on fragile posts): the self-reported hints cannot be the check; options that need a second look (a count from two runs, a separate count call) are still open and unpriced.

### 12.7 Two kinds of lost events, and what a second look would buy (offline, 2026-12-09, no model call)
Scripts: `rerun-policy-simulate.mjs` (all combinations of the 8 runs per post and arm, exact, no random seed; `--ref stored` for the second view) and a per-call count of schedules kept. Model `gemini-3.5-flash-lite`; 163 OK calls on the 11 gate posts; every figure is averaged with equal weight per post over the posts whose reference is 2 events or more.
- **Owner question: is the merge in purely multi-event posts, or in schedules promoted to events? Both, in different posts, and they are different failures.** Calls with fewer events than the stored count, split by whether the items survive as schedules of the remaining event (**regrouped**: total schedules in the answer >= stored event count) or are gone (**dropped**):
  - Regrouped (one event with several schedules, `groupingReason` mostly `program-lineup`): three posts (a three-city tour, a two-act line-up and a three-slot programme). A: 16 calls, RC: 11 calls. The items are all present; only the unit differs (events or schedules of one event).
  - Dropped (the event is not in the answer at all): three posts (three promo packages in one caption, a six-item list, an eight-item list that is read as five every time). A: 14 calls, RC: 14 calls.
  - The same post can show both (the two-act line-up: 3 of 8 A calls regrouped, 1 RC call dropped one act).
- **The gate's reference hides the consistent cases.** The reference is A's most frequent count, so a post on which A loses events every time (the three-city tour: A gives 1 event in 7 of 7 calls, the stored count is 3) has reference 1 and counts as "no loss". RC returned the 3 events in 6 of 8 calls on that post, which the R4 rule does not credit. Against the stored production count the pooled lost-event share is 0.46 for A and 0.38 for RC (against A's mode: 0.17 and 0.18). The stored count is production's own earlier answer, not a verified truth.
- **A second run (take the larger count) helps only random losses.** Reference = A's mode: share of final counts below the reference, one call 0.166 (A) and 0.179 (RC); the larger of 2 calls 0.053 and 0.107; the largest of 3 calls 0.013 and 0.061; the middle of 3 (majority) 0.133 and 0.199 (no better, and worse on the post where the collapsed answer is the majority); "2 calls, a third only if they differ" 0.133 and 0.199. Against the stored count the larger of 2 gives 0.374 and 0.306, of 3 gives 0.343 and 0.270: the consistent losses stay.
- **A cheap trigger exists for part of it.** Re-running only when the first answer has fewer than 2 events or says `single-event`, and keeping the larger count, gives the same result as 2 calls on the two posts where one-event answers appear (0.166 -> 0.087 for A, 0.179 -> 0.107 for RC) at 1.13 (A) and 1.18 (RC) calls per post on this set, but does nothing for a post that loses one event of six (the answer still says `separate-events`). This gate set is mostly multi-event posts; the share of production posts that would be re-run (most posts have one event) is not known and would have to be read from production first.
- **Not shown by this data:** a dedicated counting call (one cheap call that only counts the events, then a re-extraction when the count is higher). It needs live calls: 11 posts x 8 runs about 88 requests plus retries, images sent, tiny output. Not run. No larger count was a made-up event on a multi-event post (0 above the reference); on the three-city tour a larger count equals the stored count.
- Reading: a code rule for the regrouped kind (one event whose schedules have different venues or dates and the caption names a series) is a different remedy from the re-run for the dropped kind; neither is built or priced.

### 12.8 R7 dissection (RC8-stage, RC-facts) and the dedicated counting call (live, 2026-12-09)
Model `gemini-3.5-flash-lite` on every line. Quota counter 255 of 440 for the Pacific day 2026-12-09 at the end (dissection 52 requests, counting call v1 93, v2 110, smoke runs included). Harness `ab-rc.ts` (arms `RC8-stage` and `RC-facts`; the eight-value stage arm was added on the owner's decision for eight stage values) and `count-call.ts`; offline scorer `count-call-analyze.mjs`.
- **Dissection (3 posts x 2 arms x 8 runs; 50 requests, 47 OK, 0 cap hits, 0 schema errors).** Events per call, post 1 (stored 3, loses events in A 4 of 8 and RC 6 of 8 calls): `RC8-stage` 3 events in 3 of 8 calls, `RC-facts` 2 of 8. Post 2 (stored 2; A 5 of 8, RC 4 of 8 right): `RC8-stage` 3 of 8, `RC-facts` 6 of 8. Post 9 (stored 3; A, RC 0 of 7 right): `RC8-stage` 0 of 8, `RC-facts` **7 of 7** (one more call ended with finish reason RECITATION and no output). **Neither half alone explains the post 1 loss**: each reproduces it about as often as A does (8 runs per cell cannot separate 4 of 8 from 6 of 8). On post 9 only the facts half reaches the stored count and the combination (RC) does not; cause unknown (interaction of the two additions, or sensitivity of that post).
- **Eight stage values:** all stage values valid on every row of `RC8-stage` (46 `event`, 8 `supporting` on post 9, none `qualification`); the model used `supporting` once per run on post 9, the answer with one event and three schedules. Cost per call: `RC8-stage` 9,866 prompt and 503 output tokens on average, `RC-facts` 10,177 and 532.
- **New failure kind:** one `RC-facts` call stopped with finish reason RECITATION (empty output, 28 s). Not seen in the 250 gate requests; the harness recorded it as a parse error. Production code must treat a call without text as failed and retry.
- **Counting call (11 gate posts x 8 runs, 88 OK of 108 requests, 0 cap hits, 0 parse errors).** The prompt is the live production grouping text plus a counting task; the first version (91 requests) answered "not an event" 8 of 8 times on a post of three promo packages that the full extraction treats as an event (PROMOTION), so its results are discarded (v1: 88 OK of 91 requests); v2 names promotions as events. v2: the count equals the stored count in 72 of 88 calls (below it 11, above it 5) and the same count was returned in all 8 runs on 9 of 11 posts. Average cost 5,215 prompt and 74 output tokens against 9,232 and 785 for the A extraction on the same posts. Where it differs from the stored count: the eight-item post (5 in 8 of 8, the extraction also says 5; 6 images were sent of the stored 8 events) and one post where it says 4 in 5 of 8 calls (stored 3, extraction 1).
- **As a detector** (each extraction call paired with each counting call; a call is flagged when the count is higher than the events kept): against the stored count 286 of 440 lost-event pairs are flagged and 0 of 864 others; against A's most frequent count every lost-event pair is flagged (152 of 152) and 134 of 1152 others (all of them posts on which A itself is consistently below the stored count, so these are hits against the stored count).
- **As a trigger** (count first; when higher than the first extraction, re-extract with the same prompt, at most 2 more calls, keep the largest count; exact, 8 runs per cell, posts with reference 2 or more): share of final counts below A's most frequent count, one call 0.166 (A) and 0.179 (RC); count then up to 2 re-extractions 0.013 and 0.061 at 2.22 and 2.29 calls per post (a counting call costs about 55% of the input and 10% of the output tokens of an extraction). One re-extraction only: 0.053 and 0.107. Against the stored count: 0.462 -> 0.343 (A), 0.377 -> 0.270 (RC). That equals always taking the largest of 3 full extractions at lower cost. It does **not** fix a post on which the extraction is consistently short (the three-city tour with A; the eight-item post): the trigger fires but the same prompt gives the same answer, so those need a different remedy (the count as a hint in the re-extraction, or a code rule), unmeasured.
- Caveats: 3 posts carry all the lost-event calls; the counting prompt was changed once after seeing a result on one post; posts with a reference of one event show no extra events from the trigger in this set; the share of production posts that would trigger is unknown. No production code, epics.md, sprint-status.yaml or gate rule was changed.

### 12.9 "Read, then structure" in two calls: call 1 reads the post, call 2 structures the text (live, 2026-12-09, first look)
Owner idea: call 1 only reads (caption + images), call 2 gets text only. Scripts: `read-structure.ts` (`--stage read`, `--stage structure --variant V1|V2`), scorer `read-structure-analyze.mjs`. Model `gemini-3.5-flash-lite`; quota counter 438 of 440 at the end of the Pacific day 2026-12-09. **Small and incomplete:** 11 gate posts, 4 runs planned per cell; call 1 42 of 44 OK, V1 38 OK, V2 37 OK, because about a third of the requests were refused with 503 "high demand" and the per-stage request cap (58) was reached; call 2 of run r uses call 1 of the same run r, so V1 and V2 saw the same transcription. Deviation from the idea as worded: call 1 returns slide texts plus an event list (name and slide numbers) instead of a raw text copy per event (no double copying; the caption is passed by code, never copied by the model).
- **Call 1 (read):** 0 cap hits, 0 parse errors; slide text averages 306 characters (longest 742), no "(more text omitted)", the number of slides always equals the images sent; 5,535 prompt and 678 output tokens on average (A extraction: 9,232 and 785).
- **Call 2 (text only, RC8 prompt and schema):** V1 (call 1's event list is given) 6,795 prompt and 1,017 output tokens; V2 (grouping left to call 2) 6,693 and 937; 0 cap hits, 0 parse errors, 0 zero-event answers, stage on every row with a valid value (75 of 75). Most of the call 2 input is the RC8 system prompt (about 6K tokens): a text-only prompt could be shorter, not measured. V1 total about 12.3K prompt and 1.7K output tokens against about 10K and 0.96K for RC alone.
- **Information loss from passing text: small.** Dates that at least half of the A calls of a post agree on are present in 97.9% of V1 answers and 100% of V2 answers (RC: 99.4%); no date appeared that no A or RC call had produced. The gate set holds no large table-style schedule poster, so the table risk is untested.
- **Where the grouping is decided matters.** Events per post (stored count in brackets), calls x events: post 1 (3): A 1x4 3x4, RC 1x6 3x2, call 1 list 3x4, V1 3x4, V2 1x4. Post 9 (3): A 1x7, RC 1x7, call 1 3x4, V1 3x3, V2 1x3. Post 2 (2): A 1x3 2x5, V1 1x1 2x3, V2 2x4. Post 6 (6): A 5x2 6x5, RC 6x8, call 1 5x4, V1 5x4, V2 6x3. Post 8 (3, three-city tour): A 1x7, RC 1x1 3x6, V1 1x2 3x1, V2 1x2 3x1. Post 3 (5, stable in A 8 of 8): V2 collapsed it to 1 event in 2 of 4 calls. Post 7 (8 stored): 5 everywhere.
- **Pooled** (posts with reference of 2 or more, equal weight per post), share below A's most frequent count / below the stored count: A 0.166 / 0.462; RC 0.179 / 0.377; call 1 event list 0.179 / 0.333; V1 0.179 / 0.324; V2 0.214 / 0.463. V1 gets the two posts that production consistently reads as one event right most of the time, loses one event on the six-item post where RC was right 8 of 8, and does not fix the tour post; V2 behaves like production (same grouping rules, same collapses) and newly collapses a post that was stable.
- **Reading, not a verdict:** the idea works mechanically (no cap hits, no zero-event answers, dates kept, fewer input tokens in call 1), and the grouping is best made while the images are visible (V1), not from text (V2). With 37 to 42 calls and three posts that carry the difference, V1 is not shown better than RC; the cost is higher than RC unless call 2's prompt is shortened. Not done: 8 runs per cell, a shorter call 2 prompt, a table-style poster, an eight-image post, the call 1 list as input to a re-extraction.

### 12.10 Visual check of the true event count on the 11 gate posts (2026-12-09, by the assistant, not owner-confirmed; no model call)

The gate reference is the most frequent A count (tie: stored count), and the stored count is production's own earlier answer. Neither is truth. The assistant looked at the images the model was sent and judged the count by the production grouping rules. Counts only, no names or captions (public repo). Judgement is the assistant's, not the owner's.

| Post | Stored | Judged | Confidence | Note |
|---|---|---|---|---|
| #1 | 3 | 1 | doubtful | one promotion with three price packages; stored 3 reads packages as events |
| #2 | 2 | 2 | doubtful | one dated event plus a later festival mentioned only in trailing text |
| #3, #4, #5, #10, #11 | 3, 3, 5, 1, 1 | not re-judged | - | no change proposed |
| #6 | 6 | 6 | firm | list slide shows six items, one poster each; a call that returns 5 misses one; the 7th image is not sent (6-image cap) |
| #7 | 8 | 5 | fairly firm | five games, each with its own date, prizepool, fee and slots (rules a and b); the cover is an umbrella, not a sixth event; stored 8 over-counts; 6 of 7 images sent |
| #8 | 3 | 3 | fairly firm | three venues in three cities (rule a); production's earlier answer of 1 contradicts it |
| #9 | 3 | 1 | doubtful | one-day occasion with three programme items (rule c); ambiguous between the rule and what the product wants to show |

Consequence for R7: the judged count differs from the stored count on three posts (#1, #7, #9), and on #8 the stored count matches the judged one while production's earlier answer of 1 does not, so "lost events" is partly an artefact of the reference. A re-gate should use these verified counts, and the doubtful ones (#1, #2, #9) need the owner's call before they become the reference.

Owner decisions on the doubtful ones (2026-12-09): #1 is 1 event (the schedule is the same), #2 is 2 events (different dates). #9 is 1 event in theory; whether the three programme items also deserve their own event cards is a product question, still open. Verified reference so far: #1=1, #2=2, #6=6, #7=5, #8=3, #9=1 (policy-sensitive).

Owner decision (2026-12-09): the gate reference for #9 is **1 event** only (not "1 or 3"). Verified reference: #1=1, #2=2, #6=6, #7=5, #8=3, #9=1. The question "when does a schedule item deserve a highlight (all rows main, or another rule?)" is open and needs a deeper look before a backlog row is written; AD-58 rule 2 (main flag) and AD-59 (highlight from typed facts, never schedule names) are the current design.

### 12.11 When does a schedule item deserve a highlight? Offline measure on stored production schedules and gate answers (2026-12-09, no model call)

Data: `private/prod-schedule-titles.jsonl` (4183 events, 5683 schedule rows, read-only query from earlier in the POC; not refreshed) and the RC/A raw gate answers. Aggregates only. Stage per row from the title rule (`stage-classifier.mjs`); a row with no title counts as `event`.

Current design (AD-58 rule 2, AD-59): the main flag only picks which row gives the card date; the highlight is composed from typed facts (prizes, promos, inclusions, free entry, speakers) and never from schedule names. So "all rows are main" cannot be the trigger: in production no event has two main rows (the model sets exactly one), while RC marks every event-stage row of a multi-row event as main (5 of 5 multi-row events in the gate answers), so main separates nothing.

| Step (production events) | Events |
|---|---|
| All events | 4183 |
| With 2+ schedule rows | 509 (12%) |
| 2+ event-stage rows with different titles | 289 |
| ...and the dates within 7 days (rule c) | 232 |
| ...and the same day | 94 |
| ...and 2+ titles still different after stripping day/session/week/number/weekday labels | 167 |
| ...and 3+ such titles | 77 |
| ...only numbered or day-labelled titles ("Day 1", "Session 2", weekdays, "week 1") | 65 |

Reading a sample of the 232 by hand: three patterns. (1) Programme items with their own names (performances, shows, talks, activities of a festival or tour package): the real highlight candidates. (2) Repetitions labelled by number, day or week: not highlights. (3) Opening hours or stage leftovers ("main event", "final") that the title rule does not catch. Pattern 1 is about 4% of all events (167 of 4183 upper bound, 77 for three or more items); pattern 2 is 65 of the 232.

Not measured: event type of these events (the stored file has no types), whether the items have their own price or registration, and whether performers sit inside the titles. Open product decision: show the item names as a highlight list (a new fact kind, not a schedule flag) or leave them in the schedule list.

Second visual pass on the five posts not judged earlier (2026-12-09, by the assistant; counts only). Correction to the table above: stored count of #3 is 5 (not 3); stored #4 = 3, #5 = 5.

| Post | Stored | Judged | Confidence | Note |
|---|---|---|---|---|
| #3 | 5 | 5 | doubtful | one brand opening five outlets in five areas, "7 days to the grand opening"; no dates on the slides; rule a2 (parallel venues) gives 5, product reading could be 1 grand opening |
| #4 | 3 | 3 | firm | three competitions under one anniversary umbrella, each with its own fee, registration code, contact and timeline (same pattern as #7) |
| #5 | 5 | 5 | fairly firm | a venue calendar roundup (rule e): five dated events on slides 2-6; 7 images exist, 6 sent; the caption mentions "music performances" that no sent slide shows, so a sixth event on the unseen slide cannot be ruled out; every circled date on the calendar is already used by the five |
| #10 | 1 | 1 | firm | one free concert on one date with named performers |
| #11 | 1 | 1 | firm | one seminar-concert with a keynote speaker and two guest stars, one date, one hall |

### 12.12 Parallel venues: one event with several locations, or several events? Production counts (2026-12-10, read-only query, aggregates only)

Owner view (2026-12-10): same brand opening at five parallel places on the same date (#3) fits five events better; the list card could show the location count and names. #3 reference = 5 (provisional, owner's leaning); #5 reference = 5 (decided).

Production, events not deleted and not merged (5988 events):

| Measure | Count |
|---|---|
| Events with 2+ schedule rows | 695 |
| ...with 2+ different location texts across their rows (one event, several venues) | 64 (about 1%) |
| ...of those, 3+ different location texts | 29 |
| ...of those, dates within 7 days | 40 |
| ...of those, all rows on one date | 12 |
| Events with 2+ geocoded rows | 618; coordinates spread over about 2 km or more: 53 |
| Posts already split into sibling events (shared first name word, overlapping dates) | 105; 48 of them with 3+ siblings |

So both forms already exist: about 64 events keep several venues inside one event, and 105 posts already became several events. The nearby and location filters read only the main schedule (`resolvers.ts`, `mainSchedulesOnly` join), so the 64 are findable by one venue each at best (BUG-261018-nyt in PR 87 says the same). The ingestion matcher already refuses to match against a sibling of the same post (`match-event-to-existing.ts` around line 184). Not measured: how many of the 105 are parallel branches versus a series on different dates, and whether the 64 are tours or parallel branches.

Owner decision (2026-12-10): #3 is final at 5 events (parallel branches of one brand on one date become one event per branch, grouped as a series; the list card shows the location count and names). Verified gate reference is now complete: #1=1, #2=2, #3=5, #4=3, #5=5, #6=6, #7=5, #8=3, #9=1, #10=1, #11=1. Caveat on #5: image 7 of 7 was never sent.

### 12.13 RC8 re-gate against the verified counts (live, 2026-12-10, model gemini-3.5-flash-lite, new API key)

Run: 11 gate posts x 8 runs of arm RC8 (the eight stage values), 90 requests (87 OK, 2 HTTP 503, 1 MAX_TOKENS cap hit), `private/rc8-gate-runs.jsonl`. A and RC are the earlier gate runs (2026-12-08), scored against the verified counts of 12.10 to 12.12 (`rc8-gate-analyze.mjs`). Rule R4 v2 (rc-gate-plan.md section 6). **Result: FAIL** (rules 1, 2, 3, 4 and 5 each missed, see below).

| | A (earlier) | RC (earlier) | RC8 (today) |
|---|---|---|---|
| OK calls | 82 | 81 | 87 |
| Fewer events than verified | 12 (0.146) | 5 (0.062) | 14 (0.161) |
| More than verified | 4 | 2 | 4 |
| Exactly verified | 0.805 | 0.914 | 0.793 |

- Rule 1 (per post): fails on post #2 (RC8 7 of 8 fewer, A 3 of 8, RC 4 of 8). Post #8 is not a failure by the rule (RC8 6 of 8 fewer, A 7 of 7), but RC had 1 of 8 and RC8 6 of 8.
- Rule 2 (pooled): RC8 14 against A 12.
- Rule 3: one cap hit (MAX_TOKENS, 8175 output tokens, unterminated JSON) on post #7 run 1: a runaway, not retried, so that cell has 7 OK calls. Rule 5: that one parse error.
- Rule 4: one OK call with 0 events (`isEvent` false, 29 output tokens) on post #3 run 1 has no schedule rows, so it is counted as "stage missing"; it is really a new kind of failure: a zero-event answer on a promotion post. No stage value outside the eight was returned; all eight values appeared (event 265, registration 24, submission 22, supporting 18, announcement 17, preparation 16, qualification 8, other 6).
- Tokens per OK RC8 call: 10046 prompt, 932 output.
- Posts #1, #9, #10, #11 are fine; #3, #4, #5, #6, #7 are as good as before apart from the two single failures. The damage is on #2 (second event in trailing text only) and #8 (three cities; A says 1, RC mostly 3, RC8 mostly 1).
- Not separated: whether RC8's lower recall on #2 and #8 comes from the eight stage values or from a different day (A and RC were run on 2026-12-08). Fisher exact on post #8 (RC 1 of 7 fewer against RC8 6 of 8) is about p = 0.04; on post #2 about p = 0.3. An interleaved RC against RC8 run today would separate them.

Counting-call trigger as an extra arm (offline, exact enumeration against the 88 v2 counting runs; `rc8-count-trigger.mjs`), fewer-than-verified share, post-weighted:

| Arm | No trigger | One re-extraction | Up to two | Calls per post |
|---|---|---|---|---|
| A | 0.151 | 0.111 | 0.098 | 1, 2.25, 2.44 |
| RC | 0.058 | 0.025 | 0.012 | 1, 2.18, 2.32 |
| RC8 | 0.159 | 0.122 | 0.099 | 1, 2.26, 2.46 |

The counting call itself equals the verified count in 75 of 88 runs (0.852) and is never below it; its 13 misses are above, all on the two policy posts (#1 promotion packages 0 of 8, #9 programme items 3 of 8). On the other nine posts it is 8 of 8, including #8 where the extraction calls mostly miss two events. The trigger helps but cannot fix posts where the extraction is consistently short.

### 12.14 Interleaved RC (six stage values) against RC8 (eight), same day (2026-12-10)

Run: 5 posts (#1, #2, #3, #7, #8) x 8 runs x 2 arms = 80 requests, all OK (no 503, no cap hit, no parse error), arms alternated per post and run, same key, same model `gemini-3.5-flash-lite`, `private/rc-interleave-runs.jsonl`, scored by `interleave-analyze.mjs` against the verified counts of 12.10. Counter 174 of 440 afterwards. It separates the stage-value effect from the day-to-day drift of 12.13.

| Post | Verified | RC fewer / exact / more | RC8 fewer / exact / more |
|---|---|---|---|
| #2 | 2 | 2 / 6 / 0 | 4 / 4 / 0 |
| #8 | 3 | 1 / 7 / 0 | **7** / 1 / 0 |
| #1 | 1 | 0 / 5 / 3 | 0 / 4 / 4 |
| #3 | 5 | 0 / 8 / 0 | 0 / 8 / 0 |
| #7 | 5 | 0 / 8 / 0 | 0 / 8 / 0 |
| Pooled (40 calls each) | | 3 fewer (0.075), 34 exact (0.850), 3 more | 11 fewer (0.275), 25 exact (0.625), 4 more |

- **The eight stage values lose events, the day does not.** Same day, same key, alternated calls: RC8 has 11 "fewer" against RC's 3 (one-sided Fisher p = 0.018 pooled; #8 alone 7 of 8 against 1 of 8, p about 0.005). On #8 (three cities) RC8 collapses to one event in 7 of 8 runs; on #2 it merges the two dates in 4 of 8.
- **RC (six values) is stable across days:** pooled fewer 0.075 here against 0.062 on 2026-12-08. The 12.13 failure is therefore RC8's, not a drift.
- **Posts #1 (more: promotion packages read as events, 3 of 8 RC, 4 of 8 RC8), #3 and #7 do not separate the arms.**
- Tokens per OK call: RC 950 output, RC8 1,020. No zero-event answer, no missing stage, in either arm on these posts.
- Not run: RC on the other six gate posts today, so RC has no full R4 v2 certificate yet (on the 12-08 data RC passes the pooled rule: 5 against A's 12; per post only #2 is near A+1).

Check added the same day (owner question: did lost events come from rows relabelled `qualification` or `supporting`?): **no.** Of the 24 RC8 calls with fewer events than verified (13 in the gate run, 11 in the interleave run) none used `qualification` or `supporting`; every row was stage `event`, and the loss is a grouping choice (`single-event` or `program-lineup` instead of `separate-events`; #8 and #2). RC8 used the two extra values on only 11 of 86 gate calls, on post #4 (qualification 8, supporting 6 rows) and #9 (supporting 12 rows), and none of those calls lost events. The earlier suspicion that the wording of the two new values steers the model toward "one occasion" is therefore not shown by the stage labels; it remains an untested guess about the prompt text (the RC8 stage description says a supporting item is "a side programme of the same occasion"). In the six-value RC schema there is no field that records a qualification or supporting subtype on an `event` row.

### 12.15 Path A offline: merge a qualification or supporting sibling event into its origin event in code (2026-12-10)

Question (owner): with six stage values, can code merge qualification and supporting events into their origin event, outside the model? Offline only (no Gemini request, read-only prod), `path-a-measure.mjs`; real titles stay in `private/path-a-prod-firings-V2.txt` and `private/prod-sibling-events.jsonl`. The rule: an event whose NAME the v1 title rule calls qualification or supporting is merged into the one other event of the same post whose name is not such a name, if its dates lie inside the parent's span (V1, V3) or within 3 days of it (V2, V4), the venue is not different (V1 to V4), and optionally the names share a content word (V3, V4). No ambiguous parent is merged.

- **The title rule cannot find the two kinds.** On the 260 hand-labelled title rows (v1 rule): qualification precision 0.38 (6 of 16 predicted), recall 0.86; supporting precision 0.13 (3 of 23), recall 0.50. 29 of the 39 rows the rule calls qualification or supporting are hand-labelled `event`. Words such as workshop, talkshow, semi final and babak are normal event titles.
- **Prod: 239 posts hold 2 or more live events (1,161 events).** The rule names only 30 of these events as qualification or supporting. Merges made: V1 12 (12 posts), V2 14 (13 posts), V3 8, V4 8.
- **Reading the 14 V2 merges (assistant's judgement, not the owner's):** 3 are right (a talkshow of a run event, a workshop of a market; one of the three is a duplicate row of another), 9 are wrong (peer events of one umbrella merged into each other: a fun walk and a closing concert of one anniversary, two different workshops, a face-painting event and a holiday workshop, an audition and an unrelated final; six of the nine are one cluster of duplicate prod events), 2 are doubtful (a talkshow after a challenge's end date, a workshop at an expo). Precision about 3 of 14 (0.21), at best 5 of 14. The shared-name-word variants do not help: events of one umbrella share words but are peers, not children.
- **Gate posts (345 raw answers of A, RC and RC8, 281 usable on the 11 gate posts):** the rule fires 0 times in all four variants. It would neither repair nor damage the counts of #2, #3, #7, #8.
- **Reading:** a title-only merge in code is wrong in about four of five cases and finds about three true cases in 239 multi-event posts. A wrong merge hides an event, which PRD 3.20 treats as worse than a missed group. Not recommended as a merge. The sibling events stay separate and can be linked by Related Events (exists on master, grouped by post) or by an Event Group (planned, PR 87).

### 12.16 Can the core event name detect event groups? (2026-12-10)

Question (owner): use `coreEventName` (planned, AD-60 second call) to detect event groups (PRD 3.20 of PR 87: series, programme). Live, text only: 146 live prod events (set P: 57 events of 20 posts holding 2 to 7 events; set X: 89 events of 60 pairs of one account, different posts, non-overlapping dates, name word overlap 0.25 to 1.0 plus 10 unrelated pairs), chosen by hash order, not by reading. Prompt = the final second-call text (`merge-call-v2.ts --arm C --set`), model `gemini-3.5-flash-lite`, 146 requests plus 48 repeats and 4 retries (counter 204 of 440). Gold labels (P same family, G programme sibling, N unrelated; 37 doubtful pairs kept apart) were written before any output, from names, dates and places only, by the assistant, not the owner (`private/core-name-group-gold.mjs`, `private/group-gold-sheet.txt`). Scorer `core-name-group-analyze.mjs`. 131 pairs, 94 confident (50 P, 9 G, 35 N).

| Link test | Source | Same family linked | Programme linked | Unrelated linked |
|---|---|---|---|---|
| name equal | raw name | 11/50 | 0/9 | 0/35 |
| name equal | core name | 18/50 | 4/9 | 0/35 |
| one name's words inside the other's (2+ words) | raw name | 23/50 | 0/9 | 0/35 |
| one name's words inside the other's | **core name** | **42/50** | 6/9 | 0/35 |

- **Core name roughly doubles recall over the raw name** (inside test 0.46 to 0.84), and nothing unrelated is linked by either. Programme siblings do get linked (their core name is the umbrella: "Umbrella - Activity" posts give the same core name), so equality alone cannot be the series test.
- **A code rule separates them.** Kind of a linked pair: activity-of-event when either activityType is race pack, registration, announcement, technical meeting, awarding or side activity; programme-or-duplicate when dates and place are the same; otherwise series. Result: pairs called `series`: 35 of 35 gold P (inside test) and 13 of 13 (exact core name); no G and no N called series; the 5 G pairs linked by the inside test fell into activity-of-event (4) or programme-or-duplicate (1). In-post: all 4 programme posts with equal core name (same date, same place) are programme-or-duplicate; the one in-post series pair is series.
- **Misses (8 of 50 with the inside test):** the model keeps the city in the name for one roadshow while another roadshow drops it; an edition written as a Roman numeral against a digit; episode titles stay in the name of a talk series; a different word order. Code cleanup (strip the place, episode and edition words) and the dedup scoring's name similarity are the fix, not the model.
- **Stability:** 46 of 48 repeats give the same core name, 47 of 48 the same activity type. Activity types over 146 events: NONE 119, SIDE_ACTIVITY 11, OTHER 9, RACE_PACK_COLLECTION 4, REGISTRATION 2, ANNOUNCEMENT 1.
- **Limits:** small set (the pairs come from a few clusters: a mountain run, a running series, a coffee week); gold by one reader; 37 doubtful pairs (2 of them linked by core name). Not measured: pairs where a post's events are branches of a shop (set P has one roadshow post), programmes whose title does not use the "Umbrella - Activity" form, cross-account series.
- **Verdict:** `coreEventName` plus `activityType` plus date and place is enough to detect series and tell them from programmes in code on this set, with a "part of" link for the loose match and a collapse only on an exact core name. A wrong link here would show "part of ..." and never hides an event, unlike the title merge of 12.15.

### 12.17 Formal RC gate (six stage values), rule R4 v2: PASS (2026-12-10)

Run: RC on all 11 gate posts x 8 OK calls = 88 OK calls today: 40 from the interleave run of 12.14 (posts #1, #2, #3, #7, #8) and 48 from the formal run on the other six posts (`private/rc-formal-gate-runs.jsonl`, 90 requests of which 42 were HTTP 503 and retried; the model was overloaded for about half of the requests). Model `gemini-3.5-flash-lite`, same key. A comes from the earlier gate file (2026-12-08, 82 OK calls, cross-day, model drift not controlled). Reference = verified counts (12.10). Scorer `rc-formal-gate-analyze.mjs`. Counter 294 of 440 after the run.

| Measure | A (12-08) | RC today | RC (12-08) |
|---|---|---|---|
| OK calls | 82 | 88 | 81 |
| Fewer than verified | 12 (0.146) | **3 (0.034)** | 5 (0.062) |
| More than verified | 4 | 3 (all on #1) | 2 |
| Exact | 0.805 | 0.932 | 0.914 |

- **Per post (rule 1):** RC fewer-than-verified is at most A's on every post: #2 2 against 3, #6 0 against 2, #8 1 against 7, all other posts 0 against 0. No post fails. Eight of eleven posts are 8 of 8 exact in RC today (#3, #4, #5, #6, #7, #9, #10, #11); the others: #1 5 of 8 (3 more), #2 6 of 8, #8 7 of 8.
- **Pooled (rule 2):** RC 3 against A 12 (rates 0.034 against 0.146).
- **Rule 3, 4, 5:** zero output-cap hits, `stage` present on every row with a value among the six, no parse errors in 88 OK calls. No zero-event answer (the RC8 failure of 12.13 did not occur).
- **Stage values seen:** event 281, submission 32, registration 24, announcement 21, preparation 16, other 5.
- **Not gated, reported:** #1 returns 3 events in 3 of 8 calls instead of 1 (promotion packages read as events). Same post, more than verified: A 4 of 8, RC 12-08 2 of 8, RC today 3 of 8, RC8 4 of 8, so it is a known fragile post in every arm, not an RC regression. Tokens per OK call: 10,071 prompt, 935 output.
- **Caveats:** A is from another day; 8 runs per post; images beyond the sixth are never sent (#5, #6, #7: image 7); 42 of 130 requests were 503 and are not counted as "fewer".
- **Verdict:** RC (six stage values, production request plus stage, typed facts, speaker item, no `evidence`, main flag derived in code) passes the gate. R7 is decided by the owner; the recommendation stays six values, no migration, no AD-58 amendment.

### 12.18 Counting-call trigger re-run on RC today, and the image cap (2026-12-10)

**Counting-call trigger (offline, `rc8-count-trigger.mjs` with the RC calls of 12.17 as the extraction draws, the 88 v2 counting runs, verified counts):**

| RC | Under verified | Over verified | Exact | Calls per post (gate set) |
|---|---|---|---|---|
| no trigger | 0.034 | 0.034 | 0.932 | 1 |
| up to 1 re-extraction | 0.007 | 0.055 | 0.938 | 2.15 |
| up to 2 re-extractions | 0.002 | 0.069 | 0.930 | 2.25 |

A free trigger (re-extract when the first answer has fewer than 2 events, keep the larger count): under 0.007 and over 0.055 at 1.36 calls per post (K=1), 0.002 and 0.069 at 1.68 (K=2). The trigger gains 3 points of "under" and costs 2 to 3 points of "over" (the counting call and the free trigger both push post #1, promotion packages, upward); the exact share stays flat. **Exposure in production:** of 6,701 prod posts that hold events (last 240 days) 6,463 (96.4%) have one event, 238 have two or more. Any trigger that fires on single-event answers or adds a counting call to every post roughly doubles the extraction calls for all posts to help the 3.6% of multi-event posts. Not adopted as a default; it stays an optional pipeline add-on that changes no output schema.

**Image cap (a configuration, not prompt text):** production sends the cover plus `MAX_CAROUSEL_IMAGES` slides (default 5, so 6 images); the moderator re-extract path allows 10 (`REEXTRACT_MAX_CAROUSEL_IMAGES`). Prod, posts with events, last 240 days: 374 of 6,701 (5.6%) list 7 or more images; of the 238 multi-event posts 39 (16%) do. Live probe: RC with all 7 images on gate post #7 (slide 7 downloaded; the links of #5 and #6 had expired): 8 of 8 calls return the verified 5 events, same as with 6 images (8 of 8); prompt tokens 13,784 per call. One post only; no evidence that slide 7 matters there. `ab-rc.ts` got a `--max-images` option for this probe.

**Prompt fingerprints** (sha256 of system text and response schema, first 16 hex; `rc-fingerprint.ts`, stable across builds): A main call `1086e3bc5013ae4a+8f6671062ec1b35d`; **RC main call `85f1129049f7bb5d+7df66da1030dea3f`** (system 26,189 chars, schema 3,305 chars, maxOutputTokens 8192); second call arm S `964dd6426f473569+67b952d6da36fd1a`; arm X `17cc05919e6cf153+ff0ba84580594f77`.

**Gold label triage (2026-12-10).** The 37 doubtful pairs of 12.16 were re-read with caption evidence (not with model output). 32 were resolved: P06 same promo for four units of one resort becomes P; P08, P11, P12, P14, P18, P19, P20 (programme items of one mall or fair day, two offers of one brand) become G; X03 becomes P; X29 and X39 become N. Three questions stay with the owner (P05 weekday runs of one running club, P13 two stops of one broadcaster's tour with different names, X42 men's and women's editions of one movement; 5 pairs, kept out of the score). Rule used for the boundary: G is a programme item with its own attraction or audience, P is another occurrence or an administrative phase (race pack collection, registration, bib transfer) of the same event. Re-scored (core name, one name inside the other): same-family linked 42 of 57 (0.74), programme linked 7 of 32, unrelated linked 0 of 37; pairs called `series`: 35 of 35 same family, 0 programme, 0 unrelated; exact-core collapse: 13 of 13. New miss class: a unit or product name in front of a shared promo name ("<unit> Special New Year Offer", 6 pairs): the containment test fails, so the link test needs a shared multi-word promo part as well. The labels were changed after the first scores had been seen, so these numbers are less blind than the first ones.

**Owner answers on the doubtful pairs (2026-12-10).** P05 (weekday runs of one running club) = G and P13 (two stops of one broadcaster's tour with different names) = G. P06 (same promo for four units of one resort, same place and same dates) stays P and the product rule is **one card, because place and dates are the same**. X42 (men's and women's editions of one movement): re-checked against the posts, both are trend reels with no event details (one caption is a hashtag and a short phrase; the other says "Comment ... to join" with no date; the women's event has no schedule row, the men's has one on the day after the post's UTC date, which is the same day in Jakarta). It stays out of the score (not a dated event). Re-scored: same-family linked 42 of 56 (0.75), programme linked 7 of 36, unrelated linked 0 of 37; pairs called `series` 35 of 35 same family; exact-core collapse 13 of 13; 2 pairs (X03, X42) remain unscored.

### 12.19 How often one post becomes several events that look like tiers of one offering (offline, 2026-12-11)

Question (owner, about P06): is "same offering, several units or categories, same place and dates" common enough to change the prompt? Data: the 2026-12-10 production export of multi-event posts (239 posts, 1,161 events; no Gemini, no new prod query beyond P06's own grouping reason). Method: compare each event's main schedule (start..end dates, place string normalised), then classify by event names only (captions not read, so this is a rough count).
- 239 multi-event posts of about 6,700 posts with events (3.6%). 51 share the same dates and the same place string; 57 share the dates but differ or lack the place string; 17 share only the place.
- Tier-like (one offering split by category, distance, class or unit): about 10 of the 51 (tournament classes, race distances, one resort promo) and about 11 more in the 57 (race distances, competition classes, age groups). About 20 posts, 0.3% of posts with events.
- Promo-package-like (the P06 pattern: several named offers or units of one promo): 4 posts (P06, two mall or park promo posts, one restaurant promo with three set menus), 0.06%.
- The rest, about 40 of the 51 and most of the 57, are programme items (competitions or activities under one umbrella), duplicates (2 posts), or unrelated co-located events.
- Production reason stored for P06's post: `separate-events` (extraction rule a). The prompt deliberately splits categories that have their own registration (rule d says not to merge multiple disciplines or categories), so the dominant tier-like case is race and competition categories, not product promos.
- Limits: names only, place string equality misses spelling variants, one export date, no check of how many slides carried the unit names.

**Type and category as a discriminator (offline, 2026-12-11, 1,161 events of 239 multi-event posts; stored types and categories, no Gemini).**
- Runs and rides are stored as type COMPETITION with category SPORTS_AND_FITNESS (all 5 run or ride posts), the same as badminton tournaments. The type has no participatory-versus-competitive value, so it cannot separate them.
- Rule "every event COMPETITION and SPORTS_AND_FITNESS, same dates": 22 posts (15 tier-like, 7 other: duplicates, esports, kickboxing, a tournament's semi-finals). It catches 12 badminton or tournament posts as well as the runs.
- Rule "same, and every name has a distance or run word": 6 posts, 5 tier-like runs and rides, plus one duplicate pair with the same name. None of the 40 programme-contest posts (kids' contests, school fests) is caught: they are family, arts or education categories.
- Rule "every event PROMOTION, same dates": 12 posts, 4 promo-package posts, 1 run, 7 others (a run plus a yoga class, three restaurants, shop branches, cinema branches). Adding "same place" removes the branch cases, not the run-plus-yoga cases.
- Not measured: whether a model can label participatory versus competitive; a text-only label in the second call would leave the frozen main prompt untouched but still needs the AD-61 gate.

### 12.20 Structural tier merge, offline (2026-12-11)

Owner decisions that set the test: a tier is the same activity at another distance, package, size or time window (3K and 5K); a competition split by what is contested (band, pantomim, dance) stays separate events; badminton tournament classes (level, gender, singles or doubles) stay separate events; the planned `PriceTier` becomes `EventTier` (kind `VARIANT`, `TIME_WINDOW`, `OTHER`; price optional); vendor and sponsor registration gives no public card date.
- Test (names only, no Gemini): all events of one post share the text before " - " or ":" (the umbrella), every remaining part contains a closed-class token (distance such as 5K or 10 KM, laps, half or full marathon, package word such as Gold or Early bird, booth size such as 3x3), the main schedule dates are the same. Place check optional.
- Result on the 239 multi-event posts of the 2026-12-10 export: 6 posts collapse; all 6 expected tier posts caught (6 of 6: four runs, one ride, one track event); 0 wrongly collapsed with or without the place check. Not caught: promo packages and units (P06's units, Festive A/B/C, promo variants), because their variant part has no closed-class token; the 40 programme posts and the tournament posts are untouched.
- Limits: the token list was written after seeing these posts (not blind); it needs the "Umbrella - Variant" naming, so a run named without a separator is missed; the umbrella here is a name proxy, the planned `coreEventName` from the second call would replace it; code builds the merged event's tiers (label = the variant part, price = that event's own option or ticketPrice), because the per-event tier call sees each variant as a separate event and writes no tier for it (corrected 2026-12-11; owner decision Q4).

### 12.21 Second call v3: registrationAudience, tier VARIANT, vendor and sponsor audiences (replay, 2026-12-11)

What changed against the second call of Story 11.8 (v2, arms S and X; `merge-call-v3.ts`, a new file): tier `kind` `CATEGORY` becomes `VARIANT`; tier `audience` gains `VENDOR` and `SPONSOR`; two or more named variants without a price are options; new per-event `registrationAudience` (PUBLIC, VENDOR, SPONSOR, MIXED, by the post's call to action). Main prompt untouched. Fingerprints (system+schema, 16 hex): S `76f66184e61f616e+7e78cd2e153b82ec`, X `df3f478a7717790c+499cd17302e245fa` (v2: S `964dd6426f473569+67b952d6da36fd1a`, X `17cc05919e6cf153+ff0ba84580594f77`). Model `gemini-3.5-flash-lite`, one request at a time, 3-post smoke first, about 170 requests in total (the A/A control included).
- **Sets (private, drawn from production, text only):** 59 new posts (19 vendor or sponsor call posts, 15 hard negatives that mention tenant, booth or sponsor in passing, 10 market posts, 15 run posts) and the 55 posts of the v2 measurement (44 one-event, 11 multi-event). Gold for `registrationAudience` written from the captions before any v3 output.
- **registrationAudience:** confident gold 39 of 40 exact. Vendor call recall 10 of 10. Posts wrongly non-PUBLIC: 0 of 29. The one miss: a public event announcement with a tenant call section, labelled VENDOR instead of MIXED. Four public events with an "open sponsorship" footer (gold MIXED or PUBLIC accepted): MIXED, PUBLIC, SPONSOR, MIXED. On the 55 old posts: PUBLIC 97 of 97 events. Zero cap hits; 152 output tokens on average (v2 154).
- **Tiers (run posts):** every post whose caption lists distances or categories (6 of 6) got VARIANT tiers (priced or unpriced); 5 of 5 run posts without variants got none. Three posts first labelled "negative" by the assistant were wrong labels (their captions list 3K and 5K, ten-kilometre classes, or 3, 5 and 7 km); the labels were corrected after the output was seen, from the captions, so this part is less blind. A post with gender-split classes inside one run got them as VARIANT tiers (decision 9 says such classes are separate events only when the main call splits them; here the post is one event). **Not covered:** VENDOR and SPONSOR tiers (no vendor call post in the set states a booth or sponsorship price), prices read from images.
- **Regression against v2 on the 55 old posts:** one-event, v3 against the v2 baseline: same emit decision 44 of 44, same amounts 42 of 44 (one is a price formatted differently, one is a price range now split into two options with the same label, so code must handle a repeated label), same first location keyword 53 of 56, same core name 39 of 44, same activityType 39 of 44. **A/A control (the v2 prompt run again on the same posts):** core name 40 of 44, activityType 39 of 44, amounts 44 of 44. So the core-name and activityType differences of v3 are inside the model's own repeat noise. Multi-event (53 events): v3 against v2 core name 51 of 53 (noise 51 of 53), activityType 45 of 53 against noise 51 of 53; the extra differences are four events of one programme post moving from OTHER to SIDE_ACTIVITY (both are not NONE, so the Event Groups kind rule is unchanged), plus two other flips.
- **Verdict (assistant, not yet a gate pass):** no regression beyond noise on naming and locations; registrationAudience works on the sample. Open before the gate counts: a blind check on a fresh set (the 19 vendor posts were all used), a vendor or sponsor tier example with a stated price, and the repeated-label rule in code. Event-level audience cannot say which registration schedule is the vendor's one; with MIXED the code needs a rule (suggestion: a registration schedule counts as vendor only when audience is VENDOR or SPONSOR, never for MIXED or PUBLIC; the public event-day schedule is never affected).

### 12.22 Per-event tier call v3 and fictional vendor and sponsor posts (replay, 2026-12-11)

The per-event tier call for multi-event posts (`tier-call-event.ts`) was missed by the v3 second-call test of 12.21. New file `tier-call-event-v3.ts` (v2 untouched): the same wording changes as the S and X arms (kind VARIANT, audiences VENDOR and SPONSOR, unpriced variants), plus "the events of the list themselves are never options". Fingerprint (system+schema, placeholder events): `b1c3e3ce67c8617f+bfacd2f54dd6ec37` (offline: `npx tsx tier-call-event-v3.ts --dry-run true`). About 35 requests.
- **Regression on the 10 multi-event posts of the v2 measurement** (v3 against the old run 1; old run 1 against old run 2 was identical on 10 of 10): same emit decision 9 of 10, same amounts 8 of 10. Both differences are benign: one post lost five duplicate "free ticket" options (one per event); one post lost an extra "extended deadline" option that repeated the second batch.
- **16 real multi-event posts** (race and ride distances, programme contests, tournament classes): 14 returned no option, one returned the priced two-batch tickets of each contest, one returned two priced registration windows. No unpriced option copied from an event name (junk risk 0 of 16).
- **Fictional vendor and sponsor posts** (`tier-v3-synthetic.jsonl` holds the one-event captions; no real data): booth fees come back as VARIANT with audience VENDOR, sponsorship packages as SPONSOR with a price, the visitor ticket as PUBLIC; `registrationAudience` MIXED where visitors and tenants or sponsors are both addressed, VENDOR for a tenant call whose visitors only enter free; a run post with distance prices plus a booth fee gives three PUBLIC distance tiers and a VENDOR booth option, MIXED. These captions are clean and easy; they prove the schema path (a vendor or sponsor tier with a stated price), not recall on messy real posts.
- Limits: 10 old posts plus 16 real ones is small; no blind fresh set; prices from images are not covered.

### 12.23 Second call v4: participationMode (replay, 2026-12-11)

Owner decision of 2026-12-11: `participationMode` decides merge or separate (compete = separate events; move and spend = tier, one event). New per-event field in the second call (`merge-call-v4.ts`, a new file: v3 plus the field; arms S and X). Values: compete, move, enjoy, learn, spend, other; defined by what the people who come DO (compete only when winning or ranking is the point; a fun run or ride with prizes or a timer is move). Fingerprints (system+schema, 16 hex): S `3bd6da4070ff18cb+159dd9255bc2d937`, X `fcab594fe65d8479+198d082ed20a5fa7`. Model `gemini-3.5-flash-lite`, one request at a time, small smoke first. The daily request counter reached 418 of 440 on this run, so no further replay is possible on this key until the next Pacific day.
- **Set:** 24 multi-event posts that decide merges (6 run or ride posts, 4 promo-unit posts, 12 contest or tournament posts, 2 mixed posts left unscored), two runs each; plus the 55 posts of the earlier measurement and the 59-post set of 12.21 for regression and distribution. Gold: the expected mode of every event of a post, written at post level before any v4 output (so it is coarse).
- **Accuracy (168 scored events over two runs):** 157 exact. compete 100 of 108, move 29 of 32, spend 28 of 28. Errors: finals of a badminton tournament and four kids' contests of one school fair read as enjoy (some of these are arguable and the gold is coarse); a workshop inside a contest fair read as learn (correct, the gold was wrong); in two runs the same post's "5K Race" event read as compete next to a "Fun Run" event read as move, and one 200 km ultra cycling event read as compete. Adjusting only the clearly arguable gold items leaves 7 errors of 168 (96 percent).
- **The dangerous direction did not occur:** a compete event labelled move or spend (which would merge a contest) 0 of 108. Every error runs towards "separate". Stability run 1 against run 2: 104 of 111 events the same mode; 18 of 22 posts gave all their events the same mode.
- **Shared core name inside a tier family: only 2 of 10 posts.** The units of a run or promo post get different `coreEventName` values (for example one per distance, or the unit name inside the promo name). So the merge cannot require an identical core name. The structural umbrella (text before " - " or ":", or a shared multi-word part of the name) stays necessary, and the mode is an extra condition: tier merge needs the structural test AND the post's events agreeing on mode move or spend (use the majority mode; one event reading compete among move events must not block the merge).
- **Regression against v3:** one-event posts (43): core name 37 (v3 run against the v2 baseline gave 39 of 44, and an A/A rerun of v2 gave 40 of 44, so this is near noise but at the low end), activityType 40, registrationAudience 43, emit decision 43, amounts 42. Multi-event (53 events): core name 50, activityType 49, registrationAudience 53. No cap hits. Distribution on the 57 one-event posts: spend 21, move 17, enjoy 12, learn 5, compete 1, other 1.
- **Not covered:** a blind fresh set; the promo-unit case whose names share only a one-word prefix (a promo post with three different promo types of one brand reads as spend, but whether those are tiers is a product call); modes other than compete, move and spend have almost no gold; request budget exhausted for today.

### 12.24 Blind gate for the second call v4 (2026-12-12)

Plan and pre-registered criteria: `blind-gate-plan.md`. Sets (gitignored): 78 real one-event posts that appear in no earlier set, sample, gold or measurement (12 logistics events, 2 registration-closing, 10 learn, 12 contest, 12 run with two or more distances, 12 spend, 10 enjoy, 8 other) and 14 fictional multi-event posts, with the gold written before any v4 output. Prompt fingerprints unchanged (M4-S `3bd6da4070ff18cb+159dd9255bc2d937`, M4-X `fcab594fe65d8479+198d082ed20a5fa7`). 184 requests, 0 failed, two runs each, a new API key (fresh allowance).

- **No unseen real multi-event posts exist** (241 in production, every one listed in the 2026-12-10 measurement) and only 19 one-event vendor-call posts in all of production (all used earlier), so the merge guard ran on fictional posts and the real merge test is a later shadow run (switch off, log what the merge would do, label a sample before reading the log).
- **GUARD 2 (nothing hidden by mistake): passed.** Of 64 non-logistics posts, 0 were read as a hideable activity type in either run, including the 9 trap posts (a main event whose caption pushes registration, mentions a technical meeting or shows a race pack). The 14 logistics and registration-closing posts were recognised as a hideable type 14 of 14 in both runs, with the exact type 14 of 14. Seven non-logistics posts were typed SIDE_ACTIVITY (a contest or session inside an expo, a webinar), correctly never hidden; two of them flipped to NONE or OTHER in one run.
- **GUARD 1 (a contest never read as move or spend): failed on one of 12 posts, in both runs.** A makeup competition named as such in the title, posted under a caption that promotes the wedding expo around it (vendors, couples), was read as spend; a second post of the same competition whose caption is about the competition read compete in both runs. It is a single-event post, so no merge is involved, but it shows that the mode follows the caption's tone although the prompt says to judge from the event itself.
- **GUARD 3 (no wrong merge on the fictional posts): passed with a same-place condition, failed without it.** With the PRD 3.7 rule plus "the schedules' locations are equal", 0 wrong merges in both runs; without the place condition one run held in three cities on the same day is merged (each variant part carries a distance token). 5 of the 6 expected merges happened; the sixth (sponsorship packages of a music festival) was read enjoy instead of spend and is not merged (a safe miss; its registration audience was SPONSOR in both runs). The probe (a fun run next to an elite race with prize money) merged under the half rule.
- **Mode accuracy on the 60 scored real posts:** strict 53 (88 percent), with the acceptable alternatives 56 to 57 (93 to 95 percent). Outside the alternatives: the contest above (spend), a cinema promo day and a karaoke promo (both read enjoy: a miss in the safe direction). Two ultra trail posts whose categories all have podiums were read move in both runs (the gold allowed it); under the half rule their categories would therefore merge as tiers, which is the opposite of what was assumed for a run with no casual category.
- **Tier list on the 11 scored run posts: 8 as expected.** The three that returned no VARIANT tier list two to five distances in the caption but state no price; every run post that states prices returned its variants. A recall gap, not a safety issue (a multi-event merge builds its tiers in code).
- **Stability run 1 against run 2 (78 posts):** core name 75, activityType 76, participationMode 75.
- **What this changes:** the prompt candidate v4 can be frozen as it is. The residual contest risk is handled in code, not in a v5: the tier merge never merges an event whose name contains a contest word (lomba, kompetisi, competition, contest, tournament, turnamen, championship, kejuaraan, cup, league; not "race", which would block "5K Race"). The same-place condition and the age and gender class tokens are added to the merge rule. For events whose registration audience is VENDOR or SPONSOR the mode is taken as spend for the merge. All of these are code rules and need no new prompt gate; the merge switch stays off until the shadow run.
- **Not covered:** a blind real multi-event set and registrationAudience on real posts (no unseen data); noisy real captions in multi-event posts; image-only prices.
