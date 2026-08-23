-- 0017_expense_recorded_by — Add recorded_by_user_id to expense table
BEGIN;

ALTER TABLE "expense" ADD COLUMN IF NOT EXISTS "recorded_by_user_id" uuid;

DO $$ BEGIN
  ALTER TABLE "expense" ADD CONSTRAINT "expense_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."user_account"("id") ON DELETE SET NULL;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE INDEX IF NOT EXISTS "ix_expense_recorded_by" ON "expense" USING btree ("recorded_by_user_id");

COMMIT;
