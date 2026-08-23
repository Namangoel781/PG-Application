/** PATCH/DELETE /api/v1/rooms/[id] — update or delete a room (properties.py). */
import { z } from "zod";
import { and, eq, inArray, ne } from "drizzle-orm";

import { bed, room, tenancy } from "@/lib/server/db/schema";
import { loadRoom, roomReadById } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { Conflict, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const RoomUpdate = z.object({
  number: z.string().min(1).max(20).optional(),
  floor: z.string().max(20).optional(),
  has_ac: z.boolean().optional(),
  has_balcony: z.boolean().optional(),
  has_attached_bath: z.boolean().optional(),
  default_rate_paise: z.number().int().min(0).optional(),
});

export const PATCH = orgRoute("rooms:update", async ({ req, params, principal, tx }) => {
  const { room: r } = await loadRoom(tx, principal, params.id);
  const body = await parseBody(req, RoomUpdate);

  if (body.number !== undefined && body.number !== r.number) {
    const clash = await tx
      .select({ id: room.id })
      .from(room)
      .where(
        and(eq(room.propertyId, r.propertyId), eq(room.number, body.number), ne(room.id, r.id)),
      )
      .limit(1);
    if (clash.length) throw Conflict("Room number already exists in this property");
  }

  const patch: Record<string, unknown> = {};
  if (body.number !== undefined) patch.number = body.number;
  if (body.floor !== undefined) patch.floor = body.floor;
  if (body.has_ac !== undefined) patch.hasAc = body.has_ac;
  if (body.has_balcony !== undefined) patch.hasBalcony = body.has_balcony;
  if (body.has_attached_bath !== undefined) patch.hasAttachedBath = body.has_attached_bath;
  if (body.default_rate_paise !== undefined) patch.defaultRatePaise = body.default_rate_paise;
  if (Object.keys(patch).length) await tx.update(room).set(patch).where(eq(room.id, r.id));

  await recordAudit(tx, principal, "room.update", "room", r.id);
  return json(await roomReadById(tx, r.id));
});

export const DELETE = orgRoute("rooms:delete", async ({ params, principal, tx }) => {
  const { room: r, beds } = await loadRoom(tx, principal, params.id);

  const bedIds = beds.map((b) => b.id);
  if (bedIds.length > 0) {
    // Delete any linked tenancies so beds can be cleanly deleted
    await tx.delete(tenancy).where(inArray(tenancy.bedId, bedIds));
    await tx.delete(bed).where(inArray(bed.id, bedIds));
  }

  await tx.delete(room).where(eq(room.id, r.id));
  await recordAudit(tx, principal, "room.delete", "room", r.id);
  return json(undefined, 204);
});
