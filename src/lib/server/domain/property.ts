/**
 * Shared property/room/bed domain helpers used across the properties route handlers.
 * Serializers emit the snake_case contract (lib/types.ts); loaders enforce Layer-2 access
 * (assertPropertyAccess) on top of the RLS org wall.
 */
import "server-only";
import { and, eq, inArray } from "drizzle-orm";

import type { Tx } from "@/lib/server/db/pools";
import { bed, property, room, tenancy, tenant, type Bed, type Property, type Room } from "@/lib/server/db/schema";
import { NotFound } from "@/lib/server/http/errors";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import type { Principal } from "@/lib/server/rbac/principal";

export const bedLabel = (roomNumber: string, i: number) =>
  `${roomNumber}-${String.fromCharCode(65 + i)}`;

export const toPropertyRead = (p: Property) => ({
  id: p.id,
  name: p.name,
  address: p.address,
  property_type: p.propertyType,
  is_archived: p.isArchived,
  has_meals: p.hasMeals,
  has_visitors: p.hasVisitors,
});

export const bedOut = (b: Bed, tenantName?: string | null) => ({
  id: b.id,
  label: b.label,
  status: b.status,
  blocked_reason: b.blockedReason,
  tenant_name: tenantName || null,
});

export const roomOut = (r: Room, beds: Bed[], tenantNamesByBedId?: Map<string, string>) => ({
  id: r.id,
  number: r.number,
  floor: r.floor,
  capacity: r.capacity,
  has_ac: r.hasAc,
  has_balcony: r.hasBalcony,
  has_attached_bath: r.hasAttachedBath,
  default_rate_paise: r.defaultRatePaise,
  beds: [...beds]
    .sort((a, b) => a.label.localeCompare(b.label))
    .map((b) => bedOut(b, tenantNamesByBedId?.get(b.id))),
});

/** Load a property in the caller's org (RLS: other-org id -> not found) + property-scope guard. */
export async function loadProperty(
  tx: Tx,
  principal: Principal,
  propertyId: string,
): Promise<Property> {
  const [p] = await tx.select().from(property).where(eq(property.id, propertyId)).limit(1);
  if (!p) throw NotFound("Property not found");
  assertPropertyAccess(principal, p.id);
  return p;
}

/** Load a room + its beds, enforcing access via its parent property. */
export async function loadRoom(
  tx: Tx,
  principal: Principal,
  roomId: string,
): Promise<{ room: Room; beds: Bed[] }> {
  const [r] = await tx.select().from(room).where(eq(room.id, roomId)).limit(1);
  if (!r) throw NotFound("Room not found");
  await loadProperty(tx, principal, r.propertyId);
  const beds = await tx.select().from(bed).where(eq(bed.roomId, r.id));
  return { room: r, beds };
}

/** Load a bed + its room, enforcing access via the parent property. */
export async function loadBed(
  tx: Tx,
  principal: Principal,
  bedId: string,
): Promise<{ bed: Bed; room: Room }> {
  const [b] = await tx.select().from(bed).where(eq(bed.id, bedId)).limit(1);
  if (!b) throw NotFound("Bed not found");
  const [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);
  await loadProperty(tx, principal, r.propertyId);
  return { bed: b, room: r };
}

/** Re-read a room + beds and serialize (used as the response after mutations). */
export async function roomReadById(tx: Tx, roomId: string) {
  const [r] = await tx.select().from(room).where(eq(room.id, roomId)).limit(1);
  const beds = await tx.select().from(bed).where(eq(bed.roomId, roomId));
  return roomOut(r, beds);
}

/** Assemble the PropertyWithGrid response (rooms ordered by floor/number, live counts). */
export async function buildGrid(tx: Tx, prop: Property) {
  const rooms = await tx.select().from(room).where(eq(room.propertyId, prop.id));
  const roomIds = rooms.map((r) => r.id);
  const beds = roomIds.length
    ? await tx.select().from(bed).where(inArray(bed.roomId, roomIds))
    : [];

  const bedIds = beds.map((b) => b.id);
  const tenanciesWithTenants = bedIds.length
    ? await tx
        .select({
          bedId: tenancy.bedId,
          tenantName: tenant.fullName,
        })
        .from(tenancy)
        .innerJoin(tenant, eq(tenancy.tenantId, tenant.id))
        .where(
          and(
            inArray(tenancy.bedId, bedIds),
            inArray(tenancy.status, ["active", "notice"])
          )
        )
    : [];

  const tenantNamesByBedId = new Map<string, string>();
  for (const t of tenanciesWithTenants) {
    tenantNamesByBedId.set(t.bedId, t.tenantName);
  }

  const bedsByRoom = new Map<string, Bed[]>();
  for (const b of beds) {
    const list = bedsByRoom.get(b.roomId) ?? [];
    list.push(b);
    bedsByRoom.set(b.roomId, list);
  }

  const counts = { total: 0, occupied: 0, vacant: 0, notice: 0, blocked: 0 };
  for (const b of beds) {
    counts.total += 1;
    counts[b.status] += 1;
  }

  const roomsOut = [...rooms]
    .sort((a, b) => a.floor.localeCompare(b.floor) || a.number.localeCompare(b.number))
    .map((r) => roomOut(r, bedsByRoom.get(r.id) ?? [], tenantNamesByBedId));

  return { ...toPropertyRead(prop), rooms: roomsOut, counts };
}
