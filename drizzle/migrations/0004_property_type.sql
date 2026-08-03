-- 0004_property_type — add property_type column to property table
BEGIN;

ALTER TABLE property ADD COLUMN property_type varchar(20) DEFAULT 'co-living' NOT NULL;

COMMIT;
