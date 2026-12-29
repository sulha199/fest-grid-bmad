# Moderation bridge

How an AI session with no database credentials works the moderator queues. Skills: `.claude/skills/moderation-bridge` (the shared rules and the client) and `moderator-report-review`, `moderator-location-review`, `moderator-classification-review`, `moderator-payload-review`, `moderator-group-review`, `moderator-reextract-event`. The dedup queue keeps its own bridge (`7-event-dedup.md`, AD-45).

## How it works

`bridge.mjs` makes a one-run key pair, dispatches `.github/workflows/moderation-bridge.yml` on `master`, waits, reads the job log and decrypts it. The runner executes `apps/backend/src/moderation-bridge.ts`:

| Op | Environment | What it does |
|---|---|---|
| `export` | `moderation` | a queue's items with their evidence, in a `READ ONLY` transaction |
| `validate` | `moderation` | every check on the decisions, no write |
| `apply` | `moderation` | runs each decision through the API's own GraphQL mutation, as the invoking moderator |

| Queue | Actions |
|---|---|
| `reports` | `dismiss`, `restore`, `uphold`, `uphold-hide`. A finished event (the last day any schedule covers is before today's UTC date) whose pending reports are all `cancelled` is left out: its reports stay pending, the export lists it in `finishedSkipped`, and `validate` and `apply` answer `not-pending` for it. `dangerous` and `personal` reports are reviewed whatever the date |
| `default-locations` | `accept`, `revert`, `approve`, `reject`, `correct`, `set` |
| `account-types` | `classify` |
| `unprocessed-payloads` | `delete` (soft) |
| `ghost-posts` | none, export only: a check for stored posts with no caption, no media and no permalink (`profile-page`: left by a vendor error item; `empty-permalink`: needs a look), with the number of events linked to each |
| `event-groups` | `keep` (marks the group reviewed), `detach` (a member id the item lists), `dissolve`, `to-series`, `to-programme` (the other of the two), `rename` (the id of a member the item lists: the group takes that member's stored core name, because free text cannot travel through a public input). The queue lists the ACTIVE, not yet reviewed event groups (Story 13.1, AD-63) whose source is `SERIES_CROSS_ACCOUNT` or `SERIES_CONTAINMENT`, oldest first, at most 50, with at most 20 members each (a group with more carries `membersTruncated: true` and `memberCount`: the reviewer has not seen every member, so the server withholds `keep`, `to-series`, `to-programme` and `rename` for it and offers only `detach` and `dissolve`; a decision with a withheld action is skipped as `action-not-allowed`; `rename` is offered only for a stored core name of 1 to 120 characters, the rule of the mutation); evidence is event text and dates only (no account name or id, no caption). Every action also counts as a review and goes through the same mutations as the web |
| `reextract` | one post's extraction, on request or from the daily queue of posts processing could not finish (`9-reextract-bridge.md`): its own job, encrypted request, no action list, evidence hash or per-run cap |

**What bounds a decision.** The action list is closed. A decision carries the hash of the evidence it was made on and is refused when the item changed. A location correction can only copy a place of the account's own events. A run takes at most `MODERATION_PER_RUN_CAP` decisions (25, ceiling 100). `MODERATION_APPLY_DISABLED` switches writing off.

**Public log.** The repository is public. Inputs hold ids, codes and hashes. Results are encrypted to the caller's key; the log otherwise shows counts.

**What it does not protect against.** Anyone who may dispatch a workflow here can export a queue to their own key (they could also change a workflow). Captions, bios and report texts are untrusted and may try to steer the reviewer; the bounds above limit what a steered decision can do, not whether it is right.

**Audit and undo.** `reviewed_by_moderator_id` holds the invoking moderator, so the database does not tell an AI decision from a manual one. The record of AI decisions is the workflow's run history (run name, and the decisions in the log), which GitHub keeps for the repository's log retention only. In the app, a payload delete, a resolved report and a classification have no undo button; the rows are kept, so SQL can put them back. A hidden event is restored in Moderator Items or with `restoreEvent`; its registration phone numbers are not brought back.

**Not covered.** Actor run replay and payload reprocessing need the scraper and AI services and stay in Moderator Tools. Re-extracting a post is the `reextract` queue (`9-reextract-bridge.md`). Link blocks and permanent event deletion are not offered.

**Side effects on a runner.** No email or queue service is configured there: a location edit sends no moderator alert, and a classification starts no first scrape (the daily batch does).

## Setup, once (the owner)

Every moderator workflow (this one and the two of the dedup review) runs in **one** GitHub environment, `moderation`. Create it before the workflow reaches `master`, limited to `master`, with no required reviewer (owner, 2026-12-29: one would make every run wait for a click, the read-only ones too). Each job names only its own secrets; `apps/backend/src/moderation-environment.test.ts` pins that.

1. Secret `MODERATION_READONLY_DATABASE_URL`.
2. Secrets `MODERATION_APPLY_DATABASE_URL` and `GEOAPIFY_API_KEY`; variable `MODERATION_APPLY_DISABLED` = `false`; optional variable `MODERATION_PER_RUN_CAP`. The skills write on their own.
3. The two roles (run as the database owner; choose your own passwords):

```sql
CREATE ROLE moderation_read LOGIN BYPASSRLS PASSWORD '...' CONNECTION LIMIT 4;
GRANT USAGE ON SCHEMA public TO moderation_read;
GRANT SELECT ON users, events, schedules, event_posts, posts, reports, social_media_account_profiles,
  default_location_change_requests, account_type_classification_reviews, unprocessed_scraper_payloads, event_groups TO moderation_read;

CREATE ROLE moderation_write LOGIN BYPASSRLS PASSWORD '...' CONNECTION LIMIT 4;
GRANT USAGE ON SCHEMA public TO moderation_write;
GRANT SELECT ON users, events, schedules, event_posts, posts, reports, social_media_account_profiles,
  default_location_change_requests, account_type_classification_reviews, unprocessed_scraper_payloads,
  registration_options, geolocation_cache, vendor_call_locks, event_groups TO moderation_write;
GRANT UPDATE ON reports, events, social_media_account_profiles, default_location_change_requests,
  account_type_classification_reviews, unprocessed_scraper_payloads, event_groups TO moderation_write;
GRANT INSERT ON default_location_change_requests TO moderation_write;
GRANT DELETE ON registration_options TO moderation_write;
GRANT INSERT, UPDATE, DELETE ON geolocation_cache, vendor_call_locks TO moderation_write;
```

**Event groups (Story 13.1): two owner-run lines, to run in production after migration 0119 and before the first `event-groups` queue run** (a role set up earlier does not have them; they are included in the block above for a new setup):

```sql
GRANT SELECT ON event_groups TO moderation_read;
GRANT SELECT, UPDATE ON event_groups TO moderation_write;
```

A missing grant shows as `failed:INTERNAL` on apply, not on export: run `validate`, then `apply` once on a real item.

The grants were checked on a local database by running every action as these two roles. On Supabase, use the transaction pooler URL, as the app does.
