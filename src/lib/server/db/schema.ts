/**
 * Drizzle schema — the full v1 data model, ported 1:1 from the FastAPI/SQLAlchemy
 * models (backend/app/models/*). Postgres-native (Supabase): no SQLite portability
 * layer, so UUIDs, timestamptz, bigint and jsonb are used directly.
 *
 * Money is stored in integer paise (bigint). Enums are stored as varchar (matching
 * the original String(20) columns) and typed with `$type<...>()` — no pg ENUM types,
 * which keeps the RLS migration and future value additions simple.
 *
 * The hand-written SQL migration in drizzle/migrations/0001_initial.sql must stay in
 * sync with this file; 0002_rls.sql adds the org-wall RLS on top.
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Enum value unions (mirror backend/app/models/enums.py)
// ---------------------------------------------------------------------------
export type Role = "super_admin" | "org_owner" | "property_manager" | "tenant";
export type BedStatus = "vacant" | "occupied" | "notice" | "blocked";
export type TenancyStatus = "active" | "notice" | "archived";
export type InvoiceStatus = "draft" | "sent" | "partial" | "paid" | "overdue";
export type PaymentMode = "upi" | "cash" | "bank";
export type PaymentStatus = "claimed" | "verified" | "rejected";
export type ComplaintStatus = "open" | "in_progress" | "resolved";
export type ProrataMode = "actual_days" | "thirty_day";
export type DepositEntryType = "collected" | "deduction" | "refunded";

export const DEFAULT_WA_TEMPLATES = {
  welcome: "🌟 Welcome to {{org}}, {{name}}! Your room is {{room}} (Bed {{bed}}). Access your resident portal for rent, receipts & Wi-Fi: {{link}}",
  rent_invoice: "🧾 Hi {{name}}, your PG rent invoice for {{month}} ({{amount}}) is generated. Due by {{due_date}}. Pay securely online: {{link}}",
  rent_reminder: "⏰ Friendly reminder: Hi {{name}}, your {{month}} rent of {{amount}} for Room {{room}} is due on {{due_date}}. Pay here: {{link}}",
  overdue_nudge: "⚠️ Urgent: Hi {{name}}, {{month}} rent of {{amount}} is overdue. Please settle immediately to avoid late fees: {{link}}",
  receipt: "✅ Payment Received: Hi {{name}}, thank you! We received {{amount}} for {{month}}. Official Receipt: {{link}}",
  agreement: "📄 Hi {{name}}, your official PG Rental Agreement is ready for {{org}}. View & sign: {{link}}",
  settlement: "🧮 Hi {{name}}, your move-out settlement is finalized! Total refund: {{amount}}. Summary: {{link}}",
  gate_pass: "🎟️ Hi {{guest_name}}, your Visitor Gate Pass for {{org}} is APPROVED by {{tenant_name}}! Pass Code: {{pass_code}} for {{date}}.",
  complaint: "🛠️ Complaint Update: Hi {{name}}, your ticket #{{ticket_id}} ({{category}}) is now {{status}}. Note: {{note}}",
  meal_menu: "🍽️ Today's Special Menu at {{org}} ({{date}}): Breakfast: {{breakfast}} | Lunch: {{lunch}} | Dinner: {{dinner}}. Mark opt-out: {{link}}",
  announcement: "📣 Notice from {{org}}: {{message}}",
  staff_credentials: "👋 Welcome to {{org}}, {{name}}!\n\nYou have been added as {{role_title}}.\n\n🔑 *Your Login Credentials:*\n• *Portal:* {{login_url}}\n• *Email:* {{email}}\n• *Password:* {{password}}\n{{property_line}}\nPlease log in and change your password upon first sign-in for security.",
} as const;

export const DEFAULT_NOTIFICATION_MATRIX = {
  auto_invoice_created: true,
  auto_rent_reminder: true,
  auto_payment_receipt: true,
  auto_welcome_onboarding: true,
  auto_agreement_ready: true,
  auto_gate_pass_approved: true,
  auto_complaint_status: true,
  auto_moveout_settlement: true,
  auto_daily_menu: false,
} as const;

// Shared timestamp columns (server_default now(); updated_at bumped on write).
const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
};

// Paise (integer money). Kept as JS number — safe for realistic rent/deposit magnitudes.
const paise = (name: string) => bigint(name, { mode: "number" });

// ---------------------------------------------------------------------------
// organisation — scoped by its own primary key under RLS.
// ---------------------------------------------------------------------------
export const organisation = pgTable("organisation", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 200 }).notNull(),
  isDemo: boolean("is_demo").default(false).notNull(),

  // Branding (config, never code)
  logoUrl: varchar("logo_url", { length: 500 }),
  accentColor: varchar("accent_color", { length: 9 }).default("#2a5fc4").notNull(),

  // Payments
  upiVpa: varchar("upi_vpa", { length: 120 }),
  qrImageUrl: varchar("qr_image_url", { length: 500 }),

  // Invoice rules
  invoiceGenerationDay: integer("invoice_generation_day").default(28).notNull(),
  invoiceDueDay: integer("invoice_due_day").default(5).notNull(),
  prorataMode: varchar("prorata_mode", { length: 20 })
    .$type<ProrataMode>()
    .default("actual_days")
    .notNull(),

  // GST billing
  gstRate: doublePrecision("gst_rate").default(0).notNull(), // e.g. 0.18 for 18%
  gstType: varchar("gst_type", { length: 20 }).default("exclusive").notNull(),
  gstin: varchar("gstin", { length: 15 }),

  // Business / legal details — CIN, PAN, bank account, and free-form notes.
  // (GST is stored in the columns above; surfaced together in the settings UI.)
  businessDetails: jsonb("business_details")
    .$type<Record<string, string>>()
    .default({})
    .notNull(),

  // WhatsApp templates
  waTemplates: jsonb("wa_templates")
    .$type<Record<string, string>>()
    .default(DEFAULT_WA_TEMPLATES as unknown as Record<string, string>)
    .notNull(),

  // Automated notification matrix switches
  notificationMatrix: jsonb("notification_matrix")
    .$type<Record<string, boolean>>()
    .default(DEFAULT_NOTIFICATION_MATRIX as unknown as Record<string, boolean>)
    .notNull(),

  ...timestamps,
});

// ---------------------------------------------------------------------------
// user_account — staff (super_admin / org_owner / property_manager).
// ---------------------------------------------------------------------------
export const userAccount = pgTable(
  "user_account",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 255 }).notNull(),
    fullName: varchar("full_name", { length: 200 }).notNull(),
    phone: varchar("phone", { length: 20 }),
    passwordHash: varchar("password_hash", { length: 255 }).notNull(),
    role: varchar("role", { length: 20 }).$type<Role>().notNull(),
    isActive: boolean("is_active").default(true).notNull(),

    // Null for super_admin (platform-level, no org).
    orgId: uuid("org_id").references(() => organisation.id, { onDelete: "cascade" }),

    // property_manager only: the ONE assigned property (NULL for owner/super_admin).
    propertyId: uuid("property_id").references(() => property.id, { onDelete: "cascade" }),

    // Manager-only: max discount (paise) vs default rate.
    discountLimitPaise: paise("discount_limit_paise").default(0).notNull(),

    ...timestamps,
  },
  (t) => ({
    emailUnique: uniqueIndex("uq_user_email").on(t.email),
    orgIdx: index("ix_user_account_org_id").on(t.orgId),
    propertyIdx: index("ix_user_account_property_id").on(t.propertyId),
    // 1:1 — a property can't get two managers (partial unique index).
    oneManagerPerProperty: uniqueIndex("one_manager_per_property")
      .on(t.propertyId)
      .where(sql`role = 'property_manager'`),
    // NOTE: the role/property_id CHECK constraint is added in 0001_initial.sql
    // (Drizzle table-level CHECKs are declared in SQL to keep it explicit).
  }),
);

// ---------------------------------------------------------------------------
// property / room / bed
// ---------------------------------------------------------------------------
export const property = pgTable(
  "property",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    name: varchar("name", { length: 200 }).notNull(),
    address: varchar("address", { length: 500 }),
    propertyType: varchar("property_type", { length: 20 })
      .$type<"boys" | "girls" | "co-living">()
      .default("co-living")
      .notNull(),
    isArchived: boolean("is_archived").default(false).notNull(),
    hasMeals: boolean("has_meals").default(true).notNull(),
    hasVisitors: boolean("has_visitors").default(true).notNull(),
    ...timestamps,
  },
  (t) => ({ orgIdx: index("ix_property_org_id").on(t.orgId) }),
);

export const room = pgTable(
  "room",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    propertyId: uuid("property_id")
      .references(() => property.id, { onDelete: "cascade" })
      .notNull(),
    number: varchar("number", { length: 20 }).notNull(),
    floor: varchar("floor", { length: 20 }).default("Ground").notNull(),
    capacity: integer("capacity").default(1).notNull(),
    hasAc: boolean("has_ac").default(false).notNull(),
    hasBalcony: boolean("has_balcony").default(false).notNull(),
    hasAttachedBath: boolean("has_attached_bath").default(false).notNull(),
    // Advertising rate only; actual rent lives on the tenancy.
    defaultRatePaise: paise("default_rate_paise").default(0).notNull(),
    ...timestamps,
  },
  (t) => ({
    propIdx: index("ix_room_property_id").on(t.propertyId),
    propFloorIdx: index("ix_room_prop_floor").on(t.propertyId, t.floor),
    numberUnique: uniqueIndex("uq_room_property_number").on(t.propertyId, t.number),
  }),
);

export const bed = pgTable(
  "bed",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roomId: uuid("room_id")
      .references(() => room.id, { onDelete: "cascade" })
      .notNull(),
    label: varchar("label", { length: 30 }).notNull(), // e.g. "101-A"
    status: varchar("status", { length: 20 }).$type<BedStatus>().default("vacant").notNull(),
    blockedReason: varchar("blocked_reason", { length: 300 }),
    ...timestamps,
  },
  (t) => ({
    roomIdx: index("ix_bed_room_id").on(t.roomId),
    roomStatusIdx: index("ix_bed_room_status").on(t.roomId, t.status),
    statusIdx: index("ix_bed_status").on(t.status),
    labelUnique: uniqueIndex("uq_bed_room_label").on(t.roomId, t.label),
  }),
);

// ---------------------------------------------------------------------------
// tenant / tenancy / deposit_entry
// ---------------------------------------------------------------------------
export const tenant = pgTable(
  "tenant",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    fullName: varchar("full_name", { length: 200 }).notNull(),
    phone: varchar("phone", { length: 20 }).notNull(),
    photoUrl: varchar("photo_url", { length: 500 }),
    govtId: varchar("govt_id", { length: 100 }),
    permanentAddress: varchar("permanent_address", { length: 500 }),
    workplace: varchar("workplace", { length: 200 }),
    emergencyContactName: varchar("emergency_contact_name", { length: 200 }),
    emergencyContactPhone: varchar("emergency_contact_phone", { length: 20 }),
    parentContactName: varchar("parent_contact_name", { length: 200 }),
    parentContactPhone: varchar("parent_contact_phone", { length: 20 }),
    // KYC docs: list of {label, url, uploaded_by, uploaded_at}
    documents: jsonb("documents").$type<unknown[]>().default([]).notNull(),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_tenant_org_id").on(t.orgId),
    orgNameIdx: index("ix_tenant_org_name").on(t.orgId, t.fullName),
    phoneIdx: index("ix_tenant_phone").on(t.phone),
  }),
);

export const tenancy = pgTable(
  "tenancy",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    tenantId: uuid("tenant_id")
      .references(() => tenant.id, { onDelete: "cascade" })
      .notNull(),
    bedId: uuid("bed_id")
      .references(() => bed.id, { onDelete: "restrict" })
      .notNull(),

    agreedRentPaise: paise("agreed_rent_paise").notNull(),
    depositPaise: paise("deposit_paise").default(0).notNull(),

    joinDate: date("join_date").notNull(),
    noticeDate: date("notice_date"),
    moveOutDate: date("move_out_date"),

    // Short-term / Temporary 1 to N Days Stay
    stayType: varchar("stay_type", { length: 20 })
      .$type<"monthly" | "short_term">()
      .default("monthly")
      .notNull(),
    dailyRatePaise: paise("daily_rate_paise").default(0).notNull(),
    totalDays: integer("total_days"),
    checkInDate: date("check_in_date"),
    checkOutDate: date("check_out_date"),
    includesMeals: boolean("includes_meals").default(true).notNull(),

    prorataMode: varchar("prorata_mode", { length: 20 })
      .$type<ProrataMode>()
      .default("actual_days")
      .notNull(),
    status: varchar("status", { length: 20 }).$type<TenancyStatus>().default("active").notNull(),

    // Passwordless tenant portal: opaque token in URL, revoked on move-out.
    magicToken: varchar("magic_token", { length: 64 }).notNull(),
    tokenRevoked: boolean("token_revoked").default(false).notNull(),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_tenancy_org_id").on(t.orgId),
    tenantIdx: index("ix_tenancy_tenant_id").on(t.tenantId),
    bedIdx: index("ix_tenancy_bed_id").on(t.bedId),
    bedStatusIdx: index("ix_tenancy_bed_status").on(t.bedId, t.status),
    orgStatusIdx: index("ix_tenancy_org_status").on(t.orgId, t.status),
    orgStayTypeIdx: index("ix_tenancy_org_stay_type").on(t.orgId, t.stayType),
    orgCheckoutIdx: index("ix_tenancy_org_checkout").on(t.orgId, t.checkOutDate),
    magicTokenUnique: uniqueIndex("uq_tenancy_magic_token").on(t.magicToken),
  }),
);

export const depositEntry = pgTable(
  "deposit_entry",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    tenancyId: uuid("tenancy_id")
      .references(() => tenancy.id, { onDelete: "cascade" })
      .notNull(),
    entryType: varchar("entry_type", { length: 20 }).$type<DepositEntryType>().notNull(),
    amountPaise: paise("amount_paise").notNull(),
    note: varchar("note", { length: 300 }),
    photoUrl: varchar("photo_url", { length: 500 }),
    authorUserId: uuid("author_user_id"),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_deposit_entry_org_id").on(t.orgId),
    tenancyIdx: index("ix_deposit_entry_tenancy_id").on(t.tenancyId),
  }),
);

// ---------------------------------------------------------------------------
// invoice / payment
// ---------------------------------------------------------------------------
export const invoice = pgTable(
  "invoice",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    tenancyId: uuid("tenancy_id")
      .references(() => tenancy.id, { onDelete: "cascade" })
      .notNull(),
    number: varchar("number", { length: 40 }).notNull(),
    periodMonth: varchar("period_month", { length: 7 }).notNull(), // "2026-07"
    lineItems: jsonb("line_items").$type<unknown[]>().default([]).notNull(),
    amountPaise: paise("amount_paise").notNull(),
    dueDate: date("due_date").notNull(),
    status: varchar("status", { length: 20 }).$type<InvoiceStatus>().default("draft").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_invoice_org_id").on(t.orgId),
    tenancyIdx: index("ix_invoice_tenancy_id").on(t.tenancyId),
    numberIdx: index("ix_invoice_number").on(t.number),
    tenancyPeriodIdx: index("ix_invoice_tenancy_period").on(t.tenancyId, t.periodMonth),
    orgCreatedAtIdx: index("ix_invoice_org_created_at").on(t.orgId, t.createdAt),
    orgStatusIdx: index("ix_invoice_org_status").on(t.orgId, t.status),
    orgDueDateIdx: index("ix_invoice_org_due_date").on(t.orgId, t.dueDate),
  }),
);

export const payment = pgTable(
  "payment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    invoiceId: uuid("invoice_id")
      .references(() => invoice.id, { onDelete: "cascade" })
      .notNull(),
    amountPaise: paise("amount_paise").notNull(),
    paidOn: date("paid_on").notNull(),
    mode: varchar("mode", { length: 10 }).$type<PaymentMode>().notNull(),
    utr: varchar("utr", { length: 60 }),
    screenshotUrl: varchar("screenshot_url", { length: 500 }),
    status: varchar("status", { length: 20 }).$type<PaymentStatus>().default("verified").notNull(),
    rejectReason: varchar("reject_reason", { length: 300 }),

    // Attribution (the visible face of the audit log).
    claimedByTenancyId: uuid("claimed_by_tenancy_id"),
    enteredByUserId: uuid("entered_by_user_id").references(() => userAccount.id, {
      onDelete: "set null",
    }),
    verifiedByUserId: uuid("verified_by_user_id").references(() => userAccount.id, {
      onDelete: "set null",
    }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_payment_org_id").on(t.orgId),
    invoiceIdx: index("ix_payment_invoice_id").on(t.invoiceId),
    orgCreatedAtIdx: index("ix_payment_org_created_at").on(t.orgId, t.createdAt),
    orgModeStatusIdx: index("ix_payment_org_mode_status").on(t.orgId, t.mode, t.status),
    enteredByModeIdx: index("ix_payment_entered_by_mode").on(t.enteredByUserId, t.mode, t.status),
    claimedByIdx: index("ix_payment_claimed_by").on(t.claimedByTenancyId),
  }),
);

// ---------------------------------------------------------------------------
// complaint / announcement
// ---------------------------------------------------------------------------
export const complaint = pgTable(
  "complaint",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    tenancyId: uuid("tenancy_id")
      .references(() => tenancy.id, { onDelete: "cascade" })
      .notNull(),
    propertyId: uuid("property_id")
      .references(() => property.id, { onDelete: "cascade" })
      .notNull(),
    category: varchar("category", { length: 40 }).notNull(),
    description: text("description").notNull(),
    photos: jsonb("photos").$type<unknown[]>().default([]).notNull(),
    status: varchar("status", { length: 20 }).$type<ComplaintStatus>().default("open").notNull(),
    assignedToUserId: uuid("assigned_to_user_id").references(() => userAccount.id, {
      onDelete: "set null",
    }),
    // Status timeline: [{status, note, at, by}]
    timeline: jsonb("timeline").$type<unknown[]>().default([]).notNull(),
    resolutionNote: text("resolution_note"),
    inProgressAt: timestamp("in_progress_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_complaint_org_id").on(t.orgId),
    tenancyIdx: index("ix_complaint_tenancy_id").on(t.tenancyId),
    propertyIdx: index("ix_complaint_property_id").on(t.propertyId),
    orgCreatedAtIdx: index("ix_complaint_org_created_at").on(t.orgId, t.createdAt),
    orgStatusIdx: index("ix_complaint_org_status").on(t.orgId, t.status),
    assignedToIdx: index("ix_complaint_assigned_to").on(t.assignedToUserId, t.status),
  }),
);

export const announcement = pgTable(
  "announcement",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    // Null property_id => all properties in org.
    propertyId: uuid("property_id").references(() => property.id, { onDelete: "cascade" }),
    postedByUserId: uuid("posted_by_user_id").references(() => userAccount.id, {
      onDelete: "set null",
    }),
    message: text("message").notNull(),
    // Manual wa.me round progress (v1).
    audienceCount: integer("audience_count").default(0).notNull(),
    sentCount: integer("sent_count").default(0).notNull(),
    sentTo: jsonb("sent_to").$type<unknown[]>().default([]).notNull(),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_announcement_org_id").on(t.orgId),
    orgCreatedAtIdx: index("ix_announcement_org_created_at").on(t.orgId, t.createdAt),
  }),
);

// ---------------------------------------------------------------------------
// audit_log — append-only. org_id nullable (super_admin actions have none).
// ---------------------------------------------------------------------------
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id"),
    actorUserId: uuid("actor_user_id"),
    actorLabel: varchar("actor_label", { length: 120 }).notNull(),
    action: varchar("action", { length: 80 }).notNull(), // e.g. "bed.block"
    entityType: varchar("entity_type", { length: 60 }).notNull(),
    entityId: varchar("entity_id", { length: 64 }),
    before: jsonb("before").$type<unknown>(),
    after: jsonb("after").$type<unknown>(),
    ...timestamps,
  },
  (t) => ({ orgIdx: index("ix_audit_log_org_id").on(t.orgId) }),
);

// ---------------------------------------------------------------------------
// electricity_reading — no org_id column; scoped via parent room in app layer.
// ---------------------------------------------------------------------------
export const electricityReading = pgTable(
  "electricity_reading",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    roomId: uuid("room_id")
      .references(() => room.id, { onDelete: "cascade" })
      .notNull(),
    billingMonth: varchar("billing_month", { length: 7 }).notNull(), // "2026-07"
    previousReading: doublePrecision("previous_reading").notNull(),
    currentReading: doublePrecision("current_reading").notNull(),
    ratePerUnitPaise: paise("rate_per_unit_paise").default(1000).notNull(),
    totalAmountPaise: paise("total_amount_paise").notNull(),
    isBilled: boolean("is_billed").default(false).notNull(),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_electricity_reading_org_id").on(t.orgId),
    roomIdx: index("ix_electricity_reading_room_id").on(t.roomId),
    roomMonthBilledIdx: index("ix_electricity_reading_room_month").on(
      t.roomId,
      t.billingMonth,
      t.isBilled,
    ),
  }),
);

// ---------------------------------------------------------------------------
// agreement — one rent (leave & license) agreement per tenancy. `data` holds the
// full merge-field snapshot so a signed agreement renders identically forever.
// ---------------------------------------------------------------------------
export const agreement = pgTable(
  "agreement",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    tenancyId: uuid("tenancy_id")
      .references(() => tenancy.id, { onDelete: "cascade" })
      .notNull(),
    tenantId: uuid("tenant_id")
      .references(() => tenant.id, { onDelete: "cascade" })
      .notNull(),
    templateVersion: varchar("template_version", { length: 10 }).default("v1.0").notNull(),
    status: varchar("status", { length: 20 }).default("sent").notNull(), // draft | sent | signed
    data: jsonb("data").$type<Record<string, unknown>>().default({}).notNull(),
    signedAt: timestamp("signed_at", { withTimezone: true }),
    signerName: varchar("signer_name", { length: 200 }),
    signerIp: varchar("signer_ip", { length: 64 }),
    signatureRef: varchar("signature_ref", { length: 64 }),
    ...timestamps,
  },
  (t) => ({
    tenancyUnique: uniqueIndex("uq_agreement_tenancy").on(t.tenancyId),
    orgIdx: index("ix_agreement_org_id").on(t.orgId),
  }),
);

export const expense = pgTable(
  "expense",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    propertyId: uuid("property_id")
      .references(() => property.id, { onDelete: "cascade" })
      .notNull(),
    recordedByUserId: uuid("recorded_by_user_id").references(() => userAccount.id, {
      onDelete: "set null",
    }),
    category: varchar("category", { length: 50 }).notNull(), // Maintenance, Utility, Salary, Rent, Taxes, Other
    amountPaise: paise("amount_paise").notNull(),
    spentOn: date("spent_on").notNull(),
    description: varchar("description", { length: 500 }),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_expense_org_id").on(t.orgId),
    propertyIdx: index("ix_expense_property_id").on(t.propertyId),
    spentOnIdx: index("ix_expense_spent_on").on(t.spentOn),
    orgCategoryIdx: index("ix_expense_org_category").on(t.orgId, t.category),
    recordedByIdx: index("ix_expense_recorded_by").on(t.recordedByUserId),
  }),
);

export const lead = pgTable(
  "lead",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    propertyId: uuid("property_id")
      .references(() => property.id, { onDelete: "cascade" })
      .notNull(),
    fullName: varchar("full_name", { length: 200 }).notNull(),
    phone: varchar("phone", { length: 20 }).notNull(),
    email: varchar("email", { length: 255 }),
    source: varchar("source", { length: 50 }).default("other").notNull(),
    status: varchar("status", { length: 30 }).default("new").notNull(),
    temperature: varchar("temperature", { length: 20 }).default("warm").notNull(), // hot | warm | cold
    notes: text("notes"),
    remarks: text("remarks"),
    lastContactedAt: timestamp("last_contacted_at", { withTimezone: true }),
    lastContactedByName: varchar("last_contacted_by_name", { length: 200 }),
    lastContactedByUserId: uuid("last_contacted_by_user_id").references(() => userAccount.id, {
      onDelete: "set null",
    }),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_lead_org_id").on(t.orgId),
    propertyIdx: index("ix_lead_property_id").on(t.propertyId),
    orgStatusIdx: index("ix_lead_org_status").on(t.orgId, t.status),
    temperatureIdx: index("ix_lead_temperature").on(t.temperature),
  }),
);

export const mealMenu = pgTable(
  "meal_menu",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    propertyId: uuid("property_id")
      .references(() => property.id, { onDelete: "cascade" })
      .notNull(),
    dayOfWeek: integer("day_of_week").notNull(), // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
    mealType: varchar("meal_type", { length: 20 }).notNull(), // "breakfast" | "lunch" | "snacks" | "dinner"
    items: text("items").notNull(),
    isSpecial: boolean("is_special").default(false).notNull(),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_meal_menu_org_id").on(t.orgId),
    propertyDayMealIdx: uniqueIndex("uq_meal_menu_prop_day_meal").on(
      t.propertyId,
      t.dayOfWeek,
      t.mealType
    ),
  })
);

export const mealAttendance = pgTable(
  "meal_attendance",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    propertyId: uuid("property_id")
      .references(() => property.id, { onDelete: "cascade" })
      .notNull(),
    tenancyId: uuid("tenancy_id")
      .references(() => tenancy.id, { onDelete: "cascade" })
      .notNull(),
    date: date("date").notNull(), // "YYYY-MM-DD"
    mealType: varchar("meal_type", { length: 20 }).notNull(), // "breakfast" | "lunch" | "snacks" | "dinner"
    optOut: boolean("opt_out").default(false).notNull(),
    guestCount: integer("guest_count").default(0).notNull(),
    notes: varchar("notes", { length: 200 }),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_meal_attendance_org_id").on(t.orgId),
    propertyDateMealIdx: index("ix_meal_attendance_prop_date_meal").on(
      t.propertyId,
      t.date,
      t.mealType
    ),
    tenancyDateMealIdx: uniqueIndex("uq_meal_attendance_tenancy_date_meal").on(
      t.tenancyId,
      t.date,
      t.mealType
    ),
  })
);

export const moveOutSettlement = pgTable(
  "move_out_settlement",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    tenancyId: uuid("tenancy_id")
      .references(() => tenancy.id, { onDelete: "cascade" })
      .notNull(),
    noticeDate: date("notice_date").notNull(),
    moveOutDate: date("move_out_date").notNull(),
    depositPaise: paise("deposit_paise").notNull(),
    pendingRentPaise: paise("pending_rent_paise").default(0).notNull(),
    unbilledElectricityPaise: paise("unbilled_electricity_paise").default(0).notNull(),
    deductionsPaise: paise("deductions_paise").default(0).notNull(),
    deductionBreakdown: jsonb("deduction_breakdown").$type<unknown[]>().default([]).notNull(),
    netRefundPaise: paise("net_refund_paise").notNull(),
    status: varchar("status", { length: 30 }).default("draft").notNull(), // draft | tenant_approved | settled | disputed
    refundMode: varchar("refund_mode", { length: 30 }), // upi | bank | cash
    refundUtr: varchar("refund_utr", { length: 80 }),
    refundAccountInfo: varchar("refund_account_info", { length: 200 }),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    tenantSignatureRef: varchar("tenant_signature_ref", { length: 64 }),
    inspectionNotes: text("inspection_notes"),
    inspectedByUserId: uuid("inspected_by_user_id").references(() => userAccount.id, {
      onDelete: "set null",
    }),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_move_out_settlement_org_id").on(t.orgId),
    tenancyUnique: uniqueIndex("uq_move_out_settlement_tenancy").on(t.tenancyId),
  })
);

export const visitorPass = pgTable(
  "visitor_pass",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    propertyId: uuid("property_id")
      .references(() => property.id, { onDelete: "cascade" })
      .notNull(),
    tenancyId: uuid("tenancy_id")
      .references(() => tenancy.id, { onDelete: "cascade" })
      .notNull(),
    visitorName: varchar("visitor_name", { length: 200 }).notNull(),
    phone: varchar("phone", { length: 20 }).notNull(),
    relation: varchar("relation", { length: 50 }).notNull(),
    visitType: varchar("visit_type", { length: 20 }).default("day_visit").notNull(), // day_visit | overnight_stay
    expectedArrival: timestamp("expected_arrival", { withTimezone: true }).notNull(),
    expectedDeparture: timestamp("expected_departure", { withTimezone: true }),
    actualCheckIn: timestamp("actual_check_in", { withTimezone: true }),
    actualCheckOut: timestamp("actual_check_out", { withTimezone: true }),
    status: varchar("status", { length: 20 }).default("pending").notNull(), // pending | approved | rejected | checked_in | checked_out
    overnightChargePaise: paise("overnight_charge_paise").default(0).notNull(),
    notes: text("notes"),
    approvedByUserId: uuid("approved_by_user_id").references(() => userAccount.id, {
      onDelete: "set null",
    }),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_visitor_pass_org_id").on(t.orgId),
    propertyIdx: index("ix_visitor_pass_property_id").on(t.propertyId),
    tenancyIdx: index("ix_visitor_pass_tenancy_id").on(t.tenancyId),
    propStatusIdx: index("ix_visitor_pass_prop_status").on(t.propertyId, t.status),
    propArrivalIdx: index("ix_visitor_pass_prop_arrival").on(t.propertyId, t.expectedArrival),
  })
);

// ---------------------------------------------------------------------------
// notification_log — WhatsApp & multi-channel notification outbox / audit ledger
// ---------------------------------------------------------------------------
export const notificationLog = pgTable(
  "notification_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    eventType: varchar("event_type", { length: 50 }).notNull(),
    recipientName: varchar("recipient_name", { length: 200 }).notNull(),
    recipientPhone: varchar("recipient_phone", { length: 20 }).notNull(),
    message: text("message").notNull(),
    channel: varchar("channel", { length: 20 }).default("whatsapp").notNull(),
    status: varchar("status", { length: 20 }).default("sent").notNull(),
    waLink: text("wa_link"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}).notNull(),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_notification_log_org_id").on(t.orgId),
    eventTypeIdx: index("ix_notification_log_event_type").on(t.eventType),
    recipientPhoneIdx: index("ix_notification_log_phone").on(t.recipientPhone),
    createdAtIdx: index("ix_notification_log_created_at").on(t.createdAt),
  })
);

// ---------------------------------------------------------------------------
// cash_handshake — Dynamic QR code and 4-digit OTP cash verification
// ---------------------------------------------------------------------------
export const cashHandshake = pgTable(
  "cash_handshake",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    tenancyId: uuid("tenancy_id")
      .references(() => tenancy.id, { onDelete: "cascade" })
      .notNull(),
    invoiceId: uuid("invoice_id")
      .references(() => invoice.id, { onDelete: "cascade" })
      .notNull(),
    amountPaise: paise("amount_paise").notNull(),
    handshakeCode: varchar("handshake_code", { length: 10 }).notNull(),
    qrToken: varchar("qr_token", { length: 120 }).notNull(),
    status: varchar("status", { length: 20 }).default("pending").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    verifiedByUserId: uuid("verified_by_user_id").references(() => userAccount.id, {
      onDelete: "set null",
    }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_cash_handshake_org_id").on(t.orgId),
    invoiceIdx: index("ix_cash_handshake_invoice_id").on(t.invoiceId),
    qrTokenUnique: uniqueIndex("uq_cash_handshake_qr_token").on(t.qrToken),
    codeIdx: index("ix_cash_handshake_code").on(t.handshakeCode),
    statusIdx: index("ix_cash_handshake_status").on(t.status),
  })
);

// ---------------------------------------------------------------------------
// manager_cash_settlement — Physical cash handover ledger between Manager and Owner
// ---------------------------------------------------------------------------
export const managerCashSettlement = pgTable(
  "manager_cash_settlement",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .references(() => organisation.id, { onDelete: "cascade" })
      .notNull(),
    managerUserId: uuid("manager_user_id")
      .references(() => userAccount.id, { onDelete: "cascade" })
      .notNull(),
    settledByUserId: uuid("settled_by_user_id")
      .references(() => userAccount.id, { onDelete: "cascade" })
      .notNull(),
    amountPaise: paise("amount_paise").notNull(),
    notes: text("notes"),
    settledAt: timestamp("settled_at", { withTimezone: true }).defaultNow().notNull(),
    ...timestamps,
  },
  (t) => ({
    orgIdx: index("ix_manager_cash_settlement_org_id").on(t.orgId),
    managerIdx: index("ix_manager_cash_settlement_manager_id").on(t.managerUserId),
    settledAtIdx: index("ix_manager_cash_settlement_settled_at").on(t.settledAt),
  })
);

// Convenient row-type exports.
export type Organisation = typeof organisation.$inferSelect;
export type Agreement = typeof agreement.$inferSelect;
export type UserAccount = typeof userAccount.$inferSelect;
export type Property = typeof property.$inferSelect;
export type Room = typeof room.$inferSelect;
export type Bed = typeof bed.$inferSelect;
export type Tenant = typeof tenant.$inferSelect;
export type Tenancy = typeof tenancy.$inferSelect;
export type Invoice = typeof invoice.$inferSelect;
export type Payment = typeof payment.$inferSelect;
export type Complaint = typeof complaint.$inferSelect;
export type Announcement = typeof announcement.$inferSelect;
export type AuditLog = typeof auditLog.$inferSelect;
export type Expense = typeof expense.$inferSelect;
export type Lead = typeof lead.$inferSelect;
export type MealMenu = typeof mealMenu.$inferSelect;
export type MealAttendance = typeof mealAttendance.$inferSelect;
export type MoveOutSettlement = typeof moveOutSettlement.$inferSelect;
export type VisitorPass = typeof visitorPass.$inferSelect;
export type NotificationLog = typeof notificationLog.$inferSelect;
export type CashHandshake = typeof cashHandshake.$inferSelect;
export type ManagerCashSettlement = typeof managerCashSettlement.$inferSelect;

export const schema = {
  organisation,
  userAccount,
  property,
  room,
  bed,
  tenant,
  tenancy,
  depositEntry,
  invoice,
  payment,
  complaint,
  announcement,
  auditLog,
  electricityReading,
  agreement,
  expense,
  lead,
  mealMenu,
  mealAttendance,
  moveOutSettlement,
  visitorPass,
  notificationLog,
  cashHandshake,
  managerCashSettlement,
};
