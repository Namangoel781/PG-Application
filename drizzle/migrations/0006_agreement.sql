-- 0006_agreement — rent (leave & license) agreements, one per tenancy.
-- The full merge-field snapshot is stored in `data` (jsonb) so a signed agreement always
-- renders exactly as signed, even if org/tenant details change later. RLS org-walled like
-- every other org table. app_user inherits column privileges via ALTER DEFAULT PRIVILEGES (0002).

BEGIN;

CREATE TABLE agreement (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            uuid NOT NULL REFERENCES organisation(id) ON DELETE CASCADE,
  tenancy_id        uuid NOT NULL REFERENCES tenancy(id) ON DELETE CASCADE,
  tenant_id         uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  template_version  varchar(10) NOT NULL DEFAULT 'v1.0',
  status            varchar(20) NOT NULL DEFAULT 'sent',   -- draft | sent | signed
  data              jsonb NOT NULL DEFAULT '{}'::jsonb,
  signed_at         timestamptz,
  signer_name       varchar(200),
  signer_ip         varchar(64),
  signature_ref     varchar(64),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_agreement_tenancy ON agreement(tenancy_id);
CREATE INDEX ix_agreement_org_id ON agreement(org_id);

ALTER TABLE agreement ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON agreement
  USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
  WITH CHECK (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);

COMMIT;
