# Re-extract through the moderation bridge

How a moderator's AI session with no database or vendor credentials re-extracts the post behind an event. Skill: `.claude/skills/moderator-reextract-event`. It is the `reextract` queue of the moderation bridge (`8-moderation-bridge.md`): the same workflow `.github/workflows/moderation-bridge.yml`, CI entry `apps/backend/src/moderation-bridge.ts` and client `bridge.mjs`, with its own job and environment. Queue code: `apps/backend/src/lib/moderation-bridge/reextract/`.

## Ops

| Op | What it does | Writes |
|---|---|---|
| `export` | the post's caption, slide images and linked events, by event slug or from the pending queue (`pending: 1` to `5`) | fresh image links on the post; vendor usage of a scrape |
| `validate` | the preview: validates the payload and runs the app's re-extract preview and pairing | nothing |
| `apply` | the preview again, then the API's `applyPostReextraction` mutation (AD-40: never deletes, never notifies) | events, schedules, the post's grouping and title |

Every op is refused unless the invoker hash names a moderator.

## The pending queue

The posts the automatic extraction could not finish (`reextract/pending.ts`), computed from stored data, newest first. A post waits when it was created in the last `EXTRACTION_REQUEUE_WINDOW_DAYS` (14; repository variable), has no stepped extraction in flight, has not been re-read by Claude, and is either:

- `stuck`: never extracted, given up with `truncated` (the answer was still cut off after the reruns of `2-backend.md`), or
- `dead_images`: never extracted, given up with `image_expired`: the requeue found its image links dead, so automatic processing would have read the caption only. The export scrapes fresh images (one vendor call per post), or
- `over_limit`: extracted, but the most events the model ever counted for it is above `MAX_EXTRACTED_EVENTS_PER_POST` (10) and above the events kept.

Every `apply` of this bridge writes one `extraction_audit_logs` row with model `claude-reread`, which takes the post out of the queue; a never-extracted post is also marked extracted (a curator account's caption is removed). A payload with `"outcome": "no_events"` or `"unreadable"` and an empty `events` list writes no event: both leave the queue, `no_events` also marks the post extracted. Posts re-read this way get no thumbnail or image rehost, and no post-extraction call (location keywords, core name, activity type, tiers): only automatic processing does those.

**The daily run** is the skill's "Daily queue run", started by a scheduled task of the Claude account the owner chooses. That account needs: access to this repository with permission to run the workflow, and its e-mail address belonging to a FestDaily moderator (every op is refused otherwise). No workflow schedule exists on the GitHub side. An unattended run also needs the `moderation` environment to have **no required reviewer** (see Setup): with one, every step waits for a click.

## Stored data first

Every re-extract (this bridge, the app's Re-extract button, and `reextract-event-local`) reads what is already held before it asks a vendor for the post again (`apps/backend/src/lib/extraction/stored-vendor-post.ts`):

1. the post row (caption, image links);
2. our copy of each run's dataset, `scraper_actor_runs.raw_output`, for the post's own run and the account's runs that mention it;
3. the vendor's dataset (Apify run dataset, Bright Data snapshot), only for a run with no copy of its own. Vendors delete these after a while.

A scrape is made only for slides this cannot give: links missing, expired or (here) not downloadable, or a moderator asking for new slides (`rescrape=always`). A scrape's caption is used only when no stored data has one. Instagram image links expire within days, so an older post usually needs the scrape for its images even though its caption comes from stored data.

## What is public

The repository is public, so inputs and logs are. The request travels in the `decisions` input: slugs for an export; for `validate` and `apply` a shortcode, the export's run tag and an encrypted payload. The log holds counts and one block encrypted to a key only the caller has for that run. The payload key is per post and per export, derived from `REEXTRACT_SEAL_SECRET` and returned inside the export's encrypted block.

## Setup, once (the owner)

The job runs in `moderation`, the one environment of every moderator workflow (`8-moderation-bridge.md`, Setup), limited to `master`. It must exist **before** the first `reextract` run (a run that names a missing environment makes GitHub create it unprotected).

1. In the environment `moderation`:
   - secrets `REEXTRACT_DATABASE_URL` (the role below, transaction pooler URL, as the app uses), `REEXTRACT_SEAL_SECRET` (for example the output of `openssl rand -hex 32`), `APIFY_API_TOKEN`, `BRIGHTDATA_API_TOKEN` (the production tokens, so a production run's dataset can be read) and `GEOAPIFY_API_KEY` (shared with the location corrections);
   - variable `REEXTRACT_APPLY_DISABLED` = `false`.
   - No required reviewer.
2. The role (run as the database owner; choose your own password):

```sql
CREATE ROLE reextract LOGIN BYPASSRLS PASSWORD '...' CONNECTION LIMIT 4;
ALTER ROLE reextract SET search_path = public, extensions;
GRANT USAGE ON SCHEMA public TO reextract;
GRANT USAGE ON SCHEMA extensions TO reextract;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO reextract;
REVOKE ALL ON api_keys, fcm_tokens FROM reextract;
REVOKE INSERT, UPDATE ON users FROM reextract;
GRANT DELETE ON schedules, event_posts, event_slug_aliases, event_match_candidates, registration_options,
  geolocation_cache, vendor_call_locks TO reextract;
```

On Supabase `pg_trgm` is installed in `extensions`. Without `USAGE` on that schema Postgres skips it on the `search_path` without an error, and `validate` and `apply` fail with error 42883 (`similarity()` not found) while `export` works.

The grants were checked on a local database with an export, a validate and an apply that reused one event and created another. A grant run on `ALL TABLES` does not cover tables made later: run it again after a migration that adds a table Apply writes.

## Limits

- One dispatch takes at most 65,535 characters of inputs: about 200 events in one payload. Larger: `reextract-event-local`.
- The job is capped at 60 minutes. A validate costs about 3 s per event.
- The images travel inside the job log, at most 40 per post, resized to 1440 px.
- The 10-minute refresh cooldown of the app's button is not applied here; the per-post fetch lease is.
