/**
 * GET /api/v1/tenants/[id]/police-verification — structured data for State Police Tenant Verification Form.
 */
import { and, eq, sql } from "drizzle-orm";

import { bed, organisation, property, room, tenancy, tenant } from "@/lib/server/db/schema";
import { NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { isManager } from "@/lib/server/rbac/principal";

export const runtime = "nodejs";

export const GET = orgRoute("tenants:read", async ({ params, principal, tx }) => {
  const tenantId = params.id;

  const [t] = await tx
    .select()
    .from(tenant)
    .where(and(eq(tenant.orgId, principal.orgId!), eq(tenant.id, tenantId)))
    .limit(1);

  if (!t) throw NotFound("Resident not found");

  const [tc] = await tx
    .select()
    .from(tenancy)
    .where(and(eq(tenancy.orgId, principal.orgId!), eq(tenancy.tenantId, tenantId)))
    .orderBy(sql`${tenancy.createdAt} DESC`)
    .limit(1);

  let p = null;
  let r = null;
  let b = null;

  if (tc) {
    [b] = await tx.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
    if (b) [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);
    if (r) [p] = await tx.select().from(property).where(eq(property.id, r.propertyId)).limit(1);
  }

  if (p && isManager(principal)) {
    assertPropertyAccess(principal, p.id);
  }

  const [org] = await tx
    .select()
    .from(organisation)
    .where(eq(organisation.id, principal.orgId!))
    .limit(1);

  const businessDetails = (org?.businessDetails as Record<string, string>) || {};

  return json({
    tenant: {
      id: t.id,
      full_name: t.fullName,
      phone: t.phone,
      photo_url: t.photoUrl,
      govt_id: t.govtId || "N/A",
      permanent_address: t.permanentAddress || "N/A",
      workplace: t.workplace || "N/A",
      parent_name: t.parentContactName || "N/A",
      parent_phone: t.parentContactPhone || "N/A",
      emergency_name: t.emergencyContactName || "N/A",
      emergency_phone: t.emergencyContactPhone || "N/A",
      documents: t.documents || [],
      join_date: tc?.joinDate || new Date().toISOString().split("T")[0],
    },
    stay_details: {
      property_name: p?.name || "PG Residency",
      property_address: p?.address || "Local PG Address",
      room_number: r?.number || "—",
      bed_label: b?.label || "—",
    },
    landlord: {
      org_name: org?.name || "PG Management",
      legal_name: businessDetails.legal_name || org?.name || "PG Owner",
      pan: businessDetails.pan || "N/A",
      gstin: org?.gstin || "N/A",
      owner_phone: businessDetails.owner_phone || "N/A",
      owner_address: businessDetails.owner_address || p?.address || "N/A",
    },
    generated_at: new Date().toISOString(),
  });
});
