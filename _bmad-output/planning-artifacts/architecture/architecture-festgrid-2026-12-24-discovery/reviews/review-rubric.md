# Rubric review: AD-64 to AD-68 (Personalized Discovery)

Reviewed 2026-12-24 against PRD 3.21 and 3.22 (FR148 to FR156), the inherited ADs, the project rules and the current code. Planning only; nothing else was changed.

**Verdict:** the core shape (stored ordering, one pure ranking function, `Query.events`, a cron tick, owner-only records) is sound, but the set is **not ready for story writing**: two Rules as written break PRD behaviour, and the read/paging contract, staleness inputs, lifecycle operations and rollout are open enough for two stories to diverge.

**Counts:** critical 2, high 10, medium 8, low 5.

## Critical

### C1. "Not interested" is not applied when a bucket is read (AD-64 Rule 1, AD-68 Rule 5)
AD-64 Rule 1 lists what every read applies (default visibility, series, merge). Not interested is in none of these: the default conditions hold only the past cutoff and the reports filter. The stored ids still hold the event until a rebuild, and AD-66 Rule 5 applies a rebuild only at the next visit. A card therefore returns on reload, on another device, in the merged and anonymous lists, and in the date-order continuation. FR152 says it leaves the list at once; FR151 says the merged list leaves it out.

**Proposed rule (AD-64 Rule 1, add):** "For a signed-in caller, every Discovery read (stored ids, merged, anonymous fallback, date-order continuation, personalization off) also excludes the events in `event_not_interested`, resolved through merges: a row on a merged event excludes its winner. It is a condition of the `discovery` input only; search, filters, calendar and direct links are unaffected. The client also removes the id from its held list at once, and Undo restores it at the same position."

### C2. The daily run can be skipped, or can run before the scrape (AD-67 Rules 1 and 2, with AD-66 Rule 4)
1. AD-66 Rule 4 lets any read after 00:00 Asia/Jakarta rebuild the anonymous row. AD-67 Rule 2 then skips it at 04:30 UTC because it "was built today". One night visitor cancels the post-scrape rebuild that FR154 requires after **every** daily scrape. The same applies to a frequent user who opened the app that morning before the scrape (FR151).
2. The daily scrape is `events.Schedule.rate(cdk.Duration.days(1))` (`festgrid-backend-stack.ts`), so its time of day follows when the rule was created, not the repository. Nothing puts it before 04:30 UTC. If it has not run, no posts are pending, the gate passes, everything is built from yesterday's data and nothing rebuilds it.
3. "Built today" names no day boundary (UTC, Jakarta or `for_day` in the user's zone).

**Proposed rule (AD-67):** "The daily scrape rule becomes a fixed cron at `[time]` UTC, and the discovery window starts at least `[n]` hours after it. A row is due when `daily_built_for` (UTC date of the run, written only by the daily run) is not the current run date. A build by a read or by the mutation never satisfies the daily run. The gate counts posts with `queued_for_extraction_at` in the last 24 hours and `is_extracted = false`."

## High

### H1. Staleness inputs are not stored, so AD-66 Rule 1 cannot be implemented one way
"Built by the daily run" has no column in AD-64's `discovery_buckets`. "Changed locations or settings" has no stored source. "Newer events" is undefined (any event anywhere makes nearly every bucket stale). "Another viewer day" is judged on one `for_day`.

**Proposed rule:** "`discovery_buckets` also holds `built_by` (`READ | REFRESH | DAILY`), `daily_built_for` and `inputs_hash` (saved locations and personalization settings at build). `isStale(row, now, viewerDay, currentInputsHash, newestEventCreatedAt, config)` is true when: age over 6 h; `for_day` differs from the viewer day; an active event was created after `generated_at`; `inputs_hash` differs; `algo_version` differs; or `built_by = DAILY`."

### H2. The paging contract on `Query.events` is incomplete (AD-65)
Not said: how `limit`/`offset` combine with `discovery`; what `hasMore` and `totalCount` mean (items removed by visibility make pages short); the maximum length of `ids` and `excludeIds` on a public field; whether `includeSoftDeleted`, `includeMyArchived`, `perDayLimit` and `timezone` are allowed; how the continuation avoids repeating the winner of a merged id or another occurrence of a shown series.

**Proposed rule:** "With `discovery`, only `limit` (max 50), `offset` and `timezone` are accepted; any other argument is `BAD_USER_INPUT`. First call: no `ids`, `offset` 0. Later bucket pages: `ids` is the next slice (max 50), `offset` 0; a short page is normal and the client advances by the slice, never by the items returned. Continuation: `excludeIds` (the full held list, max 200) with `offset` counting from the start of the continuation; the server also excludes merge winners of those ids and the series of those ids. `discovery.ids` is the authoritative end of the bucket; `hasMore` and `totalCount` refer to the continuation only."

### H3. Where the held ids live, when a new order applies, and Next/Previous are not decided
AD-65 binds Next and Previous but has no rule for it. The current `useListNavigationForEvent` passes frozen ids in the URL (`favoriteIds`); copying that with 200 UUIDs gives a URL of about 7 KB, while another story may use `zustand` or the react-query cache. AD-66 Rule 5 also breaks if react-query refetches the first page on focus or remount, because a call without `ids` returns the new order. "Next visit" is undefined.

**Proposed rule:** "The first response is one react-query entry keyed by (user, `list`, timezone) with `staleTime: Infinity` and no refetch on focus, reconnect or mount. It is replaced only by pull-to-refresh (or its button), a full page load, a user change, a reset or a settings change. Infinite scroll and Next/Previous (modal and full page) read `ids` and the continuation from that entry through one hook; ids never go in the URL. A detail page opened directly has no Discovery list context."

### H4. Location ordering at read time is a second ranking or a lost requirement
AD-65 sends `latitude`/`longitude` with the read and says they "order that response"; Rule 2 says "the order given is the order returned". FR154 (30 km first within each week for anonymous visitors) has no named function; AD-64 Rule 3 forbids a second ranking but `buildBucket` runs at build time. Stories could reorder signed-in buckets on read, or implement FR154 in SQL.

**Proposed rule:** "A read reorders only in two cases, both through one pure function `orderByProximity(ids, coords, config)` in `packages/domain/src/discovery`: the `ANONYMOUS` source with a location (within each ISO week in the viewer's zone, events within 30 km first, AD-22 distance), applied before the first response so `discovery.ids` already has that order; and nothing else. A signed-in bucket takes the browser location only at build (mutation or inline build). A call with `ids` is never reordered."

### H5. The History read conflicts with the default `Query.events` behaviour (AD-68 Rule 3)
`Query.events` applies the past cutoff to every call except `includeMyArchived`, and orders by next date. "Ended events included, ordered by `last_viewed_at`" needs both changed, and nothing says how. Nested `or`/`and` use of `isViewed`, signed-out use and the AI filter vocabulary are also open.

**Proposed rule:** "`{field: 'isViewed', operator: 'eq', value: true}` is accepted only as a top-level `and` condition, requires auth (`UNAUTHENTICATED` otherwise), replaces the past cutoff (deleted, hidden and reported events stay excluded), orders by `last_viewed_at DESC, event_id`, and is excluded from the saved AI filter vocabulary. When several old ids resolve to one winner, the winner appears once at the latest view."

### H6. Required operations and row lifecycles have no home
No mutation is named for clear history (FR156), reset (FR153) or the two settings switches; `user_discovery_state.reset_at` has no named writer. New tables have no rule for permanent event deletion (`deleteEventPermanently`) or merge, so a missing `ON DELETE CASCADE` or a forgotten repoint is likely.

**Proposed rule:** "Writers: `updateUserSettings` (both switches; turning personalization off deletes the bucket in the same transaction), `resetPersonalization` (one transaction: set `reset_at`, delete bucket and not-interested rows; the client then clears its seen list), `clearViewHistory` (hard delete of all the user's `event_views`). All use `requireAuth`. `event_views.event_id` and `event_not_interested.event_id` are FKs with `ON DELETE CASCADE`. `mergeEvents` repoints both to the winner (keep the higher `read_level`, the later time) and `undoEventMerge` restores them, or reads resolve through `merged_into_event_id`: pick one."

### H7. Build cost is not bounded for triggered and public builds (AD-66)
`refreshDiscoveryBucket` is not declared authenticated and has no cooldown. The anonymous rebuild is started by an unauthenticated read with no lock, so concurrent visitors all build inline at day change. This matters for the API Lambda, the DB pooler and the AWS free quota.

**Proposed rule:** "`refreshDiscoveryBucket` uses `requireAuth`, accepts at most 200 `seenEventIds`, and returns without building when the row is younger than `config.minRebuildSeconds` (60) and not stale for another reason. An inline anonymous build takes a single-flight claim (conditional update on the row); a read that loses the claim serves the old row. A failed inline build serves the old row, else date order, never an error."

### H8. No rollout switch, and the measurement arm is undefined (FR155, PRD privacy review)
The PRD requires counsel review before public release and a comparison behind a feature flag. No AD names either. Stories could gate in the web with PostHog, in the API with an env var, or not at all, and the daily run would still build profiles.

**Proposed rule:** "Server switch `DISCOVERY_PERSONALIZATION_ENABLED` (default off, API and Notifier Lambdas): off means no personal build or daily run, and signed-in users get date order. The A/B arm is one PostHog flag read by the web; the control arm omits personalization by sending `discovery.personalized = false`, which returns date order with `source: DATE`. One impression event, named in `@festgrid/analytics` (AD-5), with payload `{position, source: BUCKET | DATE}` and nothing else, ships in the same story as the personalized list."

### H9. Choices the PRD hands to the architecture are still open
The account cap value (`[ASSUMPTION: set with the architecture]`) and the seen demotion measure (30 positions, "the architecture may choose another") are not decided. "Seen" (60 % for 1 s) has no home, the seen list reaches only the mutation (an inline build in a read has none), and nothing clears it at sign-out or account change.

**Proposed rule:** "Start values in `config`: at most `[3]` events of one account (the primary post's account) in any run of 30 and `[10]` per list; a seen event moves down 30 positions, except the FR152 exemptions. One hook in `packages/ui` records seen (60 % visible for 1 s) under a per-user storage key, newest 200. Inline builds run without a seen list; such a row is stale when the client has one. Reset clears the key."

### H10. Failure handling and limits of the daily run (AD-67)
"Due" is computed from rows with no cursor: a user whose build always throws stays due and, being most recent, can fill the 100 slots of every tick. The Notifier Lambda has no `memorySize`, so it runs at the 128 MB default (the API Lambda was raised from that in 2026-12). 100 builds at the 2 s budget leave little room under 300 s. No alarm says the run did not finish.

**Proposed rule:** "Each user is built in its own try/catch; a failure records `daily_attempted_for` and `attempts`, and a user is tried at most twice per run date. The tick stops starting builds when less than 30 s remain. The Notifier Lambda is set to `[512]` MB. The last tick emits EMF metrics `discovery_due_remaining`, `discovery_build_failed` and `discovery_build_ms` (IDEA-096 pattern) with a CloudWatch alarm on remaining or failed above zero."

## Medium

- **M1. AD-63 interplay.** FR144 applies series collapse and logistics hiding to the default Discovery list, and AD-63 Q4 and Q6 are open on exactly "how a Discovery request is marked" and "what is the ranked list". Rule: "The `discovery` input is the Discovery marker of AD-63 Rule 6, and the bucket order is the ranked list of AD-63 Rule 7; search sends the AD-63 marker separately. Collapse is applied at read, keeping the first occurrence in bucket order."
- **M2. Day and time zone of builds.** Daily-built user rows have no stated zone; the anonymous Today and Next 7 lists are cut on the Jakarta day while viewers may be in another zone. Rule: "A build uses `users.timezone`, else Asia/Jakarta, and stores it; the read always re-applies the time window in the viewer's zone (AD-20); the anonymous Today list is built with one extra day of margin."
- **M3. Determinism of the ranking.** Shares per 10 and 10 % exploration need a fixed rule, or tests and merged results differ. Rule: "Ties break by first display date, then id; exploration uses a seed of (user id or `anonymous`, `for_day`) passed in `config` or `signals`; no `Math.random` or clock read inside `buildBucket`."
- **M4. Write race.** "Reset happened after the build started" needs a defined start and an atomic check. Rule: "`generated_at` is the build start; the upsert is one statement that requires `generated_at` newer, the switch on and `reset_at < generated_at`."
- **M5. No "Enforced by" lines.** Unlike other ADs, none of AD-64 to AD-68 names a test, so "no second ranking" and "owner only" are unenforced. Rule: "A ratchet: only `apps/backend/src/lib/discovery` writes `discovery_buckets`, only it and tests import `buildBucket`; `apps/web` imports no ranking function; `auth-surface` and RLS tests cover the new fields and tables; `config` share tests."
- **M6. Speed targets (FR148) have no measure.** Rule: "The API logs `discovery_read_ms` and `discovery_build_ms` as EMF metrics; targets p95 500 ms and 2 s; a story that misses them on prod volume reports it before the switch is turned on."
- **M7. AD-2 departure not stated.** `discovery` selects ordering and a window outside the DSL, and bans DSL input. Rule: "AD-65 amends AD-2: `discovery` is the one non-DSL selector on `Query.events`, allowed because it orders rather than filters; no other collection may copy it without an AD."
- **M8. View record semantics (AD-68 Rule 2).** "Only rises" does not say that the time moves on every open, or what a level call without a row does. FR156's 90 days counts from the last open. Rule: "Every call upserts; `level` 0 sets `last_viewed_at = now`; `read_level = greatest(old, level)`; levels other than 0, 1, 2 are `BAD_USER_INPUT`; reads ignore rows older than 90 days even before the sweep removes them."

## Low

- **L1.** "Every 5 minutes from 04:30 to 05:55 UTC" is not one cron expression (two rules, or `*/5` with hours 4 and 5 and a code guard). The stack test pins the EventBridge rule count at 7.
- **L2.** A unique nullable `user_id` does not stop two NULL rows; state the fixed anonymous id and that its upsert conflicts on `id`.
- **L3.** `seenEventIds`, `ids`, `excludeIds` and coordinates reach the API; add "never logged" (FR153: never in logs as a list).
- **L4.** `recordEventView` is up to three API calls per detail view; note it against the free quota, and allow skipping level 1 if level 2 follows.
- **L5.** The run is prod-only; state how it is exercised elsewhere (manual invoke with `{ jobType: 'discovery-rebuild' }`), and add "the newly built tables and the cron rule are recorded in `docs/infrastructure`".

## Checklist summary

| Criterion | Result |
| --- | --- |
| Fixes real divergence points | Partly: H1 to H6, H9 |
| Rules enforceable and effective | No: C1, C2, H1, M5 |
| Nothing open lets stories diverge | No: H2 to H6, H8 |
| Every PRD requirement has a home | No: not-interested effect, clear history, reset, FR154 ordering, seen rule, cap value, FR155 flag, speed targets |
| No contradiction with inherited ADs | Mostly: AD-2 departure unstated (M7); default visibility versus History (H5); AD-63 open points not linked (M1) |
| Operational envelope | No: rollout switch, alarms, memory, failure handling, scrape timing |
