-- 0001_initial — full v1 schema, ported 1:1 from Alembic 0001_initial + models.
-- Postgres-native (Supabase). Money in integer paise (bigint). gen_random_uuid() is
-- built into Postgres 13+ core, so no extension is required.
-- Keep this in sync with src/lib/server/db/schema.ts.

BEGIN;

CREATE TABLE organisation (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                    varchar(200) NOT NULL,
  is_demo                 boolean NOT NULL DEFAULT false,
  logo_url                varchar(500),
  accent_color            varchar(9) NOT NULL DEFAULT '#2a5fc4',
  upi_vpa                 varchar(120),
  qr_image_url            varchar(500),
  invoice_generation_day  integer NOT NULL DEFAULT 28,
  invoice_due_day         integer NOT NULL DEFAULT 5,
  prorata_mode            varchar(20) NOT NULL DEFAULT 'actual_days',
  gst_rate                double precision NOT NULL DEFAULT 0,
  gst_type                varchar(20) NOT NULL DEFAULT 'exclusive',
  gstin                   varchar(15),
  wa_templates            jsonb NOT NULL DEFAULT '{
    "welcome": "Hi {{name}}, welcome to {{org}}! View your PG portal here: {{link}}",
    "rent_reminder": "Hi {{name}}, your {{month}} rent of {{amount}} is due. Pay: {{link}}",
    "overdue_nudge": "Hi {{name}}, {{month}} rent {{amount}} is overdue. Please pay: {{link}}",
    "receipt": "Hi {{name}}, we received {{amount}} for {{month}}. Receipt: {{link}}",
    "announcement": "{{org}} notice: {{message}}"
  }'::jsonb,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE property (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       uuid NOT NULL REFERENCES organisation(id) ON DELETE CASCADE,
  name         varchar(200) NOT NULL,
  address      varchar(500),
  is_archived  boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_property_org_id ON property(org_id);

CREATE TABLE user_account (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                 varchar(255) NOT NULL,
  full_name             varchar(200) NOT NULL,
  phone                 varchar(20),
  password_hash         varchar(255) NOT NULL,
  role                  varchar(20) NOT NULL,
  is_active             boolean NOT NULL DEFAULT true,
  org_id                uuid REFERENCES organisation(id) ON DELETE CASCADE,
  property_id           uuid REFERENCES property(id) ON DELETE CASCADE,
  discount_limit_paise  bigint NOT NULL DEFAULT 0,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  -- role/property_id must agree: a manager has exactly one property; everyone else none.
  CONSTRAINT role_property_consistency CHECK (
    (role = 'property_manager' AND property_id IS NOT NULL) OR
    (role <> 'property_manager' AND property_id IS NULL)
  )
);
CREATE UNIQUE INDEX uq_user_email ON user_account(email);
-- 1:1 — a property can't get two managers (partial unique index).
CREATE UNIQUE INDEX one_manager_per_property ON user_account(property_id)
  WHERE role = 'property_manager';

CREATE TABLE room (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id         uuid NOT NULL REFERENCES property(id) ON DELETE CASCADE,
  number              varchar(20) NOT NULL,
  floor               varchar(20) NOT NULL DEFAULT 'Ground',
  capacity            integer NOT NULL DEFAULT 1,
  has_ac              boolean NOT NULL DEFAULT false,
  has_balcony         boolean NOT NULL DEFAULT false,
  has_attached_bath   boolean NOT NULL DEFAULT false,
  default_rate_paise  bigint NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_room_property_id ON room(property_id);
CREATE UNIQUE INDEX uq_room_property_number ON room(property_id, number);

CREATE TABLE bed (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id         uuid NOT NULL REFERENCES room(id) ON DELETE CASCADE,
  label           varchar(30) NOT NULL,
  status          varchar(20) NOT NULL DEFAULT 'vacant',
  blocked_reason  varchar(300),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_bed_room_id ON bed(room_id);
CREATE UNIQUE INDEX uq_bed_room_label ON bed(room_id, label);

CREATE TABLE tenant (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                   uuid NOT NULL REFERENCES organisation(id) ON DELETE CASCADE,
  full_name                varchar(200) NOT NULL,
  phone                    varchar(20) NOT NULL,
  photo_url                varchar(500),
  emergency_contact_name   varchar(200),
  emergency_contact_phone  varchar(20),
  parent_contact_name      varchar(200),
  parent_contact_phone     varchar(20),
  documents                jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_tenant_org_id ON tenant(org_id);
CREATE INDEX ix_tenant_phone ON tenant(phone);

CREATE TABLE tenancy (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id             uuid NOT NULL REFERENCES organisation(id) ON DELETE CASCADE,
  tenant_id          uuid NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  bed_id             uuid NOT NULL REFERENCES bed(id) ON DELETE RESTRICT,
  agreed_rent_paise  bigint NOT NULL,
  deposit_paise      bigint NOT NULL DEFAULT 0,
  join_date          date NOT NULL,
  notice_date        date,
  move_out_date      date,
  prorata_mode       varchar(20) NOT NULL DEFAULT 'actual_days',
  status             varchar(20) NOT NULL DEFAULT 'active',
  magic_token        varchar(64) NOT NULL,
  token_revoked      boolean NOT NULL DEFAULT false,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_tenancy_org_id ON tenancy(org_id);
CREATE INDEX ix_tenancy_tenant_id ON tenancy(tenant_id);
CREATE INDEX ix_tenancy_bed_id ON tenancy(bed_id);
CREATE UNIQUE INDEX uq_tenancy_magic_token ON tenancy(magic_token);

CREATE TABLE deposit_entry (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          uuid NOT NULL REFERENCES organisation(id) ON DELETE CASCADE,
  tenancy_id      uuid NOT NULL REFERENCES tenancy(id) ON DELETE CASCADE,
  entry_type      varchar(20) NOT NULL,
  amount_paise    bigint NOT NULL,
  note            varchar(300),
  photo_url       varchar(500),
  author_user_id  uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_deposit_entry_org_id ON deposit_entry(org_id);
CREATE INDEX ix_deposit_entry_tenancy_id ON deposit_entry(tenancy_id);

CREATE TABLE invoice (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        uuid NOT NULL REFERENCES organisation(id) ON DELETE CASCADE,
  tenancy_id    uuid NOT NULL REFERENCES tenancy(id) ON DELETE CASCADE,
  number        varchar(40) NOT NULL,
  period_month  varchar(7) NOT NULL,
  line_items    jsonb NOT NULL DEFAULT '[]'::jsonb,
  amount_paise  bigint NOT NULL,
  due_date      date NOT NULL,
  status        varchar(20) NOT NULL DEFAULT 'draft',
  sent_at       timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_invoice_org_id ON invoice(org_id);
CREATE INDEX ix_invoice_tenancy_id ON invoice(tenancy_id);
CREATE INDEX ix_invoice_number ON invoice(number);

CREATE TABLE payment (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                uuid NOT NULL REFERENCES organisation(id) ON DELETE CASCADE,
  invoice_id            uuid NOT NULL REFERENCES invoice(id) ON DELETE CASCADE,
  amount_paise          bigint NOT NULL,
  paid_on               date NOT NULL,
  mode                  varchar(10) NOT NULL,
  utr                   varchar(60),
  screenshot_url        varchar(500),
  status                varchar(20) NOT NULL DEFAULT 'verified',
  reject_reason         varchar(300),
  claimed_by_tenancy_id uuid,
  entered_by_user_id    uuid REFERENCES user_account(id) ON DELETE SET NULL,
  verified_by_user_id   uuid REFERENCES user_account(id) ON DELETE SET NULL,
  verified_at           timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_payment_org_id ON payment(org_id);
CREATE INDEX ix_payment_invoice_id ON payment(invoice_id);

CREATE TABLE complaint (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id              uuid NOT NULL REFERENCES organisation(id) ON DELETE CASCADE,
  tenancy_id          uuid NOT NULL REFERENCES tenancy(id) ON DELETE CASCADE,
  property_id         uuid NOT NULL REFERENCES property(id) ON DELETE CASCADE,
  category            varchar(40) NOT NULL,
  description         text NOT NULL,
  photos              jsonb NOT NULL DEFAULT '[]'::jsonb,
  status              varchar(20) NOT NULL DEFAULT 'open',
  assigned_to_user_id uuid REFERENCES user_account(id) ON DELETE SET NULL,
  timeline            jsonb NOT NULL DEFAULT '[]'::jsonb,
  resolution_note     text,
  in_progress_at      timestamptz,
  resolved_at         timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_complaint_org_id ON complaint(org_id);
CREATE INDEX ix_complaint_tenancy_id ON complaint(tenancy_id);
CREATE INDEX ix_complaint_property_id ON complaint(property_id);

CREATE TABLE announcement (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id             uuid NOT NULL REFERENCES organisation(id) ON DELETE CASCADE,
  property_id        uuid REFERENCES property(id) ON DELETE CASCADE,
  posted_by_user_id  uuid REFERENCES user_account(id) ON DELETE SET NULL,
  message            text NOT NULL,
  audience_count     integer NOT NULL DEFAULT 0,
  sent_count         integer NOT NULL DEFAULT 0,
  sent_to            jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_announcement_org_id ON announcement(org_id);

CREATE TABLE audit_log (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id         uuid,
  actor_user_id  uuid,
  actor_label    varchar(120) NOT NULL,
  action         varchar(80) NOT NULL,
  entity_type    varchar(60) NOT NULL,
  entity_id      varchar(64),
  before         jsonb,
  after          jsonb,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_audit_log_org_id ON audit_log(org_id);

CREATE TABLE electricity_reading (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id               uuid NOT NULL REFERENCES organisation(id) ON DELETE CASCADE,
  room_id              uuid NOT NULL REFERENCES room(id) ON DELETE CASCADE,
  billing_month        varchar(7) NOT NULL,
  previous_reading     double precision NOT NULL,
  current_reading      double precision NOT NULL,
  rate_per_unit_paise  bigint NOT NULL DEFAULT 1000,
  total_amount_paise   bigint NOT NULL,
  is_billed            boolean NOT NULL DEFAULT false,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_electricity_reading_org_id ON electricity_reading(org_id);
CREATE INDEX ix_electricity_reading_room_id ON electricity_reading(room_id);

COMMIT;
