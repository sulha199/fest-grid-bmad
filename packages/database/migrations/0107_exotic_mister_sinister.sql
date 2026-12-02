DO $$ BEGIN
 CREATE TYPE "public"."registration_option_source" AS ENUM('CAPTION', 'IMAGE', 'QR');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."registration_option_type" AS ENUM('LINK', 'WHATSAPP', 'PHONE', 'FILE', 'CONTACT');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "registration_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"type" "registration_option_type" NOT NULL,
	"label" text,
	"url" text,
	"phone_e164" text,
	"source" "registration_option_source" NOT NULL,
	"low_confidence" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_merges" ADD COLUMN "repointed_registration_option_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "registration_options" ADD CONSTRAINT "registration_options_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_registration_options_event_id" ON "registration_options" ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "registration_options_event_type_url_unq" ON "registration_options" ("event_id","type","url");
--> statement-breakpoint
-- Server-only table: RLS on, no policy (migration 0084).
ALTER TABLE "registration_options" ENABLE ROW LEVEL SECURITY;
