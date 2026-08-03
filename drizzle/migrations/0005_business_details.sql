-- 0005_business_details — owner business/legal details (CIN, PAN, bank account, notes).
-- Stored as jsonb so fields can evolve without further migrations. The app_user role's
-- existing table-level grants cover the new column automatically.

BEGIN;

ALTER TABLE organisation
  ADD COLUMN IF NOT EXISTS business_details jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMIT;
