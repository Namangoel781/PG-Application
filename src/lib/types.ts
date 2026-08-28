export type Role = "super_admin" | "org_owner" | "property_manager" | "tenant";
export type BedStatus = "vacant" | "occupied" | "notice" | "blocked";

export interface Me {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  org_id: string | null;
  property_id: string | null;
}

export interface Property {
  id: string;
  name: string;
  address: string | null;
  property_type: "boys" | "girls" | "co-living";
  is_archived: boolean;
  has_meals?: boolean;
  has_visitors?: boolean;
}

export interface Bed {
  id: string;
  label: string;
  status: BedStatus;
  blocked_reason: string | null;
  tenant_id?: string | null;
  tenant_name?: string | null;
  tenant_phone?: string | null;
  tenant_email?: string | null;
  rent_paise?: number | null;
  daily_rate_paise?: number | null;
  total_days?: number | null;
  check_in_date?: string | null;
  check_out_date?: string | null;
  notice_date?: string | null;
  stay_type?: "monthly" | "short_term" | string | null;
  tenancy_status?: string | null;
}

export interface Room {
  id: string;
  number: string;
  floor: string;
  capacity: number;
  has_ac: boolean;
  has_balcony: boolean;
  has_attached_bath: boolean;
  default_rate_paise: number;
  beds: Bed[];
}

export interface BedCounts {
  total: number;
  occupied: number;
  vacant: number;
  notice: number;
  blocked: number;
}

export interface PropertyGrid extends Property {
  rooms: Room[];
  counts: BedCounts;
}

export interface Settings {
  id: string;
  name: string;
  is_demo: boolean;
  logo_url: string | null;
  accent_color: string;
  upi_vpa: string | null;
  qr_image_url: string | null;
  invoice_generation_day: number;
  invoice_due_day: number;
  prorata_mode: string;
  gst_rate: number;
  gst_type: string;
  gstin: string | null;
  business_details: BusinessDetails;
  wa_templates: Record<string, string>;
  notification_matrix?: Record<string, boolean>;
}

export interface BankAccount {
  id: string;
  bank_name: string;
  account_holder: string;
  account_number: string;
  ifsc: string;
  branch?: string;
  is_primary: boolean;
}

export interface BusinessDetails {
  legal_name?: string;
  cin?: string;
  pan?: string;
  bank_name?: string;
  account_holder?: string;
  account_number?: string;
  ifsc?: string;
  branch?: string;
  notes?: string;
  // Rent-agreement owner defaults (also stored in the same jsonb bag).
  owner_govt_id?: string;
  owner_phone?: string;
  owner_address?: string;
  jurisdiction_city?: string;
  lock_in_months?: string;
  notice_days?: string;
  deposit_refund_days?: string;
  electricity_mode?: string;
  house_rules?: string;
  bank_accounts?: BankAccount[];
  [key: string]: any;
}

export interface Staff {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: Role;
  is_active: boolean;
  discount_limit_paise: number;
  property_id: string | null;
  wa_link?: string | null;
  email_sent?: boolean;
}

export interface OrgSummary {
  id: string;
  name: string;
  is_demo: boolean;
  accent_color: string;
  logo_url: string | null;
}

export interface Tenant {
  id: string;
  org_id: string;
  full_name: string;
  phone: string;
  photo_url: string | null;
  govt_id: string | null;
  permanent_address: string | null;
  workplace: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  parent_contact_name: string | null;
  parent_contact_phone: string | null;
  documents: { label: string; url: string; uploaded_by?: string; uploaded_at?: string }[];
  created_at: string;
  updated_at: string | null;
}

export interface Tenancy {
  id: string;
  org_id: string;
  tenant_id: string;
  bed_id: string;
  agreed_rent_paise: number;
  deposit_paise: number;
  join_date: string;
  notice_date: string | null;
  move_out_date: string | null;
  stay_type?: "monthly" | "short_term";
  daily_rate_paise?: number;
  total_days?: number | null;
  check_in_date?: string | null;
  check_out_date?: string | null;
  includes_meals?: boolean;
  prorata_mode: string;
  status: "active" | "notice" | "archived";
  magic_token: string;
  token_revoked: boolean;
}

export interface TenantDirectoryItem {
  id: string;
  full_name: string;
  phone: string;
  status: "active" | "notice" | "moved_out";
  tenancy_id: string | null;
  property_name: string | null;
  room_number: string | null;
  bed_label: string | null;
  agreed_rent_paise: number | null;
  deposit_paise: number | null;
  magic_token: string | null;
  stay_type?: "monthly" | "short_term";
  daily_rate_paise?: number;
  total_days?: number | null;
  check_in_date?: string | null;
  check_out_date?: string | null;
  includes_meals?: boolean;
}

export interface PaymentTransactionItem {
  id: string;
  invoice_id: string;
  invoice_number?: string;
  tenant_name?: string;
  tenant_phone?: string | null;
  room_number?: string;
  property_name?: string;
  amount_paise: number;
  paid_on: string;
  mode: "upi" | "cash" | "bank" | "gateway";
  utr: string | null;
  status: "claimed" | "verified" | "rejected";
  reject_reason?: string | null;
  verified_at?: string | null;
}

export interface PaymentReceiptData {
  receipt_number: string;
  payment_id: string;
  invoice_id: string;
  invoice_number: string;
  period_month: string;
  paid_on: string;
  mode: string;
  utr: string | null;
  status: string;
  amount_paise: number;
  org_name: string;
  org_logo?: string | null;
  org_gstin?: string | null;
  org_address?: string | null;
  tenant_name: string;
  tenant_phone: string;
  property_name: string;
  room_number: string;
  bed_label: string;
  line_items: Array<{ label: string; amount_paise: number; note?: string }>;
}

export type MealType = "breakfast" | "lunch" | "snacks" | "dinner";

export interface MealMenuItem {
  id: string;
  property_id: string;
  day_of_week: number;
  meal_type: MealType;
  items: string;
  is_special: boolean;
}

export interface MealHeadcountItem {
  meal_type: MealType;
  label: string;
  cutoff_time: string;
  is_past_cutoff: boolean;
  total_residents: number;
  opt_outs: number;
  guests: number;
  expected_plates: number;
  menu_items: string;
  is_special?: boolean;
}

export interface TenantMealStatus {
  meal_type: MealType;
  label: string;
  items: string;
  is_special: boolean;
  cutoff_time: string;
  is_past_cutoff: boolean;
  opt_out: boolean;
  guest_count: number;
}

export interface MoveOutSettlementData {
  id: string;
  tenancy_id: string;
  tenant_name: string;
  phone: string;
  property_name: string;
  room_number: string;
  bed_label: string;
  join_date: string;
  notice_date: string;
  move_out_date: string;
  deposit_paise: number;
  pending_rent_paise: number;
  unbilled_electricity_paise: number;
  deductions_paise: number;
  deduction_breakdown: Array<{ category: string; amount_paise: number; reason: string }>;
  net_refund_paise: number;
  status: "draft" | "tenant_approved" | "settled" | "disputed";
  refund_mode: string | null;
  refund_utr: string | null;
  refund_account_info: string | null;
  inspection_notes: string | null;
  settled_at: string | null;
}

export interface VisitorPassItem {
  id: string;
  property_id: string;
  property_name?: string;
  tenancy_id: string;
  tenant_name?: string;
  room_number?: string;
  visitor_name: string;
  phone: string;
  relation: string;
  visit_type: "day_visit" | "overnight_stay";
  expected_arrival: string;
  expected_departure: string | null;
  actual_check_in: string | null;
  actual_check_out: string | null;
  status: "pending" | "approved" | "rejected" | "checked_in" | "checked_out";
  overnight_charge_paise: number;
  notes: string | null;
  created_at: string;
}

export interface AnalyticsOverviewData {
  occupancy: {
    total_beds: number;
    occupied_beds: number;
    vacant_beds: number;
    notice_beds: number;
    blocked_beds: number;
    occupancy_pct: number;
  };
  financials: {
    billed_paise: number;
    collected_paise: number;
    collection_pct: number;
    expenses_paise: number;
    net_operating_income_paise: number;
  };
  aging_dues: {
    current_paise: number;
    days_1_7_paise: number;
    days_8_30_paise: number;
    days_30_plus_paise: number;
    total_overdue_paise: number;
    overdue_count: number;
  };
  property_breakdown: Array<{
    id: string;
    name: string;
    total_beds: number;
    occupied_beds: number;
    vacant_beds: number;
    occupancy_pct: number;
    collected_paise: number;
    billed_paise: number;
  }>;
  recent_activity: Array<{
    id: string;
    type: "payment" | "complaint" | "lead" | "visitor" | "notice";
    title: string;
    subtitle: string;
    person_name?: string;
    room_number?: string | null;
    timestamp: string;
    amount_paise?: number;
    status?: string;
  }>;
}

export interface NotificationMatrixSettings {
  auto_invoice_created: boolean;
  auto_rent_reminder: boolean;
  auto_payment_receipt: boolean;
  auto_welcome_onboarding: boolean;
  auto_agreement_ready: boolean;
  auto_gate_pass_approved: boolean;
  auto_complaint_status: boolean;
  auto_moveout_settlement: boolean;
  auto_daily_menu: boolean;
}

export type WhatsAppEventType =
  | "welcome"
  | "rent_invoice"
  | "rent_reminder"
  | "overdue_nudge"
  | "receipt"
  | "agreement"
  | "settlement"
  | "gate_pass"
  | "complaint"
  | "meal_menu"
  | "announcement"
  | "staff_credentials"
  | "custom";

export interface NotificationLogItem {
  id: string;
  org_id: string;
  event_type: WhatsAppEventType;
  recipient_name: string;
  recipient_phone: string;
  message: string;
  channel: string;
  status: "sent" | "delivered" | "failed" | "queued";
  wa_link: string | null;
  metadata?: Record<string, any>;
  created_at: string;
  updated_at?: string;
}

export interface WhatsAppSendPayload {
  recipient_name: string;
  recipient_phone: string;
  event_type: WhatsAppEventType;
  variables?: Record<string, string | number>;
  custom_message?: string;
  metadata?: Record<string, any>;
}



