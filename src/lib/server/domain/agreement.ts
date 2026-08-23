/**
 * Rent-agreement domain: build the merge-field snapshot from org + tenancy + tenant,
 * and serialize an agreement row for the API. The snapshot (stored in agreement.data)
 * is what the document renders from — never re-derived — so a signed agreement is immutable.
 *
 * Owner details + defaults come from organisation.business_details (a flexible jsonb), so
 * no extra columns were needed. See the settings "Rent agreement" card.
 */
import "server-only";

import type { Agreement, Bed, Organisation, Property, Room, Tenancy, Tenant } from "@/lib/server/db/schema";

export const TEMPLATE_VERSION = "v1.0";

export interface AgreementOverrides {
  tenant_govt_id?: string;
  tenant_permanent_address?: string;
  lock_in_months?: number;
  notice_period_days?: number;
  deposit_refund_days?: number;
  electricity_type?: string; // "included" | "submeter" | "fixed" | "separate"
  electricity_rate_per_unit?: number;
  electricity_fixed_amount?: number;
  special_terms?: string;
}

const sharingLabel = (n: number) =>
  n === 1 ? "Single sharing" : n === 2 ? "Double sharing" : n === 3 ? "Triple sharing" : `${n} sharing`;

/** start (YYYY-MM-DD) + 11 months − 1 day → the standard 11-month term end date. */
function elevenMonthEnd(start: string): string {
  const [y, m, d] = start.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + 11, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

function electricityClause(mode: string, ratePerUnit?: number, fixedAmount?: number): string {
  if (mode === "included")
    return "Electricity, water and maintenance charges are included in the monthly rent.";
  if (mode === "submeter")
    return `Electricity shall be charged as per the sub-meter reading for the allotted unit at ₹${(ratePerUnit ?? 10).toFixed(2)} per unit, payable monthly by the Tenant.`;
  if (mode === "fixed")
    return `A fixed electricity charge of ₹${(fixedAmount ?? 500).toLocaleString("en-IN")} per month shall be payable by the Tenant along with the rent.`;
  return "Electricity charges shall be billed separately each month and are payable by the Tenant along with the rent.";
}

/** Build the full merge-field snapshot. `bd` = organisation.business_details. */
export function buildAgreementData(args: {
  org: Organisation;
  tenant: Tenant;
  tenancy: Tenancy;
  bed: Bed;
  room: Room;
  property: Property;
  ownerPhone?: string | null; // fallback: the owner user's phone
  overrides?: AgreementOverrides;
}): Record<string, unknown> {
  const { org, tenant, tenancy, bed, room, property, ownerPhone, overrides = {} } = args;
  const bd = (org.businessDetails ?? {}) as Record<string, string>;

  const start = tenancy.joinDate;
  const num = (v: string | number | undefined, dflt: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : dflt;
  };

  const elecMode = overrides.electricity_type || bd.electricity_mode || "separate";
  const elecClause = electricityClause(
    elecMode,
    overrides.electricity_rate_per_unit ?? (bd.electricity_rate ? Number(bd.electricity_rate) : undefined),
    overrides.electricity_fixed_amount ?? (bd.electricity_fixed ? Number(bd.electricity_fixed) : undefined)
  );

  return {
    template_version: TEMPLATE_VERSION,
    generated_date: new Date().toISOString().slice(0, 10),

    // Owner
    owner_legal_name: bd.legal_name || org.name,
    owner_govt_id: bd.owner_govt_id || bd.cin || bd.pan || "",
    owner_address: bd.owner_address || "",
    owner_phone: bd.owner_phone || ownerPhone || "",

    // Property / unit
    property_full_address: property.address || property.name,
    property_name: property.name,
    unit_no: room.number,
    bed_label: bed.label,
    sharing_type: sharingLabel(room.capacity),

    // Term
    start_date: start,
    end_date: elevenMonthEnd(start),

    // Money (paise; formatted client-side)
    monthly_rent_paise: tenancy.agreedRentPaise,
    security_deposit_paise: tenancy.depositPaise,
    rent_due_day: org.invoiceDueDay,

    // Terms (overridable per tenant, else property defaults)
    lock_in_months: overrides.lock_in_months ?? num(bd.lock_in_months, 3),
    notice_period_days: overrides.notice_period_days ?? num(bd.notice_days, 30),
    deposit_refund_days: overrides.deposit_refund_days ?? num(bd.deposit_refund_days, 30),
    electricity_clause: elecClause,
    special_terms: (overrides.special_terms ?? "").trim(),

    // Tenant
    tenant_name: tenant.fullName,
    tenant_phone: tenant.phone,
    tenant_govt_id: (overrides.tenant_govt_id ?? "").trim(),
    tenant_permanent_address: (overrides.tenant_permanent_address ?? "").trim(),

    // House rules + jurisdiction
    house_rules: (bd.house_rules || "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean),
    jurisdiction_city: bd.jurisdiction_city || "",
  };
}

export function agreementRead(a: Agreement) {
  return {
    id: a.id,
    tenancy_id: a.tenancyId,
    tenant_id: a.tenantId,
    template_version: a.templateVersion,
    status: a.status,
    data: a.data,
    signed_at: a.signedAt,
    signer_name: a.signerName,
    signature_ref: a.signatureRef,
    created_at: a.createdAt,
  };
}
