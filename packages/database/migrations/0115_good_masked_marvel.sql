-- Story 16.1 (Epic 16 Scout, AD-73 rule 6, AD-74 rule 4; scout-shared-contracts.md 3.1 and 3.2): the Scout filter table and the
-- "coming soon" interest table. Hand-edited like 0114, 0112 and 0060 (drizzle-kit 0.21 drops CHECKs, the WHERE of an index and row
-- level security): the CHECK constraints (copied from the contracts), the WHERE of the two partial indexes and ENABLE ROW LEVEL SECURITY
-- below are not in the generated output. Both tables are new and empty: no backfill. No Supabase-only object: plain Postgres 16 runs it.
-- scout_filters_location_check is a CASE on purpose: a CHECK that evaluates to NULL passes, and a CASE with ELSE false cannot.
CREATE TABLE IF NOT EXISTS "feature_interests" (
	"user_id" uuid NOT NULL,
	"feature_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feature_interests_user_id_feature_id_pk" PRIMARY KEY("user_id","feature_id"),
	-- Length only, by design: the closed list of ids is code (COMING_SOON_FEATURES), so a new feature needs no migration.
	CONSTRAINT "feature_interests_feature_id_check" CHECK (char_length("feature_id") BETWEEN 1 AND 64)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "scout_filters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"types" text[] DEFAULT '{}'::text[] NOT NULL,
	"categories" text[] DEFAULT '{}'::text[] NOT NULL,
	"keyword" text,
	"time_window" text,
	"location_kind" text,
	"saved_location_id" uuid,
	"place_label" text,
	"latitude" double precision,
	"longitude" double precision,
	"radius_meters" integer,
	"notification_requested" boolean DEFAULT false NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scout_filters_position_check" CHECK ("position" >= 1),
	CONSTRAINT "scout_filters_keyword_check" CHECK ("keyword" IS NULL OR char_length("keyword") BETWEEN 1 AND 100),
	CONSTRAINT "scout_filters_time_window_check" CHECK ("time_window" IS NULL OR "time_window" IN ('TODAY','NEXT_7_DAYS','THIS_WEEKEND','THIS_MONTH')),
	CONSTRAINT "scout_filters_radius_check" CHECK ("radius_meters" IS NULL OR "radius_meters" BETWEEN 1000 AND 50000),
	CONSTRAINT "scout_filters_place_check" CHECK (
	  ("place_label" IS NULL OR char_length("place_label") BETWEEN 1 AND 200)
	  AND ("latitude" IS NULL OR "latitude" BETWEEN -90 AND 90)
	  AND ("longitude" IS NULL OR "longitude" BETWEEN -180 AND 180)),
	CONSTRAINT "scout_filters_location_check" CHECK (CASE
	  WHEN "location_kind" IS NULL THEN num_nonnulls("saved_location_id","place_label","latitude","longitude","radius_meters") = 0
	  WHEN "location_kind" = 'CURRENT_POSITION' THEN "radius_meters" IS NOT NULL AND num_nonnulls("saved_location_id","place_label","latitude","longitude") = 0
	  WHEN "location_kind" = 'SAVED_LOCATION' THEN "radius_meters" IS NOT NULL AND num_nonnulls("place_label","latitude","longitude") = 0
	  WHEN "location_kind" = 'PICKED_PLACE' THEN num_nonnulls("place_label","latitude","longitude","radius_meters") = 4 AND "saved_location_id" IS NULL
	  ELSE false END),
	CONSTRAINT "scout_filters_not_empty_check" CHECK (cardinality("types") > 0 OR cardinality("categories") > 0 OR num_nonnulls("keyword","time_window","location_kind") > 0)
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "feature_interests" ADD CONSTRAINT "feature_interests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "scout_filters" ADD CONSTRAINT "scout_filters_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "scout_filters" ADD CONSTRAINT "scout_filters_saved_location_id_user_locations_id_fk" FOREIGN KEY ("saved_location_id") REFERENCES "public"."user_locations"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
-- Partial indexes (AD-8): the filters of a user in order, and the daily sweep's lookup of deleted rows.
CREATE INDEX IF NOT EXISTS "idx_scout_filters_active" ON "scout_filters" ("user_id","position") WHERE "deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_scout_filters_deleted" ON "scout_filters" ("deleted_at") WHERE "deleted_at" IS NOT NULL;
--> statement-breakpoint
-- Server-only tables: RLS on, no policy (migration 0084, 0092, 0114). The API connects as the table owner and bypasses RLS.
ALTER TABLE "scout_filters" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "feature_interests" ENABLE ROW LEVEL SECURITY;
