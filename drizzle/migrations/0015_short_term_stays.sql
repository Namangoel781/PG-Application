-- 0015_short_term_stays.sql
-- Add support for Short-Term / Daily Guest Stays (1 to N Days)

ALTER TABLE "tenancy" ADD COLUMN IF NOT EXISTS "stay_type" varchar(20) DEFAULT 'monthly' NOT NULL;
ALTER TABLE "tenancy" ADD COLUMN IF NOT EXISTS "daily_rate_paise" integer DEFAULT 0 NOT NULL;
ALTER TABLE "tenancy" ADD COLUMN IF NOT EXISTS "total_days" integer;
ALTER TABLE "tenancy" ADD COLUMN IF NOT EXISTS "check_in_date" date;
ALTER TABLE "tenancy" ADD COLUMN IF NOT EXISTS "check_out_date" date;
ALTER TABLE "tenancy" ADD COLUMN IF NOT EXISTS "includes_meals" boolean DEFAULT true NOT NULL;
