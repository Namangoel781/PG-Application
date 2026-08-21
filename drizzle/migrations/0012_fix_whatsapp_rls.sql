BEGIN;

DROP POLICY IF EXISTS "org_isolation" ON "notification_log";

CREATE POLICY org_isolation ON "notification_log"
  USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);

COMMIT;
