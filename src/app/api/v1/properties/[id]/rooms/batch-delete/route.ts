/**
 * POST /api/v1/properties/[id]/rooms/batch-delete — delete multiple rooms at once.
 * Removes the rooms, beds, and any associated tenancies cleanly.
 * Returns {deleted, skipped} + the refreshed grid.
 */
import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";

import { bed, room, tenancy } from "@/lib/server/db/schema";
import { buildGrid, loadProperty } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const BatchDelete = z.object({
  room_ids: z.array(z.string().uuid()).optional(),
  roomIds: z.array(z.string().uuid()).optional(),
});

export const POST = orgRoute("rooms:delete", async ({ req, params, principal, tx }) => {
  const prop = await loadProperty(tx, principal, params.id);
  const body = await parseBody(req, BatchDelete);
  const targetIds = (body.room_ids || body.roomIds || []).filter(Boolean);

  if (targetIds.length === 0) {
    const grid = await buildGrid(tx, prop);
    return json({ deleted: 0, skipped: 0, ...grid });
  }

  // Only rooms that actually belong to this property (RLS already scopes to the org).
  const rooms = await tx
    .select()
    .from(room)
    .where(and(eq(room.propertyId, params.id), inArray(room.id, targetIds)));

  let deleted = 0;

  for (const r of rooms) {
    const beds = await tx.select().from(bed).where(eq(bed.roomId, r.id));
    const bedIds = beds.map((b) => b.id);

    if (bedIds.length > 0) {
      // Cleanly remove any linked tenancies for these beds
      await tx.delete(tenancy).where(inArray(tenancy.bedId, bedIds));
      await tx.delete(bed).where(inArray(bed.id, bedIds));
    }

    await tx.delete(room).where(eq(room.id, r.id));
    deleted += 1;
  }

  await recordAudit(tx, principal, "room.batch_delete", "property", params.id, null, {
    deleted,
    skipped: 0,
  });

  const grid = await buildGrid(tx, prop);
  return json({ deleted, skipped: 0, ...grid });
});
