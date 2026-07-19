/** Complaint serializer + single-row enrichment (tenant_name / room_number) — complaints.py. */
import "server-only";
import { eq } from "drizzle-orm";

import type { Tx } from "@/lib/server/db/pools";
import { bed, room, tenancy, tenant, type Complaint } from "@/lib/server/db/schema";

export const complaintRead = (
  c: Complaint,
  tenantName: string | null,
  roomNumber: string | null,
) => ({
  id: c.id,
  org_id: c.orgId,
  tenancy_id: c.tenancyId,
  property_id: c.propertyId,
  category: c.category,
  description: c.description,
  photos: c.photos,
  status: c.status,
  assigned_to_user_id: c.assignedToUserId,
  timeline: c.timeline,
  resolution_note: c.resolutionNote,
  in_progress_at: c.inProgressAt,
  resolved_at: c.resolvedAt,
  created_at: c.createdAt,
  updated_at: c.updatedAt,
  tenant_name: tenantName ?? "—",
  room_number: roomNumber ?? null,
});

/** Resolve the display tenant_name + room_number for a complaint's tenancy. */
export async function enrichComplaint(
  tx: Tx,
  c: Complaint,
): Promise<{ tenantName: string | null; roomNumber: string | null }> {
  const [tc] = await tx.select().from(tenancy).where(eq(tenancy.id, c.tenancyId)).limit(1);
  if (!tc) return { tenantName: null, roomNumber: null };
  const [t] = await tx.select().from(tenant).where(eq(tenant.id, tc.tenantId)).limit(1);
  const [b] = await tx.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = b ? await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1) : [];
  return { tenantName: t?.fullName ?? null, roomNumber: r?.number ?? null };
}
