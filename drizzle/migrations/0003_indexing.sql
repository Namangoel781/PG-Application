-- 0003_indexing — targeted indexes for fast read/write/joins
BEGIN;

CREATE INDEX IF NOT EXISTS ix_user_account_org_id ON user_account(org_id);
CREATE INDEX IF NOT EXISTS ix_user_account_property_id ON user_account(property_id);
CREATE INDEX IF NOT EXISTS ix_tenancy_org_status ON tenancy(org_id, status);
CREATE INDEX IF NOT EXISTS ix_invoice_tenancy_period ON invoice(tenancy_id, period_month);
CREATE INDEX IF NOT EXISTS ix_invoice_org_created_at ON invoice(org_id, created_at);
CREATE INDEX IF NOT EXISTS ix_electricity_reading_room_month ON electricity_reading(room_id, billing_month, is_billed);
CREATE INDEX IF NOT EXISTS ix_payment_org_created_at ON payment(org_id, created_at);
CREATE INDEX IF NOT EXISTS ix_complaint_org_created_at ON complaint(org_id, created_at);
CREATE INDEX IF NOT EXISTS ix_announcement_org_created_at ON announcement(org_id, created_at);

COMMIT;
