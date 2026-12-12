# Second call (Story 11.8): final prompt wording and first measurements (2026-12-08)

Status: wording assembled and measured on a small scale (no production code changed). Aggregates only; no captions, names, numbers or post ids. The exact prompt texts and schemas are in `private/prompts/M2-S.*` and `M2-X.*` (gitignored; regenerate with `npx tsx merge-call-v2.ts --arm S --dry-run`, and `--arm X --dry-run`). Model `gemini-3.5-flash-lite`, written on every request line.

## What it is

Text-only call after the main extraction, no images, built by copying the verbatim POC texts:

| Post | Call | Returns | Source of the wording |
|---|---|---|---|
| One event (arm S) | one call | `locations[]`, `options[]` (single-event tier shape, variant C), `coreEventName`, `activityType` | location prompt of `merge-call.ts` + `tier-call.ts` variant C + the stored-price sentence of `tier-input.ts` + `core-name.ts` |
| Two or more events (arm X) | location call with per-event naming; prices stay in the separate per-event tier call (`tier-call-event.ts`, unchanged) | `locations[]`, `events[]` of `{ event, coreEventName, activityType }` (event is an enum of the post's own event names) | same texts, no options part |

Input for S: caption, event name, the price text stored by the main extraction for the event (omitted when none), the location items. System instruction 4,661 chars, schema 1,529 chars (S); 2,492 and 1,101 (X). Output caps: location part `min(8192, 2048 + 200 x items)` plus 1,500 (S) or 600 (X); 1,024 for the naming-only set.

Wording changes against the POC texts (all deliberate): `core_event_name` and `activity_type` renamed `coreEventName` and `activityType` (AD-60); the naming text says "the name of the event"; in arm X it asks for one entry per event of the list. The single-event options part keeps "for some events" from the stored-price sentence (the stored price text is one string list for the post, joined with "; ").

## Measurements (small, interleaved with nothing: one process at a time)

| Check | Result |
|---|---|
| Smoke, 3 S + 2 X + 1 naming | 6 of 6 ok, JSON parsed, no cap hit |
| Arm S, 44 single-event posts, 1 run | 44 of 44 ok, 0 parse failures, 0 cap hits, all STOP. Average 1,512 prompt and 154 output tokens (production location call alone: 286 and 70; the earlier merged arm M: 1,251 and 110) |
| S locations against the production location call (same posts, 56 strings) | answered by production but not by S: 0; same most specific keyword 46 of 54; identical keywords and country 18 of 54. The production call against itself on a repeat run was identical on 21 of 32 strings, so keyword wording moves in production too |
| S options against the caption-only tier baseline (variant C) | same emit decision 40 of 44, same amounts 36 of 44. All 8 differences are posts with a stored price text, where S read more prices (F11.22 predicted this); no case of S dropping a price the baseline had. One output broke the 20-character price rule (a price range written as one string): the code rule must cap or reject it |
| Arm X, 11 multi-event posts (53 events), 1 run | events missing in the answer 0, unknown event values 0, duplicate events 0, empty core names 0, 0 cap hits (answers 173 to 778 output tokens against caps 2,848 to 3,648) |
| Core name inside the call (91 events of the POC set, 1 run) | pair precision 1.00, recall 0.915; the separate call measured 0.876; activity finds its own main event 12 of 15 (separate 13 of 15); wrong series 0; controls unchanged 9 of 13 (separate 7 of 13). Caveat: the naming set has no locations or prices, so this is the naming part alone, as the separate call was |
| Stability, naming set (30 repeats) | same core name 28 of 30 (separate call 29 of 30), same activity type 30 of 30 |
| Stability, arm S (22 repeats) | same emit decision 22, same normalised core name 22, same activity type 21, identical locations 17 (the production call: 21 of 32 identical) |

503 "high demand" retries: arm S 10 of 76 requests (13%), arm X 10 of 21 (48%, during the afternoon peak).

## Not covered (not gated by this measurement)

- Option quality against images (the prompt reads the stored price text only, as Story 11.8 says).
- Per-event options on multi-event posts (the separate per-event tier call is unchanged, F11.10).
- The location part on posts with many location strings (the sample has at most a few per post).
- Core name for multi-event posts has no gold; only the counts above (event coverage, no duplicates).
- A merged-call behaviour change on the stepped path: not run there by design (decision 6).
- Whether a model response with an empty location list still returns an invented location item: in the naming-only set, where no location was supplied, the model returned a location item anyway (seen in the smoke call). The code must ignore location items that are not in the input.
