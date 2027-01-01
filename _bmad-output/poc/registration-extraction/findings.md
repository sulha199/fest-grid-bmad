# Registration, CTA and highlight extraction: POC findings (2026-11-20)

Shortened.

## 1. Recommendation (short)

## 2. Existing data (7A, production, active events only)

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

## 4. Deterministic phone detector and scrubber (7B.1, 7B.2)

`scrub-contact-data.ts` strips numbers, emails, `wa.me` and group URLs from free text. Names cannot be scrubbed deterministically.

## 5. Gemini trial (7B.3-7B.6)

### 5.1 Highlight (D12)

### 5.2 Registrations

### 5.3 Privacy leaks despite the instruction

- The scrub runs on every free-text field as a backstop. `url` must be dropped for non-LINK channels, and labels for phone channels must come from a closed role list, never a person's name.

### 5.4 Message template, abuse cases, injection

Guards needed before any template ships: length cap, reject URLs and any digits, reject money/OTP/transfer words, preview before opening, the existing report path.

### 5.5 D4 multi-event attribution

D4 stays "attach a contact only when the post yields exactly one event".

## 6. Decisions the data contradicts or qualifies

## 7. Owner decisions and remaining inputs

Decided by the owner on 2026-11-20:
1. **Caption retention (decided):** curator accounts already have their caption cleared. Extend it: blank `posts.content` **30 days after the event has expired**, for all accounts. Consequences for correct-course:
   - D2 changes from "phone deleted at event end + 1 day" to two clocks: the structured phone on the registration option goes at event end + 1 day, the raw caption at expiry + 30 days. The user-facing trust line must say "the contact stays in the original post for up to 30 days".
   - A post feeds several events (AD-30 M:N): blank it only when every linked event is past the 30 days.
   - After blanking, AD-40 re-extract preview cannot run on that post. State this in the story.
   - The unread `UNPROCESSED_PAYLOAD_RETENTION_DAYS` setting must be fixed in the same epic, or the number survives in raw payloads.
   - Plan for a one-off backfill of already-expired posts.
2. **Business, venue and shopper lines (decided):** they **do** get a WhatsApp/phone CTA, with a correct label. The label must name the role ("Reservation", "Customer service", "Contact seller", "Register"), not a person: the label set is closed (enum plus a free-text fallback), and a deterministic check must reject a name-like label.

## 8. Reproduction

## 9. Follow-up POC, 2026-11-21: registration window, multi-event A/B with images, QR decoding

### 9.1 Registration windows: do not ask the model for them

### 9.2 Multi-event A/B with real images (11 multi-event posts x 6 runs, 8 single-event controls x 2, interleaved, arm order rotated per run)

### 9.3 QR codes in post images

### 9.4 QR purpose: what the model does with the poster text

### 9.5 What this changes in the recommendations

### 9.6 Not measured

## 10. Stage enum and price tiers in extraction, 2026-11-21

### 10.1 Stage

### 10.2 Tiers (arm E)

### 10.3 What this changes

### 10.4 Title rule against hand labels (offline, no model call), 2026-11-21

## 11. Highlight from typed fields, placement of new instructions, separate stage call, 2026-11-22

### 11.1 Live posts with images (53 posts, 1 run, arms A, G-end, G-inline)

### 11.2 Placement: end versus inline

### 11.3 Composer quality on captions (37 captions, F-end and F-inline)

### 11.4 Separate stage call (text only, run 2 on 60 events, 295 calls in total)

### 11.5 What this changes

### 11.6 Composer fixes, 2026-11-22 (offline re-score of the same replay output, no model call)

### 11.7 Tiers as a separate text-only call, with audience and conditions, 2026-11-22

- **Quota note (2026-11-22):** the daily limit (500) was reached while `quota-budget.mjs` counted 371. About 130 requests are unaccounted for: either the client retries inside one counted attempt, or the key is also used elsewhere. If it is shared with production, today's extraction there is affected until the reset.

### 11.8 Owner label review and composer fixes, 2026-11-23 (offline; no model call)

- **Owner policy:** a person's name that the poster presents as the draw (performer, speaker, coach) is a valid highlight. It is not a privacy matter and needs no credential keyword; the earlier idea of gating names on a word such as "professional" or "certified" is withdrawn (the claim sits in the poster, not in the caption the composer reads, and a gate would hide the speakers of a post that shows names only).

### 11.9 Stability of the tier call, and the tier call with images, 2026-11-23

### 11.10 Tier call per event on multi-event posts, 2026-11-23

### 11.11 Cover slide per event on multi-event carousels, 2026-11-23

### 11.12 Location keywords and tier as one call, 2026-11-24

### 11.13 Slide map with the event names of a production-like extraction, 2026-11-24

### 11.14 Timeline poster with struck-through dates, 2026-11-24

### 11.15 Composer on captions it was not fitted on, 2026-11-24

### 11.16 Owner label review, price-hook highlight, no-figure promos, quota counter lock, 2026-11-24

- **Quota counter (the 2026-11-22 gap of about 130 requests):** `quota-budget.mjs` read the count, waited up to 4.2 s for the pacing, then added one and wrote it back, with no lock. Two replay processes at the same time (an orphan of a stopped job is documented in findings 10, and the 2026-11-22 queue had an autostart chain and a hand-started one) read the same count, so increments were lost and the pacing was not shared. That is one plausible cause; the other two (the SDK retrying inside one counted call, the key used by another tool) were not tested. Fix: the read, wait and write now run under an atomic lock; three processes of 40 claims each give exactly 120. No unlocked control was run. To settle the rest, compare the counter with the usage page of the key's project at the end of a day.

### 11.17 Composer on a fresh caption set, 2026-11-24

### 11.18 Tiers on long carousels (the stepped path), 2026-11-25

### 11.19 Pairing a registration button with a price tier, 2026-11-25

### 11.20 OCR instead of the slide-map model call, 2026-11-26

### 11.21 A core event name for matching activity items, 2026-11-26

### 11.22 What the tier call reads: caption, stored price strings or images, 2026-11-26

### 11.23 Merging the slide map into the per-event tier call: dropped on the agreed stop rule, 2026-12-13

### 11.24 OCR on slides for phone numbers and for the slide index, 2026-12-13

## 12. Release candidate (RC) gate, 2026-12-07 to 12-08

### 12.1 Event-count part (part A, 12 posts, A against RC, 8 runs planned, 250 requests)

### 12.2 Measured cost (gate part A, paired per post and run, 87 pairs)

### 12.3 Composer on a fresh caption set (W3, 60 captions, text-only RC call, 1 run)

### 12.4 Second call (Story 11.8), small measurement

### 12.5 Ticket prices visible on images but not returned (W4, 40 fresh posts)

### 12.6 Self-reported completeness signals against lost events (offline, 2026-12-09, no model call)

### 12.7 Two kinds of lost events, and what a second look would buy (offline, 2026-12-09, no model call)

### 12.8 R7 dissection (RC8-stage, RC-facts) and the dedicated counting call (live, 2026-12-09)

### 12.9 "Read, then structure" in two calls: call 1 reads the post, call 2 structures the text (live, 2026-12-09, first look)

### 12.10 Visual check of the true event count on the 11 gate posts (2026-12-09, by the assistant, not owner-confirmed; no model call)

### 12.11 When does a schedule item deserve a highlight? Offline measure on stored production schedules and gate answers (2026-12-09, no model call)

### 12.12 Parallel venues: one event with several locations, or several events? Production counts (2026-12-10, read-only query, aggregates only)

### 12.13 RC8 re-gate against the verified counts (live, 2026-12-10, model gemini-3.5-flash-lite, new API key)

### 12.14 Interleaved RC (six stage values) against RC8 (eight), same day (2026-12-10)

### 12.15 Path A offline: merge a qualification or supporting sibling event into its origin event in code (2026-12-10)

### 12.16 Can the core event name detect event groups? (2026-12-10)

### 12.17 Formal RC gate (six stage values), rule R4 v2: PASS (2026-12-10)

### 12.18 Counting-call trigger re-run on RC today, and the image cap (2026-12-10)

**Image cap (a configuration, not prompt text):** production sends the cover plus `MAX_CAROUSEL_IMAGES` slides (default 5, so 6 images); the moderator re-extract path allows 10 (`REEXTRACT_MAX_CAROUSEL_IMAGES`).

### 12.19 How often one post becomes several events that look like tiers of one offering (offline, 2026-12-11)

### 12.20 Structural tier merge, offline (2026-12-11)

### 12.21 Second call v3: registrationAudience, tier VARIANT, vendor and sponsor audiences (replay, 2026-12-11)

### 12.22 Per-event tier call v3 and fictional vendor and sponsor posts (replay, 2026-12-11)

### 12.23 Second call v4: participationMode (replay, 2026-12-11)

### 12.24 Blind gate for the second call v4 (2026-12-12)
