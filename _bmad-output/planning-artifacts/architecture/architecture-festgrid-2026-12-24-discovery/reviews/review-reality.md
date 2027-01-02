# Reality check: AD-64 to AD-68 (Personalized Discovery)

Date: 2026-12-24. Scope: `festgrid-architecture-spine.md` lines 4184-4240, checked against the code on this branch and PRD 3.21 / 3.22. Nothing else was changed. Nothing was run: no tests, no deploy, no production query.

## Verdict

The main shape is buildable on today's code (a `discovery` branch in `Query.events`, a pure ranking function, ticks on the Notifier Lambda), but one rule combination stops the daily run from rebuilding buckets as the PRD requires, and six other points need a written decision before stories are cut.

Short paths used below: `resolvers.ts` = `apps/backend/src/schema/resolvers.ts`; `stack.ts` = `apps/infrastructure/lib/festgrid-backend-stack.ts`; `home-content.tsx` = `apps/web/src/app/[locale]/home-content.tsx`.

## What was verified as workable

- `Query.events` can take a new input. It is one resolver (`resolvers.ts:3711`) with an SDL signature in `events.graphql`; a new argument and a new `EventConnection.discovery` field are additive. `buildOptimizedDrizzleSelect(..., { path: 'items' })` is not affected (AD-17), and `discovery` is not a table column.
- A given id order can be preserved in SQL (`ORDER BY array_position($ids::uuid[], events.id)`) or in memory, but it needs a new branch: the flat path always orders by date or `favorites.created_at` (`resolvers.ts:4309`).
- Public access is unchanged. `Query.events` is in `OPTIONAL_AUTH_ROOT_FIELDS` (`auth-surface.ratchet.test.ts:122`), and the silent probe `eventsAuthProbe` already gives the user id from context only.
- `uuid('...').array()` fits drizzle-orm 0.30.10 (array columns are already used, `schema.ts:508-516`). A `cardinality <= 200` CHECK is hand-written SQL.
- RLS: `db/row-level-security.test.ts` fails for any public table without RLS; migration 0084 shows the hand-written form. `packages/database/delete-order.ts` derives the delete order from foreign keys, so new tables need no list edit.
- The web proxy (`apps/web/src/app/api/graphql/route.ts`) only forwards POSTs; no server-side caching. The API request log records no variables (`request-log-plugin.ts:5`), so latitude/longitude and id lists are not logged.
- `computeDistanceKm` (AD-22) exists in `packages/domain/src/geolocation`.
- Lambda runs in us-east-1 (`apps/infrastructure/bin/infrastructure.ts:10`, deploy workflows); `docs/infrastructure/3-database.md` (Backups) implies the database is there too.

## Critical

### C1. The daily run skips buckets that were built earlier the same day
- Evidence: AD-67 rule 2 rebuilds the anonymous bucket only "if it was not built today" and users "minus those already built today". AD-66 rule 4 rebuilds the anonymous bucket on the first read after Jakarta midnight; AD-66 rule 2 and the mutation build user buckets at any hour. The scrape starts about 03:14 UTC (`discovery-bucket-plan-2026-12-23.md`, "Daily run, for architecture").
- Effect: one visit between midnight and the run (for example 08:00 WIB = 01:00 UTC) marks the bucket as built today. The run then skips it and the day's new posts are missing from it. PRD FR154 says the anonymous bucket is rebuilt after every daily scrape and extraction. Low traffic makes this the normal morning case. "Today" also has no stated zone.
- Fix: define "due" as `generated_at < this run's window start` (today 04:30 UTC), for the anonymous row and for users. Do not use a calendar day.

## High

### H1. The Notifier Lambda has 128 MB
- Evidence: `stack.ts:705-710` sets no `memorySize`, and `sharedLambdaProps` (`stack.ts:290-303`) sets none, so the default 128 MB applies. The API Lambda was raised to 1024 MB after cold starts at 128 MB used all the memory and took 4.5-30 s (`stack.ts:394-398`).
- Effect: AD-67 asks for up to 100 builds in 300 s on that function, with about 1/14 of a vCPU. The budget in AD-67 is not plausible as written.
- Fix: AD-67 states the memory (start at 1024 MB, then measure), says candidates are loaded once per tick and shared, and sets a time budget checked before each user (the job sweeps already do this). By a rough estimate, 500 builds x 1 s x 1 GB is about 15,000 GB-s a month, well inside the 400,000 GB-s free tier.

### H2. The History page cannot be served by `Query.events` as AD-68 rule 3 says
- Evidence: the normal path always adds `buildDefaultEventVisibilityConditions` (`buildDefaultEventVisibilityConditions.ts`: `scheduleDateRange overlaps` from the past cutoff), so ended events are removed. The only path without it, `includeMyArchived` (`resolvers.ts:4005-4030`), forces hidden-only AND favorited/calendar/subscribed. PRD 3.22 says ended events stay listed.
- An unmapped DSL field is ignored silently (`packages/graphql-select/drizzle-where.ts:46-49`). An `isViewed` condition sent to an API that does not know it (web deployed before the API) returns the whole catalogue.
- Ordering by `lastViewedAt` is not a condition. The only precedent is a special case on the raw `query` argument for favorites (`resolvers.ts:4053`, `4309`).
- Fix: specify a third visibility branch (default visibility without the date cutoff, deleted/reported still excluded, `requireAuth`), the sort (`last_viewed_at DESC, event_id`), and the merged-id join. Prefer an explicit argument (for example `history: true`) over a DSL field, so an old API rejects it instead of returning everything.

### H3. The paging contract breaks on refetch and on filtered slices
- Evidence: the list is a `useInfiniteQuery` with `staleTime: 30_000` (`home-content.tsx:243-266`, `query-provider.tsx`). On window focus or remount (Back from a detail page) TanStack refetches from the first page, which sends no `ids` (AD-65 rule 2), so the server returns whatever bucket is stored now. After `refreshDiscoveryBucket` that is a new order, against AD-66 rule 5 and PRD FR151 (next visit or pull-to-refresh only).
- `hasMore` is derived from the fetched rows (`resolvers.ts:4414`). With an `ids` slice it is always false, and the web stops paging (`home-content.tsx:263`). A slice with hidden events returns a short or empty page. `totalCount` drives the count pill (`home-content.tsx:290`) and would count the slice.
- Fix: AD-65 states that the client pins `ids` for the list's lifetime (kept outside the query pages, reused on every refetch, cleared only by pull-to-refresh or a new visit), that the client computes `hasMore` from its own list and then the date tail, what `totalCount` means or that it is hidden, and how the tail's `offset` is counted.

### H4. Next and Previous have no way to receive the bucket order
- Evidence: the detail page builds its own date-ordered list (`apps/web/src/features/events/navigation-hook.ts:53-82`); the home card link carries only `?fromList=true` plus filters (`home-content.tsx:426`). Favorites pass frozen ids in the URL, which for 200 UUIDs is about 7 KB and would travel in shared links.
- Effect: AD-65 "Binds" names Next and Previous, but no rule says how. Unchanged, they follow date order or disappear.
- Fix: add a rule. For example, the pinned ids live in a client store (or the query cache under a fixed key) and the link carries only `fromList=discovery`; a direct load or a shared link has no list context.

### H5. "Not interested" and merged ids are not applied on the read
- Evidence: AD-64 rule 1 applies "default Discovery visibility" only; "Not interested" is not part of it, and no rule in AD-64/65 filters `event_not_interested` for `ids` slices, the date tail or the merged returning-user list. PRD FR152 says the event leaves the list at once and returns only after a reset; a pinned or stored id list keeps it.
- A merged loser is soft-deleted with `merged_into_event_id` set (`apps/backend/src/lib/events/merge-events.ts:286`), so `Query.events` drops it. "A merged id resolves to the winner" needs an explicit id-mapping query (and a rule for chains) that does not exist today. The same applies to "Not interested" on a loser.
- Fix: AD-65 states the read pipeline: resolve merges, drop duplicates, drop the caller's not-interested ids (also from the tail), then apply visibility.

### H6. Staleness cannot be computed from the stored columns
- Evidence: AD-66 rule 1 and PRD FR151 need "built by the daily run"; AD-64 "Binds" lists no such column. "Changed locations or settings" also has no defined source: `user_settings.updatedAt` moves for unrelated writes (the jobs badge watermark), and removing a location is a soft delete.
- Fix: add `built_by` (`CLIENT | DAILY`) and an input marker (for example `inputs_changed_at`, set by the location and personalization mutations, or a hash of the inputs).

## Medium

### M1. The tick window is not one cron expression, and stack tests pin the rule count
- `cron(0/5 4-5 ...)` also fires 04:00-04:25. It needs two rules (`30-59/5` at hour 4, `0/5` at hour 5) or a time check in code. All current rules are `rate()` (`stack.ts:751-810`, `1119-1135`). `festgrid-backend-stack.test.ts:48` and `:649` assert 4 and 7 rules.
- The notifier handler has no branching: every event runs both daily sweeps (`lambdas/notifier.ts`). The `jobType` check (`hasJobType`) must come first and return, as AD-67 rule 5 intends.
- Fix: write "two prod rules with payload `{ jobType: 'discovery-rebuild' }`" into AD-67.

### M2. The daily scrape time is not fixed
- The scrape rule is `rate(1 day)` (`stack.ts:751-753`), anchored to when the rule was created or last changed, not to a clock time. The observed 03:14 UTC can move after a rule replacement, and the 04:30 window would silently run before the scrape.
- Fix: change the scrape rule to a cron in the same story, or make the gate "today's scrape batch has run" (`scraper_batch_runs`).

### M3. The "still unextracted" gate is incomplete
- It can be queried: `posts.is_extracted = false AND queued_for_extraction_at > now() - 24h` (`schema.ts:370`; no index, so each tick scans `posts`, acceptable at today's size).
- It misses events still in `DataIngestionQueue`: the AI Lambda marks the post extracted after sending the messages (`process-ai-job.ts:820-930`) and the ingestor drains on its own 5-minute tick. A tick can run before the last events exist.
- A failed post releases its claim (`extraction-ledger.ts`, `queuedForExtractionAt: null`) and so does not block, although a retry is pending.
- Fix: state the exact predicate and require one quiet tick (or check the ingestion queue depth) before building.

### M4. Overlap, retries and silent failure of the daily run
- A 300 s timeout on a 5-minute schedule, plus Lambda's automatic retry of a failed asynchronous invocation, can run two ticks at once over the same "due" set. The transaction pooler rules out session advisory locks. The result is safe (newer wins) but doubles the work.
- There is no alarm for this function; prod has three alarms, all for the scraper (`stack.ts:1150-1201`).
- Fix: per-tick time budget well under 300 s, `retryAttempts: 0` on the targets, and a metric for "due users left at 05:55".

### M5. The speed budgets need a definition
- Warm: plausible. One region, a few sequential queries (the pool is `max: 1`, `db/client.ts:30`, so nothing runs in parallel) and pure ranking over hundreds of events.
- p95 < 500 ms for reads: not assured. With little traffic a large share of requests can be cold, and cold totals were seconds before the memory change; the result at 1024 MB is recorded as unknown (`stack.ts:397`). Not measured for this review.
- Fix: say whether the budgets are server duration including cold start, and make measuring from the `request` log lines an acceptance item.

### M6. Returning-user merge and anonymous rebuild differ from the PRD
- PRD 3.21 merges when the user's bucket is older than "the last daily rebuild". AD-66 rule 3 compares with the anonymous row, which rule 4 also renews on a read, so users get the 6/4 mix (and no inline Today build) although no daily run happened.
- Rule 4 has no lock: concurrent first reads each build. Its Asia/Jakarta day can also differ from a signed-out viewer's day.
- Fix: compare with the last daily run's time; accept and state the duplicate build.

### M7. Foreign keys, merge and permanent delete for the new tables
- AD-68 gives no `ON DELETE` for `event_views.event_id`, `event_not_interested.event_id` or `user_id`. Without cascade, `deleteEventPermanently` and user hard delete fail. Existing event references use cascade (`schema.ts:589-721`).
- If `mergeEvents` is changed to move rows to the winner, the restricted dedup-review apply role needs new grants (`docs/infrastructure/3-database.md`, owner-run grants).
- Fix: state cascade on all four keys and "resolve on read, do not move rows in merge".

### M8. Input bounds are missing
- `ids`, `excludeIds` and `seenEventIds` come from clients, `Query.events` is public, and non-UUID values in an `inArray` become a database error. Only the stored arrays have a limit (200).
- `discovery` is rejected with `query`, `filter`, `expression` but not with `perDayLimit`, `includeSoftDeleted`, `includeMyArchived`.
- Fix: cap at 200, validate UUIDs, reject the other three arguments.

### M9. "Series and merge rules" do not exist yet
- `Query.events` has no series or logistics grouping (Epic 13 is planned, AD-63). PRD 3.21 expects the Section 3.20 rules to hold.
- Fix: AD-64 says the bucket inherits them when Epic 13 ships, or names the dependency.

## Low

- L1. The RLS rule is in AD-68, whose "Binds" omits `discovery_buckets` and `user_discovery_state`. The test will catch it; say "every table of AD-64 to AD-68".
- L2. AD-66 does not say `refreshDiscoveryBucket` requires a session. The ratchet demands `requireAuth` as a straight-line call before the first `await`, or a public-list entry.
- L3. A nullable unique `user_id` does not limit the table to one anonymous row in Postgres (NULLs are distinct). Upsert the anonymous row on its fixed `id`.
- L4. AD-67 rule 4 (`user_discovery_state` written at most once a day, by the read) conflicts with `reset_at`, which a reset writes (AD-64 rule 6).
- L5. The stories that add the cron rules and tables must update `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` (CLAUDE.md section 4).

## Source note

The "stay inside the AWS free quota" constraint is in PRD 3.21 and in the project memory note `project_aws_free_tier.md`.
