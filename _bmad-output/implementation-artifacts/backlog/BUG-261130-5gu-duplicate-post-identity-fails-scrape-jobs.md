---
backlog_id: BUG-261130-5gu
title: "A scraped post stored under one URL form violates posts_platform_post_identity_idx when it arrives under another"
captured: 2026-11-30
---

# BUG-261130-5gu: duplicate post identity fails scrape jobs

## Capture

Production logs showed `duplicate key value violates unique constraint "posts_platform_post_identity_idx"` on scrape jobs from the
scraping queue (Apify path), then `pollAndDrainQueue: failed to process message, leaving it undeleted`, and after three receives
the message went to the dead-letter queue. The same error was seen once on the Bright Data webhook path.

Cause (from the code): `persistScrapedPost` looked the post up by URL only (`postUrl` / `originalPostUrl`) and inserted with
`onConflictDoNothing({ target: [posts.postUrl] })`. The partial unique index on `(platform, platform_post_type, platform_post_id)`
(`WHERE platform_post_id IS NOT NULL AND platform_post_type IS NOT NULL`, migration 0074) was not covered, so a post already stored
under another URL form passed the lookup and then threw. The re-select after the insert was by `postUrl` only, so a conflict on the
identity would also have left `post` undefined. One thrown post also aborted the rest of its account's batch in `processScrapeJob`.

## What the code and fixtures show

Forms that parse to one identity (`parsePlatformPostIdentity` matches `/(p|reel|reels)/<id>` anywhere in the path, any host):
`https://www.instagram.com/p/<id>/`, `https://instagram.com/p/<id>`, a query string (`?img_index=2`), and the username-prefixed
`https://www.instagram.com/<username>/p/<id>/` (present in the repo's seed and fixture data). Bright Data stores its record `url`
raw as both `postUrl` and `originalPostUrl`; the Apify mapper uses `item.url || item.postUrl`, falling back to
`https://www.instagram.com/p/<shortCode>/`.

Not proven (no production access): that the two vendors actually return different forms for the same post, and which form each
returns. The fix does not depend on it: any form with the same identity is now the same post.

**The same reel under `/p/` and `/reel/` is the normal cross-vendor case, not a theory** (review evidence: in Bright Data payloads of 2026-11-25..28 all 415 `content_type: Reel` records had `/reel/` URLs; in the recorded Apify runs in this repo all 6 `productType: clips` items had `/p/`). The index includes the type, so it never caught this; such reels may already be stored twice. The Apify shortCode fallback also always builds `/p/`.

## Fix

- `persistScrapedPost`: URL match first, then complete identity; insert is `ON CONFLICT DO NOTHING ... RETURNING` with no target; a
  lost race resolves to the winner's row through the already-existed branch (no `PostsSaved`, no second AI job); never an undefined post.
- Instagram `p`/`reel`/`reels` are one identity for the lookup (exact type preferred, then `p`, `reel`, `reels`, then id).
  Residual race, accepted: two concurrent inserts of one reel under different types can both succeed, because the index includes
  the type; closing it needs a migration or an advisory lock. Other readers of identity: `posts_to_not_include` reads only the id
  (checked); `postByPlatformIdentifiers` and event slugs (`ig_<type>_<id>`) still key on the type; the `process-ingestion-job` heal
  only ever clashes on the exact triple.
- **Existing duplicates are not repaired and not measured.** To size them, count Instagram posts that share a `platform_post_id`
  across two types (read-only query, owner's to run). Their events may also be duplicated.
- `persistScrapedPosts` (queue path): one post's failure no longer costs the batch. A database rejection of the post's own data
  (SQLSTATE class 22 or 23) is logged and skipped; any other failure (23503 included, it can come from a merged profile) stops the batch and throws, so the
  message stays undeleted and is retried. The batch is saved oldest first and stops at the first retryable failure on purpose: the
  next scrape's cursor is the newest stored post plus one second, so saving a newer post first would move the cursor past the failed
  one and the retry would never fetch it. A post of this profile stored through another profile's scrape can still move the cursor.
  Skips are counted in one log line and the `PostPersistSkipped` metric (no alarm). **A skip is permanent**: the job completes and
  the cursor moves past the post.
- **Redriving the DLQ**: re-processing is harmless, but it does not necessarily recover posts that were lost. A message from before
  this fix whose later posts were saved while an earlier one threw has a cursor past the lost post; the redelivery cannot request it. The webhook processors and the replay already isolate per post and log (they have no redelivery).

## Other writers of the identity columns (reported, not changed)

- `process-ingestion-job.ts` heals a null identity from the stored URLs with an UPDATE inside the extraction transaction; if another
  row already holds that identity the UPDATE would throw 23505 inside that transaction (by reading, not exercised). `save-refreshed-post-images.ts` already
  catches the same clash. Same gap, but the fix needs a savepoint or a pre-check inside the transaction, so it is not part of this change.
- `backfill-legacy-event-slugs.ts` (`healPostPlatformIdentity`) heals the same columns from stored URLs; not read in detail here, so whether it handles an identity clash is unchecked.
- `persistScrapedPost` is the only inserter of `posts` outside tests and seed data.
