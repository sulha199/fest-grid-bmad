---
status: draft-for-review
type: planning-proposal
date: 2026-12-23
related:
  - https://github.com/sulha199/fest-grid-bmad/pull/87 (POC and proposal, not merged)
  - https://github.com/sulha199/fest-grid-bmad/pull/388 (learning notes, not decisions)
checked_against: master dd8e9cab
---

# Personalized discovery bucket: plan for step 1 and step 2

A plan, not a PRD, architecture decision or story. It changes no code. New requirement, decision and story IDs are assigned by the BMad workflows, not here.

## 0. What the owner has decided

- Each signed-in user has a bucket of event IDs, **stored on the server**.
- The bucket is rebuilt after each daily scrape for frequent users only (opened on 3 of the last 7 days, at most 500 per run), with personalization on, once extraction of that scrape has finished (owner, 2026-12-24; replaces the earlier no-fan-out decision), and also when the user opens the app and it is stale. The daily run has no seen list or browser location, so its result counts as stale at the next open. After a day change, Today and Next 7 days are built before they are shown.
- A seen event is moved down at the next recompute. It is not removed and does not make the bucket stale. The seen list stays on the device and is sent with the refresh; the server does not store it.
- "Not interested" is an explicit choice and is stored on the server.
- Search and filters ignore the bucket and use the whole catalogue.
- Personalization uses only what the user does or chooses. No inferred age, gender, religion, health or politics.
- Onboarding interest chips move to version 1.1 (2026-12-23). Until then a new user with no favorites or calendar additions gets area and date order.
- **D2 (2026-12-23):** no category or type is treated as sensitive; all count as interest, and there is no opt-in. Reason given by the owner: even `RELIGION_AND_SPIRITUALITY` does not tell a person's religion, and `HEALTH_AND_WELLNESS` does not tell a health condition. This replaces the rule in pull request 87 (revision 9) that kept such events out of the profile.
- **D2 amended (2026-12-24):** `RELIGION_AND_SPIRITUALITY` and `HOLIDAY` are **neutral for interest**: a favorite or calendar addition does not raise other events through these two categories (the event's other categories still count). Events in them still appear by area and date. Together they take at most 20% of a bucket. Why: neither category says which religion, and `HOLIDAY` holds both Christmas and Eid, so one would push the other. No per-religion sub-tag is added.
- **Subscriptions (2026-12-23):** subscribed accounts are **not** an interest signal for now. They may become one only once sensitive accounts (for example a single religious institution) can be detected and left out. The subscribed feed itself is unchanged.
- **D3 (2026-12-23):** personalization is on by default, with a clear off switch; check with counsel.
- **D4 (2026-12-23):** the signed-out mode (story F) is in version 1.
- **Time filter (2026-12-24):** Today and Next 7 days are personalized too. The bucket holds three ordered lists (Anytime, Today, Next 7 days), built in one run.
- **Pull-to-refresh (2026-12-24)** must be built; it does not exist today. A stale bucket is shown first and rebuilt in the background.
- **Not interested (2026-12-24):** stored per event; after 3 in one category that category is lowered (not hidden), restored by a new favorite; religion and holiday are never lowered.
- **Reset** keeps favorites and calendar additions. **Account deletion:** bucket data follows the account's own rule (kept while soft-deleted).
- **Starting targets:** personalized at least 10% better than date order; fewer than 5% turn it off.
- **Viewed events history (2026-12-24, PRD 3.22):** for signed-in users, events opened on the detail page are saved on the server and listed on a History page in the user menu. Separate from the device-only seen list. A detail page open in the foreground is also an interest signal at two levels (5 seconds, and 10 seconds which scores more; starting scores favorite/calendar 5, 10 s 2, 5 s 1). History entries are deleted 90 days after the last view; the user can also clear it.
- **Review decisions (2026-12-24):** 3 Not interested in one category within 7 days halves its score for 2 weeks. Seen events move down (start: 30 positions; architecture may change the measure). Keep-history switch in Settings. History page blocked from session replay. Signed-out: within each week, events within 30 km first. New surfaces meet WCAG 2.2 AA; pull-to-refresh also has a button.
- **Anonymous bucket (2026-12-24):** one shared list for signed-out visitors, always rebuilt after the daily scrape. A returning user with no fresh bucket gets the old bucket combined with the anonymous one (4 old and 6 anonymous of every 10) while the new one is built.
- **AWS:** stay within the free quota. Daily prebuild: users who opened the app on 3 of the last 7 days, at most 500 per run. The app's open days are not stored today and must be.
- **Daily run, for architecture (reported 2026-12-24 by a session with read-only AWS access; not re-checked here):** the scrape starts about 03:14 UTC and extraction has finished before about 04:10 UTC; there is no explicit "extraction batch done" signal. Suggested: run at 04:30 UTC, only if no post is still queued for extraction; reuse an existing tick or add one daily rule; process in batches of 100-150 users (500 in one 300 s invocation is too many at 1 s each); measure the time per user before fixing the cap. Added Lambda use is about 2% of the always-free tier.
- **Bucket used up (2026-12-24):** seen events rank below all unseen ones (seen list 500), and near the end the app asks for a next personalized batch (at most 2 per visit). Rebuild limits: once per 30 minutes, 6 per day.
- **Last assumptions (2026-12-24):** next batches keep the 30-minute gap; one account fills at most 2 of 10 cards (20 per list); religion-only and holiday-only events add no interest, types included; turning history off asks whether to delete what is saved.
- **After the readiness check (2026-12-24):** history starts at release, anonymous bucket is outside the switch, batches keep the 30-minute gap, the epic is number 15, the event count stays, and pages after a rebuild use the new order. Sections 2.2, 2.3 and 2.5 below are superseded by the spine (AD-64 to AD-69) and `epics.md` Epic 15.
- Step 1 and step 2 are planned now. A separate read Lambda is not.

Every number below (200 IDs, 6 hours, 60 days, 3 days, 14 days, the quotas) is an untested starting value.

## 1. Step 1: two tracks that can run in parallel

### 1A. PRD, then architecture, then stories

| Order | Workflow (fresh session each) | Output |
|--:|---|---|
| 1 | `bmad-prd` (update) | A section for personalized discovery: behaviour, privacy, settings, signed-out behaviour |
| 2 | `bmad-architecture` | Decisions on the bucket table, staleness, the ranking function's home, privacy and deletion |
| 3 | `bmad-create-epics-and-stories` (a new epic only), then `bmad-check-implementation-readiness` | Stories for step 2 |

Input for these: sections 0, 2 and 3 of this file. From pull request 87, carry over decisions, not files: its branch predates Epic 11.

### 1B. Backend hygiene (`bmad-quick-dev`)

**Operation name logging: already done.** Commit `2fd39f1d` (2026-12-22) added `request` and `request_watchdog` log lines with `operationName`, and `connect_timeout: 5` on the database client (`docs/infrastructure/2-backend.md`, "API request log lines"). Left to do: after it has been deployed for a few days, read the logs to see which operations time out (needs AWS access).

**Lazy import of heavy SDKs: still to do.** Static imports on `master`:

| SDK | File |
|---|---|
| `@google/genai` | `apps/backend/src/lib/ai-gateway/gemini-client.ts` |
| `@aws-sdk/client-kms` | `apps/backend/src/lib/ai-gateway/kms.ts` |
| `@aws-sdk/client-sqs` | `apps/backend/src/lib/aws/send-sqs-message.ts` |
| `@aws-sdk/client-sesv2` | `apps/backend/src/lib/email/adapter.ts`, `ses-client.ts` |
| `apify-client` | `apps/backend/src/lib/scraper/instagram-adapter.ts` |
| `firebase-admin` | `apps/backend/src/lib/firebase-admin.ts`, `notifications/send-event-notifications.ts` |

1. List which of these end up in the API Lambda bundle (esbuild metafile). Change only those.
2. Replace with `await import()` at the point of use.
3. Record `Init Duration` p50 and p95 before and after. The "before" in pull request 388 is 1,457 ms and 1,543 ms at 1024 MB over 14 days.

Accept when the API tests pass, the bundle still starts, and the new figures are written down. The first request that needs an SDK pays its load time.

## 2. Step 2: bucket version 1

Version 1 needs **no prompt change**.

### 2.1 Signals

| Signal | Source |
|---|---|
| Area | saved locations, or the browser location for the session. Matched against the **venue**, which is not the same as the target audience |
| Interest | favorites, calendar additions, detail reads of 5 or 10 seconds or more (history kept 90 days), event categories and types (subscriptions excluded, see section 0) |
| Time | event date, post age |
| Negative | seen list (from the device), "not interested" |

Interest is **derived at compute time**, so version 1 needs no interest profile table. Onboarding interest chips are version 1.1 (owner, 2026-12-23).

### 2.2 Ranking and composition

A pure function in `packages/domain`, 100% unit tested.

- Candidates: events still open within 60 days, capped per source by indexed queries.
- Mix: 60% interest and area, 20% starting soon, 10% newly posted, 10% exploration. An empty group gives its share to the others.
- One account cannot fill the list (a per-account cap).
- A seen event moves back the equivalent of 14 days, except when it starts within 3 days, or was opened, favorited or added to the calendar.
- At most 200 IDs, with a stable tie-break on event ID.
- All categories and types count as interest, except `RELIGION_AND_SPIRITUALITY` and `HOLIDAY`, which are neutral (decision D2 and its amendment). The function uses the category only and derives no attribute of the person.
- Events carrying either of those two categories fill at most 20% of the bucket, whichever group they came from. A themed event without the category is not caught.
- A user with no signals gets the date order.

### 2.3 Data

| Change | Notes |
|---|---|
| `user_event_buckets` | `user_id` (primary key), three id arrays (anytime, today, next 7 days), `generated_at`, `algo_version`, `input_version` |
| `user_settings` | personalization on or off |
| "not interested" store | one row per user and event |

Every new table enables row level security in its migration (`row-level-security.test.ts` fails otherwise). Turning personalization off, or resetting, deletes the bucket. No account deletion flow was found in the backend, and `users` has a soft delete. The rows follow the account's rule: `on delete cascade` on permanent deletion.

### 2.4 API

**Superseded by AD-64 to AD-68 of `festgrid-architecture-spine.md` (2026-12-24):** there is no `discoveryBucket` query; the bucket is read through `Query.events` (AD-2).

- `discoveryBucket`: returns all IDs, `stale`, and the first 10 events **in the same response**, to avoid an extra cold start.
- `refreshDiscoveryBucket(seenEventIds)`: at most 200 IDs, used and not stored.
- Stale when older than 6 hours, the viewer's day has changed, events were added since `generated_at`, or a version differs. A first-time user is computed inline.
- Reading details drops ended and deleted events and follows merged events (`mergedIntoEventId`).
- After the 200 IDs, the list continues in date order without IDs already shown.
- Logic lives in its own module (`apps/backend/src/lib/discovery`); the resolver stays thin. The daily rebuild is new background work: the architecture step decides how it is triggered and run, and the architecture diagram is updated if it adds a queue or Lambda.
- Speed, 95% of requests: read under 500 ms, build while the user waits under 2 s.

### 2.5 Story outline (to be split and numbered by the BMad workflow)

| # | Story | Depends on |
|--:|---|---|
| A | Ranking and composition function | PRD, architecture |
| B | Tables, settings, row level security | architecture |
| C | Bucket query and refresh mutation, with timing measured | A, B |
| D | Discovery page uses the bucket; pull-to-refresh; seen tracking; "not interested" | C; better after Story 11.14 (card) |
| E | Settings: on or off, reset; privacy text | B |
| F | Signed-out: date order, area first when location is granted | A |
| G | Measurement: impressions with rank position and source, behind a PostHog flag | D |
| H | Viewed events history: table with row level security, record on detail page, History page in the user menu | architecture |
| I | Daily rebuild of the anonymous bucket and frequent users' buckets, open-day record, merge fallback after scrape and extraction finish, with its cost measured | A, B, C |

Privacy for G: send position and source, not the bucket's ID list or the user's interests.

G should ship with D, not after it, otherwise there is nothing to compare against.

## 3. Open decisions

None at this time. D1 to D4 are recorded in section 0.

## 4. Risks and checks before building

- **Speed.** Ranking adds work to an API that had 2.8% of invocations time out (pull request 388, before the timeouts of `2fd39f1d`). Read the new logs first, and set a latency budget in the architecture step.
- **List query.** Pull request 87 measured a slow list on synthetic data of 30,000 events and more; pull request 388 reports about 23 ms warm for about 7,700 events in production, on an older query snapshot. Re-measure before deciding whether to rework it.
- **Moving parts.** Stories 11.16 (map pins, affects area matching), 11.27 to 11.29 (new categories and their backfill, affects interest) and 11.14 (card) are not finished.
- **Legal.** Compliance with Indonesia's PDP Law has not been checked. It treats religious belief and health data as specific personal data. Subscriptions are left out of the interest signals for this reason (section 0).
- **Small audience.** With very few users, measurement will not say much at first.

## 5. Not in this plan

Onboarding interest chips (version 1.1), target-audience area extraction (version 2), push or email digest, a separate read Lambda, a list query rewrite, and public-response caching.
