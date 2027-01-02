# Story 18.1: Answer a text search over every schedule name and performer, with indexes

## Story Details

- Epic: 18 (Search and Filter Redesign)
- Story ID: 18.1
- Story key: `18-1-answer-a-text-search-over-every-schedule-name-and-performer`
- Status: done
- Process tier: Full (migration, hot query path, catalogue version)
- Slice: C27 (batch `s-C27`); one code pull request, API only, no web half, no preview branch
- Depends on: none. Must be **deployed** before Story 18.2 is merged (AD-77 rule 5).
- Later stories that read this one: 18.2 (the builder sends the leaf; raises `EVENT_SEARCH_RULES_VERSION`; swaps `SCOUT_CONDITION_FIELDS`).

## Story

As a user,
I want the search to be quick even though it now looks through every schedule,
so that finding an event by a session name does not make the list slow.

## Acceptance Criteria

From `epics.md` "Story 18.1" (PRD FR172, AD-77, AD-71 as amended). Numbered here so tasks can cite them.

1. **Given** a query condition with the leaf `textSearch` `contains` a word, **then** the API returns every visible event whose name, location, any schedule name or any schedule performer contains it, ignoring case, including schedules that are not the main one; an event is returned once (AD-77 rule 2).
2. **And** for a word of three characters or more the server answers the leaf as `events.id = ANY (ARRAY(...))` over a `UNION ALL` of two id selects, one over `events` (name, location) and one over `schedules` (title, performers), never an `OR` across the two tables, so each trigram index can be used; a shorter word, which no trigram index can answer, is an `OR` on the event name and location plus one `EXISTS` over the event's schedules. Both shapes return the same events *(amended by the owner, 2027-01-02, after timings on a copy of production data)*.
3. **And** a migration adds `pg_trgm` GIN indexes on `events.location`, `schedules.title` and the schedule performers (an `IMMUTABLE` function joining the array with a line break); `events.event_name` already has one. The query uses the indexed expressions (AD-77 rules 3 and 4).
4. **And** every field map that serves events answers `textSearch`, with a test that fails for one that does not, because an unknown field is dropped silently and would match everything.
5. **And** everything the old name, performers and location condition matched is still matched (parity test), and a negated leaf keeps events with no location.
6. **And** `explain-events-queries.ts` shows the indexes used by the real list query; the measured times for a rare, a common and a two-character word are written in the Completion Notes.
7. **And** nothing a current client sends changes its result.
8. **And** the same migration adds `schedules.title` to the `schedules` UPDATE trigger of the catalogue version and to `CATALOGUE_CHANGE_COLUMNS` (AD-71 rule 5 as amended by the owner, 2026-12-31). The `textSearch` field-map entry exposes the columns it reads, or `catalogue-version.columns.test.ts` calls its descriptor with a sample value and walks the SQL it returns, so the column test sees `schedules.title` (a `matchCondition` closure is invisible to it today) *(readiness G3-1)*.

## Tasks / Subtasks

- [x] Task 1: Migration `0121_*` (AC: 3, 8)
  - [x] 1.1 Run `git fetch origin master`, merge it, check no other open pull request added a migration, then `pnpm run generate --custom --name=keyword_search_indexes` in `packages/database` (never hand-set the journal `when`).
  - [x] 1.2 Write the SQL (see "Migration" below): `pg_trgm` and the `search_path` line, the function, three indexes, the recreated `trg_schedules_catalogue_update` with `title`.
  - [x] 1.3 Migration test in `packages/database` or `apps/backend` (style of `scout-tables.schema.test.ts`): index names, partial predicates and function volatility read from `pg_indexes` and `pg_proc`.
- [x] Task 2: The leaf in SQL (AC: 1, 2, 4, 7)
  - [x] 2.1 `packages/graphql-select/drizzle-where.ts`: a descriptor that answers `contains` (see "Descriptor design"); tests in `drizzle-where.test.ts`.
  - [x] 2.2 New `apps/backend/src/lib/events/event-text-search.ts` builds the `UNION` SQL; `buildEventFieldMap` gets the `textSearch` entry and the `excludesDeletedEvents` input; the three call sites pass it (see "Current code state").
- [x] Task 3: Catalogue version (AC: 8)
  - [x] 3.1 Add `title` to `CATALOGUE_CHANGE_COLUMNS.schedules`; extend `catalogue-version.columns.test.ts` so it walks `textSearch` (see "Column test").
  - [x] 3.2 Spine: AD-71 rule 5 list gains `title` and the "Planned amendment" paragraph is marked built for 18.1's part; AD-77 notes the server half built (Story 18.1), the builder half still planned (18.2).
- [x] Task 4: Tests (AC: 1, 2, 4, 5, 7), see "Testing Requirements".
- [x] Task 5: Cost evidence (AC: 6): add the three scenarios to `apps/backend/src/explain-events-queries.ts`, run on a `seed:volume` database, write the measured times and the plans' index names in Completion Notes, run `seed:volume:clean` afterwards.
- [x] Task 6: Docs and closing (AC: 3, 8): `docs/infrastructure/3-database.md` (new indexes and function, beside the `idx_events_series_key_trgm` line), `CLAUDE.md` section 8 check (write `Legal docs: no change` in Completion Notes), `python3 scripts/story-size-check.py` on this file.

## Dev Notes

### Planned-changes block and read-before-edit list

`project-context.md` block "Planned changes in flight: Epic 11 and Epic 12" applies: this story touches the list query (`Query.events`). Nothing in it contradicts the plan (no sort, temporal, highlight, card or extraction change). Area rules read: `backend-database.md` (BD-09 to BD-14, BD-27), `security.md` (no new public field; nothing to add), `testing.md` (row-count ratchet, time in tests). Read in full before editing (all are UPDATE files): `apps/backend/src/lib/events/event-list-conditions.ts`, `packages/graphql-select/drizzle-where.ts`, `apps/backend/src/lib/events/catalogue-version.ts`, `apps/backend/src/lib/events/catalogue-version.columns.test.ts`, `apps/backend/src/explain-events-queries.ts`, `apps/backend/src/schema/resolver-modules/events.ts` (the `events` resolver, lines ~411 to 760), `apps/backend/src/lib/discovery/read-pipeline.ts`.

### Current code state, what this story changes, what must be preserved

- **Today's keyword.** `buildKeywordCondition` and `buildSearchCondition` (`packages/domain/src/events/buildEventsQueryCondition.ts`) build an `or` of three leaves `eventName`, `performers`, `location` (`contains`). `eventName` and `location` compile to `ilike(column, '%v%')` (wildcards `%` and `_` in the word are **not** escaped today). `performers` maps to the **joined main** schedule row (`mainSchedulesOnly`, `leftJoin`) and compiles to `EXISTS (SELECT 1 FROM unnest(performers) elem WHERE elem ILIKE '%v%')`. **This story does not touch those builders**: 18.2 switches them to the new leaf. Old leaves stay valid (AC 7, AD-77 rule 5).
- **One field map.** `buildEventFieldMap({ userId, pastCutoff })` in `event-list-conditions.ts` is the only map. Callers: the `events` resolver (`events.ts` ~line 640), `lib/discovery/read-pipeline.ts` (`buildPipelineConditions`, which ANDs `activeOnly(events)`), `lib/discovery/read-view-history.ts` (no keyword, no change needed). `buildDrizzleWhere` (`packages/graphql-select/drizzle-where.ts`) **drops an unmapped field silently** (returns `undefined`, the group then matches everything). `QueryCondition.field` is a free `string`, and the GraphQL input has no field whitelist.
- **`matchCondition` descriptors** answer `eq`, `ne`, `in`, `notIn` only; `contains` returns `undefined` for them (dropped). A descriptor is a closure, so `catalogue-version.columns.test.ts` (`collectColumns` walks Column, SQL chunks, arrays and plain objects only) cannot see its columns.
- **Negation.** A `not` group compiles to `NOT COALESCE(<children ANDed>, false)`. With the leaf `events.id IN (...)` the result is never `NULL`, so an event with no location is kept by a negated leaf. Spine AD-77 rule 6 says the old OR left such events out; write the parity test against the real old condition and record in the test what the old negated form did (do not assume).
- **Soft-deleted events.** `events.event_name` has the partial index `idx_events_event_name_trgm ... WHERE deleted_at IS NULL` (0065); the new `events.location` index is partial too. The `events` resolver ANDs `activeOnly(events)` unless `includeSoftDeleted` (moderator) or `includeMyArchived` (which reads deleted events on purpose). Preserve both.
- **Preserve:** the default order and its `events.id` last key (BD-13, BD-27), the visibility conditions, the Discovery read, the count statements, `catalogueVersion` read order (AD-71 rule 7), query count of the `events` resolver (BD-09: this story adds **no** query; the leaf is one `WHERE` fragment).

### Design decisions already taken (do not reopen; ask the owner before changing any)

1. **Leaf name and shape:** `{ field: 'textSearch', operator: 'contains', value: '<word>' }`. Only `contains` is answered. Other operators on it follow the existing descriptor precedent (`default: return undefined`); negation is done by the `not` group.
2. **Descriptor design.** Add an optional descriptor key to `drizzle-where.ts`: `containsCondition: (text: string) => SQL` (generic, no app knowledge; same dependency-injection shape as `matchCondition`). For `operator === 'contains'` it returns `containsCondition(value)` when `value` is a string with non-blank content after trimming, and `sql\`false\`` for a non-string or blank value (fail closed, not a silent match-all; no current client sends either, AC 7). The descriptor object for `textSearch` is built by one function in `event-text-search.ts`. Because the column test cannot see a closure, **the descriptor also carries `columns: [events.eventName, events.location, schedules.title, schedules.performers]`** (an array of Drizzle columns; `collectColumns` already walks arrays and plain objects, so the test sees the four columns without any special case). A unit test in `event-text-search.test.ts` asserts `columns` equals the set of columns that the rendered SQL of `containsCondition('x')` names (so the list cannot drift from the SQL). If the dev prefers the second option of AC 8 (call the descriptor with a sample value and walk the returned SQL) that is also accepted, but one of the two must exist and be proven by a test that fails when a part's column is removed.
3. **SQL shape (AD-77 rule 2). Superseded on 2027-01-02: AC 2 as amended and the spine give the built shape.** `events.id IN (SELECT id FROM events WHERE <name ILIKE> [AND deleted_at IS NULL] UNION SELECT id FROM events WHERE <location ILIKE> [AND deleted_at IS NULL] UNION SELECT event_id FROM schedules WHERE title ILIKE UNION SELECT event_id FROM schedules WHERE public.schedule_performers_search_text(performers) ILIKE)`. Use `UNION` (not `UNION ALL`, not `OR`). The ILIKE pattern is `%value%` as one bound parameter, **wildcards not escaped** (parity with today; escaping is a behaviour change and is out of scope). Inside the subqueries give the `events` table an alias so the inner columns never shadow the outer `events.id`.
4. **Partial-index predicate (AD-77 rule 4).** `buildEventFieldMap` gains an optional input `excludesDeletedEvents: boolean`, **default `false`** (fail-safe: no predicate, correct, index not used for the event columns). When `true`, the two event-column selects add `deleted_at IS NULL` (use `activeOnly` on the aliased table or the same literal predicate as the index). Call sites: the `events` resolver passes `includeMyArchived !== true && includeSoftDeleted !== true`; `buildPipelineConditions` passes `true` (it ANDs `activeOnly(events)`); `read-view-history.ts` needs nothing. The schedule selects have no predicate (`schedules` has no `deleted_at`).
5. **Line break in the value.** The performers index joins names with `E'\n'`, so a keyword holding a line break could match across two names. The server therefore replaces every run of `\r` and `\n` in the value by one space before building the parts, for all four parts alike (a name or location with a literal line break is not realistic). Test it.
6. **No new endpoint, no new GraphQL field, no client change** (AD-1, AD-2, AD-77). The leaf travels through the existing `Query.events(query:)` condition input and through the Discovery pipeline's `extraCondition`.
7. **No analytics event, no i18n key, no UI, no state, no loader, no SETUP_WALKTHROUGH change** (no new external service). No reusable UI or domain mechanism: the SQL is DB-coupled, so it lives in `apps/backend` (project-context Code Organization: not in `packages/domain`); the generic descriptor hook lives in `packages/graphql-select`, which is already backend-only.

### Migration (`packages/database/migrations/0121_*.sql`, AC 3 and 8)

Hand-written, in the style of 0065 and 0106 (the `search_path` line is needed so the unqualified `gin_trgm_ops` resolves on Supabase, where `pg_trgm` lives in `extensions`), `--> statement-breakpoint` between statements, `CREATE ... IF NOT EXISTS` / `CREATE OR REPLACE` so it can be re-run:

- `CREATE EXTENSION IF NOT EXISTS pg_trgm; SET LOCAL search_path TO public, extensions;` ... `RESET search_path;`
- `CREATE OR REPLACE FUNCTION public.schedule_performers_search_text(text[]) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT pg_catalog.array_to_string($1, E'\n') $$;` (`array_to_string` is only `STABLE`, so the wrapper is what makes the expression indexable; every name is schema-qualified). No `REVOKE`: restricted writer roles (`dedup_review_apply`, data-script writer, Ingestor role) must keep `EXECUTE` through `PUBLIC` because they maintain the index when they write `schedules`. If inlining of the SQL function stops the planner from matching the index expression, switch the body to `LANGUAGE plpgsql IMMUTABLE` and say so in Completion Notes; the EXPLAIN proves which one works.
- `idx_events_location_trgm` on `events USING gin (location gin_trgm_ops) WHERE deleted_at IS NULL`.
- `idx_schedules_title_trgm` on `schedules USING gin (title gin_trgm_ops)`.
- `idx_schedules_performers_trgm` on `schedules USING gin (public.schedule_performers_search_text(performers) gin_trgm_ops)`.
- `DROP TRIGGER IF EXISTS trg_schedules_catalogue_update ...; CREATE TRIGGER ... AFTER UPDATE OF <the 0116 list>, title ON public.schedules ... WHEN ((OLD.<list>, OLD.title) IS DISTINCT FROM (NEW.<list>, NEW.title)) EXECUTE FUNCTION public.record_event_catalogue_change();` Copy the 0116 list, add `title` at the end. The other four triggers are not touched.
- `schema.ts`: the three indexes and the function cannot be expressed by drizzle-kit 0.21 (partial predicate, operator class, expression); follow the 0106 and 0120 precedent (comment in the migration, none in `schema.ts` unless the snapshot check requires it; run `drizzle-kit generate` afterwards and make sure it reports no schema change).
- **Build cost.** `CREATE INDEX` without `CONCURRENTLY` blocks writes to `events` and `schedules` while it runs (a migration runs in a transaction, so `CONCURRENTLY` is not possible). Measure the build time of the three indexes on the `seed:volume` database and write it in Completion Notes; the migration runs before `deploy-infrastructure` on a push to master (`docs/infrastructure/ci-pipeline.md`), so no deploy overlaps it. If the time on volume data is more than a few seconds, tell the owner in the pull request description.

### Column test (AC 8)

`catalogue-version.columns.test.ts` walks `SCOUT_CONDITION_FIELDS` (still the nine old fields until 18.2). Add a second list in the test, `EXTRA_READ_FIELDS = ['textSearch']`, walked the same way (assert it exists in the field map, collect its columns into `read` with the source `field textSearch`). Then the existing checks give: `schedules.title` is read, so it must be in `CATALOGUE_CHANGE_COLUMNS` (fails before Task 3.1), and the "no stale name" loop accepts `title`. Add `schedules.title` to the expected names of the "introspection sees" test. The trigger-vs-list test passes only after the migration recreates the trigger with `title` (both `UPDATE OF` and `WHEN` lists). Story 18.2 removes `eventName`, `performers`, `location` from `SCOUT_CONDITION_FIELDS` and moves `textSearch` into it; do not do that here. `EVENT_SEARCH_RULES_VERSION` stays 1 in this story (18.2 raises it).

### Architecture & UX Gate Findings

- **Gate 1 and Gate 3:** sourced from `epic-readiness/epic-18-readiness.md` (swept, 2026-12-31): no gap; finding G3-1 is in the ACs above (AC 8); the two build details (contains in `drizzle-where.ts`, the deleted-events predicate in the field map) are inside this story by the report's own ruling. Lightweight guard: the scope has no new service, entity or infrastructure beyond what the report covered. One detail the report did not name is handled here: the new `IMMUTABLE` function must stay executable by the restricted writer roles (see Migration) and the restricted-role write test of Story 16.3 is re-run.
- **Gate 2:** not applicable, this story has no UI, component or hook.
- New prerequisite stories: none. `sprint-status.yaml` gets no new key.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: no mismatch. `schedules.title` is `text` (nullable), `schedules.performers` is `text[]` (nullable), `events.event_name` `text not null`, `events.location` `text` (nullable). The leaf value is a string in the existing condition input.
- Impacted: DB (three indexes, one function, one trigger recreated), backend SQL, `CATALOGUE_CHANGE_COLUMNS`. No GraphQL schema change, no `shared-types` change, no generated-type change.
- Required DB migration: `0121_*` above (Drizzle-kit generated custom SQL file, checked in; journal entry generated, never hand-set; `migrations-journal-order.ratchet.test.ts` must pass).
- Required TypeScript changes: the `FieldColumnMap` type is already `any`-valued; add the `containsCondition` key to the descriptor reading code only.
- Backward compatibility and rollout: additive. Old leaves unchanged. Deploy order: API (this story) first, Story 18.2 after this deploy is green. `NULL` title, `NULL` performers and `NULL` location never match and never error (`ILIKE` on `NULL` is `NULL`, `array_to_string(NULL)` is `NULL`).
- Verification: migration test, parity test, column test, EXPLAIN evidence.

### Package boundaries

`apps/backend` and `packages/graphql-select` only (+ `packages/database` migration). No `packages/domain` change (no pure logic is added; the builders are 18.2's). No zod, no React, no web package touched.

### Previous story intelligence

- **Story 16.3 (done)** is the precedent for this migration and this column test: hand-appended trigger SQL, `migrations-journal-order` ratchet, `pg_trigger` reads with `pg_get_triggerdef`, restricted-role write test (rerun it after the trigger change), one-migration rule. Its Dev Notes call a column the Scout conditions read "an AD-71 rule 5 change: ask the owner"; here the owner already decided (2026-12-31, decisions file of batch `s-C27`), so the amendment is applied without asking.
- **Story 16.2 (done)** recorded `EXPLAIN` before and after on 30,000 events; follow the same habit (AC 6).
- **Stories 13.2 and 13.4 (backlog)** also edit `event-list-conditions.ts` and raise `EVENT_SEARCH_RULES_VERSION`; expect merge conflicts only (readiness G3-4). Merge `origin/master` before the pull request.
- Latest commits on master at creation: `a0e9eeb` (PR 618, remote ports), `374bd5c`, `afad640`. Newest migration is `0120_event_groups`.

### Latest technical information

No new library. Drizzle ORM `^0.30.10`, drizzle-kit `^0.21.2` (no partial indexes, operator classes, functions or triggers in generated output). PostgreSQL: `pg_trgm` GIN serves `ILIKE '%x%'` only for a term of three or more characters; shorter terms fall back to a scan (AD-77 cost note: accepted, no special case). A `UNION` of separate selects lets each part use its own index; an `OR` across tables does not (measured in the spine). The pooler runs with `prepare: false`, so the pattern is a bound text parameter; the EXPLAIN script replays captured statements with their parameters.

### Project Structure Notes

New: `apps/backend/src/lib/events/event-text-search.ts` (+ `.test.ts`), migration `0121_*`. Changed: `event-list-conditions.ts`, `events.ts` (one argument), `read-pipeline.ts` (one argument), `drizzle-where.ts` (+ test), `catalogue-version.ts`, `catalogue-version.columns.test.ts`, `explain-events-queries.ts`, spine, `docs/infrastructure/3-database.md`.

### References

- `epics.md` Epic 18, Story 18.1; `epic-readiness/epic-18-readiness.md` (Gate 1, Gate 3 G3-1); spine AD-77, AD-71 (rule 5 and its planned amendment), AD-8; PRD 3.25 (FR172); `docs/infrastructure/ci-pipeline.md`, `3-database.md`; Story 16.3 file.

## Global Rules References

- [x] `_bmad-output/project-context.md` and area files `backend-database.md` (BD-09 to BD-14, BD-27), `security.md`, `testing.md`
- [x] `_bmad-output/planning-artifacts/story-content-structure.md`
- [x] Architecture spine AD-77, AD-71, AD-8 (soft delete), AD-1/AD-2 (single query endpoint)
- [x] `docs/infrastructure/index.md`, `ci-pipeline.md`, `3-database.md`
- [x] `CLAUDE.md` sections 6 (status pull request), 7 (no preview branch needed), 8 (legal docs)

## Implementation Plan (Rule-Compliant)

### File Change Plan

| File | Change |
| --- | --- |
| `packages/database/migrations/0121_*.sql`, `meta/_journal.json`, snapshot | function, three indexes, trigger recreated with `title` |
| `packages/graphql-select/drizzle-where.ts`, `drizzle-where.test.ts` | `containsCondition` descriptor key |
| `apps/backend/src/lib/events/event-text-search.ts`, `.test.ts` | the `UNION` SQL, descriptor builder, line-break rule |
| `apps/backend/src/lib/events/event-list-conditions.ts`, `.test.ts` | `textSearch` entry, `excludesDeletedEvents` input |
| `apps/backend/src/schema/resolver-modules/events.ts`, `lib/discovery/read-pipeline.ts` | pass `excludesDeletedEvents` |
| `apps/backend/src/lib/events/catalogue-version.ts`, `catalogue-version.columns.test.ts` | `title`; `textSearch` walked |
| `apps/backend/src/lib/events/event-text-search.*.test.ts` (DB-backed) | behaviour, parity, negation, ratchet |
| `apps/backend/src/explain-events-queries.ts` | three keyword scenarios |
| spine AD-71 and AD-77, `docs/infrastructure/3-database.md` | status and index notes |

### Rule Mapping

BD-12 (indexes on searched columns) -> three GIN indexes. BD-13 (hottest endpoint, no new secondary query, order ends in `events.id`) -> one `WHERE` fragment, order untouched, EXPLAIN evidence. BD-09 -> no new query; resolver query count test unchanged. AD-8 / invariants lint -> use `activeOnly`, never a hand-written `isNull(deletedAt)`. AD-71 rule 5 -> `title` in list and trigger. Testing rules -> row-count ratchet (tests that create events or schedules delete them), fixed clocks, 100% domain coverage unaffected (no domain change).

### Verification Plan

`pnpm --filter @festgrid/graphql-select test`, `pnpm --filter backend test` (through the row-count ratchet), `pnpm --filter backend lint` (including `lint:invariants`), type checks of touched packages, `drizzle-kit generate` reports no schema change, EXPLAIN run on `seed:volume` data.

## Pre-Coding Approval Gate

- [x] Scope confirmation: API only, leaf + indexes + catalogue `title`; builders and Scout fields are 18.2's
- [x] Architecture and boundary confirmation: SQL in `apps/backend`, generic hook in `graphql-select`, nothing in `packages/domain`
- [x] Testing plan confirmation: section below
- [x] Human approval state: approved by delegate: decider on 2027-01-02 (decisions file of batch `s-C27`, "For every story in this batch")

## Testing Requirements

- **`drizzle-where.test.ts` (`tsx --test`):** `containsCondition` called for `contains`; blank, non-string and array values give `false`; other operators give `undefined`; a descriptor without the key behaves as before.
- **`event-text-search.test.ts`:** rendered SQL (via `PgDialect`) has one `UNION`, four selects, no top-level `OR`; the `columns` list equals the columns named in the SQL; `excludesDeletedEvents` true adds the predicate to exactly the two event selects; a line break in the value becomes one space; `%` and `_` are passed through (parity).
- **DB-backed behaviour (AC 1, 5, 7):** seeded events with fictional unique values (clean up what you create): match by event name, by location, by the title of a **non-main** schedule, by a performer of a **non-main** schedule, by a schedule that is not an event day; an event with two matching schedules is returned once; case-insensitive; `NULL` title/performers/location do not error. Through `Query.events` and through `buildPipelineConditions`, and for `includeSoftDeleted` and `includeMyArchived` (a deleted event matches by name or location there, and not in the default view).
- **Parity (AC 5, 7):** over the same fixtures run the old `or` of `eventName`, `performers`, `location` and the new leaf through `buildDrizzleWhere` and the real field map; the new set contains the whole old set. Negated leaf: the event with no location is returned; write down in the test what the old negated form did.
- **Field maps (AC 4):** `buildEventFieldMap` under both `userId` values and both `excludesDeletedEvents` values has `textSearch`, and a sample leaf compiles to SQL (not `undefined`); a source-scan ratchet (`lib/test-support/source-scan.ts`) fails when a non-test file calls `buildDrizzleWhere(` with a field map that does not come from `buildEventFieldMap` (new map defined elsewhere); a canary proves the check fails for a map with no `textSearch`.
- **Migration:** function is `IMMUTABLE`; the three indexes exist with the partial predicate on the event column index; the recreated trigger lists `title` in both places; the 16.3 restricted-role write test still passes (a role without the owner's rights can insert and update a schedule title and performers).
- **Column test:** as in "Column test"; plus the existing "can fail" helper test gains a case for `schedules.title`.
- **Unhappy path:** a non-string or blank leaf value matches nothing (no silent match-all).
- **Cost (AC 6):** see Task 5. Failing to see an index in the plan of the real list query is a defect, not a note.

## Deliverables Checklist

- [x] Migration + journal + snapshot
- [x] `containsCondition` + `event-text-search.ts` + field map entry
- [x] Catalogue list and column test
- [x] Tests above, all green through the row-count ratchet
- [x] EXPLAIN evidence and three timings in Completion Notes; index build time
- [x] Spine AD-71 and AD-77 updated, `3-database.md` updated
- [x] `Legal docs: no change` recorded (no new personal data, vendor, cookie, retention or user-facing behaviour: the API matches more events for words the user already types)
- [x] Story file within 40 KB

## Out of Scope

- The keyword builders, `SCOUT_CONDITION_FIELDS`, `EVENT_SEARCH_RULES_VERSION` raise, the placeholder text, end-to-end specs: Story 18.2.
- Escaping `%` and `_` in the word; special handling of one- or two-character words (AD-77: accepted).
- Web, UI, analytics, i18n, Scout tables, the widget.

## Definition of Done

- All 8 ACs satisfied and shown by tests or Completion Notes evidence.
- Required tests pass; lint (with `lint:invariants`) and type checks pass for touched packages; `drizzle-kit generate` reports no pending change.
- Code pull request opened from `claude/s-C27` (not merged by the session); the deploy of this API is the condition for merging 18.2.

## Completion Status

Done. All 8 ACs shown by tests or by the evidence in Completion Notes.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5

### Debug Log References

`story-records/18-1-answer-a-text-search-over-every-schedule-name-and-performer.md`

### Completion Notes List

- Migration `0121_keyword_search_indexes.sql`: `pg_trgm`, `IMMUTABLE PARALLEL SAFE` SQL function (inlining works, no plpgsql needed), three GIN indexes, trigger recreated with `title`. `drizzle-kit generate`: no schema change.
- `containsCondition` hook in `drizzle-where.ts` (blank/non-string value gives `false`); `event-text-search.ts` builds the `UNION`; the descriptor carries `columns` (test proves it equals the SQL's columns). `excludesDeletedEvents` passed by the resolver and `buildPipelineConditions`.
- Deviation recorded: `events.location` is `NOT NULL` in the schema (story text said nullable); "no location" is `''`. Negated leaf keeps it; the old negated form did too (recorded in the parity test).
- EXPLAIN (30,012 events, 41,948 schedules): rare word "cancellation" main select 7.9 ms, all four trigram indexes used (0.5 ms for the id set); common word "event" 704 ms (planner chooses Seq Scan on events, the word is in almost every name); two-character word "ev" 797 ms (no trigram, accepted by AD-77). Index build on volume data: 89 + 44 + 102 ms. Volume rows cleaned.
- Verification: tests via `run-check.ts --kind test` pass except 51 `[infrastructure]` tests that need prod deploy env variables (SUPABASE_URL, FIREBASE_*, SES_*), not touched by this story; lint and build pass. `packages/database` catalogue test adjusted (`title` is now a listed column).
- Not built as an HTTP-level `Query.events` test: the leaf is tested through the real field map with `activeOnly`, `includeDeleted` and `buildPipelineConditions`.
- Legal docs: no change
- AC 6 baseline (2027-01-02, `seed:volume` about 30,000 events, main select, limit 20, median of 3 runs; old `or` of eventName/performers/location vs new leaf): rare word 230 ms vs 0.5 ms; common word 476 ms vs 735 ms (Seq Scan on `events`); two-character word 470 ms vs 800 ms. The leaf as first built was about 1.5x and 1.7x slower for common and short words; the owner asked for an optimisation first (done, next entry). Volume rows cleaned.
- Optimisation (C27, 2027-01-02; details in the record file): the leaf is now `events.id = ANY (ARRAY(<event name/location> UNION ALL <schedule title/performers>))` for a word of 3+ characters and `name OR location OR EXISTS (schedules)` for 1 to 2 characters; same rows (130 comparisons), no API or behaviour change. Main select on 30,000 events, old leaves vs new: common word 414-423 vs 330-336 ms, two-character word 413-449 vs 415-448 ms (equal), rare word 213-228 vs 0.5 ms; count 174-189 vs 163-170 ms (common, short), 0.3 ms (rare). Owner's decision (2027-01-02): keep this shape and amend AC 2 and AD-77 (done). Wording as first proposed: rule 2 "... answers it as a set of event ids from one select per searched part (`events.id = ANY (ARRAY(select event ids UNION ALL select schedule event ids))` for a word of three characters or more, so each trigram index answers its own select; for a shorter word, `OR` on the event columns and one `EXISTS` over its schedules, as no index can answer it); never an `OR` across the two tables for a word that an index can answer." Cost paragraph: replace by the numbers above (common and short words are no longer slower than the old leaves).

### File List

- packages/database/migrations/0121_keyword_search_indexes.sql
- packages/database/migrations/meta/0121_snapshot.json
- packages/database/migrations/meta/_journal.json
- packages/database/event-catalogue-changes.schema.test.ts
- packages/graphql-select/drizzle-where.ts
- packages/graphql-select/drizzle-where.test.ts
- apps/backend/src/lib/events/event-text-search.ts
- apps/backend/src/lib/events/event-text-search.test.ts
- apps/backend/src/lib/events/event-text-search.db.test.ts
- apps/backend/src/lib/events/event-list-conditions.ts
- apps/backend/src/lib/events/catalogue-version.ts
- apps/backend/src/lib/events/catalogue-version.columns.test.ts
- apps/backend/src/lib/discovery/read-pipeline.ts
- apps/backend/src/schema/resolver-modules/events.ts
- apps/backend/src/explain-events-queries.ts
- _bmad-output/planning-artifacts/festgrid-architecture-spine.md
- docs/infrastructure/3-database.md
- _bmad-output/implementation-artifacts/sprint-status.yaml
- _bmad-output/implementation-artifacts/story-records/18-1-answer-a-text-search-over-every-schedule-name-and-performer.md

## Change Log

- 2027-01-02: Story 18.1 implemented (server `textSearch` leaf, trigram indexes, `title` in the catalogue trigger and list); status review.

### Review Findings

Code review 2027-01-02 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; 0 decision-needed, 5 patch, 0 defer, 13 dismissed). Reasoning and dismissed items: `story-records/`.

- [x] [Review][Patch] Restricted-role write test not extended: AC 3/gate asks a role without owner rights to insert and update a schedule `title` and `performers` (the `PUBLIC` execute on the new function is untested) [packages/database/event-catalogue-changes.schema.test.ts:189]
- [x] [Review][Patch] Trigger assertion too loose: `old\.title` alternation matches any mention; assert `title` in the `UPDATE OF` list and in both OLD and NEW tuples of `WHEN` (AC 8) [apps/backend/src/lib/events/event-text-search.db.test.ts:272]
- [x] [Review][Patch] Parity test comment wrong: `events.location` is NOT NULL, so with `''` the old OR is `false`, not `NULL`; fix the recorded mechanism [apps/backend/src/lib/events/event-text-search.db.test.ts:253]
- [x] [Review][Patch] Fixture cleanup registered after the inserts: a failing insert leaves rows and breaks the row-count ratchet; register `t.after` (prefix delete) before inserting [apps/backend/src/lib/events/event-text-search.db.test.ts:175]
- [x] [Review][Patch] AC 6 evidence: common word (704 ms, Seq Scan on `events`) has no baseline; record the old `or` leaves' time for the same word and the plan's index names in Completion Notes [story file, Completion Notes]
