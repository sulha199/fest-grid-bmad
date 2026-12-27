---
name: reextract-event-local
description: 'LOCAL skill, runs only on the owner''s own machine (needs .env.local, the AWS login and local files; not for cloud sessions). Re-extract the post behind one or more events (by event slug) in THIS Claude session: fresh scrape for the images, Claude reads them itself and writes the event list, dedup, write-free preview, then Apply on prod through the project''s own AD-40 Apply (apps/backend/scripts/reextract-event.ts). No Gemini call and no change to the frozen extraction prompts. Use when the user says "re-extract event <slug>", "re-extract these events", "extract ulang event X", or when a re-extract through the app returned too few events (a roundup/calendar post, a big carousel).'
---

# Re-extract event(s) by slug, done in this session (LOCAL skill)

**Local only:** this skill needs the owner's machine: `.env.local` (read-only prod role), the AWS login (writer credential from the Lambda env), `.env` (Apify token) and local scratch files. A cloud session has none of these; do not run it there. **From a cloud session use `moderator-reextract-event`**, which does the same through GitHub Actions. This local skill stays for a payload too large for a workflow input, and for when that workflow is not available.

**Parameter:** one or more event slugs (`ig_p_<shortcode>~<n>`, or a hash slug). Several slugs of the **same post** are one job: Apply works per post, so the post is re-extracted once.

**Why this exists:** the app's re-extract is one Gemini call with an event cap (`MAX_EXTRACTED_EVENTS_PER_POST`, 10), an image cap (`MAX_REEXTRACT_CAROUSEL_IMAGES`, 10) and no stepped path, so a roundup of dozens of events comes back as 1-10. Changing extraction is risky and the case is rare, so here Claude reads the slides and the script only validates, previews and applies.

This writes to **prod**. The safety rules are not optional.

## Safety rules

1. **Read-only first.** `resolve` and `preview` run on the read-only role (`PROD_BACKUP_DATABASE_URL` in `.env.local`, role `backup_ro`; add `options=-c search_path=public,extensions` so pg_trgm works). Never print that URL. `readonly_2` sees nothing since the RLS migration.
2. **The writer credential needs the owner's go-ahead for this session, after the exact plan is shown.** Take it only from the AI-processor Lambda env (`aws lambda get-function-configuration`, function name containing `AIProcessor` and `prod`; take `DATABASE_URL`, strip the query string, change port 6543 to 5432). Fetch it inside the command that uses it, never print or save it, `unset` after. Use `MSYS_NO_PATHCONV=1` for the `aws` call only (set globally it breaks `npx`).
3. **`apply` without `--go` is a check** (writes only the rollback copy under the gitignored `private/`). `--go` only after the owner approved the preview in chat (an AskUserQuestion with the plan: counts, which items are skipped, what Apply does). Never run `--go` twice for the same post.
4. **Apply never deletes or notifies**; it reuses events by name+date and keeps their ids and slugs (AD-40). It does rewrite the post's grouping and title.
5. **Repo CLAUDE.md section 5:** show the post as an index plus its Instagram URL in chat, every time. Post URLs, captions and real event or account names stay in chat and in `private/` / the scratchpad, never in a committed file. Work files go to the session scratchpad.
6. The scripts are not committed by this skill; commit only when the owner asks, staging named files only.
7. Do not edit the frozen extraction prompts or schemas (FR141).

## Step 1: resolve the slugs (read-only)

From `apps/backend`, plain `npx tsx`:

```bash
export DATABASE_URL="$(sed -n 's/^PROD_BACKUP_DATABASE_URL=//p' ../../.env.local | tr -d "\"'\r")"   # add the search_path option as in rule 1
npx tsx scripts/reextract-event.ts resolve --slugs <slug1>,<slug2>; unset DATABASE_URL
```

It prints, per post: index, URL, shortcode, grouping, title, caption length, linked-event count, which slugs were asked for. Show that table to the owner. Stop on: slug not found, event with no post, `CHAIN IN FLIGHT`.

## Step 2: look at the post's history (read-only SQL)

Check the earlier `reextract-post` jobs (`jobs` / `manual_extraction_jobs`, `result_data #>> '{}'` because prod stores it double-encoded) so you know why the earlier result was short: how many images were READ vs `NOT_SENT_OVER_CAP`, whether the caption was empty, which grouping came back. In the first case this skill handled, 11 of 14 images and an empty caption produced a single event; the cap was never hit. Do not assume the cap.

## Step 3: stored data first, a scrape only for slides

**Never scrape before looking.** The caption and slide links are usually already held, in the post or in what Apify or Bright Data delivered:

```bash
npx tsx scripts/reextract-event.ts stored --shortcode <shortcode> --out "$SCRATCH/stored.json"
```

It runs on the read-only role and prints where the caption comes from and, per source, the slide count and how many links expired. It reads our copy of each run's dataset first; a vendor dataset is asked only for a run with no copy (the local Apify token is another account than prod's, so a prod Apify dataset may read as unreadable; that is not an error).

**Take the caption from there.** Scrape only when the slides cannot be had from it: every set has expired links, a download fails, the set has fewer slides than the post should have, or the owner says there are slides we have not seen. A scrape is for slides; use its caption only when `stored` found none.

```bash
TOKEN=$(sed -n 's/^APIFY_API_TOKEN=//p' .env | tr -d "\"'\r")
curl -s -m 280 -X POST "https://api.apify.com/v2/acts/apify~instagram-api-scraper/run-sync-get-dataset-items?timeout=240" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"directUrls":["<post url>/"],"resultsType":"posts","resultsLimit":1}' -o "$SCRATCH/apify.json"
```

Slide URLs are the cover plus `childPosts[].displayUrl` (Apify `childPosts[0]` can repeat the cover). Download each into the scratchpad, **strip `\r` from the URL list** (`tr -d '\r'`, otherwise curl says "Malformed input"), and use `python -I -X utf8` for anything that prints a caption.

## Step 4: Claude reads the slides and writes the payload

Read **every** slide with the Read tool. Before writing, read `apps/backend/src/validation/extracted-event.schema.ts` and the rules in the extraction prompt (ROUNDUP HANDLING, date and location requirements, registration rules, categories and types) and follow them; do not copy them here, they change. Rules for this path:

- Payload file: `{ "events": [...], "groupingReason": "...", "postTitle": "..." }`, valid under the repo schema (`preview` validates it and exits 2 if not).
- For a long roundup, transcribe the slides to a TSV first and generate the JSON with a small script (scratchpad), so a re-run is cheap and the count is checkable against the caption. State the count against the caption's number honestly.
- **Month-only items** (a month with no day): the schema requires `eventStartDate`, so give the first day of the month and last day as end, no times, and list them in `meta.json` (`[{"name": "<eventName>", "precision": "month"}]`, one entry per event, same order). Apply then flips them to `date_precision = 'month'` (Story 11.33). Once Story 11.34 writes it from extraction, drop `--meta`.
- Regular daily/weekly events are not stored; monthly ones are (Rule R of the 2026-12-23 month-only proposal). Name rule Q-a is open: ask the owner if it matters (one-word names were decided as stored for the first case).

## Step 5: dedup against what is already stored

The matcher compares start dates only (+/-2 days, auto-link needs the same start date) and month rows pair only with month rows, so month items and name-variant duplicates score `none`/`low`. For a long list, check names and dates against prod by hand (read-only SQL with `similarity()` plus date overlap) and drop the real duplicates from the payload. Keep same-name events of other years. List what you dropped and why, with the existing event's slug, for the owner.

## Step 6: write-free preview

```bash
npx tsx scripts/reextract-event.ts preview --shortcode <shortcode> --payload "$SCRATCH/payload.json" --out "$SCRATCH/preview.json" --images-available <n>
```

Output: valid or not, events, pairing (`reuse` / `new` / `orphans`), dedup tiers, stub count. A long preview takes about 10 minutes (about 3 s per item for the dedup lookups); run it in the background. Orphans must be 0 or explained.

## Step 7: ask the owner (AskUserQuestion), then apply

Put the plan in the question text: post index and URL, events to write (new / reused), month items, dropped duplicates, what Apply does (rewrites grouping and title, never deletes, never notifies), that new events have no location or pin when the slides give none. After a clear yes:

```bash
export DATABASE_URL="<writer url, rule 2>"
npx tsx scripts/reextract-event.ts apply --preview "$SCRATCH/preview.json" --shortcode <shortcode> --moderator-id <owner user id> [--meta "$SCRATCH/meta.json"]        # check first
npx tsx scripts/reextract-event.ts apply ... --go        # in the background; about 1500 s for 186 events
unset DATABASE_URL
```

The moderator id is the owner's user id (look it up read-only; do not guess). The rollback copy lands in `private/reextract-<shortcode>-rollback-<ts>.json` with `createdEventIds`, the post's old grouping and title, and the preview job id.

## Step 8: verify (read-only) and report

Post grouping and title; linked events count and all active; distinct slugs; 0 notified; no new match suggestions; month rows counted and with no invariant violation; the originally asked-for slugs still exist. Report in chat with the post index and URL: counts, what was dropped, caveats, the rollback path. Undo = soft-delete `createdEventIds`, restore grouping and title.

## What not to do

- Do not call the app's re-extract or Gemini for this; do not raise the caps for this one post.
- Do not skip the preview or the owner's yes. Do not re-run `--go`.
- Do not write names, URLs or captions of real posts into any repo file, memory file or commit message.
