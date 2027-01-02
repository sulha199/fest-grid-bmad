# Findings: cut-off and stranded extractions (2026-12-28)

Numbers only (the repository is public). Behind `spec-extraction-requeue.md`.

## Production, read-only

493 posts were not extracted, none with a scheduled retry:

| Group | Posts |
|---|---|
| Never enqueued (created 30 Aug to 17 Dec): no failure reason, 0 attempts | 469 |
| `truncated` | 16 |
| Enqueued in October, then lost without a record | 7 |
| `unavailable`, 5 attempts | 1 |

`autoEnqueueNewPostForExtraction` tries once, when the post is stored, and only if a key is available then. Nothing came back to the post afterwards.

## The 16 cut-off answers (50 days of logs)

| What filled the answer | Posts |
|---|---|
| The model repeating one value until the limit (a category value, an emoji, place names or junk lines of 12,000 to 56,000 characters) | 14 |
| A really long event list (803 and 1,062 JSON lines) | 2 |

- 11 of the 16 had at most one image, so splitting slides cannot help them. The other 5 had 3, 3, 6, 6 and 7.
- The `action=split_window` log line of a first request was never acted on: splitting exists only in the stepped path.

## Test calls (a local session, not production)

20 calls; 2 were rejected for authentication, 18 answered. Figures are output tokens / events / seconds. `thoughtsTokenCount` was never returned.

| Post | Input | Cap 8192 | Cap 32768 |
|---|---|---|---|
| P1 | 1 image, as production sends it | STOP 1501/3/5.6, 1705/3/4.7, 1495/3/5.6, 1730/3/5.3 | **MAX_TOKENS** 32751, broken JSON, 49.8 s (a repeating `slideRoles` list); STOP 1509/3/5.8, 1184/3/3.6 |
| P2 | no image, long list | **MAX_TOKENS** 8175, 16 events read, 12.2 s; STOP 4895/10/8.0 | STOP 653/1/3.1, 5926/10/9.8, 10481/21/15.8 |
| P3 | caption only | STOP 331/1 | STOP 281/1 |
| P4 | caption only | STOP 940/4 | STOP 887/4 |
| P5 | 6 slides in production, tested without them | STOP 348/1 | STOP 328/1 |

No answer held a duplicate event. The stepped path could not be tested: the image links had expired.

What follows from it:

- The same request usually succeeds on a rerun, so the first step is a plain rerun.
- A larger cap does not protect against a repeating answer (it only costs more); it helps a really long list.
- Hence: the same request once more, then once at 32768, then give up and leave the post to the daily Claude re-read.
- `gemini-3.5-flash-lite` allows 65,536 output tokens, and thinking tokens count against the same limit (Google's model documentation).

## Dead image links (found in review, reproduced on local Postgres)

A post with an expired image link, enqueued, is sent as caption text only; whatever the model answers (with a stub: not an event) marks it extracted and, for a curator account, removes its caption. Instagram links die within days, and the requeue reaches back 14, so the requeue now records such a post as `image_expired` for the Claude re-read instead.

## Noticed on the way, not changed here

- The prompt tells the model to extract no more than `MAX_EXTRACTED_EVENTS_PER_POST` (10) events for the post, also on the stepped path, whose code cap is 25 per request. Changing the prompt needs the replay gate.
- A post first finished by the Claude re-read gets no thumbnail or image rehost: only the first automatic request does that.
- `additional_image_urls` holds a JSON string inside the `jsonb` column for some rows, so SQL JSON path queries on it mislead.
