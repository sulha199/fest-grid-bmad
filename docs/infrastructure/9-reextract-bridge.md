# Re-extract bridge

How a moderator's AI session with no database or vendor credentials re-extracts the post behind an event. Skill: `.claude/skills/moderator-reextract-event`. Workflow: `.github/workflows/reextract-bridge.yml` (manual dispatch, `master` only). Code: `apps/backend/src/reextract-bridge.ts` and `apps/backend/src/lib/reextract-bridge/`.

## Ops

| Op | What it does | Writes |
|---|---|---|
| `export` | the post's caption, slide images and linked events | fresh image links on the post; vendor usage of a scrape |
| `preview` | validates the payload and runs the app's re-extract preview and pairing | nothing |
| `apply` | the preview again, then the AD-40 Apply (never deletes, never notifies) | events, schedules, the post's grouping and title |

Every op is refused unless the invoker hash names a moderator.

## Stored data first

Every re-extract (this bridge, the app's Re-extract button, and `reextract-event-local`) reads what is already held before it asks a vendor for the post again (`apps/backend/src/lib/extraction/stored-vendor-post.ts`):

1. the post row (caption, image links);
2. our copy of each run's dataset, `scraper_actor_runs.raw_output`, for the post's own run and the account's runs that mention it;
3. the vendor's dataset (Apify run dataset, Bright Data snapshot), only for a run with no copy of its own. Vendors delete these after a while.

A scrape is made only for slides this cannot give: links missing, expired or (here) not downloadable, or a moderator asking for new slides (`rescrape=always`). A scrape's caption is used only when no stored data has one. Instagram image links expire within days, so an older post usually needs the scrape for its images even though its caption comes from stored data.

## What is public

The repository is public, so inputs and logs are. Inputs hold slugs, a shortcode, hashes and an encrypted payload. The log holds counts and one block encrypted to a key only the caller has for that run. The payload key is per post and per export, derived from `REEXTRACT_SEAL_SECRET` and returned inside the export's encrypted block.

## Setup, once (the owner)

Create the environment **before** the workflow reaches `master`, limited to `master`.

1. Environment `reextract`:
   - secrets `REEXTRACT_DATABASE_URL` (the role below, transaction pooler URL, as the app uses), `REEXTRACT_SEAL_SECRET` (for example the output of `openssl rand -hex 32`), `APIFY_API_TOKEN`, `BRIGHTDATA_API_TOKEN` (the production tokens, so a production run's dataset can be read) and `GEOAPIFY_API_KEY`;
   - variable `REEXTRACT_APPLY_DISABLED` = `false`.
   - A required reviewer is optional: with one, **every** run (export too) waits for your click.
2. The role (run as the database owner; choose your own password):

```sql
CREATE ROLE reextract LOGIN BYPASSRLS PASSWORD '...' CONNECTION LIMIT 4;
ALTER ROLE reextract SET search_path = public, extensions;
GRANT USAGE ON SCHEMA public TO reextract;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO reextract;
REVOKE ALL ON api_keys, fcm_tokens FROM reextract;
REVOKE INSERT, UPDATE ON users FROM reextract;
GRANT DELETE ON schedules, event_posts, event_slug_aliases, event_match_candidates, registration_options,
  geolocation_cache, vendor_call_locks TO reextract;
```

The grants were checked on a local database with an export, a preview and an apply that reused one event and created another. A grant run on `ALL TABLES` does not cover tables made later: run it again after a migration that adds a table Apply writes.

## Limits

- One dispatch takes at most 65,535 characters of inputs: about 200 events in one payload. Larger: `reextract-event-local`.
- The job is capped at 60 minutes. A preview costs about 3 s per event.
- The images travel inside the job log, at most 40 per post, resized to 1440 px.
- The 10-minute refresh cooldown of the app's button is not applied here; the per-post fetch lease is.
