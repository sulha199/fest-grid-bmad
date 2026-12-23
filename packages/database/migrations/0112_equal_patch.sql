-- Story 11.33 (AD-58 planned amendment 1). Hand-edited like 0106: date_precision is text with a CHECK on the closed list ('day', 'month'),
-- not a Postgres enum. A constant default plus NOT NULL does not rewrite the table on Postgres 11+; the CHECK is validated by one scan
-- under the ADD COLUMN lock. Every existing row becomes 'day'; nothing backfills a 'month'.
-- The three generated display columns (display_start_date, display_end_date, display_is_dummy), schedule_display_date_idx and
-- schedule_display_range_gist_idx do not read this column, so they are NOT dropped or re-created here.
ALTER TABLE "schedules" ADD COLUMN "date_precision" text DEFAULT 'day' NOT NULL CONSTRAINT "schedules_date_precision_check" CHECK ("date_precision" IN ('day','month'));
