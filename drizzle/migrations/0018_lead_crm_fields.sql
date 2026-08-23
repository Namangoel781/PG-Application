BEGIN;

ALTER TABLE "lead" 
  ADD COLUMN IF NOT EXISTS "temperature" varchar(20) DEFAULT 'warm' NOT NULL,
  ADD COLUMN IF NOT EXISTS "remarks" text,
  ADD COLUMN IF NOT EXISTS "last_contacted_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "last_contacted_by_name" varchar(200),
  ADD COLUMN IF NOT EXISTS "last_contacted_by_user_id" uuid REFERENCES "user_account"("id") ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS "ix_lead_temperature" ON "lead" USING btree ("temperature");

COMMIT;
