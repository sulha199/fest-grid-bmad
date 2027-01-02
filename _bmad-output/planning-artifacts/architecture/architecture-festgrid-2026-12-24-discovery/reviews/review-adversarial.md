# Adversarial Review: AD-64 to AD-68 (Personalized Discovery and Viewed History)

Date: 2026-12-24. Scope: `festgrid-architecture-spine.md` AD-64 to AD-68, PRD 3.21 and 3.22 (FR148 to FR156), project rules, and the current code where an attack depends on it. Review only; no spine, PRD or code change.

**Verdict:** not ready for story creation. The five ADs fix the main shapes, but stories can obey them to the letter and still show "Not interested" events again, leave the anonymous bucket without the day's scrape, loop on staleness for some viewers, and open an unbounded public cost path.

Method: each finding names two builds (A and B) that both satisfy the current ADs, what goes wrong, and the rule that closes it.

Counts: critical 2, high 10, medium 9, low 4.

---

## Critical

### C1. "Not interested" is enforced only at build time, and a merge drops it

- **A (read path):** AD-64.1 says every read applies "the default Discovery visibility, series and merge rules". "Not interested" is none of these, so the read returns the stored ids as they are.
- **B (card action):** `setNotInterested` writes the row (AD-68.5) and removes the card optimistically.
- **Failure:** the next load returns the event again from the stored bucket. It also returns through the anonymous bucket (`ANONYMOUS`, and the 4-in-10 part of `MERGED`), through the date tail (`excludeIds`), and through pull-to-refresh when the bucket is not stale. FR152 says it leaves at once, and only a reset brings it back.
- **Second route:** `mergeEvents` (`apps/backend/src/lib/events/merge-events.ts`) repoints favorites, calendar additions and reports, not `event_not_interested`. A mark on the loser does not exclude the winner.
- **Rule:**
  1. Every response of `Query.events` with `discovery` (stored page, `ids` slice, `MERGED`, `ANONYMOUS`, date tail) excludes the caller's `event_not_interested` events, matched after merge resolution (own id or any loser merged into it). It is one shared condition in one module.
  2. State whether search, filters and History are unaffected (PRD: they are).
  3. `mergeEvents` and `undoEventMerge` own repointing and dedup for `event_not_interested` and `event_views`, journalled like favorites (views: keep the max `last_viewed_at` and `read_level`).

### C2. The lazy anonymous rebuild at Jakarta midnight collides with the daily run and with "older than anonymous"

- **A (read story, AD-66.4):** the first read after 00:00 Jakarta (17:00 UTC) rebuilds the anonymous row. `generated_at` is now.
- **B (daily run story, AD-67.2):** "a tick first rebuilds the anonymous bucket if it was not built today". "Today" is taken as the Jakarta day, the same as AD-66.4.
- **Failure 1:** at 04:30 UTC (11:30 Jakarta) the row is already "built today", so the post-scrape rebuild never happens. The anonymous bucket never contains that day's posts until the next midnight rebuild. FR151 and FR154 are broken.
- **Failure 2:** after midnight every user row is older than the anonymous row, including one built at 23:55. AD-66.3 serves them all `MERGED` (40% generic), although no scrape happened. PRD says "older than the last **daily** rebuild".
- **Related:** users who refreshed after midnight are "already built today" and are skipped by the run. A read-triggered anonymous rebuild also has no concurrency rule, so many public reads at rollover all build and write.
- **Rule:**
  1. Store `daily_run_day` and `daily_run_at` (set only by the cron tick) apart from `generated_at`. "Built today" in AD-67 means `daily_run_day = today` for both the anonymous and user rows.
  2. `MERGED` applies when the user row's `generated_at` is older than the anonymous row's `daily_run_at`.
  3. The day-rollover rebuild changes neither field, is single-flight (conditional claim update), and other readers serve the old row.

## High

### H1. The bucket row cannot answer the staleness function

- AD-64 columns have no record of who built the row and no input watermark. AD-66.1 needs "built by the daily run", "changed locations or settings" and "newer events".
- **A** adds `built_by`. **B**, the daily-run story, writes only the listed columns. The read treats daily rows as fresh, so the seen list and browser location are never applied (FR151 broken).
- **A** detects settings changes by `user_settings.updated_at`. That column also moves for `jobs_last_opened_at` and `last_job_push_at`, so the bucket is stale after every Jobs visit. **B** ignores soft-deleted or edited `user_locations`.
- "Newer events" can mean `events.created_at > generated_at` (one build compares with `updated_at`, so every highlight backfill marks all buckets stale).
- **Rule:** add `built_by` (`DAILY | ON_DEMAND | INLINE`), `inputs_at` (snapshot time), and an explicit `user_discovery_state.inputs_changed_at` written by the location, personalization and reset writers. Define "newer events" on one column (`events.created_at`, visible, not merged).

### H2. No single owner of the viewer's day and timezone

- **A (mutation):** `refreshDiscoveryBucket(seenEventIds, latitude, longitude)` has no timezone, so it builds with `users.timezone ?? Asia/Jakarta`.
- **B (read):** uses the `timezone` argument of `Query.events` (browser zone) as today (FR140).
- **Failure:** for a user with no stored zone in Makassar or abroad, `for_day` or `timezone` never matches: permanently stale, a mutation on every visit, and near midnight an inline build on every Today open. The daily run has the same mismatch. The anonymous Today list is a Jakarta day served to other zones.
- **Rule:** the mutation takes `timezone` and both sides call `resolveViewerTimezone` with the same precedence. Staleness compares **the day** (`for_day` against today in the request's zone), never the zone name. Today and Next 7 days are always re-filtered by the read's time window and topped up from the date tail.

### H3. Off and reset can lose the race, and the state row has two writers

- **A (build):** reads `personalization_enabled` and `reset_at`, finds them fine, then upserts.
- **B (reset):** deletes the bucket and sets `reset_at` between those two statements. A's upsert recreates the bucket. Both obey AD-64.6.
- AD-67.4 says `user_discovery_state` is written at most once per user per day, by the discovery read. A reset story must also write `reset_at`; a builder taking the rule literally cannot.
- "Newer `generated_at` wins": if it is the finish time, a slow build with old inputs overwrites a newer one (for example one without the latest Not interested mark).
- Off then on within one build leaves no trace for the check.
- **Rule:** `generated_at` = input snapshot time. The write is one transaction that locks the user's `user_discovery_state` row and rechecks enabled and `reset_at <= generated_at`; off and reset take the same lock and both bump `reset_at`. The once-a-day limit applies only to `open_days` and `last_opened_at`.

### H4. The `discovery` paging contract is undefined beyond "send a slice"

- `hasMore`, `totalCount`, `limit`, `offset`, first page size and the tail's start are unspecified.
- **A (server):** drops ended or hidden ids from a slice and returns `hasMore` for the slice. **B (client):** follows the existing pattern `offset = pages * 10` or counts `items.length`. Result: skipped or repeated cards, or a tail that never starts.
- Tail: `excludeIds` holds the stored ids. A stored id that was merged resolves to the winner in the list, but the tail excludes only the loser id, so the winner repeats. Series and merge duplicates between list and tail are not covered.
- `latitude/longitude` on a later page: A reorders the slice by distance, although AD-65.2 says the order given is the order returned.
- Off (AD-65.4): A returns `discovery: null`, B returns `source: ANONYMOUS`. FR155 then records different "bucket or date" values.
- **Rule:** one domain cursor function owns paging: the client advances by ids **sent**, not items received; location ordering is applied only on the first call and is reflected in the returned `ids`; the tail excludes after merge resolution on both sides and pages by `offset` within the excluded set; add `source: DATE` (empty `ids`) for off; reject `offset` with `ids`, and reject `perDayLimit`, `includeSoftDeleted`, `includeMyArchived`, `query`, `filter` and `expression` with `discovery`.

### H5. Where the client holds the ids is open, and the existing pattern leaks them

- AD-65 binds Next and Previous but does not say how the ids reach the detail page.
- **A** copies the current convention (`favoriteIds`, `postEventIds` as URL parameters, `navigation-hook.ts`): up to 200 UUIDs (about 7 KB) in the URL. PostHog records `$current_url`, request logs on the web host keep it, and a shared link gives away the personal order. This breaks AD-68.6 and FR153 in a way no test of "analytics properties" catches.
- **B** keeps them in memory; a full page load then calls `discovery` with no `ids`, gets a different (rebuilt) bucket, and Next jumps or repeats.
- **Rule:** ids are held in one client store (memory plus `sessionStorage`, keyed by user id or anonymous, list and `generatedAt`), never in a URL, analytics property or log. The URL carries only `fromList=discovery`. With no stored list the detail page shows no Next or Previous.

### H6. Stale client lists survive reset, off, pull-to-refresh and account change

- AD-65.2 lets any held `ids` be replayed. **A (Settings):** turns personalization off or resets. **B (home):** keeps paging its held `ids` or the React Query pages (staleTime 30 s, key without a user). The personal order stays after "off" (FR153). The existing cache discard runs on sign-out and account switch, not on off, reset or anonymous-to-signed-in, and does not know a new store (H5).
- Existing optimistic writers use `setQueriesData(['events'])`. A Discovery query under that prefix is rewritten by code that does not know its page shape.
- Pull-to-refresh: A calls the mutation and the refetch in parallel and shows the old order; B refetches while passing the old `ids` and can never change order.
- A background result applied by React Query refetch on window focus moves cards while the user scrolls (PRD forbids it).
- **Rule:** one hook owns Discovery state. Key includes user id or anonymous, list, and timezone day; `refetchOnWindowFocus` and `refetchOnReconnect` off; reset, off, sign-in and sign-out clear the store and the query. Pull-to-refresh is `await mutation` (only when stale), then a first call without `ids`.

### H7. History through `Query.events` has no defined visibility, and offset paging moves under the user

- **A:** adds `isViewed` to the normal path, so default visibility hides ended events (PRD: they stay). **B:** uses `includeMyArchived`, which forces "ended or hidden or reported" plus favorite, calendar or subscription. **C:** skips visibility and returns moderator-hidden events.
- Order: each open moves the entry to the top (AD-68.2). Infinite scroll by offset then repeats and skips. Next from item N records a view, the list reorders, and Next or Previous oscillates.
- "Merged ids resolved" with one row per `(user, event)` gives two entries for loser and winner (see C1.3).
- **Rule:** state the exact predicate: owner's rows, `last_viewed_at` within 90 days, not soft-deleted (no moderator override), ended included, whatever the reported state is (owner to decide). `isViewed` allows only `eq true`, only under a top-level `and`, requires auth, and alone selects the order. Page by cursor `(last_viewed_at, event_id)`; detail navigation from History uses the frozen ids of H5.

### H8. The public input and the rebuild mutation have no bounds or rate limit

- `ids`, `excludeIds` and `seenEventIds` are unbounded arrays. GraphQL armor limits the document, not variable length. A public request can carry megabytes of UUIDs (Lambda accepts 6 MB, more than 100,000 ids), which exceeds the Postgres bind-parameter limit or costs seconds of a 1024 MB Lambda.
- The API Gateway usage plan (50 rps) has no effect on these calls: no method sets `apiKeyRequired` (`festgrid-backend-stack.ts`, near line 975). At about 30 GB-s per second of abuse, the monthly 400,000 GB-s free allowance is gone in under four hours.
- **A** (mutation) rebuilds on every call. **B** (client) calls it on every `stale`, in every tab. "Newer events" is true again minutes later during extraction. Any account can loop it.
- **Rule:** reject (do not truncate silently) more than 200 `ids`, more than 500 `excludeIds` (200 + anonymous 200 with margin) and more than 200 `seenEventIds`; accept UUIDs only, deduplicated; validate latitude and longitude ranges. The mutation re-evaluates staleness server-side and enforces a minimum interval per user (for example 5 minutes, claimed atomically). Add stage-level method throttling and a billing or usage alarm; note the pre-existing unbounded `id in` condition as a backlog row.

### H9. The daily run's completion gate and capacity are not testable as written

- "Posts queued in the last 24 hours still unextracted": **A** counts any `is_extracted = false` (permanently failed posts hold the run until 05:30 every day); **B** counts live claims only (claims expire, so it starts early).
- Posts of an async vendor job that has not returned are not queued yet, so the gate passes with zero posts. The scraper rule is `rate(1 day)`, which follows deploy time (observed about 03:13 UTC); after a redeploy the scrape can run after 05:55 and the run ranks yesterday's data, then skips today.
- The notifier Lambda has the 128 MB default. 100 sequential builds over the whole catalogue can hit memory or the 300 s timeout. EventBridge retries a failed async run, and a long tick can overlap the next. A user whose build always fails stays due, is the most recent, and is retried each tick.
- **Rule:** define "pending" with `post-extraction-status` (queued or extracting, within claim TTL) plus open scrape jobs of today's batch; pin the scraper to a `cron` before the window. Load candidates once per tick; per-user try/catch with a failure marker for the day; reserved concurrency 1 or a tick claim; set notifier memory from a measurement; run retention in its own try/catch before the user loop.

### H10. Writers for clear, reset and settings are unnamed, and `recordEventView` can resurrect cleared data

- AD-68 names writers for views and Not interested only. Clear history, reset and the two settings have none. **A** (Settings story) and **B** (History story) can each build a clear, one of which leaves bucket interest or state behind.
- The 5 s and 10 s calls fire after open. If the user clears history (another tab) or the 90-day delete runs in between, an upsert recreates the row. An offline or retried level 0 does the same.
- **Rule:** name `clearViewHistory`, `resetPersonalization` and the settings mutation, each `requireAuth` in one module. Only level 0 inserts and sets `last_viewed_at`; levels 1 and 2 are `UPDATE ... SET read_level = greatest(...)` and write nothing if the row is gone. Clear history bumps `inputs_changed_at` (H1), and the bucket is rebuilt, because FR156 says clearing removes the interest signals.

## Medium

### M1. Seen list: size, scope and demotion inputs
A keeps 200 newest; B keeps the first 200. A clears it on reset on this device only if the key scheme matches; B stores it unkeyed, so one user's list demotes for another on a shared device. The "opened" exemption reads `event_views`, which is empty with history off. **Rule:** one client module owns the list (keyed by user id, FIFO newest, merged ids resolved server-side); the pure function takes `opened` from views and accepts that history off removes that exemption.

### M2. "First open" and the inline build
Two tabs or SSR plus client on first visit start two inline builds, both without a seen list or (in one) location. `refetch` during a build can show a second order. **Rule:** single-flight per user with the same claim as H8; the loser of the claim is served anonymous with `stale`.

### M3. Inline build and the 2 s target on a public query
The public `events` resolver gains writes (bucket build, `open_days`). A retried or prefetched query counts as an open; detail-page navigation calls may count too. **Rule:** only the first-page call (no `ids`) from the Discovery page writes state, awaited before the response (AD-66), and a failure never fails the list.

### M4. Account cap, series and merge after build
Merges and series rolls after a build change account shares and can put a series twice (stored member plus tail member). **Rule:** series reduction runs once over list and tail in the same module; caps are build-time only and documented as such.

### M5. Retention outside the cron
The delete runs only in the prod cron window and only if the tick reaches it. History and signals then include rows older than 90 days. **Rule:** readers filter `last_viewed_at >= now - 90 days`; the delete is housekeeping.

### M6. Restoring an interest category
"A new favorite or calendar addition restores it at once": re-favoriting restores a soft-deleted row (old `created_at`), and merges touch `updated_at`. Builds using either column disagree. **Rule:** define the addition timestamp (a `reactivated_at`, or `created_at` with re-add counted as new) and test it.

### M7. New tables versus account and event lifecycle
`user_discovery_state` has no stated FK cascade, and it is not in AD-68's Binds; `event_views.event_id` and `event_not_interested.event_id` have no stated delete action for hard-deleted events (retention jobs). The daily "due" query does not exclude soft-deleted users, although their data must be unused. **Rule:** state PK, both FKs with cascade, RLS for `discovery_buckets` and `user_discovery_state` too (RLS on, no policy), and exclude `users.deleted_at`. Fix the anonymous row's uniqueness with a partial unique index or check (`UNIQUE(user_id)` allows many NULLs in Postgres).

### M8. Religion and holiday neutrality is stated for favorites only in the PRD
AD-64.4 "signals are neutral" can be read as score only; a type such as a religious gathering, or the exploration and "not interested" paths, can still raise or lower related events, and a religious reading history is stored server-side. **Rule:** neutral categories contribute nothing from favorites, calendar, reads and Not interested, in one function with tests; types of an event whose only categories are neutral also contribute nothing (owner to confirm). Keep the counsel review gate on the release flag.

### M9. No release switch or kill switch
PRD requires comparison behind a flag and a counsel review before public release; no AD owns it. Stories may gate the UI only while the cron and mutations run. **Rule:** one server flag gates the bucket, the cron and impression source; off means `source: DATE`.

## Low

- **L1.** `algo_version` bump makes user rows stale but not the anonymous row (AD-66.4 checks day only). Add version to that check.
- **L2.** Read-time filtering breaks the 6/2/1/1 pattern per 10 cards. State that the shares are a build property.
- **L3.** `recordEventView` needs validation of `level` in 0 to 2, resolution of a merged `eventId` to the winner, and refusal of soft-deleted events. A client can claim level 2 at once; this affects only its own bucket, accept it.
- **L4.** AD-65 does not say the response for signed-in data is uncacheable by any shared cache or service worker. State that `discovery` responses are POST-only, never prefetched into server-rendered HTML shared between users.

## What held up

- User id comes only from context, and the auth-surface ratchet forces `requireAuth` on the new mutations.
- The API request log records root fields only, never variables, so ids and coordinates do not reach API logs through it.
- A stored list that only orders, with visibility applied at read, closes most ended and hidden event cases.
- The existing auth provider discards the query cache on sign-out and account switch (H6 covers what it does not).
