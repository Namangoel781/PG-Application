BEGIN;

CREATE TABLE IF NOT EXISTS "expense" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"category" varchar(50) NOT NULL,
	"amount_paise" bigint NOT NULL,
	"spent_on" date NOT NULL,
	"description" varchar(500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "ix_expense_org_id" ON "expense" USING btree ("org_id");
CREATE INDEX IF NOT EXISTS "ix_expense_property_id" ON "expense" USING btree ("property_id");
CREATE INDEX IF NOT EXISTS "ix_expense_spent_on" ON "expense" USING btree ("spent_on");

DO $$ BEGIN
 ALTER TABLE "expense" ADD CONSTRAINT "expense_org_id_organisation_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisation"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "expense" ADD CONSTRAINT "expense_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."property"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

ALTER TABLE expense ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY org_isolation ON expense
    USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
    WITH CHECK (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

COMMIT;
