-- 0016_performance_indexes — High-impact composite & single-column B-Tree indexes
BEGIN;

-- 1. Room & Bed Matrix / Availability Lookups
CREATE INDEX IF NOT EXISTS ix_room_prop_floor ON room(property_id, floor);
CREATE INDEX IF NOT EXISTS ix_bed_room_status ON bed(room_id, status);
CREATE INDEX IF NOT EXISTS ix_bed_status ON bed(status);

-- 2. Tenant & Tenancy Lookups
CREATE INDEX IF NOT EXISTS ix_tenant_org_name ON tenant(org_id, full_name);
CREATE INDEX IF NOT EXISTS ix_tenancy_bed_status ON tenancy(bed_id, status);
CREATE INDEX IF NOT EXISTS ix_tenancy_org_stay_type ON tenancy(org_id, stay_type);
CREATE INDEX IF NOT EXISTS ix_tenancy_org_checkout ON tenancy(org_id, check_out_date);

-- 3. Billing, Invoices & Payments (Cash-in-Hand Ledger & Overdue sweeps)
CREATE INDEX IF NOT EXISTS ix_invoice_org_status ON invoice(org_id, status);
CREATE INDEX IF NOT EXISTS ix_invoice_org_due_date ON invoice(org_id, due_date);
CREATE INDEX IF NOT EXISTS ix_payment_org_mode_status ON payment(org_id, mode, status);
CREATE INDEX IF NOT EXISTS ix_payment_entered_by_mode ON payment(entered_by_user_id, mode, status);
CREATE INDEX IF NOT EXISTS ix_payment_claimed_by ON payment(claimed_by_tenancy_id);

-- 4. Complaints, Leads & Expenses
CREATE INDEX IF NOT EXISTS ix_complaint_org_status ON complaint(org_id, status);
CREATE INDEX IF NOT EXISTS ix_complaint_assigned_to ON complaint(assigned_to_user_id, status);
CREATE INDEX IF NOT EXISTS ix_lead_org_status ON lead(org_id, status);
CREATE INDEX IF NOT EXISTS ix_expense_org_category ON expense(org_id, category);

-- 5. Visitor Passes & Gate Security
CREATE INDEX IF NOT EXISTS ix_visitor_pass_prop_status ON visitor_pass(property_id, status);
CREATE INDEX IF NOT EXISTS ix_visitor_pass_prop_arrival ON visitor_pass(property_id, expected_arrival);

COMMIT;
