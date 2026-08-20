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
}

export interface Bed {
  id: string;
  label: string;
  status: BedStatus;
  blocked_reason: string | null;
  tenant_name?: string | null;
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
}

export interface PaymentTransactionItem {
  id: string;
  invoice_id: string;
  invoice_number?: string;
  tenant_name?: string;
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


