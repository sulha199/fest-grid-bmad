-- Story 11.13 (AD-58 Rule 3, AC 15, owner decision 2026-12-01): a partial GiST index over the DISPLAY date range of the rows that count, so the
-- list query's `overlaps` filter (default visibility "Anytime", TODAY, NEXT_7_DAYS) can use an index.
-- The expression matches the SQL `overlaps` builds in packages/graphql-select/drizzle-where.ts (`daterange(display_start_date,
-- COALESCE(display_end_date, display_start_date), '[]')`), and the query states `is_display` so the partial predicate applies.
-- LOCK: a plain CREATE INDEX (not CONCURRENTLY: the migrator runs one transaction) holds a SHARE lock on `schedules`, which blocks writes
-- (not reads) for the duration of the build. The owner accepted this on 2026-12-12 (migration 0106 built schedule_display_date_idx the same way).
-- A later migration that changes event_start_date, event_end_date, stage or is_display must DROP the three display columns,
-- schedule_display_date_idx AND this index first, and re-create them in the same migration (Postgres refuses to alter a column they read).
-- btree_gist is NOT needed: daterange is a range type, which GiST supports natively.
CREATE INDEX IF NOT EXISTS "schedule_display_range_gist_idx"
  ON "schedules" USING gist (daterange("display_start_date", COALESCE("display_end_date", "display_start_date"), '[]'))
  WHERE "is_display";
