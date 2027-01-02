# Scout: shared contracts (Epic 16)

Written 2026-12-25 against `master` d96ae278, before any Epic 16 code. Every Epic 16 story takes its data shapes and names from here. The rules stay in the spine, AD-70 to AD-75; when this file and the spine disagree, the spine wins. A story may add a field or parameter to a shape; it may not rename, retype or duplicate one. A needed change to a shape is made here first, in the same pull request.

**Read:** 1 and 2 for every story, then the sections the story names in `epics.md`.

## 1. Conventions

| Thing | Rule |
|---|---|
| Word | "Scout filter" is `ScoutFilter`, table `scout_filters`. Never "saved filter" (AI filters, `ai_event_filters`) and never `EventFilter` (the existing GraphQL type) |
| Tables, columns, constraints | `snake_case`; constraints `<table>_<what>_check`; indexes `idx_<table>_<what>`; triggers `trg_<table>_catalogue_<operation>` |
| Closed lists in the database | `text` with a CHECK, never a Postgres enum (pattern of `stage`, `built_by`). The list is a `const` array in `packages/shared-types` |
| Enum values | `UPPER_SNAKE` (`NEXT_7_DAYS`), the same string in the database, TypeScript and GraphQL. Coming-soon feature ids and surfaces are `lower_snake`, because they are analytics values |
| Empty | "Not filled" is `[]` for types and categories and `null` for the other parts, in every layer. Never `undefined`, `''` or an "ANY" value |
| Coordinates | TypeScript `{ latitude, longitude }` (`Coordinates`, shared-types). GraphQL `{ lat, lng }` (existing `Coordinates`, `CoordinatesInput`). Mapped in one file per side (5, 8.1) |
| Distance | stored and sent in **metres** (`radiusMeters`); `radiusKm` appears only inside the query condition and on a label |
| Days and times | day `yyyy-mm-dd`; instant ISO 8601 UTC. The viewer's day is always `resolveTodayISO(now, timezone)` with the zone of `useViewerTimezoneState()`; never `new Date().toISOString().slice(0, 10)` |
| Clock | `now` is a parameter of every pure function |
| Files | domain and backend `kebab-case.ts`; components in `packages/ui` `PascalCase.tsx` with `PascalCase.types.ts` |
| Tests | `packages/domain` 100% coverage; fixtures use fictional names only |

## 2. What exists and is reused (checked in the code)

| Need | Use | Where |
|---|---|---|
| condition type, `eq`, `in`, `overlaps`, `notEnded`, `withinRadius` | `QueryCondition` | `packages/domain/src/query/queryDsl.ts` |
| leaf builders | `buildTypesCondition`, `buildCategoriesCondition`, `buildKeywordCondition`, `buildLocationCondition`, `buildTemporalCondition`, `resolveTodayISO`, `resolveZonedNowISO` | `packages/domain/src/events/buildEventsQueryCondition.ts` |
| past cutoff inside a window | `PastCutoff` on an `overlaps` value | `queryDsl.ts`, `packages/graphql-select/drizzle-where.ts` |
| default order, field map | `buildDefaultEventDateOrder`, `nextDateSortSql`, `buildEventFieldMap` | `apps/backend/src/lib/events/event-list-conditions.ts` |
| row chosen for a card | `selectDisplaySchedule`; `selectCardDisplaySchedule` (what the cards call) | `packages/domain/src/events/` |
| month label | `getMonthDateParts` | `packages/domain/src/events/month-date-label.ts` |
| lock and cap pattern | `lockUserRow`, `DbTransaction` | `apps/backend/src/lib/subscriptions/subscription-cap.ts` (import it, do not move it) |
| active rows | `activeOnly(table)` (a hand-written `isNull(deletedAt)` fails the lint) | `@festgrid/graphql-select` |
| radius check | `validateRadiusMeters` (1,000 to 50,000) | `@festgrid/domain/user-locations` |
| distance | `computeDistanceKm` | `@festgrid/domain/geolocation` |
| delete direction | `SoftDeleteAction` | `apps/backend/src/schema/typeDefs.graphql` |
| saved locations, address search, point preview | `getMyLocations`, `addressAutocomplete`, `previewLocation` | `apps/web/src/features/locations/queries.graphql` |
| address field, map | `LocationPickerField`, `LocationPickerMapPanel` | `packages/ui/src/features/locations/` |
| device position | `useViewerLocation`, `useViewerLocationStore` (`coordinate`, `capturedAt`) | `apps/web/src/lib/hooks/`, `lib/state/` |
| gates | `useRequireSession()`, `useRequireModerator()` | `apps/web/src/features/auth/` |
| bottom sheet, undo toast, Next and Previous | `ResponsiveSheet`, `useSoftDeleteWithUndo`, `useContextAwareListNavigation` | `packages/ui/src` |
| 5-minute sweep, daily sweep | `JobEngineSweepSteps`, `lambdas/notifier.ts` | `apps/backend/src` |

**Do not reuse** `useNearbyFilter`, `useTemporalFilter` and `FilterHub`: they write to the URL and send filter contents to analytics, which AD-73 rule 10 forbids for Scout.

## 3. Database

Two migrations, in this order. No other Epic 16 story writes one; a story that thinks it must, stops and asks.

| Migration | Story | Content |
|---|---|---|
| A | 16.1 | `scout_filters`, `feature_interests` |
| B | 16.3 | `event_catalogue_changes`, its function and triggers |

**Procedure:** merge `origin/master`, then `drizzle-kit generate` (it writes the journal entry; never hand-set `when`), then hand-edit the SQL for what drizzle-kit 0.21 drops: CHECKs, `WHERE` on an index, triggers, row level security. Migration B is generated only **after** A is on `master`; if another epic's migration lands first, delete the unmerged one and generate again. Statements are separated by `--> statement-breakpoint`; a function body is one statement. `schema.ts` declares the tables with a comment for each hand-written part. No Supabase-only object: the same file runs on plain Postgres 16.

Both tables of A are server-only: row level security on, **no policy**. `row-level-security.test.ts` gets a row of each new table.

### 3.1 `scout_filters`

| Column | Type | Null | Default | Field |
|---|---|---|---|---|
| `id` | `uuid` primary key | no | `gen_random_uuid()` | `id` |
| `user_id` | `uuid`, `users(id)` on delete cascade | no | | never returned |
| `position` | `integer` | no | | `position` |
| `types` | `text[]` | no | `'{}'` | `types` |
| `categories` | `text[]` | no | `'{}'` | `categories` |
| `keyword` | `text` | yes | | `keyword` |
| `time_window` | `text` | yes (Anytime) | | `time` |
| `location_kind` | `text` | yes (everywhere) | | `location.kind` |
| `saved_location_id` | `uuid`, `user_locations(id)` on delete **set null** | yes | | `location.locationPreferenceId` |
| `place_label` | `text` | yes | | `location.label` |
| `latitude`, `longitude` | `double precision` | yes | | `location.coordinates` |
| `radius_meters` | `integer` | yes | | `location.radiusMeters` |
| `notification_requested` | `boolean` | no | `false` | `notificationRequested` |
| `deleted_at` | `timestamptz` | yes | | `deletedAt` |
| `created_at`, `updated_at` | `...timestamps` | no | `now()` | the writer sets `updatedAt` itself |

Constraints (tested on Postgres 16; the `CASE` matters, because a CHECK that evaluates to NULL passes):

```sql
CONSTRAINT "scout_filters_position_check" CHECK ("position" >= 1),
CONSTRAINT "scout_filters_keyword_check" CHECK ("keyword" IS NULL OR char_length("keyword") BETWEEN 1 AND 100),
CONSTRAINT "scout_filters_time_window_check" CHECK ("time_window" IS NULL OR "time_window" IN ('TODAY','NEXT_7_DAYS','THIS_WEEKEND','THIS_MONTH')),
CONSTRAINT "scout_filters_radius_check" CHECK ("radius_meters" IS NULL OR "radius_meters" BETWEEN 1000 AND 50000),
CONSTRAINT "scout_filters_place_check" CHECK (
  ("place_label" IS NULL OR char_length("place_label") BETWEEN 1 AND 200)
  AND ("latitude" IS NULL OR "latitude" BETWEEN -90 AND 90)
  AND ("longitude" IS NULL OR "longitude" BETWEEN -180 AND 180)),
CONSTRAINT "scout_filters_location_check" CHECK (CASE
  WHEN "location_kind" IS NULL THEN num_nonnulls("saved_location_id","place_label","latitude","longitude","radius_meters") = 0
  WHEN "location_kind" = 'CURRENT_POSITION' THEN "radius_meters" IS NOT NULL AND num_nonnulls("saved_location_id","place_label","latitude","longitude") = 0
  WHEN "location_kind" = 'SAVED_LOCATION' THEN "radius_meters" IS NOT NULL AND num_nonnulls("place_label","latitude","longitude") = 0
  WHEN "location_kind" = 'PICKED_PLACE' THEN num_nonnulls("place_label","latitude","longitude","radius_meters") = 4 AND "saved_location_id" IS NULL
  ELSE false END),
CONSTRAINT "scout_filters_not_empty_check" CHECK (cardinality("types") > 0 OR cardinality("categories") > 0 OR num_nonnulls("keyword","time_window","location_kind") > 0)
```

```sql
CREATE INDEX "idx_scout_filters_active" ON "scout_filters" ("user_id","position") WHERE "deleted_at" IS NULL;
CREATE INDEX "idx_scout_filters_deleted" ON "scout_filters" ("deleted_at") WHERE "deleted_at" IS NOT NULL;
```

- `position` = the user's highest `position` + 1, deleted rows counted, set under the lock. An undo therefore puts a filter back in its place. There is no reordering. The number shown in a row is its **index** in the list + 1, not `position`.
- **Soft delete** (AD-8, table joins the bound list), hard delete 30 days later (`SCOUT_DELETED_FILTER_RETENTION_DAYS`). `notification_requested` keeps its value while deleted, so an undo restores the bell.
- `types` and `categories` have no CHECK (as in `events`): the GraphQL enums guard them. An enum value may be added freely; removing one needs a data change of this table first.

### 3.2 `feature_interests`

| Column | Type | Null | Default |
|---|---|---|---|
| `user_id` | `uuid`, `users(id)` on delete cascade | no | |
| `feature_id` | `text`, CHECK `feature_interests_feature_id_check`: length 1 to 64 | no | |
| `created_at` | `timestamptz` | no | `now()` |

Primary key `(user_id, feature_id)`. Hard delete, no `updated_at`. The closed list of ids is code (4.2), so a new feature needs no migration.

### 3.3 `event_catalogue_changes` (AD-71)

| Column | Type | Null | Default |
|---|---|---|---|
| `xact_id` | `bigint` primary key; `0` is the base row | no | |
| `n` | `bigint` | no | `1` |

Drizzle: `bigint(..., { mode: 'number' })`. No other column, no index, no `...timestamps`. The migration inserts the base row `(0, 0)`.

```sql
CREATE OR REPLACE FUNCTION public.record_event_catalogue_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  INSERT INTO public.event_catalogue_changes (xact_id, n)
  VALUES (pg_catalog.pg_current_xact_id()::text::bigint, 1) ON CONFLICT (xact_id) DO NOTHING;
  RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.record_event_catalogue_change() FROM PUBLIC;
```

Five triggers, all `AFTER ... FOR EACH ROW EXECUTE FUNCTION public.record_event_catalogue_change()`:

| Trigger | On |
|---|---|
| `trg_events_catalogue_insert_delete`, `trg_schedules_catalogue_insert_delete` | `INSERT OR DELETE` |
| `trg_events_catalogue_update`, `trg_schedules_catalogue_update`, `trg_posts_catalogue_update` | `UPDATE OF <columns> ... WHEN ((OLD.a, OLD.b, ...) IS DISTINCT FROM (NEW.a, NEW.b, ...))` |

The column list is AD-71 rule 5, written once in code as `CATALOGUE_CHANGE_COLUMNS` (7.2); a test compares it with the triggers in the database. The generated `display_*` columns are not listed: they follow from `stage`, `is_display` and the dates.

```sql
-- read
SELECT COALESCE(sum(n), 0)::text FROM event_catalogue_changes;
-- compaction (one statement; safe when two run at once; returns the number of rows folded; writes nothing when there is nothing to
-- fold, except that it recreates a missing base row, so the row count of the table is stable after a seed emptied it)
WITH moved AS (DELETE FROM event_catalogue_changes WHERE xact_id <> 0 RETURNING n),
folded AS (
  INSERT INTO event_catalogue_changes AS c (xact_id, n)
  SELECT 0, COALESCE(sum(n), 0) FROM moved
  HAVING count(*) > 0 OR NOT EXISTS (SELECT 1 FROM event_catalogue_changes WHERE xact_id = 0)
  ON CONFLICT (xact_id) DO UPDATE SET n = c.n + EXCLUDED.n
  RETURNING 1
)
SELECT count(*)::int AS folded FROM moved;
```

Checked on a scratch Postgres 16 on 2026-12-25: a 50-row insert raises the sum by 1; an update of another column or to the same value by 0; a rollback by 0; a role without a grant on the table can write events; of two overlapping transactions the one that commits last still raises the sum; six compactions at once keep it (checked on the earlier form of the statement, without the base-row recreation and the count; Story 16.3 re-checked the shipped form with two connections, one held open in a transaction, and the sum and the folded counts are exact).

`TRUNCATE` fires no row trigger; nothing in the app truncates these tables.

## 4. Shared types (`packages/shared-types/src`, created by 16.1, exported from `index.ts`)

### 4.1 `scout.ts`

```ts
export const SCOUT_TIME_WINDOWS = ['TODAY', 'NEXT_7_DAYS', 'THIS_WEEKEND', 'THIS_MONTH'] as const;
export type ScoutTimeWindow = (typeof SCOUT_TIME_WINDOWS)[number];
export const SCOUT_LOCATION_KINDS = ['CURRENT_POSITION', 'SAVED_LOCATION', 'PICKED_PLACE'] as const;
export type ScoutLocationKind = (typeof SCOUT_LOCATION_KINDS)[number];

export type ScoutFilterLocation =
  | { kind: 'CURRENT_POSITION'; radiusMeters: number }
  | { kind: 'SAVED_LOCATION'; locationPreferenceId: string | null; radiusMeters: number } // null: the location row is gone
  | { kind: 'PICKED_PLACE'; label: string; coordinates: Coordinates; radiusMeters: number };

/** The five parts: what the editor edits, a write sends and the builder reads. */
export interface ScoutFilterParts {
  types: EventType[];                    // [] = not filled
  categories: EventCategory[];           // [] = not filled
  keyword: string | null;
  time: ScoutTimeWindow | null;          // null = Anytime
  location: ScoutFilterLocation | null;  // null = everywhere
}
export interface ScoutFilter extends ScoutFilterParts {
  id: string;
  position: number;
  notificationRequested: boolean;
  createdAt: string;
  updatedAt: string;
}
```

This is PRD 4.25 without `userId` (never leaves the server) and `deletedAt` (GraphQL only), and with `null` or `[]` in place of absent.

### 4.2 `coming-soon.ts` (AD-74)

```ts
export const COMING_SOON_FEATURES = ['scout_extra_filter', 'scout_filter_notification'] as const;
export type ComingSoonFeatureId = (typeof COMING_SOON_FEATURES)[number];
export function isComingSoonFeatureId(value: string): value is ComingSoonFeatureId;
export const COMING_SOON_SURFACES = ['scout_add_filter', 'scout_filter_row', 'scout_filter_editor'] as const;
export type ComingSoonSurface = (typeof COMING_SOON_SURFACES)[number];
export const COMING_SOON_INTEREST_SCORES = { coming_soon_opened: 1, coming_soon_subscribed: 5, coming_soon_unsubscribed: -5 } as const;
export const FEATURE_INTEREST_CHANGES = ['CREATED', 'REMOVED', 'UNCHANGED'] as const;
export type FeatureInterestChange = (typeof FEATURE_INTEREST_CHANGES)[number];
```

A later surface adds one id and one surface here, nothing in the database or in GraphQL.

## 5. Domain (`packages/domain/src/scout`, export `@festgrid/domain/scout`, created by 16.4)

Pure, no React, no database. `package.json` `exports`, `index.ts` and `public-api.test.ts` get the new entry.

```ts
// config.ts
export const SCOUT_KEYWORD_MAX_LENGTH = 100;
export const SCOUT_PLACE_LABEL_MAX_LENGTH = 200;
export const SCOUT_ID_BLOCK_SIZE = 1000;            // ids per ID search
export const SCOUT_CARD_PAGE_SIZE = 20;             // ids per card read
export const SCOUT_CHECK_MIN_INTERVAL_MS = 60_000;
export const SCOUT_POSITION_MAX_AGE_MS = 600_000;
export const SCOUT_MOVE_MIN_METERS = 500;
export const SCOUT_MOVE_RADIUS_SHARE = 0.1;
export const SCOUT_DELETED_FILTER_RETENTION_DAYS = 30;

// scout-filter-input.ts: one rule for the editor (Save button) and the server
export type ScoutFilterIssue = 'EMPTY_FILTER' | 'KEYWORD_INVALID' | 'KEYWORD_TOO_LONG' | 'RADIUS_OUT_OF_RANGE' | 'PLACE_INVALID' | 'LOCATION_SHAPE_INVALID'
  | 'LOCATION_NOT_FOUND';                          // the last one only from the server
export function normalizeScoutFilterParts(parts: ScoutFilterParts): ScoutFilterParts;   // trims; '' to null; removes repeats in the two arrays
export function validateScoutFilterParts(parts: ScoutFilterParts): ScoutFilterIssue[];   // [] = can be saved

// scout-filter-cap.ts
export function evaluateScoutFilterCap(args: { isModerator: boolean; activeCount: number; cap: number }):
  { allowed: true } | { allowed: false; activeCount: number; cap: number };
export class ScoutFilterCapReachedError extends Error { activeCount: number; cap: number }

// build-scout-condition.ts
export interface ScoutPlaces {
  devicePosition: Coordinates | null;
  savedLocations: ReadonlyMap<string, Coordinates>;   // the user's ACTIVE saved locations (myLocations)
}
export type ScoutFilterProblem = 'DEVICE_POSITION_MISSING' | 'SAVED_LOCATION_MISSING' | 'NOTHING_TO_MATCH';
export function findScoutFilterProblem(filter: ScoutFilterParts, places: ScoutPlaces): ScoutFilterProblem | null;
export function buildScoutCondition(args: { filters: readonly ScoutFilterParts[]; places: ScoutPlaces; now: Date; timezone: string }): QueryCondition | null;

// scout-list-key.ts
export function buildScoutListKey(args: { filters: readonly ScoutFilterParts[]; places: ScoutPlaces; timezone: string }): string;
export function hasDeviceMoved(args: { from: Coordinates; to: Coordinates; filters: readonly ScoutFilterParts[] }): boolean;

// scout-list-policy.ts (16.9): the rules of the list on the device; the hook only calls them
export function isUsableCoordinates(value: unknown): value is Coordinates;   // finite, latitude -90..90, longitude -180..180; a position that fails counts as missing
export type ScoutEntryResult = 'VALID' | 'OTHER_ACCOUNT' | 'OTHER_FILTERS' | 'OTHER_DAY';   // in this priority
export function evaluateScoutEntry(args: { entry: { userId: string; filtersHash: string; day: string }; userId: string; filtersHash: string; day: string }): ScoutEntryResult;
export function canCheckScoutList(args: { lastCheckedAt: number | null; now: number }): boolean;   // SCOUT_CHECK_MIN_INTERVAL_MS, equal counts
export function shouldRefreshDevicePosition(args: { capturedAt: number | null; now: number; permission: 'granted' | 'denied' | 'prompt' | 'unsupported' }): boolean;   // older than SCOUT_POSITION_MAX_AGE_MS and granted
export function isScoutPositionWaitOver(args: { waitStartedAt: number; now: number; waitMs: number }): boolean;   // kept; the hook's timer ends the wait unconditionally (a clock that moved back must not stretch it)
// 16.9 follow-up round (code review): the pure rules that first sat in the hook
export type ScoutDevicePermission = 'granted' | 'denied' | 'prompt' | 'unsupported';
export interface ScoutListInputs<F extends ScoutFilterParts & { id: string }> { places: ScoutPlaces; problems: Map<string, ScoutFilterProblem>; usable: F[]; needsDevice: boolean }
export function deriveScoutListInputs<F extends ScoutFilterParts & { id: string }>(args: { filters: readonly F[]; savedLocations: ScoutPlaces['savedLocations']; coordinate: unknown; permission: ScoutDevicePermission; waitOver: boolean }): ScoutListInputs<F>;   // which filters take part, which have a problem, whether the device position is still awaited
export function pickScoutAnchor(top: string | null, oldIds: readonly string[], newIds: readonly string[]): string | null;   // the top card if the new list has it, else the first later card of the old list that it has
export function isHeldScoutListCurrent(args: { held: { userId: string | null; filtersHash: string | null; day: string | null; devicePosition: Coordinates | null }; userId: string; filtersHash: string; day: string; devicePosition: Coordinates | null; usableFilters: readonly ScoutFilterParts[] }): boolean;   // evaluateScoutEntry + hasDeviceMoved: one rule for the first render and the check
```

- A keyword needs at least one letter or digit after its leading `#`, else `KEYWORD_INVALID`: `#` compiles to nothing, and `%` or `_` alone would match every event (`contains` is an unescaped `ILIKE`).
- `buildScoutCondition` leaves out every filter with a problem and returns `null` when none is left. A device position **still being captured** is not a problem: the caller waits before it calls.
- `buildScoutListKey` is the canonical text of the filters that take part, sorted, with the coordinates of saved and picked places, the radii and the zone. The device position is **not** in it (`hasDeviceMoved` judges that). It holds places, so only its SHA-256 leaves memory (8.2).
- **16.4 also edits `buildEventsQueryCondition.ts`:** the `notEnded` leaf, written twice inside `buildTemporalCondition`, becomes the exported `buildNotEndedCondition(now: Date, timezone?: string | null): QueryCondition`, used there and here. Output unchanged.
- The start-time sort and the day of an event live in `packages/domain/src/events` (6.4), not here.
- **`scout-card-distance.ts` (16.10, owner 2026-12-30):** the distance on a Scout card. Pure geometry, the client never works out which filter matched.

```ts
// scout-card-distance.ts
export interface ScoutDistancePlace { coordinates: Coordinates; radiusKm: number }
export function collectScoutDistancePlaces(args: { filters: readonly ScoutFilterParts[]; savedLocations: ScoutPlaces['savedLocations']; devicePosition: Coordinates | null }): ScoutDistancePlace[];   // places of the usable filters; a place that fails isUsableCoordinates is not a place; a device-position filter's place is the device position
export function resolveScoutCardDistanceKm(args: { event: Coordinates | null | undefined; places: readonly ScoutDistancePlace[]; devicePosition: Coordinates | null }): number | null;   // nearest place whose radius contains the event (distance <= radius); else the device position; else null; never prompts
```

## 6. Query condition

### 6.1 Shape

`and [ or [ one and-group per usable filter ], notEnded ]`. Order inside a filter group: types, categories, keyword, time, location. The `or` stays with one filter (AD-73 rule 2). It is sent as `query`, with `timezone`; `filter` and `expression` stay empty.

A saved location is sent as **coordinates**, like a picked place, not as `locationPreferenceId`. The list, its key and every card read then use the same point, and the server's `NOT_FOUND` for the whole query cannot happen. A location deleted by the user is no longer in `myLocations`, so its filter is left out and marked (AD-73 rule 3).

### 6.2 Time

| `time` | Condition |
|---|---|
| `null` | none |
| `TODAY`, `NEXT_7_DAYS` | `buildTemporalCondition(time, now, timezone)` |
| `THIS_WEEKEND` | `overlaps { from: later of today and Saturday, to: Sunday }` of the Monday-based week of today, and `notEnded`. On a Sunday `from` equals `to` |
| `THIS_MONTH` | `overlaps { from: first day, to: last day, pastCutoff: { instant: now as ISO UTC, hidePastEventsAfterDays: 0 } }`, and `notEnded` |

### 6.3 Worked example

Now is Friday 2026-12-25, 14:00 in `Asia/Jakarta`. Filter 1: performance, music, this weekend, 10 km around a saved location. Filter 2: exhibition or workshop, arts and culture, any time, everywhere.

```json
{ "operator": "and", "conditions": [
  { "operator": "or", "conditions": [
    { "operator": "and", "conditions": [
      { "field": "types", "operator": "in", "value": ["PERFORMANCE"] },
      { "field": "categories", "operator": "in", "value": ["MUSIC"] },
      { "operator": "and", "conditions": [
        { "field": "scheduleDateRange", "operator": "overlaps", "value": { "from": "2026-12-26", "to": "2026-12-27" } },
        { "field": "scheduleEndedBoundary", "operator": "notEnded", "value": { "now": "2026-12-25T14:00:00", "today": "2026-12-25" } } ] },
      { "field": "scheduleCoordinates", "operator": "withinRadius", "value": { "latitude": -6.2, "longitude": 106.8, "radiusKm": 10 } } ] },
    { "operator": "and", "conditions": [
      { "field": "types", "operator": "in", "value": ["EXHIBITION", "WORKSHOP"] },
      { "field": "categories", "operator": "in", "value": ["ARTS_AND_CULTURE"] } ] } ] },
  { "field": "scheduleEndedBoundary", "operator": "notEnded", "value": { "now": "2026-12-25T14:00:00", "today": "2026-12-25" } } ] }
```

This is a test fixture of 16.4. The two reads wrap it (`C` = the condition built for the moment of that read):

```
ID search      limit 1000   query: C
next block     limit 1000   query: and [ { id notIn <all ids held> }, C ]
card read      limit 20     query: and [ { id in <next 20 ids> }, C ]      offset is never sent
```

Fields used by Scout, exported by 16.4 as `SCOUT_CONDITION_FIELDS`: `types`, `categories`, `hashtags`, `eventName`, `performers`, `location`, `scheduleDateRange`, `scheduleEndedBoundary`, `scheduleCoordinates`.

### 6.4 Order and the day of an event (16.2, AD-70)

```ts
// packages/domain/src/events/selectDisplaySchedule.ts: a third, optional parameter; the row choice learns the month rule
selectDisplaySchedule<T>(schedules, now?: Date, viewerTimezone?: string): T | null;   // absent zone = UTC day, as today
// packages/domain/src/events/event-sort-day.ts, new
export interface EventSortDay {
  kind: 'day' | 'month';
  date: string;               // the display start date; for a month its first day
  startTime: string | null;
  isRunning: boolean;         // 16.10 (owner, 2026-12-30): a day row that started before the viewer's day and has not ended
  endDate: string | null;     // the row's display end date when running, else null
  sortKey: string;            // comparable text, the same order as the SQL key without the id: `0|<end date>|<row key>` running, `1|<row key>` the rest
}
export function resolveEventSortDay(schedules: SelectableSchedule[] | null | undefined, now: Date, viewerTimezone: string): EventSortDay | null;
```

- `SelectableSchedule` gains `datePrecision?: string | null`.
- SQL: a new `nextSortTimestampSql(alias)` beside `nextDateSortSql`, which stays (the Discovery candidate loader uses it): sort date + start time, `23:59:59.999998` without a time, `23:59:59.999999` for a month row.
- **16.10 (owner, 2026-12-30): running events come first, ordered by END date.** In the default order (every list that uses it: Discover, search, Scout) an event whose chosen row (the next-upcoming row, never a `month` row) started before the viewer's day and has not ended sorts **above every other event**, the soonest end first; ties break by the row key, then the id. In SQL this is a first key in `buildDefaultEventDateOrder` (`s8`, the row `s2` chooses; its display end date when that row is running, else NULL, `NULLS LAST`); in the domain it is `resolveEventSortDay` (`isRunning`, `endDate`, the `0|`/`1|` prefix of `sortKey`). The parity test covers it. The personalized list, History and a single day of the calendar do not change. An event whose rows have all ended is not running (the fallback main row keeps its place).
- The cards call `selectCardDisplaySchedule`, a wrapper the spine does not name: it passes the viewer's zone on and keeps its own correction for flagged label rows. `EventListView` gets `viewerTimezone?: string` from every page that renders it, and does not take it from `useScopedTimezone()` (no page sets that zone today). A Scout day label and its card use `resolveEventSortDay` and the same row.
- **16.10 (owner, 2026-12-30): the heading row and the card row are one row.** The row is `selectDisplaySchedule(schedules, now, viewerTimezone)`, the one `resolveEventSortDay` reads. The card under a Scout heading takes that row (`mapEventToCardProps` takes it as an input), not the row `selectCardDisplaySchedule` would pick. A row that is a dummy date (registration, announcement, pickup or submission label) shows its label in place of the start time. Date search does not change; the default order gains the running-events rule above.
- **Where the Scout card row and the sort row can differ (review round 2):** "Sorting and date search use the same schedules as the card date" (PRD FR136, `backend-database.md`) holds **on Scout**, where the card takes the sort row. The other lists still draw the card through `selectCardDisplaySchedule`, whose row can differ from the sort row for an event with a registration or deadline row; they are not changed by 16.10.
- Known and unchanged: an event with one schedule that ended earlier today and a later one is still sorted under today.

## 7. API

### 7.1 GraphQL

```graphql
# apps/backend/src/schema/scout.graphql, new. 16.6 (bell mutation: 16.11)
enum ScoutTimeWindow { TODAY NEXT_7_DAYS THIS_WEEKEND THIS_MONTH }
enum ScoutLocationKind { CURRENT_POSITION SAVED_LOCATION PICKED_PLACE }

type ScoutFilterLocation {
  kind: ScoutLocationKind!
  radiusMeters: Int!
  locationPreferenceId: ID   # SAVED_LOCATION; null when that location's row is gone
  label: String              # PICKED_PLACE
  coordinates: Coordinates   # PICKED_PLACE
}
type ScoutFilter {
  id: ID!
  position: Int!
  types: [EventType!]!
  categories: [EventCategory!]!
  keyword: String
  time: ScoutTimeWindow
  location: ScoutFilterLocation
  notificationRequested: Boolean!
  createdAt: String!
  updatedAt: String!
  deletedAt: String
}
type ScoutFilterList {
  items: [ScoutFilter!]!     # active, by position
  limit: Int                 # null: no cap (moderator)
}
type ScoutFilterChange {
  filter: ScoutFilter!
  interestChange: FeatureInterestChange!   # the entry of scout_filter_notification
}
input ScoutFilterLocationInput {
  kind: ScoutLocationKind!
  radiusMeters: Int!
  locationPreferenceId: ID
  label: String
  coordinates: CoordinatesInput
}
input ScoutFilterInput {
  types: [EventType!]
  categories: [EventCategory!]
  keyword: String
  time: ScoutTimeWindow
  location: ScoutFilterLocationInput
}
extend type Query { myScoutFilters: ScoutFilterList! }
extend type Mutation {
  createScoutFilter(input: ScoutFilterInput!): ScoutFilter!
  updateScoutFilter(id: ID!, input: ScoutFilterInput!): ScoutFilter!
  deleteScoutFilter(id: ID!, action: SoftDeleteAction!): ScoutFilterChange!
  setScoutFilterNotification(id: ID!, requested: Boolean!): ScoutFilterChange!   # 16.11
}

# apps/backend/src/schema/feature-interests.graphql, new. 16.5
enum FeatureInterestChange { CREATED REMOVED UNCHANGED }
type FeatureInterestResult { featureId: String! interested: Boolean! change: FeatureInterestChange! }
extend type Query { myFeatureInterests: [String!]! }
extend type Mutation { setFeatureInterest(featureId: String!, interested: Boolean!): FeatureInterestResult! }

# apps/backend/src/schema/events.graphql, 16.3
type EventConnection { catalogueVersion: String }   # added field; null on Query.discovery and history
```

- `updateScoutFilter` **replaces all five parts**: a part left out becomes empty. It never touches the bell or the position.
- `deleteScoutFilter` returns `ScoutFilterChange`, not `ScoutFilter`. This departs from AD-8 rule 4 (return the resource itself) because AD-74 rule 5 needs the result of the entry. `interestChange` is the answer of `syncScoutNotificationInterest` (built by 16.11, part A): `REMOVED` when the deleted filter held the last active bell, `CREATED` when the restored filter's bell is on and no other bell is on, `UNCHANGED` otherwise.
- `setScoutFilterNotification(id, requested)` (built by 16.11, part A) sets the bell of one own ACTIVE filter and answers `ScoutFilterChange`. A non-UUID, unknown, foreign or deleted id is one `NOT_FOUND` and writes nothing. It writes the filter only when the value differs, but always syncs the entry. It records the request only: nothing is sent (PRO feature, owner 2026-12-30), and it has no per-user rate limit (owner 2026-12-30; a later limit is backlog `IDEA-261230-6uw`).
- `featureId` is a `String`, checked by the resolver with `isComingSoonFeatureId`, so an old client and a new list do not break each other. `myFeatureInterests` returns only known ids.
- Merge order: `scout.graphql` uses `FeatureInterestChange`, so 16.5 merges its API before 16.6.

| Case | `extensions.code` | Extra |
|---|---|---|
| signed out | `UNAUTHENTICATED` (`requireAuth`, first statement, in `resolvers.ts`) | |
| parts not valid | `BAD_USER_INPUT` | `issues: ScoutFilterIssue[]` |
| create or restore at the cap | `SCOUT_FILTER_CAP_REACHED` | `activeCount`, `cap` |
| filter not found, or of another user, or deleted (update, bell) | `NOT_FOUND` | |
| saved location not the caller's, or deleted | `NOT_FOUND` | `issues: ['LOCATION_NOT_FOUND']` |
| delete a deleted filter, restore an active one | `INVALID_STATE_TRANSITION` | |
| unknown feature id; `scout_filter_notification` in `setFeatureInterest` | `BAD_USER_INPUT` | |
| a database error in any Scout write, the bell included (also the sync's "no boolean row" failure) | `INTERNAL_SERVER_ERROR`, message "Scout filter could not be saved" (fixed sentence; SQLSTATE only in the log) | the bell write rolls back, so the bell value and the entry stay as they were |

No field takes a user id. No new entry in `PUBLIC_ROOT_FIELDS`. An error message or log line never holds a part of a filter.

**Codegen:** run it in `apps/backend` (enums become string unions, equal to the shared types) and `apps/web` (enums become TypeScript enums, **not** assignable to the unions; 8.1 maps them). Add a `ScoutFilter` mapper only if the resolver returns rows. Generated files are never merged by hand: take either side and run codegen.

### 7.2 Backend files

```ts
// apps/backend/src/lib/scout/ (16.6)
listScoutFilters(userId): Promise<ScoutFilterRow[]>                          // one SELECT
createScoutFilter({ userId, parts }), updateScoutFilter({ userId, id, parts })
changeScoutFilterDeletion({ userId, id, action }): Promise<{ row; interestChange: FeatureInterestChange }>
setScoutFilterNotification({ userId, id, requested }): Promise<{ row; activeSavedLocationId; interestChange }>   // 16.11, built (scout-filter-store.ts)
deleteExpiredScoutFilters({ now }): Promise<number>
map-scout-filter.ts                                                           // the only row <-> ScoutFilterParts <-> GraphQL mapping of the API
// apps/backend/src/lib/feature-interests/feature-interest-store.ts (16.5)
setFeatureInterestRow(executor, { userId, featureId, interested }): Promise<FeatureInterestChange>;  // INSERT ... ON CONFLICT DO NOTHING RETURNING, or DELETE ... RETURNING
// apps/backend/src/lib/scout/sync-notification-interest.ts (16.11)
syncScoutNotificationInterest(tx, userId): Promise<FeatureInterestChange>;    // 16.11, built: entry exists exactly when an active filter has its bell on; only inside a transaction holding lockUserRow
// apps/backend/src/lib/events/catalogue-version.ts (16.3)
export const EVENT_SEARCH_RULES_VERSION = 1;
export const CATALOGUE_CHANGE_COLUMNS: { events: string[]; schedules: string[]; posts: string[] };
readCatalogueVersion(): Promise<string | null>;                               // '<rules>:<sum>'; null and one log line on an error
compactCatalogueChanges(): Promise<number>;                                   // rows folded; recreates a missing base row (0, 0) even when it folds nothing
```

- Create, restore, delete and the bell run in one transaction that starts with `lockUserRow`; inside it, statements one after another (never `Promise.all`: one connection).
- **Cap:** `MAX_SCOUT_FILTERS_FREE_USER`, `loadBackendEnv().maxScoutFiltersFreeUser`, default 3, API Lambda only, and passed by the deploy job in `.github/workflows/ci.yml` as `DISCOVERY_PERSONALIZATION_ENABLED` is. The web never holds the number: it reads `limit`.
- **5-minute sweep:** `compactCatalogueChanges` is a counted step of `JobEngineSweepSteps`, before `retention`.
- **Daily sweep:** `deleteExpiredScoutFilters` is the **last** key of `deps` and the last `try` in `notifier.ts`, after the step of Story 15.3.
- **`EVENT_SEARCH_RULES_VERSION`** rises by 1 in every change that alters which events the list matches or their order, without a data change (for example Stories 13.2 and 13.4). Such a change also extends `CATALOGUE_CHANGE_COLUMNS` and the triggers when it reads a new column.
- The version is read inside `Query.events` only when `catalogueVersion` is requested, in its own awaited statement before the search.

## 8. Web (`apps/web/src/features/scout`)

### 8.1 Documents and mapping

| Document | File | Story |
|---|---|---|
| `getMyScoutFilters`, `createScoutFilter`, `updateScoutFilter`, `deleteScoutFilter` | `features/scout/scout-filters.graphql` | 16.8 |
| `setScoutFilterNotification` | the same file | 16.11 |
| `getScoutEventIds` (`items { id }`, `hasMore`, `catalogueVersion`), `getScoutEvents` (the item fields of `getEvents`, `catalogueVersion`; no `totalCount`) | `features/scout/scout-events.graphql` | 16.9 |
| `getMyFeatureInterests`, `setFeatureInterest` | `features/coming-soon/feature-interests.graphql` | 16.5 |

`map-scout-filter.ts` (16.8) is the only place that turns generated types into `ScoutFilter` and `ScoutFilterParts` into `ScoutFilterInput`. Everything else in the web uses the shared types. A test pins that `getScoutEvents` selects the same item fields as `getEvents`.

| Query key | Holds |
|---|---|
| `['scout-filters']` | `getMyScoutFilters` |
| `['scout', { userId, listVersion }]` | card pages, `pageParam` = index into the ids. Pages have the shape `{ events: { items }, nextFrom? }` (`nextFrom` = where the slice after the page starts, set when empty slices were passed over; absent means `pageParam + 20`), so the favorite updates only add the prefix `['scout']` to `CARD_KEYS` in `features/discovery/favorite-cache.ts` (16.10; the code does the update there through `confirmFavorite`, not in a `patchListCache` of `EventDetailWrapper.tsx`) |
| `['feature-interests']` | `getMyFeatureInterests` |

The ID search is a plain request, not a cached query. Every query is `enabled` only with a session.

### 8.2 List store: `apps/web/src/lib/state/scout-list-store.ts` (zustand, 16.9)

```ts
/** localStorage key 'festdaily_scout_list'. One entry; another userId in it means: drop it. */
interface ScoutListEntry {
  v: 1;
  userId: string;
  filtersHash: string;        // SHA-256 hex of buildScoutListKey (crypto.subtle)
  day: string;                // the viewer's day of the ID search
  catalogueVersion: string;
  ids: string[];              // the first block only, at most 1,000
  hasMore: boolean;
}
interface ScoutListState {
  userId: string | null;
  filtersHash: string | null;
  day: string | null;
  catalogueVersion: string | null;
  ids: string[];              // every id held, later blocks included
  hasMore: boolean;           // the server has ids after these
  listVersion: number;        // rises on every replacement; part of the query key
  devicePosition: Coordinates | null;   // the position the list was built with; memory only
  request: { filters: ScoutFilter[]; places: ScoutPlaces; timezone: string } | null;   // inputs of the next card read
  lastCheckedAt: number | null;
  replaceOnReturn: boolean;   // a card read reported another version
}
interface ScoutListActions {
  replace(next: Pick<ScoutListState, 'userId' | 'filtersHash' | 'day' | 'catalogueVersion' | 'ids' | 'hasMore' | 'devicePosition' | 'request'>): void;
  appendIds(ids: string[], hasMore: boolean): void;   // skips ids already held; `hasMore` is stored only if at least one id was added
  markChecked(at: number): void;
  markReplaceOnReturn(): void;
  clear(): void;              // memory (the hash memo too) and localStorage
}
```

- The entry is written only when: the list is not empty, `catalogueVersion` is not null, no taking-part filter uses the device position, and `crypto.subtle` and storage work. Otherwise memory only, without an error.
- `clear()` is called where `auth-session-provider.tsx` calls `discardCache` (both places: sign-out and another account).
- Two hooks (16.9) are the only readers and writers. The page (16.10) calls `useScoutList` and hands in what it loaded, so 16.9 needs neither the filter API nor its documents; the hook reads zone and device position itself. `navigation-hook.ts` (16.10) calls `useScoutListNavigation`, which works from the store's `request` alone:

```ts
type ScoutListStatus = 'waiting' | 'loading' | 'ready' | 'error' | 'offline';   // waiting: filters, zone or position not settled
function useScoutList(input: {
  filters: ScoutFilter[] | null; savedLocations: ScoutPlaces['savedLocations'] | null;   // null = still loading
  getTopVisibleEventId?: () => string | null;   // 16.9 addition (owner, 2026-12-29): a getter, so scrolling does not re-render the hook
  onBeforeSwap?: () => void;   // 16.10 addition (2026-12-30): called just before the cards on screen are replaced, while the old ones are drawn
}): ScoutListPages & { status: ScoutListStatus; problems: ReadonlyMap<string, ScoutFilterProblem>; retry(): void };
function useScoutListNavigation(enabled: boolean): ScoutListPages;
interface ScoutListPages {
  events: ScoutEventItem[]; hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage(): Promise<unknown>;
  anchorEventId: string | null;   // 16.9 addition: the card the last replacement kept in place; set for the render of the swap, cleared at the next change
}
```

- **`getTopVisibleEventId` and the swap.** When a background ID search replaces the list on return, the hook takes the topmost visible card if it is in the new ids, else the first later card of the old list that is, else none. It loads the new list's card slices from the top down to the slice that holds the anchor (at most 50 reads), warms the future query key, and only then calls `replace`: one render, new order from the top, the anchor present. The page keeps the card at the same screen position itself (amended 2026-12-30: `body` has `overflow-anchor: none`, BUG-046, so there is no browser scroll anchoring): on `onBeforeSwap` it notes where the visible cards stand and scrolls the first one still present back there, until the grid has settled or the user touches, clicks, types or scrolls; nothing is held at the very top of the page (`use-hold-cards-on-swap.ts`). `anchorEventId` stays in the hook's result.
- **`catalogueVersion` on the client.** `null` means rebuild: a card read or search that answers `null` counts as another version, never as equal. The version kept in the store and the entry is that of the first ID search of the list; the version of a later block is not kept.
- **Timing constants.** `SCOUT_POSITION_WAIT_MS = 5000` (how long a filter that waits for the device position waits before it counts as `DEVICE_POSITION_MISSING`) and `SCOUT_CHECK_TIMEOUT_MS = 30000` (the longest one check may take before it is given up as failed, so later return and `online` triggers are not shut out) are constants of `use-scout-list.ts`, not of the domain config.
- **First render (follow-up round).** A held list is drawn at the first render only when the key, the viewer day and the device say it is still this list (`isHeldScoutListCurrent`); the hash of the current key is known then only from this tab's hash memo (`peekScoutListHash`, emptied by `clear()`), so a changed filter set, a new day or a moved device draws nothing until the check has run.
- **Anchor loading bound.** Loading the slices down to the anchor has its own bound, `SCOUT_ANCHOR_LOAD_MS = 10000` (a constant of `use-scout-list.ts`, below `SCOUT_CHECK_TIMEOUT_MS`): past it the swap goes ahead with the slices loaded so far and no anchor (`anchorEventId: null`, the top of the new list). The swap also passes over empty slices, as below.
- **Skipped slices.** A card slice that comes back with no card is passed over inside the same page read (at most 5 slices); the page then carries `nextFrom` (an optional field of the cached page, beside `events`) so the next page starts after the slices passed over.
- **Not an element of the contract above:** without `crypto.subtle` the key text itself stands in for the hash in memory (never written, never logged).

`events` leaves out what a card read no longer returned; `hasNextPage` counts ids sent, not cards. An empty `events` with `ready` means no match. After a full reload of a detail page the store is empty, so Next and Previous are hidden.

### 8.3 URL

`/scout` has **no** query parameter: no filter, place, id or "open editor" state. A card links to `/events/<slug>?fromList=scout`. The column choice stays where the other lists keep it (`?cols=`).

### 8.4 Component props

Presentational, in `packages/ui`; labels come in as props; no data access, no analytics.

```ts
// packages/ui/src/core/coming-soon-dialog.tsx (16.5)
interface ComingSoonDialogProps {
  featureId: ComingSoonFeatureId;            // required
  open: boolean; onOpenChange(open: boolean): void;
  title: string; description: string; showProBadge?: boolean;
  interested: boolean;                       // what the server holds
  interestStatus: 'loading' | 'ready' | 'saving' | 'error' | 'loadError';   // 'loadError': the stored list could not be read (switch stays disabled); 'error': a save failed
  onInterestedChange(next: boolean): void;
  labels: { proBadge: string; switchLabel: string; switchOn: string; switchOff: string; hintOn: string; hintOff: string; error: string; loadError: string; close: string };
  returnFocusTo?: React.RefObject<HTMLElement | null>;   // the element to give focus back to on close (the wrapper passes the one focused when the popup was asked for, before any sign-in)
  className?: string;
}
// packages/ui/src/features/scout/ScoutLocationDialog.tsx (16.7)
interface ScoutLocationDialogProps {
  open: boolean; onOpenChange(open: boolean): void;
  value: ScoutFilterLocation | null;
  onConfirm(next: ScoutFilterLocation | null): void;
  savedLocations: { id: string; name: string; radiusMeters: number }[]; savedLocationsStatus: 'loading' | 'error' | 'ready';
  onRetrySavedLocations?(): void;            // added by 16.7: the "Reload saved places" button of the error state; absent = no button
  devicePositionStatus: 'ready' | 'capturing' | 'denied' | 'unavailable';
  onRequestDevicePosition(): void;           // once per choosing of the device row, on click, Space or Enter (never on an arrow key), and by its retry button
  onLeaveDeviceRow?(): void;                 // added by 16.7: the user chose another row after the device row; the caller drops the device status and any late answer
  placePicker: React.ReactNode;              // LocationPickerField (showCurrentLocation={false}, suggestionsLayout="inline"), wired by the web; the "Pick on map" button is part of it; the map sheet (PlacePickerMapSheet) is a sibling of the dialog outside placePicker
  pickedPlace: { label: string; coordinates: Coordinates } | null;
  pickedPlaceStatus?: 'none' | 'resolving' | 'failed';   // added by 16.7: why pickedPlace is null (default 'none')
  className?: string;                        // added by 16.7: extra classes of the dialog content (optional and unused by the wrapper: the dialog already puts `ph-no-capture` on its overlay, content and picker area)
  restoreFocusTo?: React.RefObject<HTMLElement | null>;   // added by 16.7: the control that gets focus back on close (16.8's "Location" row); else the element focused at opening
  labels: ScoutLocationDialogLabels;
}
// The radius of a row the user did not touch is sent as stored (not rounded to whole km) while the place is the same (16.7, owner 2026-12-26):
// any integer from 1000 to 50000 m; a non-integer, NaN or out-of-range stored value goes as the clamped slider value.
// "Use this place" is disabled, with a reason, in this order (16.7): nothing chosen or the saved row is gone; the chosen saved row cannot be verified (list loading or failed);
// the device position is being found; the device row is chosen but the position was not asked for yet (click, Space, Enter or retry; opening on it counts as asked, owner 2026-12-26);
// it was refused or is unavailable; another place with nothing picked; the picked address still resolving.
// ScoutFilterEditor.tsx (16.8)
interface ScoutFilterEditorProps {
  open: boolean; onOpenChange(open: boolean): void;
  filterNumber: number;
  value: ScoutFilterParts; onChange(next: ScoutFilterParts): void;
  issues: ScoutFilterIssue[]; isSaving: boolean; saveError: string | null;   // no `isNew`: `onDelete` present means an existing filter
  locationSummary: string; onOpenLocation(): void;
  typeOptions: { value: EventType; label: string }[]; categoryOptions: { value: EventCategory; label: string }[];
  onSave(): void; onDelete?(): void;
  locationRowRef?: React.RefObject<HTMLButtonElement | null>;   // added by 16.8: the wrapper returns focus here after the location dialog closes
  onCloseAutoFocus?(event: Event): void;     // added by 16.8: passed on to the sheet (the host decides where focus goes)
  busyAction?: 'save' | 'delete';            // added by 16.8 (review round): what the running write is, so the status text says "Saving..." or "Deleting..." (default 'save'); `labels.deleting` is required
  saveBlocked?: boolean;                     // added by 16.8 (review round): Save is off for a reason the validator does not know (the filter is gone elsewhere); `saveError` says why
  bell?: ScoutBellProps;                     // 16.11 (built): the bell of a saved filter, in the sheet header, with its waiting line at the top of the body; absent for a new filter (contracts 13 item 4)
  labels: ScoutFilterEditorLabels;
}
// packages/ui/src/core/choice-chips.tsx (16.8): domain-agnostic chips. mode 'multi' = group of toggle buttons (aria-pressed), onChange in option order; mode 'single' = radiogroup of native radios. `readOnly?` (review round) keeps the chips focusable (`aria-disabled`, changes ignored) for use while a write runs; `disabled` removes them from the tab order.
// packages/ui/src/core/responsive-sheet.tsx (16.8): optional `footer?: React.ReactNode`, a non-scrolling row after the body (Delete and Save stay visible). The bottom safe-area inset is paid once: by the footer when there is one, else by the body.
// ScoutFilterEditorConnected (apps/web, 16.8): props open, onOpenChange, filter: ScoutFilter | null, filterNumber, restoreFocusTo?. The draft is local; changes apply on Save (AD-18 does not apply).
// Focus on close goes to `restoreFocusTo` when it is still there and enabled, else to the page's first `h1`, else `main` (a deleted row is gone); never `body`.
// The Blocking loader is the one live region of a write; the editor's status line shows the same text but is not read twice.
// ScoutFilterRow.tsx (16.10) and ScoutBellButton.tsx (16.11)
interface ScoutFilterRowProps {
  number: number; title: string; detail: string; problem: string | null;
  variant?: 'filter' | 'unreadable';              // 16.10 (owner 2026-12-30): 'unreadable' is the delete-only row, no edit button
  onEdit?(event: React.MouseEvent<HTMLButtonElement>): void; onDelete?(event: React.MouseEvent<HTMLButtonElement>): void;   // onEdit: variant 'filter'; onDelete: variant 'unreadable'; the event lets the caller focus the opener first
  showOr?: boolean;                               // 16.10: the word "or" above the row (every row after the first); text, not decoration
  bell?: ScoutBellProps;                          // 16.11 (built): a separate control beside the edit button (a sibling, never inside it), with its waiting line below the whole filter row (under its bordered box); never drawn for the 'unreadable' variant
  labels: { edit: string; or: string; delete?: string };   // `edit`: the accessible name "Edit filter {number}: {summary}", built by the caller; `delete`: unreadable variant only
  className?: string;
}
interface ScoutBellProps {   // 16.11, built in packages/ui/src/features/scout/ScoutBellButton(.types).ts; aria-pressed = requested
  requested: boolean; name: string; waitingText: string;
  proLabel: string;                               // added by 16.11 (owner 2026-12-30): the visible PRO mark ("PRO"), aria-hidden; `name` already says it ("Notifications for filter 2, PRO"), fixed in both states
  onPress(event: React.MouseEvent<HTMLButtonElement>): void;   // the event, so the caller focuses the button before the popup opens (Safari and Firefox on macOS)
  bellId?: string;                                // added by 16.11: the filter id, written as `data-scout-bell-id` so the page finds the bell again after the row was drawn anew (focus return); never shown or sent
}
// ScoutBellButton props = ScoutBellProps + `waitingId?` (the element that shows `waitingText`; the button points at it with aria-describedby while on) + `className?`.
// ResponsiveSheet gains `headerAction?: ReactNode` (16.11): the editor puts its bell between the title and the close button.
// ComingSoon (web) gains `restoreFocusTo?: RefObject<HTMLElement | null>` (16.11): read at close; the page passes a getter that finds the bell of the filter that was open.
// LOOK (owner, 2026-12-30): off = outline bell on a white tile; on = ink tile (page colour in the dark theme) with a solid yellow bell that rings twice when drawn on and then stops (3.2 s in all, WCAG 2.2.2; motion-safe only); both carry the PRO mark (yellow tag, ink text); on also has a thicker border for forced colours; at least 44 by 44 px.
```

- **16.10 additions (written before the code):** `ScoutFilterRowProps` is as above (16.10 built it with `variant`, `onDelete`, `showOr`, `labels.or`, `labels.delete`); the unreadable row shows `title` and `detail` as given and has no edit button. `EventCardProps.startTimeOnly?: boolean` (the mono line shows the start time in place of the date part; a dummy row shows its label; the month label and every other behaviour stay; an event already happening that ends on a later day shows "till <end date>"; **one that started on an earlier day and ends today shows "till <end time>", or no time when no end time is known** (owner, 2026-12-30, third review, shared by every list); an event that starts today keeps its start time). `EventCardProps.now?: Date` (review round 3): the clock the card reads, so a list that groups by day hands in its one instant; absent, the card reads its own. `mapEventToCardProps` takes `cardClock?` for it; `EventListView` passes its `now` prop. `mapEventToCardProps(event, { now, viewerTimezone, cardLabels, displaySchedule?, startTimeOnly? })` in `packages/ui/src/features/events/map-event-to-card-props.ts`: `viewerTimezone` is a required key (`string | undefined`). `EventListViewProps` gains `getDisplaySchedule?(event)` and `startTimeOnly?`, handed to that function.
- Default radius: that of a chosen saved location, else 5 km (the existing default). Slider 1 to 50 km, whole kilometres.
- **Only a place picked by hand is stored** (owner, 2026-12-25). `LocationPickerField` gains `showCurrentLocation?: boolean` (default `true`, so the saved-location form keeps its button); Scout passes `false`. The map marker is never set from the device position.
- Row text: `title` = keyword in quotes, types, categories; `detail` = time, place, radius; joined with " · "; a filter with only a time or place has the title "Semua acara" / "All events". One function, `describe-scout-filter.ts` (16.10).
- Web wrapper (16.5): `<ComingSoon featureId surface open onOpenChange title description showProBadge interest? />`. Without `interest` it reads and writes `setFeatureInterest`; the bell passes `interest = { interested, status, set(next): Promise<FeatureInterestChange> }`, so the switch shows **that filter's** bell. The wrapper alone sends the analytics.
- Rows, editor, dialog and picker carry `ph-no-capture`.
- **`useScoutFilters()` returns `unreadable: { id: string; position: number }[]` (16.10, owner 2026-12-30); `unreadableCount` stays and equals its length.** The page shows a delete-only row for each. **`useScoutFilters().limit` is `null` in two cases:** a moderator (no cap) and before the first load. Story 16.10 must read `status` first and treat `limit === null` as "no cap" only once `status` says loaded.

### 8.5 Day groups (16.10)

```ts
// packages/domain/src/events/event-day-groups.ts
export interface EventDayGroup<T extends { schedules?: SelectableSchedule[] | null }> {
  key: string;                 // unique inside one result (a repeat of a day, in a list not ordered by date, gets "#2")
  kind: 'day' | 'month'; date: string;   // a month group: the first day of the month; a running group: the END date
  isRunning: boolean; endsToday: boolean; isToday: boolean; isTomorrow: boolean;
  events: T[]; rows: NonNullable<T['schedules']>[number][];   // rows[i]: the schedule row chosen for events[i]
}
export function groupEventsByDay<T extends { schedules?: SelectableSchedule[] | null }>(events: readonly T[], now: Date, viewerTimezone: string): EventDayGroup<T>[];
```

A group is a run of neighbours with the same day; it never reorders; an event with no displayable row is left out. `isRunning` (owner, 2026-12-30): the event started before the viewer's day and has not ended (`resolveEventSortDay`); running events are grouped by **end date** (key `running:<end date>`), one group per end date, soonest first, above today's group; `endsToday` marks the one whose end date is the viewer's day. `isToday` and `isTomorrow` (16.10) are for a non-running `day` group on the viewer's day or the next. `rows[i]` is the schedule row chosen for `events[i]`: the heading's row, which the card takes too (6.4). A heading is an `h2`.

## 9. Analytics

Three events, sent only by the wrapper of 8.4, each with exactly these three properties:

| Event | Properties | When |
|---|---|---|
| `coming_soon_opened` | `featureId`, `surface`, `interestScore: 1` | once per opening |
| `coming_soon_subscribed` | the same, `5` | the mutation answered `CREATED` |
| `coming_soon_unsubscribed` | the same, `-5` | the mutation, or a delete of a filter, answered `REMOVED` |

- A restored filter that answers `CREATED` sends `coming_soon_subscribed`. Delete and restore use the surface `scout_filter_row` (built by 16.11: the editor's Delete and Undo and the delete-only row send it only when `deleteScoutFilter` answers `REMOVED` or `CREATED`).
- **16.8 built the editor's Delete and Undo without an event; Story 16.11 added them** (`trackComingSoonChange` per `interestChange`, surface `scout_filter_row`, the cache entry `['feature-interests']` follows). The bell from a row sends surface `scout_filter_row`, from the editor header `scout_filter_editor`.
- `event_favorited`, `event_unfavorited` stay `{ eventId }`. Scout adds no other event and no property about a filter. The Scout page (16.10) adds **no** event of its own.

## 10. Translations (`apps/web/locales/en.json` and `id.json`, always both)

| Namespace | Story |
|---|---|
| `ComingSoon` (shared labels, and `features.<featureId>.title` and `.description`) | 16.5 |
| `ScoutLocation` | 16.7 |
| `ScoutFilterEditor` (time windows as `time.<VALUE>`) | 16.8 |
| `ScoutPage` (keys listed in the story file of 16.10); `Metadata.scoutTitle`, `Metadata.scoutDescription` | 16.10 |
| `ScoutPage.bellName` (with `{number}`, holds the PRO fact), `ScoutPage.bellPro` ("PRO"), `ScoutPage.bellWaiting` ("Notifikasi menunggu fitur" in `id`) | 16.11 (built; no `bellOnHint`: the design needs none; the popup texts are `ComingSoon.features.scout_filter_notification`, reused) |
| `Nav.scout`; `UserMenu.feed` (`Nav.feed` is removed) | 16.12 (built, 2026-12-31; `UserMenu.moderatorMark` added) |

Types and categories use the existing `EventType` and `EventCategory`.

## 11. Who owns which file

| File | Owner | Others |
|---|---|---|
| `packages/database/schema.ts`, `migrations/` | 16.1, then 16.3 | nobody |
| `packages/shared-types/src/scout.ts`, `coming-soon.ts` | 16.1 | later stories only add |
| `packages/domain/src/scout/` | 16.4 | later stories only add (16.9: `scout-list-policy.ts`) |
| `buildEventsQueryCondition.ts` | 16.4 (the `notEnded` leaf) | nobody |
| `event-list-conditions.ts`, `selectDisplaySchedule.ts`, `select-card-display-schedule.ts` | 16.2 | nobody |
| `EventListView.tsx` | 16.2 (the zone prop), then 16.10 (its card mapping becomes a function both lists use) | nobody |
| `resolvers.ts` | 16.3 (`events`), 16.5, 16.6, 16.11 | each only its own lines |
| `events.graphql` | 16.3 | nobody |
| `lib/job-engine/run-job-engine-sweep.ts`; `lambdas/notifier.ts` | 16.3; 16.6 | nobody |
| `apps/infrastructure`, `ci.yml` | 16.6 (one variable) | nobody |
| `auth-session-provider.tsx`, `lib/state/scout-list-store.ts` | 16.9 | nobody |
| `apps/web/src/features/scout/scout-events.graphql`, `scout-list-requests.ts`, `use-scout-list.ts`, `use-scout-list-navigation.ts` | 16.9 | 16.10 calls the two hooks |
| `navigation-hook.ts` | 16.10 | nobody |
| `features/discovery/favorite-cache.ts` (`CARD_KEYS` gains `['scout']`), `EventCard.tsx` (`startTimeOnly`), `map-event-to-card-props.ts`, `ScoutFilterRow.tsx`, `packages/domain/src/events/event-day-groups.ts`, `packages/domain/src/scout/scout-card-distance.ts`, `app/[locale]/scout/` | 16.10 | 16.11 adds the bell to `ScoutFilterRow` |
| `nav-entries.ts`, `profile-menu-entries.ts`, `AppShell.tsx`, `AppShellWrapper.tsx`, `wizard-registry.ts`, `feed-content.tsx` | 16.12 | 16.2 passes the zone in `feed-content.tsx` |
| `apps/web/src/features/scout/describe-scout-location.ts` | 16.8 | 16.10 calls it for the place part of a row's text (`describe-scout-filter.ts` never writes a second one) |
| `apps/web/src/features/scout/scout-filter-error.ts`, `map-scout-filter.ts`, `use-scout-filters.ts` | 16.8 | 16.9, 16.10, 16.11 read them (`use-scout-filters.ts` also returns `unreadableCount`: rows the mapper could not read are left out and counted, never thrown) |
| `apps/web/src/features/scout/ScoutFilterEditorConnected.tsx`, `scout-parts-differ.ts`, `focus-after-close.ts` | 16.8 | 16.10 mounts the editor; 16.11 adds the bell to it |
| `packages/ui/src/core/choice-chips.tsx`, the `footer` of `responsive-sheet.tsx` | 16.8 | later stories only add |
| `docs/infrastructure/2-backend.md`, `3-database.md` | one own section per story | |

No service, queue, Lambda or library is added, so the architecture diagram changes only where a sweep step is listed (16.3, 16.6).

## 12. Order of merging

1. Wave 1: 16.1 and 16.2, in any order.
2. Wave 2: 16.3, 16.4, 16.5 and 16.7, in any order (16.3 generates its migration after 16.1 is merged).
3. Wave 3: 16.6 (needs 16.4 and the API of 16.5) and 16.9 (needs 16.3 and 16.4).
4. Wave 4: 16.8. Wave 5: 16.10. Wave 6: 16.11. Wave 7: 16.12.

A story with an API and a web half makes **two pull requests, API first**, and merges the web one after the API deploy is green: a push to `master` deploys the web some minutes before the API.

### 12.1 With Epic 15 (being built)

| Shared place | Epic 15 | Epic 16 | Rule |
|---|---|---|---|
| `Query.events` in `resolvers.ts`, `events.graphql` | 15.3: `history` branch at the top, `lastViewedAt` | 16.3 | 16.3 starts after the API pull request of 15.3 is merged; the history branch returns no version |
| default order used by `Query.discovery` (source `DATE`) | 15.4 done, 15.6, 15.7 | 16.2 | the order function is edited by 16.2 only; the later one runs the other's tests. Ranked lists do not change |
| `notifier.ts` | 15.3 (last step), 15.11 (first branch) | 16.6 | 16.6 after 15.3; its step goes last. Both sides are kept |
| migrations | none planned | 16.1, 16.3 | |
| `navigation-hook.ts` | 15.3 (`history`), 15.7 (`discovery`) | 16.10 (`scout`) | one branch each |
| `EventDetailWrapper.tsx`, `auth-session-provider.tsx` | 15.3, 15.7 | 16.9, 16.10 | one line each |
| `home-content.tsx` | 15.7 rewrites the list | 16.2 passes the zone | 16.2 before 15.7, or 15.7 keeps the zone argument |
| user menu entries and labels | 15.3 (History) | 16.12 (Feed) | both kept |
| locale files, generated files | all | all | both sides; codegen |

`discovery-list-store.ts` (15.7) and `scout-list-store.ts` stay two stores: one pins a personal order in memory, the other keeps a catalogue list on the device.

### 12.2 With Epic 13

Stories 13.2 and 13.4 change which events a list shows. The later epic raises `EVENT_SEARCH_RULES_VERSION` and extends 3.3 (see 7.2). Collapsing a series must happen in the ID search **and** in the card read, or a card read drops cards.

## 13. Defaults, accepted by the owner (2026-12-25)

1. **Desktop add button with a free slot:** it always opens the coming-soon popup (it always carries PRO); a new filter starts from an empty slot.
2. **Moderators:** no cap, no PRO mark; on desktop three slots, then one more empty slot after the last filter.
2a. **No filter at all (owner, 2026-12-30):** the page shows only the empty-state card and its one button, on phone and desktop: no filters block, no add button, no slots, no PRO mark. Items 1 and 2 and the slot rules apply once a filter exists.
3. **Sign-in popup:** the shared popup and its text, not the Scout heading of the prototype (PRD: "the project's shared sign-in popup").
4. **Bell of a new filter:** not shown until the filter is saved.
5. **Saving is explicit:** the editor has a Save button (prototype), so changes do not apply while typing.
