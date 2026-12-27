-- Story 16.3 (Epic 16 Scout, AD-71; scout-shared-contracts.md 3.3): the change counter of the event catalogue. The CREATE TABLE is
-- drizzle-kit output. Hand-edited like 0115, 0114 and 0060 (drizzle-kit 0.21 drops RLS, functions and triggers): ENABLE ROW LEVEL
-- SECURITY with no policy, the base row (0, 0), the function public.record_event_catalogue_change() with its REVOKE, and the five
-- triggers below are not in the generated output. One migration on purpose (a second `--custom` file would add a second journal entry).
-- No backfill: the version is relative, only equality with an earlier value matters. No Supabase-only object: plain Postgres 16 runs it.
-- The function has no EXCEPTION block on purpose: a handler would open a sub-transaction per row and would turn a missing table into
-- a silently missed change. The column lists of the three UPDATE triggers are AD-71 rule 5 and CATALOGUE_CHANGE_COLUMNS in
-- apps/backend/src/lib/events/catalogue-version.ts (a test compares the two). The generated display_* columns of schedules are not
-- listed: they follow from stage, is_display and the dates. TRUNCATE fires no row trigger; nothing in the app truncates these tables.
CREATE TABLE IF NOT EXISTS "event_catalogue_changes" (
	"xact_id" bigint PRIMARY KEY NOT NULL,
	"n" bigint DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_catalogue_changes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
INSERT INTO "event_catalogue_changes" ("xact_id", "n") VALUES (0, 0) ON CONFLICT ("xact_id") DO NOTHING;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.record_event_catalogue_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  INSERT INTO public.event_catalogue_changes (xact_id, n)
  VALUES (pg_catalog.pg_current_xact_id()::text::bigint, 1) ON CONFLICT (xact_id) DO NOTHING;
  RETURN NULL;
END;
$fn$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.record_event_catalogue_change() FROM PUBLIC;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_events_catalogue_insert_delete ON public.events;
--> statement-breakpoint
CREATE TRIGGER trg_events_catalogue_insert_delete AFTER INSERT OR DELETE ON public.events
FOR EACH ROW EXECUTE FUNCTION public.record_event_catalogue_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_schedules_catalogue_insert_delete ON public.schedules;
--> statement-breakpoint
CREATE TRIGGER trg_schedules_catalogue_insert_delete AFTER INSERT OR DELETE ON public.schedules
FOR EACH ROW EXECUTE FUNCTION public.record_event_catalogue_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_events_catalogue_update ON public.events;
--> statement-breakpoint
CREATE TRIGGER trg_events_catalogue_update AFTER UPDATE OF event_name, location, types, categories, post_id, deleted_at ON public.events
FOR EACH ROW WHEN ((OLD.event_name, OLD.location, OLD.types, OLD.categories, OLD.post_id, OLD.deleted_at) IS DISTINCT FROM (NEW.event_name, NEW.location, NEW.types, NEW.categories, NEW.post_id, NEW.deleted_at))
EXECUTE FUNCTION public.record_event_catalogue_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_schedules_catalogue_update ON public.schedules;
--> statement-breakpoint
CREATE TRIGGER trg_schedules_catalogue_update AFTER UPDATE OF event_id, is_main_schedule, is_display, stage, date_precision, event_start_date, event_end_date, event_start_time, event_end_time, applicable_days_of_week, performers, latitude, longitude, timezone, timezone_status ON public.schedules
FOR EACH ROW WHEN ((OLD.event_id, OLD.is_main_schedule, OLD.is_display, OLD.stage, OLD.date_precision, OLD.event_start_date, OLD.event_end_date, OLD.event_start_time, OLD.event_end_time, OLD.applicable_days_of_week, OLD.performers, OLD.latitude, OLD.longitude, OLD.timezone, OLD.timezone_status) IS DISTINCT FROM (NEW.event_id, NEW.is_main_schedule, NEW.is_display, NEW.stage, NEW.date_precision, NEW.event_start_date, NEW.event_end_date, NEW.event_start_time, NEW.event_end_time, NEW.applicable_days_of_week, NEW.performers, NEW.latitude, NEW.longitude, NEW.timezone, NEW.timezone_status))
EXECUTE FUNCTION public.record_event_catalogue_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_posts_catalogue_update ON public.posts;
--> statement-breakpoint
CREATE TRIGGER trg_posts_catalogue_update AFTER UPDATE OF hashtags ON public.posts
FOR EACH ROW WHEN ((OLD.hashtags) IS DISTINCT FROM (NEW.hashtags))
EXECUTE FUNCTION public.record_event_catalogue_change();
