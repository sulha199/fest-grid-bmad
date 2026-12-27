-- Story 17.1 (Epic 17, AD-68, AD-69 rule 1; owner decision 2026-12-27): personalization is opt-in, so no existing record counts as a recorded
-- opt-in. THIS MIGRATION REMOVES DATA FOR GOOD (user discovery buckets, open days and the discovered record); the owner approved that knowing it
-- (only internal accounts existed). No backup step. It is idempotent: a second run changes nothing. Order matters: the switch first.
-- It touches no other table: not event_views, not event_not_interested, not reset_at, inputs_changed_at or the budget columns.
UPDATE "user_settings" SET "personalization_enabled" = false WHERE "personalization_enabled";--> statement-breakpoint
-- The anonymous bucket (user_id IS NULL) stays.
DELETE FROM "discovery_buckets" WHERE "user_id" IS NOT NULL;--> statement-breakpoint
-- Empty arrays, never NULL (the columns are NOT NULL); the CHECKs on their cardinality hold for empty arrays.
UPDATE "user_discovery_state" SET "open_days" = '{}'::date[], "discovered_ids" = '{}'::uuid[] WHERE cardinality("open_days") > 0 OR cardinality("discovered_ids") > 0;
