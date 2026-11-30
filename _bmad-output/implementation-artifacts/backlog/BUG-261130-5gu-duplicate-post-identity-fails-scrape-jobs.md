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

Not covered, by design of the index: the same shortcode under `/p/` and `/reel/` (different `platform_post_type`, so two rows).
The Apify shortCode fallback always builds `/p/`, so a reel scraped without `url` would be stored as a `p` post.

## Fix

- `persistScrapedPost`: URL match first, then complete identity; insert is `ON CONFLICT DO NOTHING ... RETURNING` with no target; a
  lost race resolves to the winner's row through the already-existed branch (no `PostsSaved`, no second AI job); never an undefined post.
- `persistScrapedPosts` (queue path): one post's failure no longer costs the batch. A database rejection of the post's own data
  (SQLSTATE class 22 or 23) is logged and skipped; any other failure lets the rest of the batch finish and then throws, so the
  message stays undeleted and is retried. The webhook processors and the replay already isolate per post and log (they have no redelivery).

## Other writers of the identity columns (reported, not changed)

- `process-ingestion-job.ts` heals a null identity from the stored URLs with an UPDATE inside the extraction transaction; if another
  row already holds that identity the UPDATE would throw 23505 inside that transaction (by reading, not exercised). `save-refreshed-post-images.ts` already
  catches the same clash. Same gap, but the fix needs a savepoint or a pre-check inside the transaction, so it is not part of this change.
- `backfill-legacy-event-slugs.ts` (`healPostPlatformIdentity`) heals the same columns from stored URLs; not read in detail here, so whether it handles an identity clash is unchecked.
- `persistScrapedPost` is the only inserter of `posts` outside tests and seed data.
