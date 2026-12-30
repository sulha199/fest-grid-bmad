-- Story 13.1 part A (Epic 13, AD-63): event groups. Numbered 0120 after the merge of master (0119 is the discovery shared bucket). Hand-edited like 0116 and 0117 (drizzle-kit drops the WHERE of an index and row level
-- security): ENABLE ROW LEVEL SECURITY on event_groups and the three partial indexes below are not in the generated output. All new
-- columns start NULL and no row is backfilled; every detector ships off, so nothing writes event_groups until the owner sets a switch.
-- `event_merges.loser_prior_group_id` has no foreign key on purpose (ids only, like the other journal columns). Plain Postgres 16 runs it.
DO $$ BEGIN
 CREATE TYPE "public"."event_group_kind" AS ENUM('SERIES', 'PROGRAMME', 'ACTIVITY');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."event_group_status" AS ENUM('ACTIVE', 'DISSOLVED');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "event_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" "event_group_kind" NOT NULL,
	"anchor_event_id" uuid,
	"window_start_date" date,
	"window_end_date" date,
	"confidence" double precision NOT NULL,
	"source" text NOT NULL,
	"status" "event_group_status" DEFAULT 'ACTIVE' NOT NULL,
	"reviewed_at" timestamp with time zone,
	"reviewed_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_merges" ADD COLUMN "loser_prior_group_id" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "series_key" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "group_detection_state" text;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_groups" ADD CONSTRAINT "event_groups_anchor_event_id_events_id_fk" FOREIGN KEY ("anchor_event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_groups" ADD CONSTRAINT "event_groups_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_event_groups_anchor_event_id" ON "event_groups" ("anchor_event_id");--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "events" ADD CONSTRAINT "events_group_id_event_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."event_groups"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
-- The review queue: active groups no moderator has reviewed yet (AD-63 Q3).
CREATE INDEX IF NOT EXISTS "idx_event_groups_review_queue" ON "event_groups" ("created_at") WHERE "status" = 'ACTIVE' AND "reviewed_at" IS NULL;--> statement-breakpoint
-- Members of a group, read by group id (the batched member read and the dissolve).
CREATE INDEX IF NOT EXISTS "idx_events_group_id" ON "events" ("group_id") WHERE "group_id" IS NOT NULL;--> statement-breakpoint
-- Cross-account candidates by series key (the form of idx_events_core_event_name_trgm, migration 0106; pg_trgm is installed since 0106).
CREATE INDEX IF NOT EXISTS "idx_events_series_key_trgm" ON "events" USING gin ("series_key" gin_trgm_ops) WHERE "deleted_at" IS NULL AND "series_key" IS NOT NULL;--> statement-breakpoint
-- Server-only table: RLS on, no policy (migrations 0084, 0092, 0114, 0115, 0117). The API connects as the table owner and bypasses RLS.
ALTER TABLE "event_groups" ENABLE ROW LEVEL SECURITY;
