/**
 * POST /api/v1/properties/[id]/rooms/batch-delete — delete multiple rooms at once.
 * Rooms whose beds include an occupied/notice tenancy are SKIPPED (not errored), so the
 * safe ones still go through. Returns {deleted, skipped} + the refreshed grid.
 */
import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";

import { bed, room } from "@/lib/server/db/schema";
import { buildGrid, loadProperty } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const BatchDelete = z.object({ room_ids: z.array(z.string().uuid()).min(1).max(500) });

export const POST = orgRoute("rooms:delete", async ({ req, params, principal, tx }) => {
  const prop = await loadProperty(tx, principal, params.id);
  const { room_ids } = await parseBody(req, BatchDelete);

  // Only rooms that actually belong to this property (RLS already scopes to the org).
  const rooms = await tx
    .select()
    .from(room)
    .where(and(eq(room.propertyId, params.id), inArray(room.id, room_ids)));

  let deleted = 0;
  let skipped = 0;
  for (const r of rooms) {
    const beds = await tx.select().from(bed).where(eq(bed.roomId, r.id));
    if (beds.some((b) => b.status === "occupied" || b.status === "notice")) {
      skipped += 1; // has an active/notice tenancy — leave it alone
      continue;
    }
    await tx.delete(bed).where(eq(bed.roomId, r.id));
    await tx.delete(room).where(eq(room.id, r.id));
    deleted += 1;
  }

  await recordAudit(tx, principal, "room.batch_delete", "property", params.id, null, {
    deleted,
    skipped,
  });
  const grid = await buildGrid(tx, prop);
  return json({ deleted, skipped, ...grid });
});
