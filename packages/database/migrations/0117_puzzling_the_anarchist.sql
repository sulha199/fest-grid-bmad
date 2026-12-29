-- Story 17.1 (Epic 17, AD-76, AD-68): the consent record and the default of personalization. Hand-edited like 0115, 0114 and 0060
-- (drizzle-kit 0.21 drops CHECKs, the WHERE of an index and row level security): the two CHECK constraints, the WHERE of the unique index and
-- ENABLE ROW LEVEL SECURITY below are not in the generated output. The table is new and empty: no backfill. Plain Postgres 16 runs it.
-- The data clean-up that goes with the new default is the next migration (0118).
CREATE TABLE IF NOT EXISTS "user_consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"legal_version" integer NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"withdrawn_at" timestamp with time zone,
	-- The closed list mirrors CONSENT_KINDS (packages/domain); a later kind is a new migration. A test pins the two together.
	CONSTRAINT "user_consents_kind_check" CHECK ("kind" IN ('TERMS','PERSONALIZATION')),
	CONSTRAINT "user_consents_legal_version_check" CHECK ("legal_version" >= 1)
);
--> statement-breakpoint
-- AD-68: personalization is off by default. A constant default needs no table rewrite; existing rows are not touched by it (0118 does that).
ALTER TABLE "user_settings" ALTER COLUMN "personalization_enabled" SET DEFAULT false;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "user_consents" ADD CONSTRAINT "user_consents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
-- One active row per user, kind and version (a withdrawn row leaves the index, so a later opt-in can write a new one).
CREATE UNIQUE INDEX IF NOT EXISTS "user_consents_user_kind_version_active_idx" ON "user_consents" ("user_id","kind","legal_version") WHERE "withdrawn_at" IS NULL;--> statement-breakpoint
-- So the cascade of a permanent account delete finds every row, withdrawn ones included, without a scan.
CREATE INDEX IF NOT EXISTS "idx_user_consents_user_id" ON "user_consents" ("user_id");
--> statement-breakpoint
-- Server-only table: RLS on, no policy (migrations 0084, 0092, 0114, 0115). The API connects as the table owner and bypasses RLS.
ALTER TABLE "user_consents" ENABLE ROW LEVEL SECURITY;
