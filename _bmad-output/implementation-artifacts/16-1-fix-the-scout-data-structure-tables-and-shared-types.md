# Story 16.1: Fix the Scout data structure: tables and shared types

## Story Details

- Epic: 16 (Scout)
- Story ID: 16.1
- Story key: `16-1-fix-the-scout-data-structure-tables-and-shared-types`
- Status: done
- Process tier: Full (migration)
- Slice: C19 (wave 1, first of two: 16.1, then 16.2); migration A of the epic (migration B is Story 16.3's)
- Depends on: none. Every later Epic 16 story that reads or writes `scout_filters`, `feature_interests` or the two shared type files waits for this one (wave 2 and later).

## Story

As a developer of any Scout story,
I want the tables, closed lists and types in place first,
so that the API, the page and the popup fit together without mapping between shapes.

## Acceptance Criteria

Source: `epics.md`, "Story 16.1" (AC 1 to 5, kept in meaning); `scout-shared-contracts.md` 3.1, 3.2, 4 and 11 (the exact columns, checks and names). Where this file and the contracts differ, the contracts win, and a change to a shape is made in the contracts first, in the same pull request (contracts, opening paragraph). AC 6 and 7 only spell out what the contracts already require of this story.

1. **Tables.** Given migration A, then `scout_filters` and `feature_interests` exist with exactly the columns, defaults, keys, foreign keys, checks and indexes of contracts 3.1 and 3.2 (tables below). `schema.ts` declares both, with a comment on each hand-written part (the CHECKs, the two partial indexes and row level security that drizzle-kit 0.21 cannot emit). `migrations-journal-order.ratchet.test.ts` passes.
2. **Every check is proven.** A database test (real test database, every write rolled back) proves each constraint: an empty filter (no part filled) is refused; a radius with no location kind, an unknown location kind, an unknown time window, a picked place without label or coordinates, a radius outside 1,000 to 50,000 m, a keyword of 0 or 101 characters, a label of 0 or 201 characters, a latitude or longitude out of range, and `position` 0 are refused; each of the three valid location shapes is stored; deleting a saved location's row (hard delete of the `user_locations` row) keeps the filter with its kind and a null `saved_location_id`; deleting a user deletes both tables' rows (and no other user's).
3. **Server-only.** Row level security is on for both tables with no policy, in the same migration; `apps/backend/src/db/row-level-security.test.ts` seeds a row of each new table for user A and asserts that `authenticated` (as the owner) and `anon` see 0 rows, as it does for the four discovery tables.
4. **Shared types.** `packages/shared-types/src/scout.ts` and `coming-soon.ts` exist exactly as in contracts 4.1 and 4.2 and are exported from `index.ts` (extensionless). A test compares `SCOUT_TIME_WINDOWS` and `SCOUT_LOCATION_KINDS` with the CHECKs in the migration and in the live database, and proves that every id in `COMING_SOON_FEATURES` passes the `feature_interests_feature_id_check` (that CHECK is a length check only, by design: the closed list of ids is code, contracts 3.2). `isComingSoonFeatureId` has a test (known id, unknown id, empty string, inherited key such as `'toString'`).
5. **Nothing else ships.** No resolver, GraphQL type, page, hook, seed, UI string, analytics event or `packages/domain` change. `docs/infrastructure/3-database.md` describes the tables (Row Level Security list and a short section).
6. **Soft delete is wired for the next story, not used.** `scout_filters` carries `deleted_at` and its two partial indexes (AD-8, contracts 3.1); this story writes no query on it, so `activeOnly` and the `lint:invariants` rule are not exercised here. `feature_interests` has no `deleted_at` and no `updated_at` (hard delete, AD-74 rule 4).
7. **Applied twice.** The migration applies on a fresh database and on one already at 0114, and a second run is a no-op.

## Tasks / Subtasks

- [x] **Task 1: Start from a current master** (AC 1, 7)
  - [x] `git fetch origin master` and merge `origin/master` into the working branch (merge, never rebase). If another epic's migration landed first, this story is still the only one that generates now; Epic 16's second migration (16.3) waits for this to merge.
  - [x] Re-read the last lines of `packages/database/migrations/meta/_journal.json`: the next index is expected to be `115` (the newest on `origin/master` at story creation is `0114_complete_mother_askani`). Use the real next number.
- [x] **Task 2: Shared types** (AC 4)
  - [x] Create `packages/shared-types/src/scout.ts` and `coming-soon.ts` from contracts 4.1 and 4.2 word for word (names, `as const` lists, `ScoutFilterLocation` union, `ScoutFilterParts`, `ScoutFilter`, `isComingSoonFeatureId`, `COMING_SOON_SURFACES`, `COMING_SOON_INTEREST_SCORES`, `FEATURE_INTEREST_CHANGES`).
  - [x] `scout.ts` imports `Coordinates`, `EventType`, `EventCategory` with `import type { ... } from './index'` (type-only, extensionless, erased: the pattern of `event-category-definitions.ts`; a value import would make a runtime cycle with `index.ts`).
  - [x] Export both from `packages/shared-types/src/index.ts` beside the `discovery` export, with a one-line story comment.
- [x] **Task 3: Schema** (AC 1, 6)
  - [x] In `packages/database/schema.ts`, after the discovery tables, declare `scoutFilters` and `featureInterests` with a comment block (story, AD-73 rule 6, AD-74 rule 4, "CHECKs, partial indexes and RLS are hand-written in migration 0115; drizzle-kit drops them"). Types as in "Table definitions" below.
  - [x] Import `ScoutTimeWindow` and `ScoutLocationKind` types from `@festgrid/shared-types` for `.$type<...>()` on `time_window` and `location_kind`; `types` and `categories` are `text[]` typed `EventType[]` and `EventCategory[]` only if drizzle 0.30 accepts `.$type` after `.array()` (otherwise leave `string[]` and cast in Story 16.6's mapper, `map-scout-filter.ts`, which is the only row mapping).
- [x] **Task 4: Migration A** (AC 1, 3, 7)
  - [x] `pnpm --filter @festgrid/database run generate` (never hand-write the journal entry or its `when`). Rename is optional; the file is `0115_*.sql` with its snapshot.
  - [x] Hand-edit the SQL: add the contract CHECKs verbatim (including the `CASE` of `scout_filters_location_check`), the two partial indexes with their `WHERE`, `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` for both tables, and no `CREATE POLICY`. Open the file with the same style of header comment as `0114` (what is hand-edited and why). Statements separated by `--> statement-breakpoint`.
  - [x] No Supabase-only object (no `auth.uid()`, no role grant): the same file must run on plain Postgres 16.
- [x] **Task 5: Database test** (AC 2, 4, 6) `packages/database/scout-tables.schema.test.ts`, written like `discovery-tables.schema.test.ts` (rolled-back transactions, nested transaction per rejected statement, `information_schema` / `pg_constraint` / `pg_indexes` reads).
  - [x] Columns, nullability and defaults of both tables (contracts 3.1, 3.2); `feature_interests` has no `deleted_at`, no `updated_at`; `scout_filters` has both.
  - [x] Every CHECK, each with a bad value and a limit value (1 and 100 character keyword, 1,000 and 50,000 m, `position` 1), including `scout_filters_location_check` for each kind with a missing and with an extra field.
  - [x] Saved-location delete sets the id to null and keeps the row (and the row still satisfies all CHECKs); user delete cascades in both tables and leaves another user's rows.
  - [x] Primary key `(user_id, feature_id)`: a second identical pair is refused; `feature_id` of 0 and 65 characters refused.
  - [x] Indexes `idx_scout_filters_active` and `idx_scout_filters_deleted` exist with their `WHERE`.
  - [x] The closed-list comparisons of AC 4, and a Drizzle round trip of a row with arrays, a `null` time and coordinates.
  - [x] The migration text enables RLS on both tables and writes no policy.
- [x] **Task 6: Row level security test** (AC 3) Extend `apps/backend/src/db/row-level-security.test.ts`: seed a `scout_filters` row and a `feature_interests` row for user A in `seedTwoUsersWithFavorites`; add both tables to the three loops of "server-only tables stay closed" (owner connection sees at least 1, `authenticated` sees 0, `anon` sees 0). The existing "every table in the public schema has row level security enabled" case covers the flag.
- [x] **Task 7: Documentation** (AC 5) `docs/infrastructure/3-database.md`: add both tables to the Row Level Security list (line with `api_keys`, the discovery tables) and a section "Scout tables (Story 16.1)" after the Personalized Discovery section (columns in one line each, the soft-delete and 30-day hard-delete rule with the sweep owned by Story 16.6, the `ON DELETE SET NULL` of the saved location, the closed lists and where they live, who writes the tables). Do not describe migration B.
- [x] **Task 8: Verify** (AC 1 to 7) see the Verification Plan. Apply the migration twice locally.

## Dev Notes

### Planned-changes block and read-before-edit list

- Read before editing: `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (this story touches `packages/database` and `packages/shared-types` and writes tests). The Epic 11 and 12 block in `project-context.md` is not in play: no extraction, schedule column, list query, event card, registration, outbound link or geocoding change.
- PRD: Section 3.23 (FR157 to FR166), 4.25 (`ScoutFilter`) and 4.26 (`FeatureInterest`) are the source of the shapes; the contracts 3 and 4 already carry them. Do not re-derive.
- Spine: AD-73 rule 6 (storage), AD-74 (`feature_interests`), AD-8 ("Planned amendment (2026-12-25), Epic 16"). The spine's PLANNED markers stay as they are: no API or page is built here, so this story does not edit the spine.
- Decisions (owner, 2026-12-25, `decisions/s-C19.md`): slice C19 is 16.1 then 16.2; the contracts' conventions come first; the defaults of contracts 13 are accepted; **only a place the user picks by hand is stored, never the current position**; **an account is not a part of a Scout filter**.

### Current code state, what this story changes, what must be preserved

- `packages/database/schema.ts` (UPDATE): declares `timestamps` (`createdAt`, `updatedAt`, `timestamptz`, `defaultNow`), `users`, `userLocations` (`id uuid`, `deletedAt`, partial index `idx_user_locations_active`) and the four discovery tables (Story 15.2; `calendarAdditions` follows them) with a comment that says their CHECKs are hand-written in the migration. This story adds two tables after them. Preserve: every existing export, the `timestamps` helper (reuse it), the import line (add only what is needed), and the style of the hand-edit comments.
- `packages/database/migrations/` (NEW file): latest is `0114_complete_mother_askani.sql`, journal index 114. `0114` is the precedent for hand-edited CHECKs and RLS in one migration (header comment, `--> statement-breakpoint`, `ENABLE ROW LEVEL SECURITY`, no policy).
- `packages/shared-types/src/index.ts` (UPDATE): holds `EventType`, `EventCategory`, `Coordinates` (`{ latitude, longitude }`), `DATE_PRECISIONS` and, at its end, `export * from './discovery'` (Story 15.2). `src/discovery.ts` is the precedent for a closed list file (`as const` array plus derived type). The package is raw TypeScript consumed by Next webpack: relative imports are extensionless and `pnpm --filter web build` must pass.
- `apps/backend/src/db/row-level-security.test.ts` (UPDATE): `seedTwoUsersWithFavorites` seeds the discovery rows; the case "server-only tables stay closed to authenticated users" loops over table names three times. Preserve the other cases and the rollback style.
- `packages/database/delete-order.ts` builds the delete order from the schema's foreign keys, so the two new tables need no manual registration; `delete-order.test.ts` and `seed.integration.test.ts` must still pass (a new table with a foreign key to `users` and `user_locations` appears in the graph).
- Must not change: any resolver, `typeDefs.graphql`, `resolvers.ts`, `auth-surface.ratchet.test.ts` (`PUBLIC_ROOT_FIELDS` is untouched), `apps/web`, `packages/ui`, `packages/domain`, seeds.

### Table definitions (contracts 3.1 and 3.2, the single source; copy, do not reinterpret)

`scout_filters` (Drizzle `scoutFilters`):

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | `uuid` PK | no | `gen_random_uuid()` | `defaultRandom()` |
| `user_id` | `uuid` -> `users(id)` ON DELETE CASCADE | no | | never returned by an API |
| `position` | `integer` | no | | highest `position` + 1 of the user, deleted rows counted, set under the lock by Story 16.6 |
| `types` | `text[]` | no | `'{}'` | `[]` = not filled; no CHECK (GraphQL enums guard it) |
| `categories` | `text[]` | no | `'{}'` | same |
| `keyword` | `text` | yes | | |
| `time_window` | `text` | yes (Anytime) | | field `time` |
| `location_kind` | `text` | yes (everywhere) | | |
| `saved_location_id` | `uuid` -> `user_locations(id)` ON DELETE **SET NULL** | yes | | |
| `place_label` | `text` | yes | | |
| `latitude`, `longitude` | `double precision` | yes | | |
| `radius_meters` | `integer` | yes | | stored in metres |
| `notification_requested` | `boolean` | no | `false` | keeps its value while deleted, so an undo restores the bell |
| `deleted_at` | `timestamptz` | yes | | soft delete; hard delete 30 days later (Story 16.6) |
| `created_at`, `updated_at` | `timestamptz` | no | `now()` | the writer sets `updated_at` itself (no `$onUpdate` anywhere in this schema) |

Constraints (contracts 3.1, verbatim; tested on Postgres 16 by the architect, and the `CASE` matters because a CHECK that evaluates to NULL passes): `scout_filters_position_check`, `scout_filters_keyword_check`, `scout_filters_time_window_check`, `scout_filters_radius_check`, `scout_filters_place_check`, `scout_filters_location_check`, `scout_filters_not_empty_check`. Indexes: `idx_scout_filters_active ON (user_id, position) WHERE deleted_at IS NULL` and `idx_scout_filters_deleted ON (deleted_at) WHERE deleted_at IS NOT NULL` (the daily sweep's lookup). Copy the SQL from the contracts file rather than from this story, so a later correction in the contracts is not missed; if a check misbehaves on Postgres 16, stop and change the contracts first.

`feature_interests` (Drizzle `featureInterests`): `user_id uuid` -> `users(id)` ON DELETE CASCADE, `feature_id text` with `feature_interests_feature_id_check CHECK (char_length("feature_id") BETWEEN 1 AND 64)`, `created_at timestamptz DEFAULT now()`; primary key `(user_id, feature_id)` (Drizzle `primaryKey({ columns: [...] })`, as other composite keys in `schema.ts`). Hard delete, no `updated_at`, no `deleted_at`.

Design points the dev must keep (all already decided):

- **Closed lists are `text` plus CHECK, never a Postgres enum** (conventions, row "Closed lists in the database"); the const arrays live in `packages/shared-types`.
- **A `CURRENT_POSITION` filter stores a kind and a radius and nothing else** (CHECK enforces no id, label or coordinates). That is how the owner's rule "only a place picked by hand is stored, never the current position" is kept in the data: the device position is read in memory at list time and never reaches this table. Do not add a column for it.
- **No `account` column.** An account is not part of a Scout filter (owner, 2026-12-25).
- **No unique constraint on `(user_id, position)`.** The contracts do not specify one; `position` is assigned under `lockUserRow` by Story 16.6. Do not add one here: a later story's restore path relies on a deleted row keeping its place.
- **`updated_at` has no trigger and no `$onUpdate`** in this schema; the writer sets it (contracts 3.1).

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-16-readiness.md` exists and is `swept: true` (2026-12-25), so Gate 1 and Gate 3 were not re-run for this story. This story **is** that report's finding **G3-1** (three tables and their types are used by up to nine stories: "Story 16.1 first; contracts 3 and 4"). It lists no new prerequisite story: "No gap without an owning story".
- **Gate 2 (UI complexity and reusability):** not applicable. The story has no UI, component, hook, locale key or analytics event; no subagent call was made (same treatment as Story 15.2).
- **Lightweight guard (anything outside the sweep?):** the story adds no external service, queue, Lambda, schedule, library, infrastructure or environment variable. The two tables and the two shared-type files are exactly what the sweep covered. The third Epic 16 table (`event_catalogue_changes`, migration B) is deliberately **not** here: it touches the hot write path and must be revertible alone (G3-1). **No gap found; no prerequisite story, no `sprint-status.yaml` entry and no `epics.md` section added.**
- **Infrastructure shard check** (`docs/infrastructure/index.md`, `3-database.md`): only the database shard changes. No SQS queue, Lambda, EventBridge or API Gateway change, so the three-queue and AI Gateway rule is not touched. `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` need no change (no service, queue, Lambda, scraper, database, hosting provider or major library is added; contracts 11, last paragraph).
- **Cloud or external service setup:** none, so `SETUP_WALKTHROUGH.md` is not touched.
- **Epic 15 overlap (contracts 12.1):** the table lists "migrations: none planned" for Epic 15, and Story 15.2's migration (0114) is already on `master`. If another migration lands before this one is merged, delete the unmerged migration file and snapshot, merge `origin/master` and generate again (contracts 3, "Procedure").

### Data Type Compatibility & Migration Requirements

- **Compatibility finding: no mismatch to repair.** Nothing here crosses the API (no GraphQL type), so there is no schema-to-GraphQL contract to align yet; the fields come with Stories 16.5 and 16.6. The alignment that matters later is fixed now:

| Thing | Database | TypeScript (`shared-types`) | GraphQL (later) |
|---|---|---|---|
| time window | `text` + CHECK `TODAY`, `NEXT_7_DAYS`, `THIS_WEEKEND`, `THIS_MONTH` | `ScoutTimeWindow` (`SCOUT_TIME_WINDOWS`) | enum `ScoutTimeWindow`, same strings |
| location kind | `text` + CHECK `CURRENT_POSITION`, `SAVED_LOCATION`, `PICKED_PLACE` | `ScoutLocationKind` (`SCOUT_LOCATION_KINDS`) | enum `ScoutLocationKind` |
| not filled | `'{}'` for `types`, `categories`; `NULL` for the rest | `[]` and `null`, never `undefined`, `''` or an "ANY" value | `[T!]!` and nullable |
| coordinates | `latitude`, `longitude` `double precision` | `Coordinates { latitude, longitude }` | `Coordinates { lat, lng }` (mapped in one file per side, Stories 16.6 and 16.8) |
| distance | `radius_meters` `integer` (1,000 to 50,000) | `radiusMeters: number` | `radiusMeters: Int!` |
| instant | `timestamptz` | ISO 8601 UTC string | `String!` |
| feature id | `text` length 1 to 64 | `ComingSoonFeatureId` (code list) | `String!`, checked by the resolver with `isComingSoonFeatureId` |

- **Impacted fields/contracts:** the two Drizzle table objects exported from `@festgrid/database`; the two new files of `@festgrid/shared-types`; `$type<...>()` on `time_window` and `location_kind`.
- **Required DB migration changes:** one migration (A): `CREATE TABLE` x2, FKs (`users` cascade; `user_locations` set null), CHECKs, two partial indexes, RLS. Generated by drizzle-kit, then hand-edited as in `0114`. **No data backfill:** both tables are new and empty. Nothing is seeded.
- **Required TypeScript type changes:** `scout.ts`, `coming-soon.ts`, their `index.ts` export, and the two table exports. `ScoutFilter` in shared-types is PRD 4.25 without `userId` and `deletedAt`; the database row type (`typeof scoutFilters.$inferSelect`) is not the API type and is mapped in one place by Story 16.6.
- **Backward compatibility and rollout:** purely additive. A merge to `master` runs the migration on production through the deploy job (`ci.yml`); old Lambda code ignores the new tables. Nothing reads them until Stories 16.5 and 16.6 deploy. The web and the API are not affected, so the "two pull requests, API first" rule does not apply to this story (one pull request).
- **Verification checks:** Task 5 and 6 tests read `information_schema`, `pg_constraint` and `pg_indexes` on the real test database; the `ON DELETE SET NULL` behaviour is proven against a real `user_locations` row; the closed lists are compared with the CHECKs in the migration text and in the live constraint definition.

### State management and async loaders

None. No web code: no Server State (React Query), URL State (nuqs) or Client Global State (zustand) is added, and no loader (Blocking or Non-Blocking) applies. No analytics event (AD-5) and no `next-intl` key (AD-6) is added: the event names (`coming_soon_opened`, `coming_soon_subscribed`, `coming_soon_unsubscribed`) and locale namespaces belong to Stories 16.5 and later (contracts 9 and 10). The only analytics-related thing here is the constant `COMING_SOON_INTEREST_SCORES` (data, not an event).

### Package boundaries

- **Reusable function or mechanism:** `isComingSoonFeatureId` is pure and dependency-free, and it is used by the backend resolver (16.5) and possibly the web: it lives in `packages/shared-types` (contracts 4.2), the package both sides already import, not in `packages/domain` (nothing here needs Node-only or DB code, and 16.4 owns `packages/domain/src/scout`). No React in it. No new `packages/domain` file, so no 100% domain-coverage item applies; the function is tested from the database package's test (Task 5), because `shared-types` has no test runner of its own and this story does not add one.
- **No DB/ORM code in `packages/domain`;** `packages/database` holds the tables; zod, ajv, Firebase, react-query, nuqs, zustand, Playwright are not touched. No `packages/ui` component is created.
- `packages/shared-types` is raw TypeScript consumed by Next webpack: extensionless relative imports (a `.js` suffix breaks `next build`; ratchet Check E) and `pnpm --filter web build` verifies it.
- **Schema changes ship as Drizzle-kit generated SQL migration files checked into the repository** (spine AD-3); the hand edits are on top of the generated file, never instead of it.

### Previous story intelligence

- **Story 15.2 (done) is the closest precedent** and is the template for this story's structure and tests: `packages/database/discovery-tables.schema.test.ts` (rolled-back transactions, `rejected(...)` helper using a nested transaction and the constraint name, `information_schema` reads, closed-list comparison with the CHECK text and the live `pg_get_constraintdef`), migration `0114` (header comment, CHECKs, partial unique index, RLS, no policy), `3-database.md` (RLS list line and a section), `DISCOVERY_BUCKET_BUILT_BY` in `shared-types/src/discovery.ts`.
- Lessons carried over from 15.2: use `inRolledBackTransaction` for every writing case (row-count ratchet); seed `users` rows with `insert into users (id, email)` and a unique email per run; assert constraint failures by constraint name; the migration's `when` is generated, never hand-set; a unique constraint alone does not stop two NULL rows (not relevant here, there is no nullable unique column).
- Story 11.33 (migration 0112) is the precedent for a closed list as `text` + CHECK with a list constant in `shared-types` (`DATE_PRECISIONS`).
- Story 16.2 (same slice, next story) shares no file with this one (contracts 11): it edits `event-list-conditions.ts`, `selectDisplaySchedule.ts`, `select-card-display-schedule.ts` and `EventListView.tsx`.

### Git intelligence

Latest commits on this branch: `2669bed1` (Epic 16 slices and the C19 decisions), `4736fcbc` (merge of PR 472), `78b6de36` (accept the contract defaults, store only hand-picked places), `521aecea` (Epic 16 readiness, shared data contracts and stories). `origin/master` is at `a32c2b5d` (status pull request of Story 15.11). The schema's last change was Story 15.2 (`71b48dbd`, migration 0114). Merge `origin/master` before generating the migration.

### Latest technical information

No new library or version. Drizzle ORM `^0.30.10` and `drizzle-kit ^0.21.2` are the repository's pins; drizzle-kit 0.21 does not emit CHECK constraints, `WHERE` on an index, triggers or row level security (AD-8 rule 3, 0060, 0106, 0112, 0114), which is why the migration is hand-edited. The contract SQL was run on a scratch Postgres 16 by the architect (2026-12-25); this story re-proves it in its own test. `num_nonnulls` is built in since Postgres 9.6 and runs on Supabase's Postgres and on plain Postgres 16. Postgres re-evaluates a table's CHECKs when `ON DELETE SET NULL` rewrites a row: a `SAVED_LOCATION` filter stays valid with a null id (the CHECK lets `saved_location_id` be null for that kind), which the test proves.

### Project Structure Notes

- New: `packages/shared-types/src/scout.ts`, `packages/shared-types/src/coming-soon.ts`, `packages/database/scout-tables.schema.test.ts`, `packages/database/migrations/0115_*.sql` and `meta/0115_snapshot.json`.
- Updated: `packages/database/schema.ts`, `packages/database/migrations/meta/_journal.json`, `packages/shared-types/src/index.ts`, `apps/backend/src/db/row-level-security.test.ts`, `docs/infrastructure/3-database.md`.
- Conflicts or variances: none found. The word is `Scout filter` / `ScoutFilter` / `scout_filters`; never "saved filter" (that is the AI filter, `ai_event_filters`) and never `EventFilter` (contracts 1).

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 16 (Scout)" and "Story 16.1"]
- [Source: `_bmad-output/planning-artifacts/scout-shared-contracts.md`, sections 1, 2, 3 (3.1, 3.2), 4 (4.1, 4.2), 11, 12, 13]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-73 rule 6, AD-74 rules 1 and 4, AD-8 ("Planned amendment (2026-12-25), Epic 16"), AD-3]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-16-readiness.md`, G3-1 and "Parallel work"]
- [Source: PRD `prd.md`, 3.23 (FR157 to FR166), 4.25, 4.26]
- [Source: `_bmad-output/project-rules/backend-database.md` (migrations, UUID ids), `security.md`, `testing.md` (row-count ratchet, rolled-back writes)]
- [Source: `docs/infrastructure/3-database.md`#Row Level Security and "Personalized Discovery tables (Story 15.2)"]
- [Source: `_bmad-output/implementation-artifacts/15-2-add-the-discovery-tables-settings-and-the-server-switch.md` (precedent)]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C19.md` (slice decisions, owner 2026-12-25)]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (migration journal rule, RLS on every table, database UUID ids, row-count ratchet)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-73 rule 6, AD-74, AD-8 (planned amendment), AD-3
- [x] `_bmad-output/planning-artifacts/scout-shared-contracts.md` sections 1, 2, 3, 4, 11, 12
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `3-database.md`

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `packages/shared-types/src/scout.ts` (new), `packages/shared-types/src/coming-soon.ts` (new), `packages/shared-types/src/index.ts` (two `export *` lines).
- `packages/database/schema.ts`: `scoutFilters`, `featureInterests`.
- `packages/database/migrations/0115_*.sql`, `migrations/meta/0115_snapshot.json`, `migrations/meta/_journal.json`: generated, then SQL hand-edited (CHECKs, partial indexes, RLS).
- `packages/database/scout-tables.schema.test.ts` (new).
- `apps/backend/src/db/row-level-security.test.ts`: seed rows and loops.
- `docs/infrastructure/3-database.md`: RLS list and a short section.
- Not touched: `apps/backend/src/schema/*.graphql`, `resolvers.ts`, `auth-surface.ratchet.test.ts`, anything in `apps/web`, `packages/ui`, `packages/domain`, seeds, `apps/infrastructure`, `ci.yml`, `SETUP_WALKTHROUGH.md`, the architecture diagram.

### Rule Mapping

- Contracts 3.1, 3.2, 4, 11 (shapes, owner of each file) -> Tasks 2 to 4; AC 1, 4.
- AD-73 rule 6 (columns not JSON, CHECKs, RLS no policy, soft delete, 30-day hard delete by the sweep) -> Task 3 and 4; the sweep itself is Story 16.6.
- AD-74 rule 4 (`feature_interests`: hard delete, RLS, no policy) -> AC 6.
- AD-8 (soft delete, partial index on `deleted_at IS NULL`, hand-edit the `WHERE`) -> Task 4.
- project-context "Migration journal `when` must be strictly increasing" -> generate, never hand-set; `migrations-journal-order.ratchet.test.ts`.
- Persistent rule "schema changes ship as Drizzle-kit generated SQL migration files" -> Task 4.
- `backend-database.md` "Unique Identifiers": `id` is database-generated (`gen_random_uuid()`), no application-made ids; "Drizzle ORM Types": `pg-core` types only; "Database Environments": the migration runs on local Postgres and Supabase alike (no Supabase-only object).
- `testing.md` row-count ratchet -> every writing test rolls back; no row is left. 100% domain coverage -> not applicable (nothing in `packages/domain`).
- Shared-types rule (extensionless imports, `pnpm --filter web build`) -> Task 2 and Verification Plan.
- AD-7 ("every root field authorizes up front") -> not applicable: no root field is added; `PUBLIC_ROOT_FIELDS` unchanged.

### Verification Plan

- Local: apply the migration to a fresh database and to one already at 0114; run `pnpm --filter @festgrid/database run migrate` again (no-op). `pnpm --filter @festgrid/database test`, `pnpm --filter backend test` (through the row-count ratchet script) or at least `npx tsx scripts/run-tests-with-row-count-ratchet.ts src/db/row-level-security.test.ts` from `apps/backend` with `GEOAPIFY_API_KEY=test-geoapify-key`, `tsc` and lint for `@festgrid/database` and `@festgrid/shared-types`, and `pnpm --filter web build` (shared-types changed).
- Schema test cases (real test database): columns and defaults of both tables; each CHECK rejects its bad value and accepts its limit (see Task 5); the three valid location shapes and the "everywhere" shape store; the empty filter is refused; saved-location row deleted -> filter kept with a null id; user deleted -> rows of both tables gone, another user's rows kept; the composite key; the two partial indexes' definitions contain their `WHERE`; the closed lists equal the CHECKs (migration text and `pg_get_constraintdef`); `isComingSoonFeatureId` cases; a Drizzle round trip of a filter with arrays and a null time.
- RLS: `authenticated` (as the owner) and `anon` see 0 rows in both tables, the owner connection sees the seeded row; every `public` table still has RLS enabled.
- `migrations-journal-order.ratchet.test.ts`, `delete-order.test.ts` and `seed.integration.test.ts` still pass.
- After the merge (owner step, not this story): the migration runs on production through the deploy job; confirm the two tables exist with RLS on. Nothing else is switched.

## Pre-Coding Approval Gate

State: **approved** (by delegate: decider, 2026-12-25; source `_bmad-output/planning-artifacts/scout-shared-contracts.md#3. Database`, recorded in the Story 16.1 section of `decisions/s-C19.md`, "Gate approval 2026-12-25"). Before that record the state was pending.

- [x] Scope confirmation: AC 1 to 7 as written; two tables, two shared-type files, tests and documentation only; no GraphQL, resolver, web, UI, seed, `packages/domain` or infrastructure change.
- [x] Architecture and boundary confirmation: columns, CHECKs and indexes exactly as contracts 3.1 and 3.2; closed lists are `text` + CHECK with the list in `shared-types`; RLS on, no policy; soft delete only on `scout_filters`; `CURRENT_POSITION` stores no coordinates; no account in a filter; migration B (the catalogue version) is Story 16.3's, not here.
- [x] Testing plan confirmation: the cases of the Verification Plan, with the row-count ratchet kept clean.
- [x] Choices that go beyond the epic's wording, each with its source:
  1. **The closed-list comparison covers the two lists that have a CHECK** (`SCOUT_TIME_WINDOWS`, `SCOUT_LOCATION_KINDS`); `COMING_SOON_FEATURES` has no CHECK by design (contracts 3.2: "the closed list of ids is code, so a new feature needs no migration"), so its test is that every id passes the length CHECK. The epic's "each closed list" is read this way.
  2. **`isComingSoonFeatureId` is tested from `packages/database`**, because `shared-types` has no test runner and adding one is outside this story. Source: precedent (`discovery-tables.schema.test.ts` imports `DISCOVERY_BUCKET_BUILT_BY` from `@festgrid/shared-types`).
  3. **No unique constraint on `(user_id, position)`**, none in the contracts; Story 16.6 sets `position` under the user lock.
  4. **The spine's PLANNED markers are not edited here**; they change with the stories that build the API and page.
- [x] Explicit approval state: **approved** by delegate: decider on 2026-12-25 (source above), before any code was written.
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep (`epic-16-readiness.md`, swept) found no prerequisite story for 16.1 (it is itself G3-1's answer); Gate 2 not applicable (no UI). Confirm only that no gap was found.

## Testing Requirements

- [x] Integration tests: `packages/database/scout-tables.schema.test.ts` (schema, constraints, cascade, set null, indexes, closed lists, round trip) and the `row-level-security.test.ts` additions. Unhappy paths: every rejected value listed in Task 5, the empty filter, the duplicate `(user_id, feature_id)`.
- [x] E2E tests: none; no user flow exists yet (the first is Story 16.10). State this in the Completion Notes. This follows `testing.md` ("E2E for critical user flows only").
- [x] No `packages/domain` unit-test item: nothing is added there. The shared-types function and constants are covered by the database test.
- [x] Row-count ratchet: tests that insert users or filters run in a rolled-back transaction; `pnpm --filter backend test` leaves no row.
- [x] Time in tests: no test depends on the real clock for an exact value (use fixed timestamps for `deleted_at`).

## Deliverables Checklist

- [x] Migration `0115_*` with snapshot and journal entry (strictly increasing `when`), applied twice locally
- [x] `scoutFilters` and `featureInterests` in `schema.ts`; `scout.ts` and `coming-soon.ts` in `packages/shared-types`
- [x] `scout-tables.schema.test.ts` and the `row-level-security.test.ts` additions, all green
- [x] `docs/infrastructure/3-database.md` updated
- [x] `tsc`, lint and `pnpm --filter web build` clean
- [x] Completion Notes record: the pre-coding choices as approved, the local migration run (fresh and from 0114), and that the architecture diagram needed no change

## Out of Scope

- Migration B (`event_catalogue_changes`, its function and triggers) and `catalogueVersion`: Story 16.3.
- `packages/domain/src/scout` (validation, cap, condition builder, list key): Story 16.4.
- `feature_interests` API, the coming-soon popup and the analytics events: Story 16.5. Scout filter API, cap (`MAX_SCOUT_FILTERS_FREE_USER`), `position` assignment, the daily hard-delete sweep and `ScoutFilterRow` mapping: Story 16.6. Place picker: 16.7. Editor: 16.8. List store: 16.9. Page: 16.10. Bell and `syncScoutNotificationInterest`: 16.11. Navigation: 16.12.
- Any GraphQL type, resolver, `PUBLIC_ROOT_FIELDS` entry, web document, locale key or privacy text.
- Editing the spine's PLANNED markers or `epics.md`.
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [x] AC satisfaction (AC 1 to 7)
- [x] Required tests passing (database package, `row-level-security.test.ts` through the backend row-count ratchet)
- [x] Lint and type checks passing for touched packages (`@festgrid/database`, `@festgrid/shared-types`, `backend`), and `pnpm --filter web build` passing
- [x] Accessibility: not applicable (no navbar, list, detail or control change)
- [x] The migration applied twice on a local database; the production check after the merge is the owner's step

## Completion Status

- [x] Implementation complete 2026-12-25; status `done` (owner, 2026-12-25). Two items stay with the owner or a later step: the production check after the merge (two tables exist, RLS on), and the `infrastructure` package tests, which cannot run in this sandbox (see Completion Notes).

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (`claude-sonnet-5-5`), `bmad-dev-story`, slice C19.

### Implementation Plan

Followed the story's task order. Shared types copied from contracts 4.1 and 4.2; `schema.ts` declares both tables after the discovery tables; the migration is the `drizzle-kit generate` output (journal entry and `when` generated, never hand-set) with the CHECKs, the two `WHERE` clauses and RLS hand-added in the style of 0114; the test follows `discovery-tables.schema.test.ts`.

- `.array().$type<EventType[]>()` is accepted by drizzle 0.30 (`tsc` clean), so `types` and `categories` are typed `EventType[]` and `EventCategory[]` in the table; Story 16.6's mapper does not need a cast.
- `isComingSoonFeatureId` looks the value up in a `Set` built from `COMING_SOON_FEATURES`, so an inherited key such as `toString` is false (a plain object-key lookup would say true).

### Debug Log References

- First run of the new test: three cases failed on `user_locations.name NOT NULL` (the seed helper omitted `name`, `radius`, `location_details`); fixed in the test helper.
- `pnpm build` of `@festgrid/database` (`tsc` over the test file too) failed once: `EventType` and `EventCategory` are TypeScript enums, so the Drizzle round trip uses `EventType.FESTIVAL` and not a string literal. Fixed.

### Completion Notes List

- **Pre-coding gate:** approved by delegate: decider on 2026-12-25 (source `scout-shared-contracts.md#3. Database`), as recorded in `decisions/s-C19.md`. The four "beyond the epic's wording" choices of the gate were applied as written: (1) the closed-list comparison covers `SCOUT_TIME_WINDOWS` and `SCOUT_LOCATION_KINDS` against the CHECKs, and every `COMING_SOON_FEATURES` id is shown to pass the length CHECK; (2) `isComingSoonFeatureId` is tested from `packages/database`; (3) no unique constraint on `(user_id, position)`; (4) the spine's PLANNED markers are not edited. Owner decisions kept in the data: only a place picked by hand is stored (`CURRENT_POSITION` stores a kind and a radius only, enforced by `scout_filters_location_check`), and no account column.
- **Implemented:** migration `0115_good_masked_marvel` (journal idx 115, `when` 1798183606319, generated), `scoutFilters` and `featureInterests` in `schema.ts`, `scout.ts` and `coming-soon.ts` exported from `index.ts`, `scout-tables.schema.test.ts` (18 cases), the two tables added to `row-level-security.test.ts` (one `SERVER_ONLY_TABLES` constant now feeds the three loops), `3-database.md` (RLS list and a "Scout tables (Story 16.1)" section).
- **Migration run locally:** applied on the local database that was at 0114 and re-run (no-op, "Migrations completed successfully" twice); applied on a freshly created scratch database and re-run (no-op), 8 CHECKs present (7 on `scout_filters`, 1 on `feature_interests`); the scratch database was dropped. No Supabase-only object is used (the test asserts no `auth.uid`, no `GRANT`, no `CREATE POLICY`).
- **Verification Plan commands run, with results:**
  - `run-check --kind lint` (all 8 workspace tasks): passed. `run-check --kind build` (8 tasks, includes `pnpm --filter web build` and `tsc` of `@festgrid/database` and `@festgrid/shared-types`): passed.
  - `pnpm --filter @festgrid/database test`: 8 files, 63 tests passed (includes `scout-tables.schema.test.ts` 18, `migrations-journal-order.ratchet.test.ts`, `delete-order.test.ts`, `seed.integration.test.ts`).
  - `npx tsx scripts/run-tests-with-row-count-ratchet.ts src/db/row-level-security.test.ts` from `apps/backend` with `GEOAPIFY_API_KEY=test-geoapify-key`: 8 of 8 passed, no row left.
  - `@festgrid/domain`, `@festgrid/graphql-select`, `@festgrid/visual-audit`, `@festgrid/analytics` tests: passed in the root `pnpm test`.
  - **Not green, not caused by this story:** (a) `pnpm test` fails in `apps/infrastructure` (37 CDK stack tests: "Failed to bundle asset", the sandbox proxy blocks `registry.npmjs.org/sharp`, "self-signed certificate in certificate chain"); this story changes nothing in `apps/infrastructure`. (b) The full `pnpm --filter backend test` run ended with 4,168 of 4,226 passing and 53 failing (re-run 2026-12-25 in the slice review patch round, same 53 failures in the same files), all in scraper batch targeting (`get-scrape-targets`, scrape backoff, scraper lambda daily-batch, provider health) and in user location / geolocation / account default location resolvers (`Invalid time value`, geocoder calls with no network). I ran `get-scrape-targets.test.ts` and `geolocation.test.ts` on a clean checkout of this branch (my changes stashed): the same 8 cases fail there, so these are pre-existing or sandbox failures. I did not run every one of the 53 on the baseline. The row-count ratchet reported no leftover rows from the new tables. The full `apps/web` test run was started and stopped before it finished (the web build, which compiles the changed shared-types package, passed); the change is purely additive there. The owner should expect to see these failures in the pipeline's own run if its environment has the same limits.
- **Follow-up round (2026-12-25), two review patches, both in `packages/database/scout-tables.schema.test.ts` only (no production code, AC, scope or architecture changed):**
  - ✅ Resolved review finding [Patch]: the live `scout_filters_location_check` words are now compared with `SCOUT_LOCATION_KINDS` as sorted lists (both directions), the same way as the time-window CHECK. The one-sided `toContain` loops for both lists were removed, as the two-sided comparison covers them.
  - ✅ Resolved review finding [Patch]: `migration` is `readFileSync` of `0115_good_masked_marvel.sql`; the `readdirSync` search is gone, and so are its import and the two now meaningless `expect(migration).toBeDefined()` lines (a missing file now throws at load).
  - Other instances of the same cause, searched in the whole story diff: the time-window `toContain` loop had the same one-sided shape (replaced as above); no other `.sql` search or one-sided closed-list comparison exists in the files this story touches (`row-level-security.test.ts`, `schema.ts`, `scout.ts`, `coming-soon.ts`). The `readdirSync` calls of `discovery-tables`, `registration-options` and `outbound-link-blocks` tests are other stories' files, outside the diff, and not touched.
  - Test that fails without the fix: none can be written without breaking the live database on purpose (a red run needs a CHECK word the code list lacks, or a second migration holding the CREATE TABLE text); the two assertions are a stricter form of the old ones and the case passes on the real 0115 database. Not independently proven red.
  - Run: `scout-tables.schema.test.ts` 18 of 18 passed; `@festgrid/database` tests (63), unfiltered lint (8 tasks) and unfiltered build (8 tasks) passed. The test change touches no shared code, so the full-repo test run was not repeated; the known sandbox failures of the first round are unchanged.
- **Extra follow-up round (2026-12-25, owner-approved `--extra-followup 16.1`), the 4 patches of review round 2** (no AC, scope or architecture changed):
  - ✅ Resolved [Patch]: the deferred soft-deleted-location finding named 16.3; it now names 16.4, 16.6 and 16.8 to 16.10, in `deferred-work.md` and in the story's `[Defer]` line. Same cause searched in the story, `schema.ts`, `scout.ts`, `coming-soon.ts`, `3-database.md` and the test: no other reader/writer is attributed to 16.3 (the remaining 16.3 mentions say it is migration B). The backlog row names no story.
  - ✅ Resolved [Patch]: the header comment in `schema.ts` now says only the CHECKs and row level security are not repeated; the two indexes are declared as approximations. Same cause: the line-1052 comment and the story's AC 1 / Task 3 wording were checked and are true as written; the `0114` comment at line 947 belongs to Story 15.2, outside this diff, untouched.
  - ✅ Resolved [Patch]: `longitude` alone is now refused for a null kind; the bundled test is two tests (`deleting a saved location keeps the filter...`, `deleting a user deletes the rows of both tables for that user only`), the second one's first count is 1 because it no longer shares the first test's row. Same cause (a one-column gap in the "refuses" lists): every other location column and the per-kind lists were already covered one by one.
  - ✅ Resolved [Patch]: File List now lists `backlog.yaml`, `deferred-work.md`, `decisions/s-C19.md` and the full `sprint-status.yaml` change; Dev Notes "Current code state" no longer says "last in the file". The merged `15-11` story file came from `master` and is not this story's.
  - Test that fails without the fix: the `longitude` assertion is the fix for the gap (it fails only if the live CHECK drops `longitude` from the NULL branch; mutating the live CHECK to prove it red was not done). The comment, wording and File List fixes are text; no test is possible.
- **E2E:** none, by design: no user flow exists yet (the first is Story 16.10; `testing.md`, "E2E for critical user flows only").
- **Architecture diagram and `high-level-overview.md`:** no change needed (no service, queue, Lambda, scraper, database, hosting provider or major library added).
- **Still to do after the merge (owner step):** the deploy job runs the migration on production; confirm both tables exist with RLS on.

- Legal docs: no change. `scout_filters` and `feature_interests` hold no data yet: nothing writes them until Stories 16.5 and 16.6, and those stories update the Terms and the Privacy Policy when data is first stored (`CLAUDE.md` section 8).

### File List

- `packages/shared-types/src/scout.ts` (new)
- `packages/shared-types/src/coming-soon.ts` (new)
- `packages/shared-types/src/index.ts` (modified)
- `packages/database/schema.ts` (modified)
- `packages/database/migrations/0115_good_masked_marvel.sql` (new)
- `packages/database/migrations/meta/0115_snapshot.json` (new)
- `packages/database/migrations/meta/_journal.json` (modified)
- `packages/database/scout-tables.schema.test.ts` (new)
- `apps/backend/src/db/row-level-security.test.ts` (modified)
- `docs/infrastructure/3-database.md` (modified)
- `_bmad-output/implementation-artifacts/16-1-fix-the-scout-data-structure-tables-and-shared-types.md` (modified)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (modified: the row of this story, `last_updated`, and the row of `15-11` that came from `master` through a merge)
- `_bmad-output/implementation-artifacts/backlog.yaml` (modified: row FIND-261225-q7v for the deferred soft-deleted saved location)
- `_bmad-output/implementation-artifacts/deferred-work.md` (modified: the deferred finding of review round 1, wording of round 2)
- `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C19.md` (modified: the owner's and decider's answers recorded by the pipeline)

## Change Log

- 2026-12-25: Story created (`bmad-create-story`, slice C19). Status `ready-for-dev`.
- 2026-12-25: Implemented (`bmad-dev-story`): migration 0115, `scoutFilters` and `featureInterests`, `scout.ts` and `coming-soon.ts`, the schema test, the row level security test additions and `3-database.md`. Merged `origin/master` first. Status `review`.
- 2026-12-25: Addressed code review findings - 2 items resolved (follow-up round, `bmad-dev-story`): `scout-tables.schema.test.ts` compares the live location CHECK with `SCOUT_LOCATION_KINDS` in both directions, and reads migration `0115_good_masked_marvel.sql` by name. Status `review`.
- 2026-12-25: Addressed code review findings - 4 items resolved (extra follow-up round, `bmad-dev-story`): deferred-finding wording, `schema.ts` header comment, `scout-tables.schema.test.ts` (longitude alone, split title), story text reconciled. Status `review`.

### Review Findings

Code review 2026-12-25 (`bmad-code-review`, commit `a4c39649`; Blind Hunter, Edge Case Hunter, Acceptance Auditor all returned). No decision-needed finding. The auditor found no deviation from AC 1 to 7 or from contracts 3.1, 3.2, 4.1, 4.2.

- [x] [Review][Patch] The live-database comparison of `SCOUT_LOCATION_KINDS` is one-sided: only `toContain` per code word, so a kind added to `scout_filters_location_check` and missing from the code list passes (AC 4 asks for both directions, as `SCOUT_TIME_WINDOWS` already has) [packages/database/scout-tables.schema.test.ts:327] — fixed in the follow-up round: both live CHECKs are compared word for word in both directions.
- [x] [Review][Patch] The test finds the migration by searching every `.sql` file for the CREATE TABLE text; a later migration that also contains it would make the text assertions read the wrong file. Read `0115_good_masked_marvel.sql` by name [packages/database/scout-tables.schema.test.ts:64] — fixed in the follow-up round: the file is read by name.
- [x] [Review][Defer] A soft delete of a saved location (`user_locations.deleted_at`) never fires `ON DELETE SET NULL`, so a `SAVED_LOCATION` filter keeps pointing at a hidden row; only the hard delete is tested. The readers and writers (Stories 16.4, 16.6 and 16.8 to 16.10; not 16.3, the catalogue version) must treat a soft-deleted `user_locations` row as gone. [packages/database/schema.ts] — deferred, belongs to the stories that read the filters

### Review Findings (round 2)

Code review round 2, 2026-12-25 (`bmad-code-review`, whole story diff `553c534..HEAD`, HEAD `a6a612a6`; Blind Hunter, Edge Case Hunter, Acceptance Auditor all returned). Rules read, this session: `project-context.md`, `backend-database.md`, `security.md`, `testing.md`; each of the three reviewers reported the same four files. Round 1's two patches are really fixed (checked in the code: `scout-tables.schema.test.ts` compares both live CHECKs word for word in both directions, and reads `0115_good_masked_marvel.sql` by name). No decision-needed finding; the auditor found no deviation from AC 1 to 7 or from contracts 3.1, 3.2, 4.1, 4.2, 11. Left as action items, following the round 1 answer of the decider (not the owner, who was not asked); this was the last automatic round.

- [x] [Review][Patch] The deferred finding about a soft-deleted saved location names the wrong stories: it says "16.3 onward" / "Story 16.3 and later", but 16.3 is the catalogue version (migration B) and never reads a filter's place; the readers and writers are 16.4 (condition builder), 16.6 (API) and 16.8 to 16.10 (editor, store, page). One wording problem, two places: `_bmad-output/implementation-artifacts/deferred-work.md:1491` and this story file, Review Findings (round 1), the `[Defer]` line. The backlog row FIND-261225-q7v names no story and needs no change. — fixed in the round 3 follow-up: both places now name 16.4, 16.6 and 16.8 to 16.10.
- [x] [Review][Patch] The header comment of the new tables in `packages/database/schema.ts:1023-1024` says the CHECKs, the two partial indexes and RLS are hand-written in 0115 "so they are not repeated here", but the schema does declare both indexes with `.where(...)` (lines 1058-1059, called "builder-level approximations"). Reword: only the CHECKs and RLS are not repeated. — fixed: the comment now says only the CHECKs and RLS are not repeated.
- [x] [Review][Patch] Test gaps and a garbled title in `packages/database/scout-tables.schema.test.ts`: (a) the "everywhere" (null kind) block refuses `radius_meters`, `place_label`, `latitude`, `saved_location_id` alone but not `longitude` alone, so dropping `"longitude"` from the NULL branch of `scout_filters_location_check` would pass (line 197-202); (b) the title at line 249 reads "deletes both tables rows only for that user" and bundles three behaviours: reword (and ideally split) it. — fixed: `longitude` alone is refused for a null kind; the title is split into two tests.
- [x] [Review][Patch] The story's own text is out of step with the diff: the File List omits `backlog.yaml`, `deferred-work.md` and `decisions/s-C19.md`, and describes the `sprint-status.yaml` change as "status row" only (the merged `15-11` row changed there too); Dev Notes "Current code state" says the four discovery tables are "last in the file" while `calendarAdditions` follows them (Task 3's "after the discovery tables" is still met). — fixed: File List, Dev Notes and Change Log reconciled.

Dismissed (11 findings), with the reason:

- Whitespace-only `keyword` or `place_label`, an array holding `''` or `NULL`, and the "empty filter" defeated by them (Blind 2, Edge 1, Edge 2): the CHECKs are the contract SQL verbatim (contracts 3.1) and contracts 4 puts trimming, `''` to null and array hygiene in `normalizeScoutFilterParts` (Story 16.4), run before any write; the arrays carry no CHECK by decision (GraphQL enums guard them).
- A `SAVED_LOCATION` filter pointing at another user's `user_locations` row (Edge 3): the contracts specify a plain FK; the writer (Story 16.6) resolves the id against the caller's own locations and answers `NOT_FOUND` otherwise (contracts 7). Not a table-level rule.
- A soft-deleted saved location keeps a live id (Edge 4): already deferred as FIND-261225-q7v (round 1).
- A `SAVED_LOCATION` filter with a null id stored without a delete (Edge 5): by design; the contracts allow a null id for that kind and the test pins it.
- No index led by `user_id` that covers all rows, none on `saved_location_id` (Blind 1): the two indexes are the contracts'; the tables are new and small, no AC asks for it. Revisit only if a measured cascade cost appears.
- `rejected()` matches by substring and can pass for the wrong constraint when two fail at once (Blind 3, Edge 8): each row in the file violates only its target constraint (checked by the reviewers); a latent trap, not a defect.
- The live-CHECK word regex sees only upper-case words (Edge 7); `pg_indexes` text is Postgres-version dependent (Blind 6); the migration-text index test repeats the live one (Blind 6): the lists are upper-case by contract and the repository runs Postgres 16; the duplicate is cheap.
- Snapshot has no `where` and no CHECKs, so drizzle-kit cannot flag drift (Edge 9, Blind 7): the known drizzle-kit 0.21 limit, the same as 0114; the live tests guard it.
- RLS test seeds user A only, and `SERVER_ONLY_TABLES` is a hard-coded list (Edge 10): same as the four discovery tables; the "RLS enabled on every table" case covers a new table.
- No unique `(user_id, position)` and a deleted row keeps its position (Edge 11): decided in the story (Dev Notes, "Design points"), owned by Story 16.6.

### Review Findings (round 3)

Code review round 3, 2026-12-25 (`bmad-code-review`, whole story diff `553c534..HEAD`, HEAD `f6c32854`; Blind Hunter, Edge Case Hunter, Acceptance Auditor all returned). Rules read, this session: `project-context.md`, `backend-database.md`, `security.md`, `testing.md`; each of the three reviewers reported the same four files. Round 2's four patches are really fixed (checked in the code and text: the deferred wording names 16.4, 16.6 and 16.8 to 16.10 in `deferred-work.md` and in the round 1 `[Defer]` line; the `schema.ts` header says only the CHECKs and RLS are not repeated; `longitude` alone is refused for a null kind and the delete test is split in two; File List and Dev Notes are reconciled). No decision-needed finding; the auditor found no deviation from AC 1 to 7 or from contracts 3.1, 3.2, 4.1, 4.2. This is the last review round; the item below is left as an action item (round 1 answer of the decider: "Leave as action items").

- [x] [Review][Patch] The recorded test counts are stale: the extra follow-up round split one test in two, so `packages/database/scout-tables.schema.test.ts` now has 18 `test(` blocks (checked, `grep -c "^test("` gives 18), but this story says 17 and 62 and gives no evidence that the 18-test file was run. One problem, three places in this file, Completion Notes: "`scout-tables.schema.test.ts` (17 cases)" (Implemented line), "62 tests passed (includes `scout-tables.schema.test.ts` 17, ...)" (Verification line) and "`scout-tables.schema.test.ts` 17 of 17 passed; `@festgrid/database` tests (62)" (Follow-up round, Run line). Re-run the file and the package, then correct the three numbers (the first-round lines may stay as history if the extra round's note gives the new counts). — fixed by the root: the file and the package were re-run on 2026-12-25 (18 of 18; 63 of 63) and the three numbers corrected.

Dismissed (10 findings), with the reason:

- Soft-deleted saved location keeps a live id, no test for it (Edge 1 and 5, Blind 5): already deferred as FIND-261225-q7v with the reader stories named (round 1 and 2).
- Whitespace-only keyword or feature id, NULL or empty array elements, "empty filter" defeated by them (Edge 2, Edge 4, Blind 7): CHECKs are the contract SQL verbatim; trimming and array hygiene belong to `normalizeScoutFilterParts` (Story 16.4); `feature_id` is a length check by design (contracts 3.2). Dismissed in round 2 for the same reason.
- No cap on array size, filter count or `(user_id, position)` uniqueness (Edge 3): the cap is Story 16.6's (`MAX_SCOUT_FILTERS_FREE_USER`) and the no-unique decision is in the story's Design points.
- No index on `saved_location_id` or a `user_id` index that includes deleted rows (Blind 1) and no per-feature index on `feature_interests` (Edge 4): the two indexes are the contracts'; the tables are new and small and user or location deletes are rare; revisit only if a measured cascade cost appears (round 2 dismissed the same point).
- Tautological constant comparisons and the substring `rejected()` helper (Blind 2, 3): cheap, each row violates only its target constraint, a latent trap and not a defect (round 2).
- `updated_at` has no `$onUpdate` (Blind 6): decided and documented (contracts 3.1).
- The `15-11` row moves to `in-progress` in this diff (Blind 4): it came from `master` through a merge (PR #473, slice C16), the owner accepted this hold (`--accept-held 15.11`, `decisions/s-C19.md`), and the File List says so.
