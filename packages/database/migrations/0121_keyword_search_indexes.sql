-- Story 18.1 (Epic 18, AD-77 rules 3 and 4, AD-71 rule 5 as amended 2026-12-31): trigram indexes for the keyword search over the event
-- location, every schedule title and every schedule performer, and `title` added to the schedules catalogue UPDATE trigger.
-- Hand-written like 0065, 0106 and 0116 (drizzle-kit 0.21 cannot express a partial predicate, an operator class or an expression index).
-- `events.event_name` already has idx_events_event_name_trgm (0065). The search_path line lets the unqualified gin_trgm_ops resolve on
-- Supabase, where pg_trgm lives in `extensions`. No REVOKE on the function: restricted writer roles maintain the index when they write schedules.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
SET LOCAL search_path TO public, extensions;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.schedule_performers_search_text(text[]) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT pg_catalog.array_to_string($1, E'\n') $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_events_location_trgm" ON "events" USING gin ("location" gin_trgm_ops) WHERE "deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_schedules_title_trgm" ON "schedules" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_schedules_performers_trgm" ON "schedules" USING gin ((public.schedule_performers_search_text("performers")) gin_trgm_ops);--> statement-breakpoint
RESET search_path;--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_schedules_catalogue_update ON public.schedules;--> statement-breakpoint
CREATE TRIGGER trg_schedules_catalogue_update AFTER UPDATE OF event_id, is_main_schedule, is_display, stage, date_precision, event_start_date, event_end_date, event_start_time, event_end_time, applicable_days_of_week, performers, latitude, longitude, timezone, timezone_status, title ON public.schedules
FOR EACH ROW WHEN ((OLD.event_id, OLD.is_main_schedule, OLD.is_display, OLD.stage, OLD.date_precision, OLD.event_start_date, OLD.event_end_date, OLD.event_start_time, OLD.event_end_time, OLD.applicable_days_of_week, OLD.performers, OLD.latitude, OLD.longitude, OLD.timezone, OLD.timezone_status, OLD.title) IS DISTINCT FROM (NEW.event_id, NEW.is_main_schedule, NEW.is_display, NEW.stage, NEW.date_precision, NEW.event_start_date, NEW.event_end_date, NEW.event_start_time, NEW.event_end_time, NEW.applicable_days_of_week, NEW.performers, NEW.latitude, NEW.longitude, NEW.timezone, NEW.timezone_status, NEW.title))
EXECUTE FUNCTION public.record_event_catalogue_change();
