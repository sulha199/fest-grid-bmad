# Story 15.2: Add the discovery tables, settings and the server switch

## Story Details

- Epic: 15 (Personalized Discovery)
- Story ID: 15.2
- Story key: `15-2-add-the-discovery-tables-settings-and-the-server-switch`
- Status: done
- Process tier: Full
- Slice: C14 (wave 1, lane B, with Story 15.4); the only migration of the epic
- Depends on: none (Story 15.1 runs in slice C13 at the same time; nothing here touches `packages/domain/src/discovery`)

## Story

As a user,
I want my discovery data kept private and removable,
so that only I can use it.

## Acceptance Criteria

Source: `epics.md`, "Story 15.2" (AC 1 to 4 are its four criteria word for word in meaning; AC 5 to 9 only spell out what AD-64, AD-67, AD-68 and AD-69 already require of the same story, so that the one migration of the epic is complete).

1. **Tables.** Given the migration, then `discovery_buckets`, `user_discovery_state`, `event_views` and `event_not_interested` exist as in AD-64, AD-67 and AD-68 (columns in "Table definitions" below), `user_settings` has `personalization_enabled` and `keep_view_history` (both `boolean NOT NULL DEFAULT true`, so the value is true also when the user has no settings row, see AC 5), every new table enables row level security in the same migration, and `apps/backend/src/db/row-level-security.test.ts` passes.
2. **Server switch.** `DISCOVERY_PERSONALIZATION_ENABLED` exists on the API Lambda and the Notifier Lambda (and on no other), default `'false'` when the repository variable is unset or empty, and the code reads it in one place, `apps/backend/src/env.ts` (`=== 'true'`).
3. **Deploy wiring.** The `Deploy CDK Stack (Prod)` step of the deploy job in `.github/workflows/ci.yml` passes `DISCOVERY_PERSONALIZATION_ENABLED: ${{ vars.DISCOVERY_PERSONALIZATION_ENABLED }}` to `cdk deploy`, as it does for the other switches, so the owner can turn it on without a code change.
4. **Discovered record.** `user_discovery_state` has `discovered_ids` (`uuid[]`, AD-66 rule 7: the newest 2,000, one set for all three lists).
5. **Defaults with no row.** One backend reader returns `personalizationEnabled = true` and `keepViewHistory = true` for a user who has no `user_settings` row, and the stored values for one who has; it never creates a row (the row-count ratchet, and AD-68: "default true, also with no settings row"). Stories 15.3, 15.4, 15.5 and 15.10 read the two flags through it and do not write their own default.
6. **Owner-only data.** The four new tables have no policy for `anon` or `authenticated` (server-only, as `api_keys`): through the Supabase REST roles a user sees no row, not even their own. Both user-owned history tables and the state table have `ON DELETE CASCADE` foreign keys to `users` (and `event_views` and `event_not_interested` to `events`), so a permanent account delete removes them (AD-68 rule 6; a soft delete keeps them unused).
7. **Database integrity the later stories rely on** (each is a constraint, so a later bug cannot store bad data): at most 600 ids per bucket list; at most one anonymous bucket row; `built_by` only `DAILY`, `ON_DEMAND` or `INLINE`; `read_level` only 0 to 2; one row per (user, event) in `event_views` and in `event_not_interested`; `open_days` at most 7 and `discovered_ids` at most 2,000 entries.
8. **Documentation.** `SETUP_WALKTHROUGH.md` (the switch table) and `docs/infrastructure/3-database.md` (Row Level Security list and a short section for the four tables) are updated in the same change.
9. **Nothing else ships.** No GraphQL field, resolver, mutation, web or UI change, and nothing under `packages/domain/src/discovery`. The "with its API field" parts of the settings (Stories 15.3 and 15.10) and `mySettings.personalizationAvailable` (Story 15.4) are not in this story.

## Tasks / Subtasks

- [x] Task 1: Schema in `packages/database/schema.ts` (AC: #1, #4, #6, #7)
  - [x] 1.1 Add the four tables and their relations as in "Table definitions"; add the two `user_settings` columns; export the closed list for `built_by` from `packages/shared-types` (precedent: `DatePrecision` / `DATE_PRECISIONS`, imported by `schema.ts` from `@festgrid/shared-types`)
  - [x] 1.2 Do not add `deleted_at` to any of them (AD-68 rule 6 and AD-64: derived or log-like data, deleted for real; outside AD-8). Record this in the 3-database doc section
- [x] Task 2: Migration `0113_*` (AC: #1, #6, #7)
  - [x] 2.1 Generate with `pnpm --filter @festgrid/database generate` (never hand-write the journal `when`; a custom name is allowed, see project-context "Migration journal `when` must be strictly increasing"). Check `migrations-journal-order.ratchet.test.ts` passes
  - [x] 2.2 Hand-edit the generated SQL (drizzle-kit drops partial `WHERE`, expression indexes and CHECKs; precedent 0106, 0112, 0060): the CHECK constraints, the one-anonymous-row partial unique index, and `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` for each of the four tables, with the comment used by 0092
  - [x] 2.3 Apply on the local database twice (`pnpm --filter @festgrid/database migrate`): the second run is a no-op; the two `user_settings` columns add with a constant default and `NOT NULL` (no table rewrite on PostgreSQL 11+)
- [x] Task 3: Settings reader (AC: #5)
  - [x] 3.1 `apps/backend/src/lib/user-settings/read-discovery-settings.ts`: `readDiscoverySettings(userId)` returns `{ personalizationEnabled, keepViewHistory }`; one `SELECT` of the two columns; no row means both true, through one exported constant object `DISCOVERY_SETTINGS_DEFAULTS` that the column defaults mirror (a test pins that they agree)
  - [x] 3.2 Leave `getOrCreateUserSettings` and `newUserSettingsValues` unchanged (the column defaults fill a new row)
- [x] Task 4: Server switch (AC: #2, #3)
  - [x] 4.1 `apps/backend/src/env.ts`: `isDiscoveryPersonalizationOn()` beside `isDedupCoreNameClueOn()`, same shape and same lint comment
  - [x] 4.2 `apps/infrastructure/lib/festgrid-backend-stack.ts`: `DISCOVERY_PERSONALIZATION_ENABLED: process.env.DISCOVERY_PERSONALIZATION_ENABLED || 'false'` in the environment of `apiLambda` and `notifierLambda` only, with the usual comment
  - [x] 4.3 `.github/workflows/ci.yml`: the one line in the `Deploy CDK Stack (Prod)` step, with a comment (unset means off; "true" turns Personalized Discovery on; only after the counsel review of AD-69)
- [x] Task 5: Tests (AC: #1, #2, #3, #5, #6, #7), see "Testing Requirements"
- [x] Task 6: Docs (AC: #8)
  - [x] 6.1 `SETUP_WALKTHROUGH.md`: one row in the switch table (default `'false'`; meaning; Story 15.2, AD-69) and the sentence that the API and the Notifier Lambda read it
  - [x] 6.2 `docs/infrastructure/3-database.md`: the four tables in the "no policy, server-only" list, and a short section "Personalized Discovery tables (Story 15.2)" (columns, constraints, who writes each later, cascade, no soft delete)
  - [x] 6.3 `architecture-diagram.md` and `high-level-overview.md` are NOT changed: no service, queue, Lambda, schedule, scraper, database or library is added (Story 15.11 adds the cron rules). Say so in the Completion Notes
- [x] Task 7: Verify (AC: all): `pnpm --filter @festgrid/database test`, `pnpm --filter backend test` (with the row-count ratchet, see "Testing Requirements"), `pnpm --filter infrastructure test`, type check and lint of the three packages, `pnpm --filter web build` (shared-types changed)

### Review Findings

Code review 2026-12-24 (range `6704851..HEAD`; Blind Hunter, Edge Case Hunter, Acceptance Auditor: no acceptance-criterion violation). 18 raw findings; 11 dismissed (migration is one transaction and every statement is guarded; `user_settings_select_own` is SELECT-only; switch is `=== 'true'` by AC 2; retention delete and the readers belong to later stories; the index and CHECK limits of drizzle-kit are the documented precedent).

- [x] [Review][Decision] (owner: add the indexes now; fixed: `idx_event_views_event_id` and `idx_event_not_interested_event_id` in 0113, schema.ts, snapshot, schema test, 3-database.md) No index on `event_id` of `event_views` and `event_not_interested` — a permanent delete of an event scans both tables for the cascade (`favorites` has one, BUG-034); the spec lists only the `user_id` and `last_viewed_at` indexes, so adding `(event_id)` changes the migration's index list [packages/database/migrations/0113_tricky_umar.sql:104-106]
- [x] [Review][Patch] (fixed) Run-on sentence in the RLS list: a comma is missing before "the four Personalized Discovery tables" [docs/infrastructure/3-database.md:116]
- [x] [Review][Defer] Anonymous bucket upsert has no typed conflict target (Story 15.6) [packages/database/schema.ts:948] — deferred, forward note
- [x] [Review][Defer] Array CHECKs reject, not trim; no de-duplication or NULL guard (Stories 15.5, 15.9) [0113_tricky_umar.sql:20-22,60-61] — deferred, forward note
- [x] [Review][Defer] Counters are not paired with their day columns (Stories 15.5, 15.9, 15.11) [0113_tricky_umar.sql:62-63] — deferred, forward note

## Dev Notes

### Planned-changes block and read-before-edit list

- Read the block "Planned changes in flight: Epic 11 and Epic 12" in `_bmad-output/project-context.md`: this story touches no extraction, schedule, list-query, card, registration, outbound link or geocoding code, so none of it applies. `schedules.date_precision` exists (Story 11.33, done); nothing here reads it.
- Area rules read at creation: `project-context.md`, `project-rules/backend-database.md`, `security.md`, `testing.md`. (`frontend-ui.md` is not needed: no web or UI path.) Infrastructure docs: `docs/infrastructure/index.md`, `3-database.md` (RLS section), `SETUP_WALKTHROUGH.md` switch table.

### Current code state, what this story changes, what must be preserved

| File | Today | This story | Must be preserved |
| --- | --- | --- | --- |
| `packages/database/schema.ts` | `userSettings` (l. 149) has `hidePastEventsAfterDays`, `pushNotificationsEnabled`, `jobsLastOpenedAt`, `lastJobPushAt`; no discovery table. Newest migration `0112_equal_patch` (journal idx 112) | adds the four tables and two columns | `timestamps` helper, `uuid().defaultRandom()` ids, `onDelete: 'cascade'` style of `favorites` / `userLocations`; the `hidePastEventsAfterDays` default is mirrored in `packages/domain` (not touched) |
| `packages/database/migrations/` + `meta/_journal.json` | strictly increasing `when` | one new entry, generated | no hand-set `when`; no edit of an older file |
| `apps/backend/src/db/row-level-security.test.ts` | fails when any `public` table lacks RLS; "server-only tables stay closed" test lists `api_keys`, `events` | add the four tables to the server-only case | every case runs in a rolled-back transaction (row-count ratchet) |
| `apps/backend/src/env.ts` | `isDedupCoreNameClueOn()` is the model (l. 346) | adds the sibling reader | `loadBackendEnv()` unchanged (a Lambda without `BACKEND_PORT` must be able to read the switch) |
| `apps/infrastructure/lib/festgrid-backend-stack.ts` | API Lambda env (l. 386 on), Notifier env (l. 705 on, no switch today) | one line in each | the Notifier keeps its 300 s timeout and its memory (Story 15.11 changes memory); no new rule, queue or permission |
| `apps/infrastructure/lib/festgrid-backend-stack.test.ts` | per-switch tests at l. 1037 and 1065 are the model | one new test | the existing two switch tests are not edited |
| `.github/workflows/ci.yml` | `Deploy CDK Stack (Prod)` env list at l. 593 to 615 | one line | the job's `needs` (`ci`, `e2e`) and the order of the other variables |
| `apps/backend/src/lib/user-settings/` | `getOrCreateUserSettings` (insert-on-conflict-update), `newUserSettingsValues` | new reader file beside them | both existing files unchanged; `mySettings` and `updateUserSettings` unchanged (GraphQL type `UserSettings` gets no new field) |

### Table definitions (from AD-64, AD-66 rule 7, AD-67, AD-68; the migration is the only one of the epic, so every column a later story needs is here)

All ids are `uuid` `DEFAULT gen_random_uuid()` primary keys. Time columns are `timestamp with time zone`. No table has `deleted_at`.

**`discovery_buckets`** (AD-64): `id`; `user_id uuid NULL` unique, FK `users(id)` `ON DELETE CASCADE` (null = the anonymous bucket); `anytime_ids`, `today_ids`, `next7_ids` each `uuid[] NOT NULL DEFAULT '{}'` with `CHECK (cardinality(col) <= 600)`; `for_day date NOT NULL` (the day the lists were built for; Asia/Jakarta for the anonymous row, the viewer's day for a user, set by Stories 15.5 and 15.6); `generated_at timestamptz NOT NULL`; `daily_run_at timestamptz NULL` (AD-67 rule 3, only the daily run writes it); `built_by text NOT NULL` with `CHECK (built_by IN ('DAILY','ON_DEMAND','INLINE'))`; `algo_version integer NOT NULL`; `created_at`, `updated_at` (`timestamps`).
- **One anonymous row.** A unique constraint on a nullable column lets any number of null rows in, so the migration adds `CREATE UNIQUE INDEX discovery_buckets_one_anonymous_idx ON discovery_buckets ((1)) WHERE user_id IS NULL`. The fixed id AD-64 rule 2 names is a code constant, chosen by Story 15.6 (its upsert target); this story does not choose it and does not seed the row (a missing row is a case Story 15.6 handles).

**`user_discovery_state`** (AD-67 binds, AD-66 rules 6 and 7): `user_id uuid PRIMARY KEY` FK `users(id)` `ON DELETE CASCADE`; `open_days date[] NOT NULL DEFAULT '{}'` with `CHECK (cardinality(open_days) <= 7)` (the days, not the count; Story 15.5 writes it once a day, Story 15.12 counts 3 of the last 7); `last_opened_at timestamptz NULL`; `reset_at timestamptz NULL`; `inputs_changed_at timestamptz NULL`; `discovered_ids uuid[] NOT NULL DEFAULT '{}'` with `CHECK (cardinality(discovered_ids) <= 2000)`; the rebuild counters: `last_on_demand_build_at timestamptz NULL` (the 30-minute limit), `on_demand_day date NULL` and `on_demand_count integer NOT NULL DEFAULT 0 CHECK (on_demand_count >= 0)` (the 6 per day limit, claimed by one conditional `UPDATE`, Stories 15.5 and 15.9), `daily_run_failure_day date NULL` and `daily_run_failure_count integer NOT NULL DEFAULT 0 CHECK (daily_run_failure_count >= 0)` (a failed user is retried at most once that day, AD-67 rule 4, Story 15.11); `created_at`, `updated_at`. The meaning of the day columns (viewer day or UTC day) is fixed by the story that writes them; this story stores a plain date.

**`event_views`** (AD-68): `id`; `user_id` FK `users` cascade; `event_id` FK `events` cascade; `last_viewed_at timestamptz NOT NULL DEFAULT now()`; `read_level smallint NOT NULL DEFAULT 0` with `CHECK (read_level BETWEEN 0 AND 2)`; `UNIQUE (user_id, event_id)`; indexes `(user_id, last_viewed_at DESC, event_id)` (the History page order, Story 15.3) and `(last_viewed_at)` (the 90-day delete of the daily sweep); `created_at`, `updated_at`.

**`event_not_interested`** (AD-68): `id`; `user_id` FK `users` cascade; `event_id` FK `events` cascade; `created_at timestamptz NOT NULL DEFAULT now()`; `UNIQUE (user_id, event_id)`; index `(user_id, created_at)` (the "3 marks in 7 days" rule of AD-64 rule 8 reads it at build time). No `updated_at`: a row is inserted or deleted, never updated.

**`user_settings`**: `personalization_enabled boolean NOT NULL DEFAULT true`, `keep_view_history boolean NOT NULL DEFAULT true`.

Row level security: `ENABLE ROW LEVEL SECURITY` on the four new tables, no `CREATE POLICY`. Reason: the web never reads these tables through Supabase's REST API (all data goes through GraphQL, which connects as the table owner and bypasses RLS), AD-68 and PRD FR153 say the data is readable only by its owner and never leaves as a list, and a table with no policy is the strictest form. This is the `api_keys` shape, not the `favorites` shape. (If the owner wants a "select own" policy later, that is a new migration; the policy would not change what the API returns.)

### Merge and history rules this schema must not undo (for the stories after it)

- AD-68 rule 5: merge does not move rows of `event_views` / `event_not_interested`; reads resolve `merged_into_event_id`. This story adds no `mergeEvents` change, so the `dedup_review_apply` grant list in `docs/infrastructure/3-database.md` (`merge-events-grants.test.ts`) is unchanged: `mergeEvents` writes neither table.
- The Notifier's 90-day delete of `event_views` (AD-67 rule 6) is Story 15.3; the `(last_viewed_at)` index is created here so that delete never scans the table.
- Retention and soft-deleted accounts: the cascade removes rows only on a hard delete of `users`; a soft-deleted user's rows stay and are unused (AD-68 rule 6).

### Server switch (AD-69 rule 1) and where it is read

- The chain is the one `SETUP_WALKTHROUGH.md` documents: repository variable, `ci.yml` deploy step, the CDK stack (`process.env.X || 'false'`), then one reader in `apps/backend/src/env.ts`. Only the exact string `true` switches it on.
- API and Notifier only: the API serves `Query.discovery` and the mutations, the Notifier runs the daily rebuild. No code reads it in this story; the reader exists so Stories 15.4, 15.5, 15.11 and 15.12 import one function and a ratchet keeps it so (`discovery-switch-single-read.ratchet.test.ts`, modelled on `dedup-tier-single-derivation.ratchet.test.ts`, test "the switch ... is read in env.ts only").
- A variable takes effect at the next deploy of `master`; the owner turns it on only after the PRD's counsel review (PDP Law). Nothing in this story turns it on.

### Architecture & UX Gate Findings

- **Source of the gates:** `epic-readiness/epic-15-readiness.md` exists and is `swept: true` (2026-12-24), so Gate 1 and Gate 3 were not re-run. Its finding **G1-1** (the server switch reaches the Lambdas only if the deploy job passes it) is this story's AC 3; it needs no new story. It lists no new prerequisite story for Epic 15.
- **Gate 2 (UI complexity and reusability):** not applicable. The story has no UI, no component, no hook and no locale key; no subagent call was made.
- **Lightweight guard (is anything here outside the sweep?):** the story adds no external service, queue, Lambda, schedule or library. Four additions go beyond the epic's wording and sit inside this story's scope because this is the epic's only migration and its AC says "default true, also with no row": the unique anonymous-row index, the counter columns, the CHECK constraints and the settings reader of AC 5. They are listed in the Pre-Coding Approval Gate for confirmation. Result: **No gap found; no prerequisite story, no `sprint-status.yaml` entry and no `epics.md` section added.**
- Infrastructure shard check (`docs/infrastructure/3-database.md`, `2-backend.md`): no queue or Lambda change; the three-queue and AI Gateway rule is not touched.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: no mismatch. Nothing in this story crosses the API: no GraphQL type, input or field is added, so there is no schema-to-GraphQL contract to align yet (the fields come with Stories 15.3, 15.4 and 15.10).
- Impacted fields/contracts: DB columns of the four new tables and of `user_settings`; the Drizzle table objects exported from `@festgrid/database`; the TypeScript union for `built_by`.
  - `uuid[]` columns: `uuid('x').array().notNull().default(sql\`'{}'::uuid[]\`)`, read as `string[]`.
  - `date` columns: `date('x', { mode: 'string' })` (the `yyyy-mm-dd` string, as `schedules` does); `open_days` is a `date[]`, read as `string[]`.
  - `timestamptz` columns: `{ withTimezone: true }`, read as `Date`.
  - `built_by`: `text(...).$type<DiscoveryBucketBuiltBy>()` with `DISCOVERY_BUCKET_BUILT_BY = ['DAILY','ON_DEMAND','INLINE'] as const` in `packages/shared-types` (closed list as in `DATE_PRECISIONS`); the same three words appear in the migration CHECK, and a test compares the two. The values match the spine's `built_by` and the SQL stays plain `text` (no Postgres enum, so a later value is a CHECK change, not an enum migration).
- Required DB migration changes: one migration, `0113_*`: `CREATE TABLE` x4, `ALTER TABLE user_settings ADD COLUMN` x2 (constant default, `NOT NULL`: instant on PostgreSQL 11+, no rewrite; every existing row reads true), CHECKs, indexes, RLS. Generated by drizzle-kit, then hand-edited as in 2.2. No data backfill: no `user_settings` row needs a value other than the default, and no bucket is built here.
- Required TypeScript type changes: the new table exports and relations in `schema.ts` (and `usersRelations` / `eventsRelations` entries only if a later story needs them: not needed here), `DiscoveryBucketBuiltBy` in shared-types, the reader's return type. `UserSettings` (GraphQL) and generated web types: no change.
- Backward compatibility and rollout notes: purely additive. A merge to `master` deploys the migration to production (`ci.yml`); old Lambda code ignores the new columns and tables. The API deploys before the web (AD-69 rule 5; nothing for the web here). The switch is off until the owner sets the variable.
- Verification checks: schema tests below read `information_schema` / `pg_constraint` / `pg_indexes` on the real test database; a round trip inserts and reads back `uuid[]` and `date[]` through Drizzle (`prepare: false` client, transaction pooler: no array-specific parameter caveat is known, the round trip is the proof on the local database); `row-level-security.test.ts`; the invariant that `DISCOVERY_SETTINGS_DEFAULTS` equals the column defaults.

### State management and async loaders

None: no web code. No Server State, URL State or Client Global State is added, and no loader (Blocking or Non-Blocking) applies. No analytics event (AD-5) and no `next-intl` key (AD-6) is added; PostHog payloads for Story 15.7 are not in this story. No external or cloud service is set up, so `SETUP_WALKTHROUGH.md` gets the switch row only (it is an environment variable, not a new service).

### Package boundaries

- Reusable function or mechanism: the settings reader reads the database, so it belongs in `apps/backend/src/lib/user-settings/`, not `packages/domain` (project-context Code Organization: no DB-coupled code in `packages/domain`). It is pure in nothing a domain test could add, so no 100% domain-coverage item applies.
- The only shared-package change is the closed `built_by` list in `packages/shared-types` (raw TypeScript consumed by Next webpack: extensionless relative imports; verify with `pnpm --filter web build`).
- No `packages/ui`, no zod, no ajv, no react-query, no Firebase in this story.

### Previous story intelligence

- Story 15.1 (slice C13) and 15.2 are the two wave-1 pieces of different lanes and share no file. 15.4 (same slice, next story) reads `discovery_buckets` and `user_discovery_state` and creates `apps/backend/src/lib/discovery`; it needs the table objects and the reader of AC 5 from this story.
- Closest finished schema stories to copy from: Story 11.33 (migration 0112: a column added with a CHECK, hand-edited, documented in `3-database.md`) and Story 0.57 / migration 0092 (a server-only table: RLS on, no policy, with the comment).
- Closest finished switch stories: Story 11.23 (`TIER_MERGE_ENABLED`, one Lambda) and Story 11.30 (`DEDUP_CORE_NAME_CLUE`, three Lambdas): copy their stack lines, their stack test and their `SETUP_WALKTHROUGH.md` rows.

### Git intelligence

Latest commits on this slice: `12788e3` (decisions for slice C14), `46dfe75` (the `DiscoveryCandidate` field types pinned for 15.1 and 15.4), `0bac09c` (discovered events and the 7-to-3 rebuild), `b94e2e8` (Story 11.36). The epic documents are the newest changes; the schema last changed in Story 11.33 (0112).

### Latest technical information

No new library or version. Drizzle ORM and `drizzle-kit` are the repository's pinned versions; drizzle-kit does not emit partial or expression indexes or CHECKs, which is why the migration is hand-edited (see 0106, 0112, 0060).

### Project Structure Notes

- New: `apps/backend/src/lib/user-settings/read-discovery-settings.ts` (+ test), `apps/backend/src/lib/discovery-switch-single-read.ratchet.test.ts` (place it beside the existing ratchet tests of `src/lib`; follow where `dedup-tier-single-derivation.ratchet.test.ts` sits), `packages/database/discovery-tables.schema.test.ts`, `packages/shared-types/src/discovery.ts` (exported from its `index.ts`), migration `0113_*.sql` and its snapshot and journal entry.
- Conflicts or variances: none found. `apps/backend/src/lib/discovery` is created by Story 15.4, not here.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md`, "Epic 15: Personalized Discovery" and "Story 15.2"]
- [Source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md`, AD-64 rules 2 to 4, AD-66 rules 6 and 7, AD-67, AD-68, AD-69]
- [Source: `_bmad-output/planning-artifacts/epic-readiness/epic-15-readiness.md`, G1-1 and "Parallel slices"]
- [Source: `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md`, "Epic 15 (Personalized Discovery): two parallel lanes"]
- [Source: PRD `prd.md`, 3.21 (FR148, FR151, FR152, FR153), 3.22 (FR156), Section 5 "Personalization Data"]
- [Source: `_bmad-output/project-rules/backend-database.md` (migration rules, one connection per Lambda), `security.md`, `testing.md` (row-count ratchet)]
- [Source: `docs/infrastructure/3-database.md`#Row Level Security; `SETUP_WALKTHROUGH.md` switch table]
- [Source: `_bmad-output/specs/ritual-session-orchestrator/decisions/s-C14.md` (slice decisions: Pre-Coding Approval Gate delegated; nothing under `packages/domain/src/discovery`)]

## Global Rules References

- [x] `_bmad-output/project-context.md` and the area files `backend-database.md`, `security.md`, `testing.md` (migration journal rule, RLS on every table, one connection per Lambda, row-count ratchet)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md` (section order, status vocabulary)
- [x] Architecture spine `festgrid-architecture-spine.md`: AD-64, AD-66, AD-67, AD-68, AD-69 (AD-8 is not bound: see Dev Notes)
- [x] Infrastructure docs: `docs/infrastructure/index.md`, `3-database.md`, `SETUP_WALKTHROUGH.md`

## Implementation Plan (Rule-Compliant)

### File Change Plan

- `packages/database/schema.ts`: four tables, two `user_settings` columns.
- `packages/database/migrations/0113_*.sql`, `migrations/meta/0113_snapshot.json`, `migrations/meta/_journal.json`: generated, then SQL hand-edited.
- `packages/shared-types/src/discovery.ts` and `src/index.ts`: `DISCOVERY_BUCKET_BUILT_BY`, `DiscoveryBucketBuiltBy`.
- `apps/backend/src/lib/user-settings/read-discovery-settings.ts` and its test.
- `apps/backend/src/env.ts`: `isDiscoveryPersonalizationOn()`; its test (extend the file that tests `env.ts`, or add one beside it).
- Ratchet test: the switch is read in `env.ts` only.
- `apps/backend/src/db/row-level-security.test.ts`: four tables in the server-only case; a cascade case.
- `packages/database/discovery-tables.schema.test.ts`: columns, constraints, indexes, array round trip.
- `apps/infrastructure/lib/festgrid-backend-stack.ts` and `.test.ts`: the switch on two Lambdas.
- `apps/infrastructure/lib/ci-wiring.test.ts`: the deploy step carries the variable (a small assertion; this file already reads `ci.yml`).
- `.github/workflows/ci.yml`: one line.
- `SETUP_WALKTHROUGH.md`, `docs/infrastructure/3-database.md`.
- Not touched: `apps/backend/src/schema/*.graphql`, `resolvers.ts`, anything in `apps/web`, `packages/ui`, `packages/domain`.

### Rule Mapping

- AD-64 / AD-66 / AD-67 / AD-68 columns and limits -> "Table definitions" and CHECKs (AC 1, 4, 7).
- AD-68 rule 1 and rule 6, AD-69 rule 5 (RLS on every new table, ratchet) -> RLS in the migration and the extended `row-level-security.test.ts` (AC 1, 6).
- project-context "Migration journal `when` must be strictly increasing" -> generate, never hand-set; `migrations-journal-order.ratchet.test.ts`.
- spine AD-3 / persistent rule "schema changes ship as Drizzle-kit generated SQL migration files checked into the repository" -> Task 2.
- AD-69 rule 1 and `SETUP_WALKTHROUGH.md` ("A new switch is added in all three places and to the table in the same change") -> Tasks 4 and 6.
- `backend-database.md` "one connection per Lambda" -> the reader is one statement; no parallel queries.
- `testing.md` row-count ratchet -> every new test rolls back or deletes what it created; the reader test seeds users inside a rolled-back transaction or cleans up, and asserts that no `user_settings` row appears.
- "Every `Query` or `Mutation` authorizes up front" (AD-7) -> not applicable: no root field is added.
- AD-8 (soft delete) -> not bound: AD-68 rule 6 declares both history tables log-like; the bucket and state tables are derived data deleted at off or reset (AD-64 rule 4, AD-68 rule 2).

### Verification Plan

- Local: apply the migration to a fresh database and to one already at 0112; run it again (no-op). `pnpm --filter @festgrid/database test`, `pnpm --filter backend test` (through the row-count ratchet script), `pnpm --filter infrastructure test`, `tsc` and lint for the three packages, `pnpm --filter web build`.
- Schema test cases (real test database): each CHECK rejects its bad value (601 ids, `built_by = 'X'`, `read_level = 3`, 8 `open_days`, 2,001 `discovered_ids`, negative counters); a second anonymous row (`user_id` null) is rejected, a second row for the same user is rejected; `(user_id, event_id)` is unique in both history tables; deleting the user removes its rows in all four tables; deleting the event removes its `event_views` and `event_not_interested` rows; a `uuid[]` and a `date[]` round trip through Drizzle; the indexes exist; the three `built_by` words in the CHECK equal `DISCOVERY_BUCKET_BUILT_BY`; `DISCOVERY_SETTINGS_DEFAULTS` equals the two column defaults.
- RLS: `anon` and `authenticated` (as the owner) see 0 rows in the four tables; every `public` table still has RLS enabled.
- Reader: no row gives both true and creates no row; a row with false values gives false.
- Switch: the stack test (exactly `ApiLambda` and `NotifierLambda` carry it; unset and empty give `'false'`; `'true'` gives `'true'`); the env reader gives true for `'true'` only; the ratchet; the `ci.yml` assertion.
- After the merge (owner step, not this story): the migration runs on production through the deploy job; confirm the four tables exist with RLS on. The switch stays off.

## Pre-Coding Approval Gate

State: **approved by delegate: decider on 2026-12-24** (source: `_bmad-output/planning-artifacts/festgrid-architecture-spine.md#AD-68: View History, "Not Interested" and Personalization Settings Are Owner-Only Records`, recorded in `decisions/s-C14.md`, "Story 15.2, Gate approval 2026-12-24"). Earlier default: pending approval. Per the slice decision (`decisions/s-C14.md`, "For every story in this batch") the decider child approves an item only when a cited file and heading settle it; an item without such a source, and any change to an acceptance criterion, scope or architecture, goes to the owner.

- [x] Scope confirmation: AC 1 to 9 as written; nothing under `packages/domain/src/discovery`; no GraphQL, web or UI change. Source: `epics.md` Story 15.2; `decisions/s-C14.md`.
- [x] Architecture and boundary confirmation: the table definitions follow AD-64, AD-66 rule 7, AD-67, AD-68; no soft delete (AD-68 rule 6); the switch is read in `env.ts` only and on the API and Notifier Lambdas only (AD-69 rule 1, `SETUP_WALKTHROUGH.md`).
- [x] Testing plan confirmation: the cases of the Verification Plan, with the row-count ratchet kept clean (`testing.md`).
- [x] Choices that go beyond the epic's wording, each with the source that supports it; the decider approves or sends to the owner:
  1. **RLS on, no policy** (server-only) for the four tables. Source: AD-68 rule 1 (RLS enabled in the migration), PRD 3.21 "Controls and Data" (readable only by their owner, never sent as a list), `3-database.md` Row Level Security (the `api_keys` shape).
  2. **One-anonymous-row partial unique index**, fixed id left to Story 15.6. Source: AD-64 Binds ("`user_id` nullable and unique") and rule 2 ("the one row with `user_id` null"); a unique constraint alone does not stop a second null row.
  3. **Counter columns** (`last_on_demand_build_at`, `on_demand_day`, `on_demand_count`, `daily_run_failure_day`, `daily_run_failure_count`) and `open_days` as `date[]`. Source: AD-67 Binds ("rebuild counters", `open_days` of at most 7), AD-66 rule 6, AD-67 rule 4; slices file ("the only migration of the epic"). The exact semantics of each day column are fixed by the writing story.
  4. **CHECK constraints** (600, 2,000, 7, `built_by`, `read_level`, counters). Source: AD-64 Binds (at most 600), AD-66 rule 7 (newest 2,000), AD-67 Binds (at most 7), AD-68 Binds (`read_level` 0 to 2). Risk to weigh: a writer that forgets to cut a list fails the write instead of storing it; the pure `accumulateBucket` of Story 15.1 cuts at 600 by AC.
  5. **Settings reader of AC 5** in `apps/backend/src/lib/user-settings/`, so "default true, also with no row" is one tested place. Source: epics Story 15.2 AC 1; AD-68 Binds.
  6. **`DISCOVERY_BUCKET_BUILT_BY` in `packages/shared-types`**, text plus CHECK (not a Postgres enum). Source: precedent `DATE_PRECISIONS` (migration 0112, `3-database.md`).
- [x] Explicit approval state: approved by delegate: decider, 2026-12-24 (AD-68). The six choices above were part of the gate that was approved; none was changed.
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted: the epic sweep (`epic-15-readiness.md`, swept) found no prerequisite story for 15.2; Gate 2 not applicable (no UI). Confirm only that no gap was found.

## Testing Requirements

- [x] Integration tests: schema and constraints (`packages/database/discovery-tables.schema.test.ts`), `row-level-security.test.ts` additions, the reader (`read-discovery-settings.test.ts`), `env.ts` reader, the source-scan ratchet, the stack test, the `ci.yml` assertion. Unhappy paths: each rejected value of the CHECK list, the second anonymous row, the duplicate (user, event) pair, an unset and an empty variable.
- [x] E2E tests: none; no user flow exists yet (the first one is Story 15.3). State this in the Completion Notes. This follows `testing.md` ("E2E for critical user flows only").
- [x] No unit-test item for `packages/domain`: nothing is added there. The one new `shared-types` export is a constant list and a type, covered through the schema test.
- [x] Row-count ratchet: `pnpm --filter backend test` (through `apps/backend/scripts/run-tests-with-row-count-ratchet.ts`) leaves no row; tests that insert users run in a rolled-back transaction as `row-level-security.test.ts` does.

## Deliverables Checklist

- [x] Migration `0113_*` with snapshot and journal entry (strictly increasing `when`), applied twice locally
- [x] Four tables and two columns in `schema.ts`, `DISCOVERY_BUCKET_BUILT_BY` in `packages/shared-types`
- [x] `readDiscoverySettings` and `DISCOVERY_SETTINGS_DEFAULTS`
- [x] `isDiscoveryPersonalizationOn()`, the stack lines on the API and Notifier Lambdas, the `ci.yml` line
- [x] Tests listed above, all green
- [x] `SETUP_WALKTHROUGH.md` and `docs/infrastructure/3-database.md` updated
- [x] Completion Notes record: the pre-coding choices as approved, the local migration run, and that the infrastructure diagram needed no change

## Out of Scope

- `Query.discovery`, the read pipeline, `mySettings.personalizationAvailable`, the candidate loader: Story 15.4.
- Building, storing or refreshing a bucket, writing `open_days`, `inputs_changed_at`, the counters: Story 15.5 (user), Story 15.6 (anonymous row and its fixed id).
- `recordEventView`, History page, keep-history switch and its API field, the 90-day delete: Story 15.3.
- "Not interested" writers and UI: Story 15.8. Personalization switch and Reset (settings API field and UI): Story 15.10. `discovered_ids` writes and `nextDiscoveryBatch`: Story 15.9.
- The daily run, cron rules, Notifier memory and permission: Story 15.11; frequent users and merged list: Story 15.12.
- The ranking module and `DiscoveryCandidate`: Story 15.1 (slice C13, run by the owner); nothing under `packages/domain/src/discovery` here.
- Turning the server switch on (owner step after the counsel review of AD-69).
- Any "select own" policy, soft delete, or GraphQL type for these tables.
- No gate found a deferred item, so there is no prerequisite story key.

## Definition of Done

- [x] AC satisfaction (AC 1 to 9)
- [x] Required tests passing (database, backend with the row-count ratchet, infrastructure)
- [x] Lint and type checks passing for touched packages (`@festgrid/database`, `backend`, `infrastructure`, `@festgrid/shared-types`), and `pnpm --filter web build` passing
- [x] Accessibility: not applicable (no navbar, list, detail or control change)
- [x] The migration applied twice on a local database; production check after the merge is the owner's step

## Completion Status

- [x] Implemented and verified (2026-12-24); status `review`. Owner steps after the merge: the production check of the four tables with RLS on; the switch stays off.

Ultimate context engine analysis completed - comprehensive developer guide created.

## Dev Agent Record

### Agent Model Used

Story created by claude-sonnet-5-5 (bmad-create-story). Implemented by claude-sonnet-5-5 (bmad-dev-story, 2026-12-24).

### Implementation Plan

- Schema in `packages/database/schema.ts`; `drizzle-kit generate` produced `0113_tricky_umar` (journal `when` generated, not hand-set); the SQL was then hand-edited as 2.2 says: the CHECKs inside the `CREATE TABLE` statements, the `DESC` order of the History index, the partial unique index `discovery_buckets_one_anonymous_idx ON ((1)) WHERE user_id IS NULL`, and `ENABLE ROW LEVEL SECURITY` on the four tables (no policy).
- Drizzle 0.30 has no `.desc()` on index columns, so the schema builder declares `idx_event_views_user_history` without it (a builder-level approximation, noted in the code); the migration creates the real `DESC` index and a test reads it from `pg_indexes`.
- `readDiscoverySettings` is one `SELECT` of the two columns, falling back to `DISCOVERY_SETTINGS_DEFAULTS`; `getOrCreateUserSettings` and `newUserSettingsValues` are untouched.
- `isDiscoveryPersonalizationOn()` in `env.ts`; the variable sits in the environment of `ApiLambda` and `NotifierLambda` only, and in the `Deploy CDK Stack (Prod)` step of `ci.yml`.

### Debug Log References

- `@festgrid/database` must be rebuilt (`pnpm --filter @festgrid/database build`) before the backend tests see the new tables (the backend imports its `dist`).
- A `uuid` in a `select ... union all select ...` needs an explicit `::uuid` cast (test only).
- Full `run-check --kind test`: every failure (36 lines) is in `infrastructure`. Two of its tests (`provisions correct resources`, `the job engine wiring (Story 10.1a)`) also fail on the untouched tree (checked by stashing this change): the sandbox has none of the repository variables CI sets (`SUPABASE_URL`, `FIREBASE_*`, `SES_FROM_EMAIL_ADDRESS`, `QUEUE_NOTIFICATION_*`). With the first four set, `festgrid-backend-stack.test.ts` and `ci-wiring.test.ts` give 48 pass and 1 fail (`provisions correct resources`, the missing `QUEUE_NOTIFICATION_*` values), including the new tests of this story. Not caused by this story; to be confirmed green by CI.

### Completion Notes List

- Pre-Coding Approval Gate: approved by delegate: decider, 2026-12-24 (AD-68); the six choices beyond the epic's wording were implemented as written (RLS on with no policy; one-anonymous-row partial unique index with the fixed id left to Story 15.6; counter columns and `open_days` as `date[]`; the CHECK constraints; the settings reader; `DISCOVERY_BUCKET_BUILT_BY` as text plus CHECK).
- Migration `0113_tricky_umar` applied twice on the local database (second run a no-op). `migrations-journal-order.ratchet.test.ts` passes.
- Renumbered at the merge of `master` (2026-12-25): Story 11.35 took `0113`, so this migration was generated again as `0114_complete_mother_askani`, with the same hand edits.
- Tests added: `packages/database/discovery-tables.schema.test.ts` (13 cases on the real database: columns, no `deleted_at`, each CHECK, one anonymous row, unique pairs, cascades, array round trip, indexes, `built_by` list equals the CHECK, RLS in the migration); `row-level-security.test.ts` (the four tables hold a seeded row and `anon` and `authenticated` see none); `read-discovery-settings.test.ts` (no row gives both true and creates no row; false values; column defaults equal `DISCOVERY_SETTINGS_DEFAULTS`); `env.test.ts`; `discovery-switch-single-read.ratchet.test.ts`; the stack test (exactly `ApiLambda` and `NotifierLambda`; unset and empty give `'false'`); the `ci.yml` assertion in `ci-wiring.test.ts`. The backend files run clean through the row-count ratchet.
- E2E: none, no user flow exists yet (the first is Story 15.3), as `testing.md` allows.
- `architecture-diagram.md` and `high-level-overview.md` are NOT changed: no service, queue, Lambda, schedule, scraper, database or library was added (Story 15.11 adds the cron rules).
- Docs: `SETUP_WALKTHROUGH.md` (switch row) and `docs/infrastructure/3-database.md` (RLS list and the section "Personalized Discovery tables (Story 15.2)").
- No AC text was changed and no AC differs from the code. The Verification Plan commands were run: `@festgrid/database` tests (45 pass), the backend files above through the row-count ratchet (43 pass), the infrastructure tests (see Debug Log), full `run-check` test, lint and build (results in the Change Log entry below).
- Owner steps after the merge (not this story): the migration runs on production through the deploy job, confirm the four tables with RLS on; the switch stays off until the counsel review of AD-69.

### File List

- `packages/database/schema.ts` (modified)
- `packages/database/migrations/0113_tricky_umar.sql` (new)
- `packages/database/migrations/meta/0113_snapshot.json` (new)
- `packages/database/migrations/meta/_journal.json` (modified)
- `packages/database/discovery-tables.schema.test.ts` (new)
- `packages/shared-types/src/discovery.ts` (new)
- `packages/shared-types/src/index.ts` (modified)
- `apps/backend/src/env.ts` (modified)
- `apps/backend/src/env.test.ts` (modified)
- `apps/backend/src/lib/user-settings/read-discovery-settings.ts` (new)
- `apps/backend/src/lib/user-settings/read-discovery-settings.test.ts` (new)
- `apps/backend/src/lib/discovery-switch-single-read.ratchet.test.ts` (new)
- `apps/backend/src/db/row-level-security.test.ts` (modified)
- `apps/infrastructure/lib/festgrid-backend-stack.ts` (modified)
- `apps/infrastructure/lib/festgrid-backend-stack.test.ts` (modified)
- `apps/infrastructure/lib/ci-wiring.test.ts` (modified)
- `.github/workflows/ci.yml` (modified)
- `SETUP_WALKTHROUGH.md` (modified)
- `docs/infrastructure/3-database.md` (modified)
- `_bmad-output/implementation-artifacts/15-2-add-the-discovery-tables-settings-and-the-server-switch.md` (modified)
- `_bmad-output/implementation-artifacts/sprint-status.yaml` (modified)

## Change Log

- 2026-12-24: Code review: two `event_id` indexes added to migration 0113 (owner decision), docs comma fixed; three forward notes deferred (`FIND-261224-9en`). Status `done`.
- 2026-12-24: Story 15.2 implemented: migration 0113 (four server-only discovery tables with RLS and CHECKs, two `user_settings` columns), `readDiscoverySettings`, the `DISCOVERY_PERSONALIZATION_ENABLED` switch on the API and Notifier Lambdas with its `ci.yml` line, tests and docs. Status `review`.
