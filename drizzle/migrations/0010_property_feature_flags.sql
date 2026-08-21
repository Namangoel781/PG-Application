BEGIN;

-- Add feature flag columns to property table
ALTER TABLE "property" ADD COLUMN IF NOT EXISTS "has_meals" boolean DEFAULT true NOT NULL;
ALTER TABLE "property" ADD COLUMN IF NOT EXISTS "has_visitors" boolean DEFAULT true NOT NULL;

COMMIT;
