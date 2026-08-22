-- 0013_cash_handshake_ledger.sql
-- Cash Handshake Verification & Manager Cash-in-Hand Settlement Ledger

CREATE TABLE IF NOT EXISTS "cash_handshake" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "organisation"("id") ON DELETE CASCADE,
  "tenancy_id" uuid NOT NULL REFERENCES "tenancy"("id") ON DELETE CASCADE,
  "invoice_id" uuid NOT NULL REFERENCES "invoice"("id") ON DELETE CASCADE,
  "amount_paise" integer NOT NULL,
  "handshake_code" varchar(10) NOT NULL,
  "qr_token" varchar(120) NOT NULL,
  "status" varchar(20) DEFAULT 'pending' NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "verified_by_user_id" uuid REFERENCES "user_account"("id") ON DELETE SET NULL,
  "verified_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "ix_cash_handshake_org_id" ON "cash_handshake" ("org_id");
CREATE INDEX IF NOT EXISTS "ix_cash_handshake_invoice_id" ON "cash_handshake" ("invoice_id");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_cash_handshake_qr_token" ON "cash_handshake" ("qr_token");
CREATE INDEX IF NOT EXISTS "ix_cash_handshake_code" ON "cash_handshake" ("handshake_code");
CREATE INDEX IF NOT EXISTS "ix_cash_handshake_status" ON "cash_handshake" ("status");

CREATE TABLE IF NOT EXISTS "manager_cash_settlement" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" uuid NOT NULL REFERENCES "organisation"("id") ON DELETE CASCADE,
  "manager_user_id" uuid NOT NULL REFERENCES "user_account"("id") ON DELETE CASCADE,
  "settled_by_user_id" uuid NOT NULL REFERENCES "user_account"("id") ON DELETE CASCADE,
  "amount_paise" integer NOT NULL,
  "notes" text,
  "settled_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "ix_manager_cash_settlement_org_id" ON "manager_cash_settlement" ("org_id");
CREATE INDEX IF NOT EXISTS "ix_manager_cash_settlement_manager_id" ON "manager_cash_settlement" ("manager_user_id");
CREATE INDEX IF NOT EXISTS "ix_manager_cash_settlement_settled_at" ON "manager_cash_settlement" ("settled_at");
