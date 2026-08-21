BEGIN;

-- Add notification_matrix column to organisation
ALTER TABLE "organisation" ADD COLUMN IF NOT EXISTS "notification_matrix" jsonb DEFAULT '{"auto_invoice_created":true,"auto_rent_reminder":true,"auto_payment_receipt":true,"auto_welcome_onboarding":true,"auto_agreement_ready":true,"auto_gate_pass_approved":true,"auto_complaint_status":true,"auto_moveout_settlement":true,"auto_daily_menu":false}'::jsonb NOT NULL;

-- Create notification_log table
CREATE TABLE IF NOT EXISTS "notification_log" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "org_id" uuid NOT NULL REFERENCES "organisation"("id") ON DELETE CASCADE,
  "event_type" varchar(50) NOT NULL,
  "recipient_name" varchar(200) NOT NULL,
  "recipient_phone" varchar(20) NOT NULL,
  "message" text NOT NULL,
  "channel" varchar(20) DEFAULT 'whatsapp' NOT NULL,
  "status" varchar(20) DEFAULT 'sent' NOT NULL,
  "wa_link" text,
  "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

-- Indexes
CREATE INDEX IF NOT EXISTS "ix_notification_log_org_id" ON "notification_log"("org_id");
CREATE INDEX IF NOT EXISTS "ix_notification_log_event_type" ON "notification_log"("event_type");
CREATE INDEX IF NOT EXISTS "ix_notification_log_phone" ON "notification_log"("recipient_phone");
CREATE INDEX IF NOT EXISTS "ix_notification_log_created_at" ON "notification_log"("created_at");

-- Row Level Security (RLS)
ALTER TABLE "notification_log" ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY org_isolation ON "notification_log"
    USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
    WITH CHECK (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

COMMIT;
