DO $$ BEGIN
 CREATE TYPE "public"."outbound_link_block_kind" AS ENUM('HOST', 'LINK');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "outbound_link_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "outbound_link_block_kind" NOT NULL,
	"host" text,
	"target_id" text,
	"reason" text NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "outbound_link_blocks" ADD CONSTRAINT "outbound_link_blocks_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "outbound_link_blocks_kind_host_unq" ON "outbound_link_blocks" ("kind","host");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "outbound_link_blocks_kind_target_unq" ON "outbound_link_blocks" ("kind","target_id");
--> statement-breakpoint
-- Server-only table: RLS on, no policy (migration 0084).
ALTER TABLE "outbound_link_blocks" ENABLE ROW LEVEL SECURITY;
