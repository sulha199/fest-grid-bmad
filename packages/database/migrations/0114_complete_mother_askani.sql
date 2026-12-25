-- Story 15.2 (AD-64, AD-66 rule 7, AD-67, AD-68): the Personalized Discovery tables and two user_settings columns. Hand-edited like 0106,
-- 0112 and 0060 (drizzle-kit drops CHECKs, DESC index columns and partial unique indexes): the CHECK constraints, the History index
-- order, the one-anonymous-row index and row level security below are not in the generated output.
-- The two user_settings columns have a constant default and NOT NULL: no table rewrite on PostgreSQL 11+, every existing row reads true.
-- No deleted_at on any of the four tables (AD-68 rule 6: derived or log-like data, deleted for real).
CREATE TABLE IF NOT EXISTS "discovery_buckets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"anytime_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"today_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"next7_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"for_day" date NOT NULL,
	"generated_at" timestamp with time zone NOT NULL,
	"daily_run_at" timestamp with time zone,
	"built_by" text NOT NULL,
	"algo_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discovery_buckets_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "discovery_buckets_anytime_ids_max_check" CHECK (cardinality("anytime_ids") <= 600),
	CONSTRAINT "discovery_buckets_today_ids_max_check" CHECK (cardinality("today_ids") <= 600),
	CONSTRAINT "discovery_buckets_next7_ids_max_check" CHECK (cardinality("next7_ids") <= 600),
	CONSTRAINT "discovery_buckets_built_by_check" CHECK ("built_by" IN ('DAILY','ON_DEMAND','INLINE'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "event_not_interested" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_not_interested_user_id_event_id_unique" UNIQUE("user_id","event_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "event_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"last_viewed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_level" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_views_user_id_event_id_unique" UNIQUE("user_id","event_id"),
	CONSTRAINT "event_views_read_level_check" CHECK ("read_level" BETWEEN 0 AND 2)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_discovery_state" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"open_days" date[] DEFAULT '{}'::date[] NOT NULL,
	"last_opened_at" timestamp with time zone,
	"reset_at" timestamp with time zone,
	"inputs_changed_at" timestamp with time zone,
	"discovered_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"last_on_demand_build_at" timestamp with time zone,
	"on_demand_day" date,
	"on_demand_count" integer DEFAULT 0 NOT NULL,
	"daily_run_failure_day" date,
	"daily_run_failure_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_discovery_state_open_days_max_check" CHECK (cardinality("open_days") <= 7),
	CONSTRAINT "user_discovery_state_discovered_ids_max_check" CHECK (cardinality("discovered_ids") <= 2000),
	CONSTRAINT "user_discovery_state_on_demand_count_check" CHECK ("on_demand_count" >= 0),
	CONSTRAINT "user_discovery_state_daily_run_failure_count_check" CHECK ("daily_run_failure_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "personalization_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "keep_view_history" boolean DEFAULT true NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "discovery_buckets" ADD CONSTRAINT "discovery_buckets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_not_interested" ADD CONSTRAINT "event_not_interested_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_not_interested" ADD CONSTRAINT "event_not_interested_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_views" ADD CONSTRAINT "event_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_views" ADD CONSTRAINT "event_views_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "user_discovery_state" ADD CONSTRAINT "user_discovery_state_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_event_not_interested_user_created" ON "event_not_interested" ("user_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_event_views_user_history" ON "event_views" ("user_id","last_viewed_at" DESC,"event_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_event_views_last_viewed_at" ON "event_views" ("last_viewed_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_event_views_event_id" ON "event_views" ("event_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_event_not_interested_event_id" ON "event_not_interested" ("event_id");
--> statement-breakpoint
-- One anonymous bucket (AD-64 rule 2): a unique constraint on the nullable user_id lets any number of null rows in.
CREATE UNIQUE INDEX IF NOT EXISTS "discovery_buckets_one_anonymous_idx" ON "discovery_buckets" ((1)) WHERE "user_id" IS NULL;
--> statement-breakpoint
-- Server-only tables: RLS on, no policy (migration 0084, 0092). The API connects as the table owner and bypasses RLS.
ALTER TABLE "discovery_buckets" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "user_discovery_state" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "event_views" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "event_not_interested" ENABLE ROW LEVEL SECURITY;
