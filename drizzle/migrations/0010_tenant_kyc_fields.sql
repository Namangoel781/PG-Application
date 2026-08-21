BEGIN;

ALTER TABLE "tenant" ADD COLUMN IF NOT EXISTS "govt_id" varchar(100);
ALTER TABLE "tenant" ADD COLUMN IF NOT EXISTS "permanent_address" varchar(500);
ALTER TABLE "tenant" ADD COLUMN IF NOT EXISTS "workplace" varchar(200);

COMMIT;
