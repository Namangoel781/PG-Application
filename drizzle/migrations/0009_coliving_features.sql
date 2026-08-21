BEGIN;

-- 1. meal_menu
CREATE TABLE IF NOT EXISTS "meal_menu" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"day_of_week" integer NOT NULL,
	"meal_type" varchar(20) NOT NULL,
	"items" text NOT NULL,
	"is_special" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "ix_meal_menu_org_id" ON "meal_menu" USING btree ("org_id");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_meal_menu_prop_day_meal" ON "meal_menu" ("property_id", "day_of_week", "meal_type");

DO $$ BEGIN
 ALTER TABLE "meal_menu" ADD CONSTRAINT "meal_menu_org_id_organisation_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisation"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "meal_menu" ADD CONSTRAINT "meal_menu_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."property"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "meal_menu" ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY org_isolation ON "meal_menu"
    USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
    WITH CHECK (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;


-- 2. meal_attendance
CREATE TABLE IF NOT EXISTS "meal_attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"tenancy_id" uuid NOT NULL,
	"date" date NOT NULL,
	"meal_type" varchar(20) NOT NULL,
	"opt_out" boolean DEFAULT false NOT NULL,
	"guest_count" integer DEFAULT 0 NOT NULL,
	"notes" varchar(200),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "ix_meal_attendance_org_id" ON "meal_attendance" USING btree ("org_id");
CREATE INDEX IF NOT EXISTS "ix_meal_attendance_prop_date_meal" ON "meal_attendance" ("property_id", "date", "meal_type");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_meal_attendance_tenancy_date_meal" ON "meal_attendance" ("tenancy_id", "date", "meal_type");

DO $$ BEGIN
 ALTER TABLE "meal_attendance" ADD CONSTRAINT "meal_attendance_org_id_organisation_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisation"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "meal_attendance" ADD CONSTRAINT "meal_attendance_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."property"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "meal_attendance" ADD CONSTRAINT "meal_attendance_tenancy_id_tenancy_id_fk" FOREIGN KEY ("tenancy_id") REFERENCES "public"."tenancy"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "meal_attendance" ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY org_isolation ON "meal_attendance"
    USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
    WITH CHECK (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;


-- 3. move_out_settlement
CREATE TABLE IF NOT EXISTS "move_out_settlement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"tenancy_id" uuid NOT NULL,
	"notice_date" date NOT NULL,
	"move_out_date" date NOT NULL,
	"deposit_paise" bigint NOT NULL,
	"pending_rent_paise" bigint DEFAULT 0 NOT NULL,
	"unbilled_electricity_paise" bigint DEFAULT 0 NOT NULL,
	"deductions_paise" bigint DEFAULT 0 NOT NULL,
	"deduction_breakdown" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"net_refund_paise" bigint NOT NULL,
	"status" varchar(30) DEFAULT 'draft' NOT NULL,
	"refund_mode" varchar(30),
	"refund_utr" varchar(80),
	"refund_account_info" varchar(200),
	"settled_at" timestamp with time zone,
	"tenant_signature_ref" varchar(64),
	"inspection_notes" text,
	"inspected_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "ix_move_out_settlement_org_id" ON "move_out_settlement" USING btree ("org_id");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_move_out_settlement_tenancy" ON "move_out_settlement" ("tenancy_id");

DO $$ BEGIN
 ALTER TABLE "move_out_settlement" ADD CONSTRAINT "move_out_settlement_org_id_organisation_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisation"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "move_out_settlement" ADD CONSTRAINT "move_out_settlement_tenancy_id_tenancy_id_fk" FOREIGN KEY ("tenancy_id") REFERENCES "public"."tenancy"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "move_out_settlement" ADD CONSTRAINT "move_out_settlement_inspected_by_user_id_user_account_id_fk" FOREIGN KEY ("inspected_by_user_id") REFERENCES "public"."user_account"("id") ON DELETE SET NULL ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "move_out_settlement" ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY org_isolation ON "move_out_settlement"
    USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
    WITH CHECK (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;


-- 4. visitor_pass
CREATE TABLE IF NOT EXISTS "visitor_pass" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"tenancy_id" uuid NOT NULL,
	"visitor_name" varchar(200) NOT NULL,
	"phone" varchar(20) NOT NULL,
	"relation" varchar(50) NOT NULL,
	"visit_type" varchar(20) DEFAULT 'day_visit' NOT NULL,
	"expected_arrival" timestamp with time zone NOT NULL,
	"expected_departure" timestamp with time zone,
	"actual_check_in" timestamp with time zone,
	"actual_check_out" timestamp with time zone,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"overnight_charge_paise" bigint DEFAULT 0 NOT NULL,
	"notes" text,
	"approved_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "ix_visitor_pass_org_id" ON "visitor_pass" USING btree ("org_id");
CREATE INDEX IF NOT EXISTS "ix_visitor_pass_property_id" ON "visitor_pass" USING btree ("property_id");
CREATE INDEX IF NOT EXISTS "ix_visitor_pass_tenancy_id" ON "visitor_pass" USING btree ("tenancy_id");

DO $$ BEGIN
 ALTER TABLE "visitor_pass" ADD CONSTRAINT "visitor_pass_org_id_organisation_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisation"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "visitor_pass" ADD CONSTRAINT "visitor_pass_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."property"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "visitor_pass" ADD CONSTRAINT "visitor_pass_tenancy_id_tenancy_id_fk" FOREIGN KEY ("tenancy_id") REFERENCES "public"."tenancy"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
 ALTER TABLE "visitor_pass" ADD CONSTRAINT "visitor_pass_approved_by_user_id_user_account_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."user_account"("id") ON DELETE SET NULL ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "visitor_pass" ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY org_isolation ON "visitor_pass"
    USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
    WITH CHECK (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

COMMIT;
