---
title: 'API: log the operation name and add timeouts to outbound calls'
type: 'feature'
created: '2026-12-22'
status: 'done'
baseline_commit: '7468a4828bc330e2007658e55305448cba284d36'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The API function logs no operation name, and some outbound calls have no time limit of their own.

**Approach:** One JSON line at the start and end of each GraphQL request, one watchdog line shortly before the function's time limit, and timeouts on the database connect, oEmbed and Geoapify calls.

## Boundaries & Constraints

**Always:** GraphQL schema, resolvers, authorization and database writes unchanged. Log lines never carry variables, query text, headers, tokens, cookies, bodies, user ids, emails, URLs or error messages. No new dependency.

**Ask First:** Any change to the schema, a resolver, authorization or a database write.

**Never:** Alarms, gateway access logs, infrastructure, memory, concurrency, `statement_timeout`, list query, event card, registration, outbound links, extraction code.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Named or anonymous operation | valid query | start and end lines with name, type, root fields, duration, `ok` | N/A |
| Hostile name | long, with control characters | capped at 64, stripped | N/A |
| GraphQL error | parse, validation or resolver `GraphQLError` | `graphql_error` and first error code | N/A |
| Unexpected throw | resolver throws `Error` | `exception` | N/A |
| Slow request | 3 s of function time left | one `request_watchdog` line with pending calls | timer cleared on return or throw |
| oEmbed timeout or network error | fetch aborts or rejects | `UNAVAILABLE`, cached 2 min (owner, after PR review; was: not cached) | no throw |
| Geoapify timeout | fetch aborts | `GeolocationApiError` status 504 | caller keeps its existing handling |

</frozen-after-approval>

## Code Map

- `apps/backend/src/server.ts` -- builds Yoga and its plugins
- `apps/backend/src/lambdas/api.ts` -- API handler, has the Lambda context
- `apps/backend/src/db/client.ts` -- the one postgres client and its `debug` hook
- `apps/backend/src/lib/instagram-oembed/adapter.ts` -- oEmbed fetch and cache write
- `apps/backend/src/lib/geolocation/geoapify-client.ts` -- four Geoapify fetches

## Tasks & Acceptance

**Execution:**
- [x] `apps/backend/src/lib/observability/request-tracker.ts` -- current-request slot, `trackExternalCall`, last DB query start, watchdog
- [x] `apps/backend/src/lib/observability/request-log-plugin.ts` -- Yoga plugin that writes the `request` lines
- [x] `apps/backend/src/server.ts`, `apps/backend/src/lambdas/api.ts` -- wire the plugin, tracker and watchdog
- [x] `apps/backend/src/db/client.ts` -- exported options with `connect_timeout: 5`; record query start in `debug`
- [x] `apps/backend/src/lib/instagram-oembed/adapter.ts` -- 8 s signal; do not cache transient failures
- [x] `apps/backend/src/lib/geolocation/geoapify-client.ts` -- one helper: signal, tracking, timeout to `GeolocationApiError`
- [x] tests next to each file -- the matrix above
- [x] `docs/infrastructure/2-backend.md` -- line fields and three Logs Insights queries

**Acceptance Criteria:**
- Given sentinel values in variables, query text, Authorization header and body, when a request is logged, then no line contains them.
- Given a request that finished, when time passes, then no watchdog line is written.

## Design Notes

A module-level slot holds the current request: one Lambda invocation runs per container at a time, and the postgres `debug` hook can fire outside the request's async context. Lines are written only when a Lambda request id is present, so local dev and tests stay quiet.

## Verification

**Commands:**
- `pnpm --filter backend lint` -- expected: exit 0
- `pnpm exec tsc --noEmit` in `apps/backend` -- expected: no new errors
- `pnpm --filter backend test` -- expected: pass, row-count ratchet green

## Spec Change Log

- PR 394 review, owner's choice: a transient oEmbed failure is cached for 2 minutes; Geoapify search limit raised from 5 s to 8 s.

## Suggested Review Order

**Request log lines**

- The plugin and its two lines; names are cleaned and capped.
  [`request-log-plugin.ts:83`](../../apps/backend/src/lib/observability/request-log-plugin.ts#L83)

- Wired into the shared Yoga server.
  [`server.ts:43`](../../apps/backend/src/server.ts#L43)

**Watchdog and tracking**

- Current-request slot, pending calls and the timer.
  [`request-tracker.ts:65`](../../apps/backend/src/lib/observability/request-tracker.ts#L65)

- Started and cancelled around the handler.
  [`api.ts:23`](../../apps/backend/src/lambdas/api.ts#L23)

**Time limits**

- Database connect limit; query start is noted in the existing hook.
  [`client.ts:30`](../../apps/backend/src/db/client.ts#L30)

- Only a response that arrived is cached.
  [`adapter.ts:41`](../../apps/backend/src/lib/instagram-oembed/adapter.ts#L41)

- One helper for the four Geoapify calls.
  [`geoapify-client.ts:55`](../../apps/backend/src/lib/geolocation/geoapify-client.ts#L55)

**Docs**

- Line fields and Logs Insights queries.
  [`2-backend.md:46`](../../docs/infrastructure/2-backend.md#L46)
