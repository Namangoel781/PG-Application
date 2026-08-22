/** Shared tenant/tenancy serializers + the manager tenant-scope guard (tenants.py). */
import "server-only";
import { and, eq } from "drizzle-orm";

import type { Tx } from "@/lib/server/db/pools";
import { bed, room, tenancy, type Tenancy, type Tenant } from "@/lib/server/db/schema";
import { Forbidden } from "@/lib/server/http/errors";
import { isManager, type Principal } from "@/lib/server/rbac/principal";

export const tenantRead = (t: Tenant) => ({
  id: t.id,
  org_id: t.orgId,
  full_name: t.fullName,
  phone: t.phone,
  photo_url: t.photoUrl,
  govt_id: t.govtId,
  permanent_address: t.permanentAddress,
  workplace: t.workplace,
  emergency_contact_name: t.emergencyContactName,
  emergency_contact_phone: t.emergencyContactPhone,
  parent_contact_name: t.parentContactName,
  parent_contact_phone: t.parentContactPhone,
  documents: t.documents,
  created_at: t.createdAt,
  updated_at: t.updatedAt,
});

export const tenancyRead = (tc: Tenancy) => ({
  id: tc.id,
  org_id: tc.orgId,
  tenant_id: tc.tenantId,
  bed_id: tc.bedId,
  agreed_rent_paise: tc.agreedRentPaise,
  deposit_paise: tc.depositPaise,
  join_date: tc.joinDate,
  notice_date: tc.noticeDate,
  move_out_date: tc.moveOutDate,
  stay_type: tc.stayType,
  daily_rate_paise: tc.dailyRatePaise,
  total_days: tc.totalDays,
  check_in_date: tc.checkInDate,
  check_out_date: tc.checkOutDate,
  includes_meals: tc.includesMeals,
  prorata_mode: tc.prorataMode,
  status: tc.status,
  magic_token: tc.magicToken,
  token_revoked: tc.tokenRevoked,
  created_at: tc.createdAt,
  updated_at: tc.updatedAt,
});

/**
 * A property manager may only touch a tenant who has a (non-archived) tenancy in their
 * assigned property. Org-wide roles (owner/super_admin) always pass.
 */
export async function assertManagerTenantAccess(
  tx: Tx,
  principal: Principal,
  tenantId: string,
): Promise<void> {
  if (!isManager(principal) || !principal.propertyId) {
    if (isManager(principal)) throw Forbidden("No access to this tenant");
    return;
  }
  const rows = await tx
    .select({ id: tenancy.id })
    .from(tenancy)
    .innerJoin(bed, eq(tenancy.bedId, bed.id))
    .innerJoin(room, eq(bed.roomId, room.id))
    .where(and(eq(tenancy.tenantId, tenantId), eq(room.propertyId, principal.propertyId)))
    .limit(1);
  if (!rows.length) throw Forbidden("No access to this tenant");
}

export const todayISO = () => new Date().toISOString().slice(0, 10);
