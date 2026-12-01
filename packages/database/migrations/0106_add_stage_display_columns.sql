ALTER TABLE "events" ADD COLUMN "prizes" text[];--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "promos" text[];--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "inclusions" text[];--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "is_free" boolean;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "highlight" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "highlight_rules_version" integer;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "core_event_name" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "activity_type" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "price_tiers" jsonb;--> statement-breakpoint
-- Hand-edited (Story 11.3): stage and stage_source are text with a CHECK on the closed list, not Postgres enums (owner, 2026-11-30).
-- A constant default plus NOT NULL does not rewrite the table on Postgres 11+.
ALTER TABLE "schedules" ADD COLUMN "stage" text DEFAULT 'event' NOT NULL CONSTRAINT "schedules_stage_check" CHECK ("stage" IN ('event','registration','submission','announcement','preparation','other'));--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "stage_source" text DEFAULT 'default' NOT NULL CONSTRAINT "schedules_stage_source_check" CHECK ("stage_source" IN ('default','model','rule_v2','moderator'));--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "is_display" boolean DEFAULT true NOT NULL;--> statement-breakpoint
-- Hand-written from here (AD-58 Rule 3): drizzle-kit 0.21 has no generated-column or expression-index support, so the snapshot shows
-- the three display columns as plain columns (same accepted gap as schedule_event_date_idx in 0055 and idx_events_event_name_trgm in 0065).
-- Adding a STORED generated column rewrites the whole schedules table under ACCESS EXCLUSIVE.
-- A later migration that alters event_start_date, event_end_date, stage or is_display must drop these three columns and the index first.
ALTER TABLE "schedules" ADD COLUMN "display_start_date" date GENERATED ALWAYS AS (
  CASE WHEN "is_display" THEN (CASE WHEN "stage" = 'registration' THEN COALESCE("event_end_date", "event_start_date") ELSE "event_start_date" END) END
) STORED;--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "display_end_date" date GENERATED ALWAYS AS (
  CASE WHEN "is_display" AND "stage" <> 'registration' THEN "event_end_date" END
) STORED;--> statement-breakpoint
ALTER TABLE "schedules" ADD COLUMN "display_is_dummy" boolean GENERATED ALWAYS AS (
  "is_display" AND "stage" NOT IN ('event','other')
) STORED;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "schedule_display_date_idx" ON "schedules" ("event_id", (COALESCE("display_end_date", "display_start_date")), "display_start_date") WHERE "is_display";--> statement-breakpoint
-- Trigram index on events.core_event_name, same shape as idx_events_event_name_trgm (0065): partial, and created after the same
-- search_path line so the unqualified gin_trgm_ops resolves on Supabase (pg_trgm lives in `extensions` there).
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
SET LOCAL search_path TO public, extensions;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_events_core_event_name_trgm" ON "events" USING gin ("core_event_name" gin_trgm_ops) WHERE "deleted_at" IS NULL;--> statement-breakpoint
RESET search_path;
