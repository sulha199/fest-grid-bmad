---
title: 'Discovery: a new selection on every page load, over a bucket of all events'
type: 'feature'
created: '2026-12-30'
status: 'done'
baseline_commit: 'ed5ab449e'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/project-rules/backend-database.md'
  - '{project-root}/_bmad-output/project-rules/security.md'
  - '{project-root}/_bmad-output/project-rules/frontend-ui.md'
  - '{project-root}/_bmad-output/project-rules/testing.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A signed-out visitor sees the same list on every visit until the next daily build, and the shared list holds only 356 of 1,160 open events. Signed-in users without personalization get plain date order.

**Approach:** The shared list holds every event of the 60-day window. Each page load shows what this device has not seen yet, using a device-local record, with a fixed share for events starting soon. Daily accumulation gets a churn limit, and the read is made cheaper.

## Boundaries & Constraints

**Always:**
- Signed-out visitors and signed-in users with personalization off read the shared list. Nothing is stored per visitor on the server.
- The device keeps at most 2,000 eight-character id keys, oldest first, and sends them with the first call only. Unseen events come first in list order, then seen ones, least recently seen first.
- In every 10 cards, 3 come from events starting in 0 to 3 days (day precision, not yet started) and 7 from the rest; each group rotates on its own; an empty group is filled by the other.
- A new order comes only with a new first call (full page load, pull-to-refresh). Returning from the detail page keeps the order.
- Capacity: shared list 2,000, user list 600; a response carries at most 600 ids.
- A build fills free room completely (for a user, discovered events count as room). Beyond that it takes at most 200 events not yet in the list per list and day, counted over all builds of that day. Events starting in 0 to 3 days are not pushed out.
- The shared-list filter result, count and location fields are cached 60 s per Lambda; the cards of a page are re-checked for visibility on every request. A signed-in caller is never served from this cache.
- `discovery_buckets` gets `area_key` (only `all`), one shared row per area.
- A user's refresh also rebuilds a list that is not stale when every visible event of its `ANYTIME` list has been discovered, within the existing on-demand budget (30 minutes apart, 6 per Asia/Jakarta day); the rebuild fills the whole freed room with new events (owner, 2026-12-30).

**Ask First:** raising `CURRENT_LEGAL_VERSION`; any change to the composition shares or caps of a user's ranking.

**Never:** detect the visitor's city or split lists by area (IDEA-261230-ig4); store or log the seen keys or a location; change the date order served to the `control` flag arm (`personalized: false`).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| First visit | no seen keys | list order with the 3-in-10 soon mix | N/A |
| Return visit | 20 seen keys | those 20 come after all unseen ones of their group | N/A |
| All seen | every id seen | oldest seen first, no reset needed | N/A |
| Bad keys | not 8 hex chars, or over 2,000 | `BAD_USER_INPUT` before any database read | error |
| Storage blocked | `localStorage` throws | list works, no rotation | swallowed |
| Full list | no room, 500 new | 200 enter, oldest listed leave | N/A |

</frozen-after-approval>

## Code Map

- `packages/domain/src/discovery/` -- `config.ts` (limits, algo version), `build-bucket.ts` (ranking limit), `accumulate-bucket.ts` (churn rule), new `rotate-by-seen.ts`
- `apps/backend/src/lib/discovery/` -- `read-pipeline.ts` (read order), `load-candidates.ts` (slow by-id query), `build-anonymous-bucket.ts`, `anonymous-bucket-store.ts`, `build-user-bucket.ts`, `user-bucket-store.ts`, `order-anonymous-by-location.ts`, new `anonymous-read-cache.ts`
- `apps/backend/src/schema/discovery.graphql`, `resolvers.ts` -- `seen` input and its check
- `packages/database/schema.ts` -- `discovery_buckets`
- `apps/web/src/features/discovery/use-discovery-events.ts` -- sends and records; new `apps/web/src/lib/state/discovery-seen.ts`

## Tasks & Acceptance

**Execution:**
- [x] `packages/database` -- migration: `area_key`, `soon_ids`, `day_added int[]`, per-kind capacity CHECKs, unique shared row per `area_key`
- [x] `packages/domain` -- full-ranking limit, churn rule, rotation function, `DISCOVERY_ALGO_VERSION` 2, tests at 100%
- [x] `apps/backend` -- builds write the new fields; by-id query starts from the id list; shared list for personalization off; rotation before the 600 cut; cache; `seen` input
- [x] `apps/web` -- record shown keys for shared-list visits, send them on the first call, no next-batch call for a shared list
- [x] PRD (FR148, FR152, FR154), AD-64/AD-66 notes, `privacy.{en,id}.md`

**Acceptance Criteria:**
- Given 1,160 open events, when the shared list is built, then it holds all of them and a response carries 600 ids.
- Given a visitor with a granted location, when the page loads, then events within 30 km still come first within each week, and unseen before seen.
- Given an event is hidden by a moderator, when the next page load happens within 60 s, then its card is not served.
- Given a user with a full list, when three builds run on one day, then at most 200 events replace undiscovered ones per list.

## Spec Change Log

- 2026-12-30, after review (owner): the user's refresh also rebuilds a used-up list (every visible event of `ANYTIME` discovered), within the on-demand budget and with no exemption from the 30 minutes. Changed: `refresh-discovery-bucket.ts`, its tests, PRD FR151, AD-66 rule 5. KEEP: the check stays in the refresh mutation; the read path gains no statement.

## Design Notes

`day_added` is one counter per list; the row's `for_day` says which day it belongs to, so no date column is needed. `soon_ids` is worked out at build time, so the read adds no query for the soon share. Bumping the algorithm version makes the first read after deploy rebuild the shared row.

Measured on prod (2026-12-30, database time): filtering 1,160 ids 27 ms; by-id candidate fields 363 ms today, 33 ms driven from the id list.

## Verification

**Commands:**
- `pnpm --filter @festgrid/domain test` -- 100% coverage
- `pnpm --filter backend test` -- on a seeded local Postgres
- `pnpm --filter web test` and `pnpm --filter web build`
- `pnpm lint`

## Suggested Review Order

**What a page load shows**

- Entry point: the shared list is rotated by what the device has seen.
  [`read-pipeline.ts:296`](../../apps/backend/src/lib/discovery/read-pipeline.ts#L296)

- The pure rule: unseen first, 3 of 10 starting soon.
  [`rotate-by-seen.ts:27`](../../packages/domain/src/discovery/rotate-by-seen.ts#L27)

- Signed-out and opted-out callers share one bucket.
  [`read-pipeline.ts:180`](../../apps/backend/src/lib/discovery/read-pipeline.ts#L180)

- Keys are checked before any database read.
  [`resolvers.ts:4700`](../../apps/backend/src/schema/resolvers.ts#L4700)

**The device record**

- Sent with the first call only, never for a personal list.
  [`use-discovery-events.ts:129`](../../apps/web/src/features/discovery/use-discovery-events.ts#L129)

- An older API refusing `seen` gets one retry without it.
  [`use-discovery-events.ts:107`](../../apps/web/src/features/discovery/use-discovery-events.ts#L107)

- At most 2,000 short keys in `localStorage`; failures are swallowed.
  [`discovery-seen.ts:13`](../../apps/web/src/lib/state/discovery-seen.ts#L13)

**How a list grows**

- Free room is filled first; only the excess counts against the day.
  [`accumulate-bucket.ts:43`](../../packages/domain/src/discovery/accumulate-bucket.ts#L43)

- The shared build ranks to full capacity and protects soon events.
  [`build-anonymous-bucket.ts:35`](../../apps/backend/src/lib/discovery/build-anonymous-bucket.ts#L35)

- A refresh rebuilds a used-up list, under the same 30-minute budget.
  [`refresh-discovery-bucket.ts:46`](../../apps/backend/src/lib/discovery/refresh-discovery-bucket.ts#L46)

**Schema and deploy window**

- Old one-row index stays for the previous API.
  [`0119_discovery_shared_bucket.sql:16`](../../packages/database/migrations/0119_discovery_shared_bucket.sql#L16)

- Shared-row writes now conflict on the area.
  [`anonymous-bucket-store.ts:103`](../../apps/backend/src/lib/discovery/anonymous-bucket-store.ts#L103)

**Read cost**

- Sixty-second per-Lambda cache, never for a signed-in caller.
  [`anonymous-read-cache.ts:16`](../../apps/backend/src/lib/discovery/anonymous-read-cache.ts#L16)

- The by-id query starts from the id list.
  [`load-candidates.ts:80`](../../apps/backend/src/lib/discovery/load-candidates.ts#L80)

**Tests and text**

- Acceptance criteria against a seeded database.
  [`discovery-rotation.test.ts:1`](../../apps/backend/src/schema/discovery-rotation.test.ts#L1)

- Privacy policy: what the device keeps and sends.
  [`privacy.en.md:82`](../../apps/web/content/legal/privacy.en.md#L82)
