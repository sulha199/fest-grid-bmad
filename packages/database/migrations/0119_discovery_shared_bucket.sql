-- Discovery rotation (spec-discovery-rotation, FR154): the shared discovery list holds every event of the 60-day window, one shared row per
-- area. Hand-edited like 0114 (drizzle-kit drops CHECKs and partial unique indexes): everything below the three ADD COLUMN lines is not in
-- the generated output. Adding columns with a constant default rewrites no table on PostgreSQL 11+; `discovery_buckets` is small.
ALTER TABLE "discovery_buckets" ADD COLUMN "area_key" text DEFAULT 'all' NOT NULL;--> statement-breakpoint
ALTER TABLE "discovery_buckets" ADD COLUMN "soon_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "discovery_buckets" ADD COLUMN "day_added" integer[] DEFAULT '{0,0,0}'::integer[] NOT NULL;--> statement-breakpoint
-- A shared row (user_id IS NULL) holds at most 2,000 ids per list, a user's row still at most 600.
ALTER TABLE "discovery_buckets" DROP CONSTRAINT "discovery_buckets_anytime_ids_max_check";--> statement-breakpoint
ALTER TABLE "discovery_buckets" DROP CONSTRAINT "discovery_buckets_today_ids_max_check";--> statement-breakpoint
ALTER TABLE "discovery_buckets" DROP CONSTRAINT "discovery_buckets_next7_ids_max_check";--> statement-breakpoint
ALTER TABLE "discovery_buckets" ADD CONSTRAINT "discovery_buckets_anytime_ids_max_check" CHECK (cardinality("anytime_ids") <= CASE WHEN "user_id" IS NULL THEN 2000 ELSE 600 END);--> statement-breakpoint
ALTER TABLE "discovery_buckets" ADD CONSTRAINT "discovery_buckets_today_ids_max_check" CHECK (cardinality("today_ids") <= CASE WHEN "user_id" IS NULL THEN 2000 ELSE 600 END);--> statement-breakpoint
ALTER TABLE "discovery_buckets" ADD CONSTRAINT "discovery_buckets_next7_ids_max_check" CHECK (cardinality("next7_ids") <= CASE WHEN "user_id" IS NULL THEN 2000 ELSE 600 END);--> statement-breakpoint
ALTER TABLE "discovery_buckets" ADD CONSTRAINT "discovery_buckets_soon_ids_max_check" CHECK (cardinality("soon_ids") <= 2000);--> statement-breakpoint
ALTER TABLE "discovery_buckets" ADD CONSTRAINT "discovery_buckets_day_added_check" CHECK (cardinality("day_added") = 3);--> statement-breakpoint
-- One shared row per area. The API writes it with ON CONFLICT (area_key) WHERE user_id IS NULL.
-- "discovery_buckets_one_anonymous_idx" of 0114 stays on purpose: the previous API writes with ON CONFLICT ((1)) and still runs while this
-- migration is applied (and after an API rollback). While it stays, only one shared row can exist; a later release drops it before any
-- second area is written (deferred-work.md, IDEA-261230-ig4).
CREATE UNIQUE INDEX IF NOT EXISTS "discovery_buckets_one_shared_per_area_idx" ON "discovery_buckets" ("area_key") WHERE "user_id" IS NULL;
