# Story 11.3: Add stage, display flag, display dates, fact, highlight, core-name and tier columns

## Story Details

- Epic: 11
- Story ID: 11.3
- Status: ready-for-dev

<!-- Backlog row: CC-261124-vjh (proposal, already promoted; this story key is appended to its `stories`). Slice C2 (cloud), branch `claude/slice-c2`. Never merge: the owner approves every merge, and a merge to master runs this migration on production (ci.yml `db-migrate`). Owner instructions for this story: `_bmad-output/specs/ritual-session-orchestrator/decisions/slice-c2.md`, section "Story 11.3" (they are NOT a Pre-Coding Approval Gate approval: the gate below is still pending, and the three open questions (a), (b), (c) are asked there). -->

## Story

**As a** developer,
**I want** the columns the new extraction, the display flags and the highlight need, added with defaults that keep today's behaviour,
**So that** readers can switch to the display columns at once with no visible change until stages are written.

## Acceptance Criteria

Types, nullability and defaults marked **[gate a]** and the way `schema.ts` shows the generated columns, marked **[gate b]**, are fixed by the owner at the Pre-Coding Approval Gate. The recommended values are in "Open decisions" in Dev Notes and are what the draft SQL uses.

1. **Schedule columns (AC-1).** After the migration, `schedules` has `stage` (NOT NULL, default `event`), `stage_source` (NOT NULL, default `default`; the values are `default | model | rule_v2 | moderator`) and `is_display boolean NOT NULL DEFAULT true`. Every row that existed before has `stage = 'event'`, `stage_source = 'default'`, `is_display = true`. A value outside the closed lists is refused by the database **[gate a: CHECK or enum]**. The TypeScript type of `stage` is the existing `ScheduleStage` from `@festgrid/shared-types` (Story 11.5); this story declares no second copy of it.
2. **Generated columns (AC-1, AD-58 Rule 3).** `schedules.display_start_date`, `display_end_date` and `display_is_dummy` are `GENERATED ALWAYS AS (...) STORED`, with exactly these expressions (the real columns are `event_start_date` and `event_end_date`, and the end is nullable):
   - `display_start_date` = `CASE WHEN is_display THEN (CASE WHEN stage = 'registration' THEN COALESCE(event_end_date, event_start_date) ELSE event_start_date END) END`
   - `display_end_date` = `CASE WHEN is_display AND stage <> 'registration' THEN event_end_date END`
   - `display_is_dummy` = `is_display AND stage NOT IN ('event', 'other')`

   `information_schema.columns` reports `is_generated = 'ALWAYS'` for all three, and the stored expression is the one above.
3. **Partial index (AC-1).** `schedule_display_date_idx` exists as `ON schedules (event_id, COALESCE(display_end_date, display_start_date), display_start_date) WHERE is_display`, written by hand in the migration SQL (drizzle-kit cannot express it, like the 0055 expression index). `pg_indexes.indexdef` shows the expression and the `WHERE`; the index is valid.
4. **Event columns (AC-2).** `events` has `prizes`, `promos`, `inclusions`, `is_free`, `highlight`, `highlight_rules_version`, `core_event_name`, `activity_type` and `price_tiers` **[gate a: SQL types, nullability, defaults]**. Fixed by planning: `highlight` is `text` with no length limit (`character_maximum_length IS NULL`, no `varchar(n)`, no CHECK on it: a test stores a 5,000-character value whole), and `price_tiers` is `jsonb` (AD-60 Rule 3; `low_confidence` is a key inside each tier object, not a column). Every existing event row reads the columns as the chosen defaults.
5. **Core-name index (AC-4 of the readiness report).** `idx_events_core_event_name_trgm` is a GIN trigram index on `events.core_event_name` (`gin_trgm_ops`), the same shape as `idx_events_event_name_trgm` of migration 0065 (partial, `WHERE deleted_at IS NULL`; created after the same `SET LOCAL search_path TO public, extensions` line so `gin_trgm_ops` resolves on Supabase). A wider race-pack date window is Story 11.10's half of that AC and is not touched: `DATE_WINDOW_DAYS` stays as it is.
6. **No write path sends a generated column (fact 2).** Every code path that writes `schedules` is listed in Dev Notes "Write-path audit" with its verdict, and each still works on the new schema. A test proves the three negative cases against real Postgres (an insert that names a generated column with a value, one that names it with `null`, an update that sets one) and that omitting the column, or the `DEFAULT` keyword, works. How `schema.ts` shows the columns is **[gate b]**; whichever is chosen, a source-scan ratchet fails when a file other than `schema.ts` writes or names a display column (negative control included).
7. **No change in behaviour (AC-3).** Given the migration has run and nothing else, `Query.events` returns what it returned before (the existing suites pass unchanged), and on a fixture event with a registration-style row and an event-day row every schedule has `is_display = true` and `display_start_date`, `display_end_date` equal the real dates and `display_is_dummy = false`. A second fixture covers a **flagged non-event stage** **[gate c]**: with `stage` set to `registration` the start is the end of the window (or the start date when there is no end), the end is NULL and the dummy flag is true; `submission`, `announcement` and `preparation` keep their real dates with the dummy flag true; `other` keeps them with the flag false; `is_display = false` gives NULL, NULL, false.
8. **No GraphQL change (readiness G1-1).** No `.graphql` file, no resolver, no `graphql-mappers.ts` mapping and no generated type changes: the fields that expose the new columns belong to 11.13 (`stage`, `isDisplay`, `displayStartDate`, `displayEndDate`, `displayIsDummy`), 11.7 (`Event.highlight` and the detail list) and 12.7 (tiers and `fromPrice`). `coreEventName` is never exposed (ratchet 11.18z). No reader moves to the display columns (that is 11.13).
9. **Migration shape.** One new migration `0106_*.sql` with journal index 106, created by `drizzle-kit generate` (never a hand-set `when`, so `migrations-journal-order.ratchet.test.ts` passes) and then edited by hand for the parts drizzle-kit cannot write (generated columns, partial index, trigram index, CHECKs). It is applied to the **local** database only. Dev Notes say which tables it rewrites or locks on production and give the read-only query that confirms the result after the merge.
10. **Build chain.** `packages/database` is rebuilt (`pnpm --filter @festgrid/database build`) before backend `tsc` or tests; `apps/backend` type-checks and its suite passes (including the row-count ratchet); `pnpm --filter web build` passes because `packages/shared-types` changed.

## Tasks / Subtasks

- [ ] **Task 1: Settle the open decisions (AC 1, 2, 4, 6, 7)**
  - [ ] 1.1 Pre-Coding Approval Gate: the owner answers (a), (b), (c) and confirms the stage-carry-over owner (Dev Notes "Open decisions"). Do not start Task 2 before.
  - [ ] 1.2 Re-read `_bmad-output/project-rules/backend-database.md`, `security.md` and `testing.md`; confirm each "Fact check" row of Dev Notes against the code once more (the code moves).
- [ ] **Task 2: Schema and types (AC 1, 4, 6)**
  - [ ] 2.1 `packages/shared-types/src/index.ts`: add `ScheduleStageSource = 'default' | 'model' | 'rule_v2' | 'moderator'` next to `ScheduleStage` (if the owner picks text columns). Reuse `ScheduleStage`; add no second copy. Extensionless relative imports only.
  - [ ] 2.2 `packages/database/schema.ts`: add the `events` columns and the three writable `schedules` columns with the chosen types; show the generated columns as decided in gate (b), with a comment pointing at migration 0106 and AD-58 Rule 3 (same style as the `eventDateIdx` comment). No `.references`, no new table (so no RLS change).
- [ ] **Task 3: Migration (AC 1, 2, 3, 4, 5, 9)**
  - [ ] 3.1 Run `pnpm --filter @festgrid/database run generate --name=add_stage_display_columns` (no `--` before the flag). Read the SQL it wrote. It must contain only this story's columns; if it holds anything else (snapshot drift), stop and tell the owner, do not delete the other lines on your own.
  - [ ] 3.2 Edit the file: put the generated columns after `stage` and `is_display` in separate statements, replace drizzle-kit's plain `date`/`boolean` lines for the display columns with the `GENERATED ALWAYS AS (...) STORED` forms, add the CHECKs, the partial index and the trigram index (draft in Dev Notes). Keep `--> statement-breakpoint` between statements.
  - [ ] 3.3 `pnpm --filter @festgrid/database run migrate` on the local database; run it twice (the second is a no-op). Check `migrations-journal-order.ratchet.test.ts`.
  - [ ] 3.4 Time the migration on a volume-sized local copy (`seed:volume`, then `seed:volume:clean`), and write the number in the Dev Agent Record. Never against production.
  - [ ] 3.5 `pnpm --filter @festgrid/database build`.
- [ ] **Task 4: Tests (AC 1 to 7)**
  - [ ] 4.1 `apps/backend/src/schema/schedule-display-columns.test.ts` (real Postgres, the Yoga harness of `events-past-cutoff-timezone.test.ts`, fixtures in far-future dates with a prefix, cleaned in `after`): columns and defaults on existing and new rows, `is_generated`, expressions on both fixtures of AC 7 (**both**, gate c), the three negative cases and the `DEFAULT` case of AC 6, the two indexes' definitions and validity, a 5,000-character highlight round trip, `Query.events` listing the fixture event in the same order as the real dates give.
  - [ ] 4.2 `apps/backend/src/schema/schedule-display-columns-write-ratchet.test.ts` (source scan in the style of `events-postid-write-ratchet.test.ts`): no file under `apps/backend/src`, `apps/backend/scripts` or `packages/database` (except `schema.ts`, migrations and tests) names `displayStartDate`, `displayEndDate`, `displayIsDummy` or the snake_case names; negative control with a synthetic source string.
  - [ ] 4.3 A test pinning `CHECK` lists equal `ScheduleStage` / `ScheduleStageSource` (an object typed `Record<ScheduleStage, true>` gives the runtime list; a missing or extra value fails at compile time and at run time).
- [ ] **Task 5: Run every write path on the new schema (AC 6)**
  - [ ] 5.1 Run the existing suites of each path in Dev Notes "Write-path audit" (ingestion write, merge and undo, set primary post, corrections, timezone clarification, overnight end-date backfill, data-script harness restore, seed, seed-volume) and record that they pass unchanged.
- [ ] **Task 6: Production notes (AC 9)**
  - [ ] 6.1 Re-check the lock and rewrite statement in Dev Notes against the final SQL; fix it if the SQL changed. Put the verification query in the hand-off text.
- [ ] **Task 7: Verify (AC 10)**
  - [ ] 7.1 `pnpm --filter @festgrid/database build` and test; `pnpm --filter backend exec tsc --noEmit` (or the repo's backend type-check script); `pnpm --filter backend test`; `pnpm --filter @festgrid/shared-types` type-check; `pnpm --filter web build`; lint for touched packages.
  - [ ] 7.2 `git diff --stat` shows no `.graphql`, resolver, mapper or UI file.
- [ ] **Task 8: Hand-off text (AC 9)** in the Dev Agent Record: documents that need a change but were not edited here (list in Dev Notes "Documents that need a change").

## Dev Notes

### Architecture and technical constraints

- **AD-58 Rule 3** gives the three expressions (restated in AC 2). **Rule 4:** the migration flags every row, so the list is identical until stages are written; readers switch at once in 11.13, with no reader gate. **Rule 2:** `computeDisplayFlags` is the only future writer of `is_display` and `is_main_schedule` (11.13). This story creates the column and writes nothing into it.
- **AD-59** binds `events.highlight` (`text`, no length limit) and `events.highlight_rules_version`. **AD-60** binds `core_event_name`, `activity_type` (matching inputs only, never displayed) and `events.price_tiers` jsonb (validated by a domain schema in 11.8, not a table).
- **drizzle-orm 0.30.10, drizzle-kit 0.21.4** (packages/database/package.json). The installed `drizzle-orm/pg-core` has no `generatedAlwaysAs` (searched). So the generated columns, the partial index with an expression and the trigram index are hand-written SQL in the migration. **Do not upgrade drizzle without asking the owner.** drizzle-kit's snapshot (`migrations/meta/0106_snapshot.json`) is built from `schema.ts`, so what the hand edit changes in the SQL is not in the snapshot: this is the same accepted gap as `schedule_event_date_idx` (0055) and `idx_events_event_name_trgm` (0065). Do not run `drizzle-kit generate` over a hand edit expecting it to preserve it.
- **Generated columns constrain later migrations.** Postgres refuses to change the type of, or drop, a column a generated column reads (`event_start_date`, `event_end_date`, `stage`, `is_display`). Any later migration that alters one of them must drop the three display columns and the index first and re-create them in the same migration. Put that comment above the generated block in `schema.ts`.
- **Query.events and the field map are not touched** (project-context "Planned changes in flight": the list query, sorting and the temporal filter are 11.13's). The AD-17 field-map descriptor takes `PgColumn` for `startCol`/`endCol` (`packages/graphql-select/drizzle-where.ts`), which is why gate (b) matters for 11.13.
- **`events.links` trap, applies to `price_tiers`:** drizzle/postgres.js stores a jsonb value written through Drizzle as a jsonb *string* holding the array. Any raw SQL over `events.price_tiers` must unwrap with `#>> '{}'` first (backend-database.md, event dedup). 11.3 declares the column the same way as `links` (`jsonb('price_tiers')`), and the test of Task 4.1 stores one array through Drizzle and records which form the database holds, so 11.8 and 11.13 start from a fact. Do not "fix" the storage form here.
- **Package boundaries:** nothing here is reusable logic, so nothing goes to `packages/domain` (the SQL expressions live in the migration; `computeDisplayFlags` is 11.13). `packages/shared-types` gets one type. No `zod`, no `ajv`, no React, no state management. Backend tests use the backend runner already in place.
- **Schema lives in TypeScript and SQL together:** the Drizzle schema and the PRD interfaces are the source of truth (backend-database.md "Data Schemas"); `@festgrid/database` is consumed from `dist`, so rebuild it (fact 8).

### Fact check of the orchestrator's facts (against master `da7118b2` plus the branch)

| # | Fact | Result |
|---|---|---|
| 1 | drizzle 0.30.10, no generated-column builder | Confirmed (drizzle-kit 0.21.4 too). |
| 2 | A write that passes a value into a generated column fails | Confirmed, and **stronger**: on local Postgres 16, `INSERT` with a value, `INSERT` with an explicit `NULL` and `UPDATE ... SET col = value` all fail (`cannot insert a non-DEFAULT value`, `can only be updated to DEFAULT`); the `DEFAULT` keyword works. Drizzle emits `default` for a column left out of `.values()` and a parameter for an explicit `null`, so a `.values({...row})` spread of a selected row fails even when the display values are null. |
| 3 | Expressions from AD-58 Rule 3; real columns `event_start_date`, `event_end_date` (nullable end) | Confirmed; prototyped on local Postgres 16 in a rolled-back transaction, all stage cases give the values of AC 2 and AC 7. |
| 4 | AC-4 is a GIN trigram index like `idx_events_event_name_trgm` | Confirmed. Detail the fact did not give: the 0065 index is **partial** (`WHERE deleted_at IS NULL`) and is created after `SET LOCAL search_path TO public, extensions`. The dedup query must keep `deleted_at IS NULL` for the planner to use such an index (11.10 note). |
| 5 | Latest migration is 0105 | Confirmed (`0105_drop_scraping_source_unique_run_excluded_count`, journal idx 105). New: **0106**. |
| 6 | Write paths | **Different:** the list was incomplete. Also writing `schedules`: `lib/events/backfill-overnight-end-dates.ts` (update) and the generic update of `lib/data-scripts/data-script-harness.ts` (`applyChanges`, used for apply and `--restore`). See the audit table. The merge undo writes no schedule. |
| 7 | Out-of-scope list | Applied (Out of Scope). |
| 8 | Rebuild `packages/database` | Applied (AC 10, Task 3.5). |
| 9 | Reuse `ScheduleStage` | Confirmed: `packages/shared-types/src/index.ts` line 82, six values (Story 11.5, done). Its doc comment already says the column is written by 11.3 and 11.4. |

### Write-path audit (every schedule writer against fact 2)

Rows left alone by 11.3 still get `stage = 'event'`, `stage_source = 'default'`, `is_display = true` from the column defaults. Until 11.4 writes a stage, that is today's behaviour exactly.

| Path | How it writes | Verdict |
|---|---|---|
| `lib/ingestor/write-ingestion-decision.ts` (~line 118) | `tx.insert(schedules).values(scheduleValues.map(s => ({...s, eventId})))`, `s` is the domain `ScheduleInsertValues` (an explicit interface, no display fields) | Safe. Drizzle emits `default` for the new columns. 11.4 adds `stage` here. |
| `lib/events/set-event-primary-post.ts` (~line 348, 393) | insert `{...newSchedule, eventId, isMainSchedule:false}` (domain type); update `patch` built from an explicit candidate list | Safe. A re-extraction does not patch `stage` (11.4). |
| `lib/events/merge-events.ts` (~line 143) | insert copy with an **explicit column list** (no spread of the selected row) | Safe. The copy gets the defaults, so `stage` and `stage_source` of a loser row do not carry over: harmless today (all rows are `event`/`default`). **Owner of the carry-over: Story 11.4** (see below). |
| `merge-events.ts` `undoEventMerge` | writes no schedule (copied schedules are deliberately never reversed, Step 11) | Safe. |
| `schema/resolvers.ts` ~1497 | `update(schedules).set({timezone, timezoneStatus, updatedAt})` | Safe. |
| `schema/resolvers.ts` ~1710, 1718 | correction apply: explicit `fields` object, update or insert | Safe. `stage` for a manual correction is 11.4. |
| `lib/events/backfill-overnight-end-dates.ts` (~80) | `update(schedules).set({eventEndDate, updatedAt})` | Safe. Changing `event_end_date` recomputes the stored display columns by itself. (The orchestrator's list missed it.) |
| `lib/data-scripts/data-script-harness.ts` `applyChanges` and `--restore` | generic `update(tableDef).set(setValues(change))`: only the columns a script's change names, "before" values written back on restore | Safe today (no script names a display column). A future script that names one fails loudly. 11.11 and 11.12 write `stage`, `stage_source`, `is_display`, never `display_*` (writable columns). The ratchet of Task 4.2 scans `apps/backend/scripts` and `src` for the names. |
| `packages/database/seed.ts` (~1698) | `FIXTURE_SCHEDULES` literals, explicit fields | Safe. |
| `packages/database/seed-volume.ts` (~340) | `Array<typeof schedules.$inferInsert>` built field by field | Safe **only if** the generated columns are not part of the insert type, or are left out of the literals, which they are. Re-check after gate (b). |
| Other whole-row reads (`merge-events.ts`, `drain-match-backlog.ts`, `match-event-to-existing.ts`, `resolvers.ts`) | `select()` then read fields | Safe: no spread of a selected `schedules` row into a write was found. `dedup-review-export.ts` maps schedule fields one by one, so `evidenceHash` does not change. |
| Many test files insert schedules with explicit values | | Safe. |

**Who owns the stage and `stage_source` carry-over on merge (`merge-events.ts`), and on the re-extraction enrichment and manual correction?** Neither 11.3 nor 11.13. 11.3 writes no stage anywhere. **11.4 owns it**: its AC says "manual correction and merge write their own source", and the moment 11.4 makes extraction write `registration` rows, a merged copy that falls back to `event` would put a registration window on the card. So 11.4 must copy `stage` and set `stage_source` in `merge-events.ts`, `mergeSchedules` and the correction path in the same story, with a merge test. 11.13 only recomputes `is_display` and `is_main_schedule` after the merge (its AC lists merge). The 11.4 AC text does not say "copy the stage" in so many words: see "Documents that need a change".

### Draft migration (applies if the owner accepts the recommendations in "Open decisions")

```sql
-- 0106: written by drizzle-kit (events columns, stage, stage_source, is_display), then edited by hand.
ALTER TABLE "events" ADD COLUMN "prizes" text[];--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "promos" text[];--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "inclusions" text[];--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "is_free" boolean;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "highlight" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "highlight_rules_version" integer;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "core_event_name" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "activity_type" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "price_tiers" jsonb;--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "stage" text DEFAULT 'event' NOT NULL
  CONSTRAINT "schedules_stage_check" CHECK ("stage" IN ('event','registration','submission','announcement','preparation','other'));--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "stage_source" text DEFAULT 'default' NOT NULL
  CONSTRAINT "schedules_stage_source_check" CHECK ("stage_source" IN ('default','model','rule_v2','moderator'));--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "is_display" boolean DEFAULT true NOT NULL;--> statement-breakpoint
-- Hand-written from here (drizzle-kit 0.21 has no generated-column or expression-index support; AD-58 Rule 3).
ALTER TABLE "schedules" ADD COLUMN "display_start_date" date GENERATED ALWAYS AS (
  CASE WHEN "is_display" THEN (CASE WHEN "stage" = 'registration' THEN COALESCE("event_end_date", "event_start_date") ELSE "event_start_date" END) END
) STORED;--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "display_end_date" date GENERATED ALWAYS AS (
  CASE WHEN "is_display" AND "stage" <> 'registration' THEN "event_end_date" END
) STORED;--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "display_is_dummy" boolean GENERATED ALWAYS AS (
  "is_display" AND "stage" NOT IN ('event','other')
) STORED;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "schedule_display_date_idx" ON "schedules"
  ("event_id", (COALESCE("display_end_date", "display_start_date")), "display_start_date") WHERE "is_display";--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
SET LOCAL search_path TO public, extensions;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_events_core_event_name_trgm" ON "events" USING gin ("core_event_name" gin_trgm_ops) WHERE "deleted_at" IS NULL;--> statement-breakpoint
RESET search_path;
```

The block above was run as written (comments stripped by psql) against the real local `events` and `schedules` tables inside a transaction that was rolled back: every statement is accepted, the three display columns report `is_generated = ALWAYS`, all 13 local seed rows come out identical to the real dates, and both indexes show the definitions of AC 3 and AC 5. The drizzle-kit part (statement order, names, the snapshot) is still the dev's to generate and compare.

The default-and-NOT-NULL columns carry their CHECK in the `ADD COLUMN` itself: on local Postgres 16 that did not rewrite the table (`pg_relation_filenode` unchanged). Prototype result for the generated columns: the table **is** rewritten.

### Production migration: what it locks and rewrites (not run on production)

- **`schedules`: full table rewrite under an `ACCESS EXCLUSIVE` lock.** The three `STORED` generated columns force Postgres to rewrite every row (checked: `pg_relation_filenode` changes) and rebuild every index of the table (primary key, `slug` unique, `schedule_performers_idx`, `schedule_location_idx`, `schedule_coordinates_idx`, `schedule_event_date_idx`, `idx_schedules_one_main_per_event`); the new partial index is then built under the same lock. While the migration transaction runs, every read and write of `schedules` waits: the list query's subqueries, event detail, ingestion. The time grows with the number of schedule rows and the table size. **It is not measured on production** (no production access in this story); the local volume timing of Task 3.4 is the only figure, and the owner's size query below gives the real scale.
- **`events`: no rewrite.** The nine nullable columns without defaults are metadata only. The trigram index build takes a `SHARE` lock on `events` (writes wait, reads do not) for one scan of the table; `core_event_name` is null everywhere, so the index starts empty.
- **Not `CONCURRENTLY`:** drizzle's migrator runs the pending migrations in one transaction and `CREATE INDEX CONCURRENTLY` cannot. Accepted, not decided here; it is a point for the owner when choosing the merge time.
- **Order on deploy:** `db-migrate` runs before `deploy-infrastructure` (`needs: [ci, e2e, db-migrate]` in `ci.yml`). Old Lambda code runs against the new schema until the deploy ends; safe because old code names none of the new columns and every new column has a default or is nullable.
- **Rollback is forward-only** (no down migrations in this repo). A reverse, if the owner ever needs it: `DROP INDEX schedule_display_date_idx, idx_events_core_event_name_trgm; ALTER TABLE schedules DROP COLUMN display_start_date, DROP COLUMN display_end_date, DROP COLUMN display_is_dummy, DROP COLUMN stage_source, DROP COLUMN stage, DROP COLUMN is_display;` and the nine `events` columns; the generated ones first. The `prod-db-backup` workflow (nightly, also `workflow_dispatch`) can be run before the merge.
- **Role grants:** table-level `UPDATE` and `INSERT` grants (docs/infrastructure/3-database.md, the dedup apply role) cover new columns. No new table, so no RLS change.

**Read-only query to run on production after the merge** (a read-only role such as `backup_ro` is enough):

```sql
-- 1) The columns exist, with their generation expression where generated.
SELECT table_name, column_name, data_type, is_nullable, column_default, is_generated, generation_expression
FROM information_schema.columns
WHERE table_schema = 'public'
  AND ((table_name = 'schedules' AND column_name IN ('stage','stage_source','is_display','display_start_date','display_end_date','display_is_dummy'))
    OR (table_name = 'events' AND column_name IN ('prizes','promos','inclusions','is_free','highlight','highlight_rules_version','core_event_name','activity_type','price_tiers')))
ORDER BY table_name, column_name;
-- 2) The indexes exist and are valid.
SELECT c.relname AS index_name, i.indisvalid, pg_get_indexdef(i.indexrelid) AS definition
FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
WHERE c.relname IN ('schedule_display_date_idx', 'idx_events_core_event_name_trgm');
-- 3) Every row is unchanged in meaning: rows = identical_rows, and no stage other than 'event' yet.
SELECT count(*) AS rows,
       count(*) FILTER (WHERE stage = 'event' AND stage_source = 'default' AND is_display
                          AND display_start_date = event_start_date
                          AND display_end_date IS NOT DISTINCT FROM event_end_date
                          AND NOT display_is_dummy) AS identical_rows
FROM schedules;
-- 4) Scale, for the next lock estimate.
SELECT count(*) AS schedule_rows, pg_size_pretty(pg_total_relation_size('schedules')) AS schedules_total_size FROM schedules;
```

### Open decisions (put to the owner at the Pre-Coding Approval Gate, each with a recommendation)

**(a) Types, nullability, defaults.**

| Column | Recommendation | Why | Alternative |
|---|---|---|---|
| `events.prizes`, `promos`, `inclusions` | `text[]`, nullable, no default | Same as `types`, `performers`, `location_keywords`: NULL means none stated; composer treats NULL and `{}` alike. PRD: optional bounded lists. | `NOT NULL DEFAULT '{}'`: two spellings of "none" removed, but every reader and the 11.6 mapper must then never write null. |
| `events.is_free` | `boolean`, nullable, no default | NULL = the post did not say; `false` would claim we know the entry is paid, for all old events. PRD: "True when the post states free entry in words". 11.6 decides whether it replaces the `ticketPrice ILIKE` free filter. | `NOT NULL DEFAULT false`. |
| `events.highlight` | `text`, nullable (fixed: no length limit) | Planning. NULL = none composed yet. | none |
| `events.highlight_rules_version` | `integer`, nullable, no default | NULL = no composed highlight. Whether NULL counts as older is 11.7's call (readiness AC-8). | `smallint`. |
| `events.core_event_name` | `text`, nullable | Matching input only; the code rule (11.11) fills it where empty. | none |
| `events.activity_type` | `text`, nullable, **not** a Postgres enum | The list is set in 11.8/11.10 (`RACE_PACK_COLLECTION` and others) and is a closed list in the domain package, like `event_category` (retired as a pgEnum) and the dedup clues ("plain `text[]`, never an enum"). | pgEnum. |
| `events.price_tiers` | `jsonb`, nullable, no default, typed `unknown[]` until 11.8 supplies the domain schema | Planning fixes jsonb. Empty array and NULL would both mean "no tiers"; NULL keeps `events` metadata-only to alter. | `NOT NULL DEFAULT '[]'::jsonb`. |
| `schedules.stage`, `stage_source` | `text` NOT NULL with defaults and a **CHECK** on the closed list, typed in TypeScript with `ScheduleStage` and a new `ScheduleStageSource` | One source of the six values (the shared type, fact 9; a pgEnum would be a second declaration of the same set). The generated columns hard-wire the values, so a stray value must be refused by the database. Adding a value later is one constraint swap in a transaction, not an `ALTER TYPE ... ADD VALUE`. A test pins the CHECK list to the types. | Postgres enums (`timezone_status` is one): native in drizzle-kit, no hand-written CHECK; `ADD VALUE` is awkward and the TypeScript union needs a manual equality check. |

**(b) How `schema.ts` shows the generated columns so that no write path can send them.**

| Option | What it is | For | Against |
|---|---|---|---|
| **A (recommended)** | Declare the three as ordinary `date()`/`boolean()` columns on `schedules` (the hand-edited SQL makes them generated; the snapshot shows plain columns, the accepted gap above), with a comment and the Task 4.2 ratchet | The AD-17 field map and `buildOptimizedDrizzleSelect(schedules, ...)` take `PgColumn`s of `schedules`, so 11.13 reads `schedules.displayStartDate` as it reads `schedules.eventStartDate`; `$inferSelect` has the fields. Drizzle emits `default` for every omitted column (checked), so no existing writer sends them. | Types do not stop `.values({...selectedRow})` (it fails at run time, on the first test that runs it: explicit `null` is refused too). Protection is the ratchet plus Postgres, not the compiler. |
| B | The writable `schedules` table has no display columns; a second, read-only `pgTable('schedules', {id, eventId, isDisplay, displayStartDate, ...})` lives outside `schema.ts` (drizzle-kit never sees it) and is exported for readers | The compiler rejects any write that names a display column. | Two table objects for one table; 11.13's field map and GraphQL select need the twin (`virtualFields` or a changed builder); a self-join would clash on the name. |
| C | Declare nothing; readers use `sql` fragments | Smallest change. | The field map's `startCol`/`endCol` must be `PgColumn`, so 11.13 would have to rewrite `drizzle-where.ts`. Not recommended. |

**(c) Which fixtures the generated-column test covers.** Right after the migration every row has stage `event`, so display dates equal the real dates; a flagged `registration` row behaves differently (start = end of the window, a dummy). **Recommendation: both**, as the owner expects. Fixture 1 is the epic's literal AC (a registration-style row that has the default stage `event`, so the display dates equal the real ones: "identical to today"). Fixture 2 sets `stage` through a plain `UPDATE` in the test setup (the column is writable; no production code writes it before 11.4) and proves the expressions of AC 2 for `registration` (with and without an end date), `submission`, `announcement`, `preparation`, `other` and `is_display = false`. Fixture 1 alone proves nothing about the generated expressions beyond the identity case, and 11.13 would find a wrong expression only after readers have moved.

**Stage carry-over owner (decided in this story from the existing ACs, for the owner to confirm):** 11.4 for `stage` and `stage_source`; 11.13 for `is_display` and `is_main_schedule` (above).

### Data Type Compatibility & Migration Requirements

| Field | PRD / AD | Database | TypeScript | GraphQL |
|---|---|---|---|---|
| `Schedule.stage` (PRD optional while PLANNED) | AD-58 Rule 1, six values | `text NOT NULL DEFAULT 'event'` + CHECK [gate a] | `ScheduleStage` (shared-types) | none yet (11.13); the enum there must use the same six values in the same spelling |
| `stage_source` | AD-58 | `text NOT NULL DEFAULT 'default'` + CHECK | new `ScheduleStageSource` | none |
| `Schedule.isDisplay` | AD-58 | `boolean NOT NULL DEFAULT true` | `boolean` | none yet (11.13) |
| display dates and dummy flag | AD-58 Rule 3 | generated, `date`, `date`, `boolean` (start and end nullable; dummy never null) | `string \| null` (drizzle `date` mode) | none yet (11.13) |
| `prizes`, `promos`, `inclusions` | PRD `string[]` optional | `text[]` nullable | `string[] \| null` | none (11.6/11.7) |
| `isFree` | PRD `boolean` optional | `boolean` nullable | `boolean \| null` | none |
| `highlight`, `highlightRulesVersion` | PRD `string`, `number` optional | `text`, `integer`, nullable | `string \| null`, `number \| null` | none (11.7) |
| `coreEventName`, `activityType` | PRD `string` optional, never displayed | `text` nullable | `string \| null` | **never** exposed (11.18z) |
| `PriceTier[]` | PRD 4.23 (each tier has `eventId`, `lowConfidence`) | `jsonb` nullable on `events`; `low_confidence` is a key in each object, `eventId` is the row itself; `fromPrice` is derived, not stored | `unknown[]` until 11.8 | none (12.7) |

- **Migration requirements:** one migration, as in "Draft migration"; backfill of existing rows is by default values alone (the real backfill is 11.11). **Backward compatibility:** old code is unaffected (see deploy order). **Verification:** Task 4 tests, the post-merge query above.
- Mismatch found: PRD marks `stage` and `isDisplay` optional while the columns are NOT NULL. Not a conflict: they are optional in the interface until 11.13 exposes them, and AD-58 binds NOT NULL. No PRD edit.

### Architecture & UX Gate Findings

- **Result: No gap found** (no blocking gap in Gate 1, 2 or 3; no new prerequisite story, nothing added to `sprint-status.yaml` or `epics.md`).
- **Gates 1 and 3:** taken from `epic-readiness/epic-11-readiness.md` (swept 2026-11-27). No IaC gap, no new prerequisite story. Carried corrections: **G1-1** (this story adds no GraphQL field; 11.13, 11.7 and 12.7 own them) and **AC-4** (the trigram index on `core_event_name` is here; `DATE_WINDOW_DAYS` is 11.10's). The lightweight guard found nothing the sweep missed that needs a new story: no new external service, no new table or entity, no new infra dependency. Two things the sweep did not state are recorded as notes, not splits: the production table rewrite and lock of `schedules` (above) and the stage carry-over owner (11.4).
- **Gate 2 (UI complexity and reusability):** not applicable: no component, hook, screen or locale string. Not run as a subagent (nothing to evaluate).
- **Standing checks:** no new queue, Lambda, scraper, hosting provider or major library, so `docs/infrastructure/architecture-diagram.md` and `high-level-overview.md` need no change. No external service, so no `SETUP_WALKTHROUGH.md` step. No analytics events, no i18n keys, no state management, no async UI loader (all not applicable). No retrieval endpoint, so AD-1/AD-2 do not apply. No Gemini or vendor call (batch rule).

### Previous story intelligence

- **11.5 (done):** `ScheduleStage` exists in shared-types (six values; the title rule never returns `other`). Its story file recorded the owner rules that apply here too: invented fixture titles only, no real captions, names or numbers; named files only in commits; never merge.
- **11.1 (done):** the extraction prompt and schema live in `production-extraction-variant.ts`; this story does not touch them (production extraction behaviour must not change).
- **Slice decisions:** no production database, no AWS, no writer credential, no Gemini calls on real posts.

### Git intelligence

Last commits on `claude/slice-c2`: `749e1e33` decisions for Story 11.3; `d5a9fce9` merge of the project-context split; `a0cb4c31` per-folder CLAUDE.md pointers; `da7118b2` PR #287 (ritual held-open input). Migrations 0102 to 0105 are plain generated SQL (scraper capacity, job vendor snapshots, job notice state, scraping source unique drop): the repo's usual shape is one generated file, hand-edited only where drizzle-kit cannot express something (0055, 0065).

### Documents that need a change but are not edited here (owner instruction)

Per the owner, only this story's own files change. For the owner to apply:
- `festgrid-architecture-spine.md` AD-58 status line: columns built (Story 11.3); the generated columns, the partial index and the trigram index are in migration 0106.
- `_bmad-output/project-context.md` "Planned changes in flight" and `project-rules/backend-database.md`: one line that `schedules.display_*` are generated and never written, and that `events.price_tiers` has the `links` double-encoding trap.
- `epics.md` Story 11.4: add that `merge-events.ts`, `mergeSchedules` and the correction path copy `stage` and set `stage_source` (the AC says "write their own source" only).
- PRD 4.1 / 4.4 `[PLANNED]` markers: columns built.

### References

- `_bmad-output/planning-artifacts/epics.md` Story 11.3 (and 11.4, 11.7, 11.11, 11.13 for ownership)
- `_bmad-output/planning-artifacts/festgrid-architecture-spine.md` AD-58, AD-59, AD-60
- `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` FR135, FR136; 4.1 EventInfo, 4.4 Schedule, 4.23 PriceTier (PLANNED fields)
- `_bmad-output/planning-artifacts/sprint-change-proposal-2026-11-24-registration-extraction.md` "11.3 (Columns)"
- `_bmad-output/planning-artifacts/epic-readiness/epic-11-readiness.md` (G1-1, AC-4)
- `packages/database/migrations/0055_fix_schedule_event_date_idx.sql`, `0065_naive_martin_li.sql` (hand-written index precedents)
- `_bmad-output/specs/ritual-session-orchestrator/decisions/slice-c2.md`, section "Story 11.3"

## Global Rules References

- [x] `_bmad-output/project-context.md` (read; Epic 11 / 12 block applied: schedule columns, the list query untouched; migration-journal rule)
- [x] `_bmad-output/project-rules/backend-database.md`, `security.md`, `testing.md` (read; Soft-Delete, Drizzle types, indexing, row-count ratchet, `links` double-encoding)
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] Architecture spine AD-58, AD-59, AD-60 (AD-61 not triggered: no prompt or schema change)
- [x] Infrastructure docs: `docs/infrastructure/3-database.md` read; no change needed (no service, queue, Lambda, scraper, database provider or major library changes)
- [x] PRD (FR135, FR136, sections 4.1, 4.4, 4.23)

## Implementation Plan (Rule-Compliant)

- **File Change Plan**
  - `packages/shared-types/src/index.ts`: add `ScheduleStageSource`.
  - `packages/database/schema.ts`: nine `events` columns; `stage`, `stage_source`, `is_display`; the three display columns per gate (b); comments.
  - `packages/database/migrations/0106_*.sql`, `meta/0106_snapshot.json`, `meta/_journal.json`: generated, then SQL hand-edited.
  - `apps/backend/src/schema/schedule-display-columns.test.ts` (new) and `schedule-display-columns-write-ratchet.test.ts` (new).
  - Story file, `sprint-status.yaml` and `backlog.yaml` (append this key to `CC-261124-vjh`) move by the workflow tools.
  - **Not touched:** any `.graphql` file, `resolvers.ts`, `graphql-mappers.ts`, `merge-events.ts`, `set-event-primary-post.ts`, `write-ingestion-decision.ts`, `build-event-insert-values.ts`, the extraction prompt or schema, `packages/domain`, `packages/ui`, `apps/web` source, `docs/*`, workflows, the spine, the PRD, `epics.md`, `project-context.md`, `package.json` files.
- **Rule Mapping**
  - Drizzle-kit generated migration checked in, hand-written where it cannot express → AD-3; project-context journal rule; 0055 and 0065 precedents.
  - Generated columns and partial index per AD-58 Rule 3 and Binds → AC 2, 3.
  - Indexing for search columns → AC 5 (backend-database.md "Database Indexing for Performance"; AD-30 Rule 7 matching).
  - `PgColumn`-typed field map for 11.13 → gate (b).
  - No behaviour change, no reader moved, no GraphQL field → AD-58 Rule 4, readiness G1-1.
  - Backend tests leave no rows → testing.md row-count ratchet (fixtures deleted in `after`).
  - Batch rules: no production database, no AWS, no writer credential, no Gemini; invented fixtures only; named files only; never merge.
- **Verification Plan**
  - Local migrate twice; `information_schema` and `pg_indexes` assertions in the new test; the four negative/positive write cases against real Postgres.
  - `pnpm --filter @festgrid/database build`, backend `tsc`, `pnpm --filter backend test` (with the row-count ratchet), `pnpm --filter web build`, lint.
  - Volume timing on a local `seed:volume` database (then `seed:volume:clean`).
  - Diff check: no `.graphql`, resolver, mapper or UI file.

## Pre-Coding Approval Gate

- [ ] Scope confirmation (the ten ACs; no GraphQL field, no reader moved, no stage writer, no `computeDisplayFlags`, no backfill)
- [ ] Architecture and boundary confirmation (hand-written SQL for the generated columns and indexes, drizzle not upgraded, `ScheduleStage` reused)
- [ ] Testing plan confirmation (Task 4; tests in `apps/backend`, because the `packages/database` `*.integration.test.ts` files are excluded from the vitest run and not run in CI)
- [ ] **(a)** SQL types, nullability, defaults; `stage` and `stage_source` as text + CHECK or enum, answered
- [ ] **(b)** representation of the generated columns in `schema.ts`, answered
- [ ] **(c)** fixtures of the generated-column test (both recommended), answered
- [ ] Stage carry-over owner (11.4) confirmed
- [ ] Production migration notes read (full `schedules` rewrite under a lock; not `CONCURRENTLY`)
- [ ] Explicit human approval state (Default: **pending approval**)
- [x] Gate 1/2/3 prerequisites confirmed done or gap accepted (Gates 1 and 3: epic-11 sweep, no 11.3 prerequisite; Gate 2: not applicable, no UI)

## Testing Requirements

- [ ] Integration tests (real Postgres, Yoga harness): columns, defaults, generated expressions on both fixtures, negative and `DEFAULT` write cases, index definitions, highlight length, `Query.events` unchanged.
- [ ] Source-scan ratchet for the display column names, with a negative control.
- [ ] CHECK lists pinned to `ScheduleStage` and `ScheduleStageSource`.
- [ ] Existing suites of every write path pass unchanged (Task 5).
- [ ] Unit tests in `packages/domain`: none required (no logic added there).
- [ ] E2E tests: none required (no route, control or popup).
- [ ] Unhappy path (testing.md DoD b): the three refused writes and a stage value outside the closed list.

## Deliverables Checklist

- [ ] Migration 0106 with journal entry and snapshot, applied locally
- [ ] `schema.ts` and shared-types updated as decided at the gate
- [ ] The two new backend tests
- [ ] Write-path audit confirmed against the code at implementation time
- [ ] Production lock and rewrite statement and the read-only verification query in the hand-off
- [ ] Hand-off text for the documents that need a change

## Out of Scope

- Any GraphQL field, enum or resolver for the new columns (readiness G1-1): 11.13 (`stage`, `isDisplay`, display fields), 11.7 (`Event.highlight`, detail list), 12.7 (tiers, `fromPrice`).
- Moving readers (`Query.events`, `selectDisplaySchedule`, ORDER BY subqueries, `isPastEvent`) to the display columns: 11.13.
- Writing `stage` and `stage_source` on any path, including merge and correction: 11.4. `computeDisplayFlags`: 11.13. Backfill: 11.11. Highlight composer: 11.7. Price-tier domain schema and the `core_event_name` rule: 11.8, 11.11. `DATE_WINDOW_DAYS` and the race-pack matcher: 11.10.
- Extraction prompt and response schema (Story 11.1 seam, 11.2 gate).
- A drizzle upgrade; `CREATE INDEX CONCURRENTLY`; a production run.
- Editing the spine, PRD, `epics.md`, `project-context.md` or rules files (see "Documents that need a change").

## Definition of Done

- [ ] All acceptance criteria satisfied
- [ ] Required tests passing (new tests, backend suite with the row-count ratchet, journal-order ratchet)
- [ ] Lint and type checks passing for `packages/database`, `packages/shared-types`, `apps/backend`; `pnpm --filter web build` passes
- [ ] No `.graphql`, resolver, mapper or UI diff
- [ ] Migration applied on the local database only; nothing run against production
- [ ] Committed on `claude/slice-c2` (never on master, never merged by the agent), sprint status moved by the workflow tools

## Completion Status

- [ ] Story created, ready for development. The Pre-Coding Approval Gate is pending the owner's answers to (a), (b), (c).

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5)

### Debug Log References

- Story creation prototyped the SQL in a rolled-back transaction on the local database (expressions, rewrite behaviour, the refused writes); nothing was left behind.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created.

### Hand-off to the owner (local, not done in this story)

- Run the post-merge verification query (Dev Notes) on production after `db-migrate`, and read the `schedules` size line first to estimate the lock time.
- Documents to change: see "Documents that need a change but are not edited here".

### File List

- (filled in by the dev)

### Change Log

- 2026-11-30: story created.
