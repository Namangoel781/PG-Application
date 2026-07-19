-- 0002_rls — Layer 1: the Postgres RLS org wall + non-superuser app_user role.
-- Ported from Alembic 0002_rls, with ONE deliberate divergence for Supabase (see below).
--
-- The migrate runner (scripts/migrate.ts) substitutes the tokens @app_user@ and
-- @app_password@ from APP_DB_USER / APP_DB_PASSWORD before executing. Password quotes
-- are escaped by the runner, exactly like the original migration did.
--
-- ======================================================================================
-- SUPABASE DIVERGENCE — FORCE -> ENABLE (read this):
--   The Docker setup connected the admin path as a Postgres SUPERUSER, which bypasses
--   RLS even under FORCE ROW LEVEL SECURITY. On Supabase the admin connection is the
--   `postgres` role, which is NOT a superuser and CANNOT be granted BYPASSRLS.
--   Instead we rely on the standard rule: RLS is NOT applied to a table's OWNER unless
--   FORCE is set. `postgres` owns these tables, so with ENABLE (not FORCE):
--     - admin connection (`postgres`, the owner)  -> BYPASSES RLS  (auth, super_admin)
--     - app_user connection (not the owner)        -> RLS ENFORCED  (the org wall)
--   Net effect is identical to the original design intent (admin bypasses, app_user is
--   walled), achieved without a superuser. Never run org-scoped queries on the admin
--   connection — Layer 2 (application authz) remains the second required gate.
-- ======================================================================================

BEGIN;

-- 1) Non-superuser application role (idempotent).
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '@app_user@') THEN
    CREATE ROLE @app_user@ LOGIN PASSWORD '@app_password@';
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO @app_user@;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO @app_user@;
-- Cover any tables added by later migrations too.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO @app_user@;

-- NULLIF(...,'') because a custom GUC that was SET LOCAL once reverts to '' (not NULL)
-- on a pooled connection; ''::uuid would raise. Empty -> NULL -> default deny.
-- 2) organisation — a user sees only their own org row.
ALTER TABLE organisation ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON organisation
  USING (id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK (id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);

-- 3) org_id-bearing tables — the org wall.
-- (room / bed / electricity_reading carry no org_id; scoped via parent in the app layer.)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'user_account','property','tenant','tenancy','invoice',
    'payment','deposit_entry','complaint','announcement','audit_log'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format(
      'CREATE POLICY org_isolation ON %I '
      'USING (org_id = NULLIF(current_setting(''app.current_org_id'', true), '''')::uuid) '
      'WITH CHECK (org_id = NULLIF(current_setting(''app.current_org_id'', true), '''')::uuid);',
      t
    );
  END LOOP;
END
$$;

COMMIT;
