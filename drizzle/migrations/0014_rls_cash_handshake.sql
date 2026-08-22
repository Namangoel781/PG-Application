-- 0014_rls_cash_handshake.sql
BEGIN;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO @app_user@;

ALTER TABLE "cash_handshake" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_isolation" ON "cash_handshake";
CREATE POLICY org_isolation ON "cash_handshake"
  USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);

ALTER TABLE "manager_cash_settlement" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_isolation" ON "manager_cash_settlement";
CREATE POLICY org_isolation ON "manager_cash_settlement"
  USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);

COMMIT;
