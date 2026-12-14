-- Hand-edited (Story 11.4, AD-60): typed facts, event tiers, registration audience and participation mode.
-- LOCK: rewrites the `events` table under ACCESS EXCLUSIVE (prizes and promos change type); the generated display columns of Story 11.13 are on
-- `schedules` and are not touched. Nothing wrote `prizes` or `promos` before this story, so the conversion below only keeps a stored string
-- as {"kind":"OTHER","value":<text>} for safety. `ALTER COLUMN ... TYPE ... USING` cannot hold a subquery, so each column is rebuilt.
ALTER TABLE "events" RENAME COLUMN "price_tiers" TO "event_tiers";--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "prizes_jsonb" jsonb;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "promos_jsonb" jsonb;--> statement-breakpoint
UPDATE "events" SET "prizes_jsonb" = COALESCE((SELECT jsonb_agg(jsonb_build_object('kind', 'OTHER', 'value', v)) FROM unnest("prizes") AS v), '[]'::jsonb) WHERE "prizes" IS NOT NULL;--> statement-breakpoint
UPDATE "events" SET "promos_jsonb" = COALESCE((SELECT jsonb_agg(jsonb_build_object('kind', 'OTHER', 'value', v)) FROM unnest("promos") AS v), '[]'::jsonb) WHERE "promos" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "events" DROP COLUMN "prizes";--> statement-breakpoint
ALTER TABLE "events" DROP COLUMN "promos";--> statement-breakpoint
ALTER TABLE "events" RENAME COLUMN "prizes_jsonb" TO "prizes";--> statement-breakpoint
ALTER TABLE "events" RENAME COLUMN "promos_jsonb" TO "promos";--> statement-breakpoint
-- Text with a CHECK on the closed list (the schedules.stage precedent, 0106), nullable: NULL = unknown.
ALTER TABLE "events" ADD COLUMN "registration_audience" text CONSTRAINT "events_registration_audience_check" CHECK ("registration_audience" IN ('PUBLIC','VENDOR','SPONSOR','MIXED'));--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "participation_mode" text CONSTRAINT "events_participation_mode_check" CHECK ("participation_mode" IN ('compete','move','enjoy','learn','spend','other'));
