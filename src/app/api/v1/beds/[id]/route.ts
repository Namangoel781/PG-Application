/** PATCH/DELETE /api/v1/beds/[id] — rename or delete a bed (properties.py). */
import { z } from "zod";
import { and, eq, ne } from "drizzle-orm";

import { bed, room } from "@/lib/server/db/schema";
import { bedOut, loadBed } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { Conflict, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const BedUpdate = z.object({ label: z.string().min(1).max(30) });

export const PATCH = orgRoute("beds:update", async ({ req, params, principal, tx }) => {
  const { bed: b, room: r } = await loadBed(tx, principal, params.id);
  const body = await parseBody(req, BedUpdate);

  const clash = await tx
    .select({ id: bed.id })
    .from(bed)
    .where(and(eq(bed.roomId, r.id), eq(bed.label, body.label), ne(bed.id, b.id)))
    .limit(1);
  if (clash.length) throw Conflict("A bed with this label already exists in this room");

  const before = { label: b.label };
  const [updated] = await tx
    .update(bed)
    .set({ label: body.label })
    .where(eq(bed.id, b.id))
    .returning();
  await recordAudit(tx, principal, "bed.update", "bed", b.id, before, { label: updated.label });
  return json(bedOut(updated));
});

export const DELETE = orgRoute("beds:delete", async ({ params, principal, tx }) => {
  const { bed: b, room: r } = await loadBed(tx, principal, params.id);
  if (b.status === "occupied" || b.status === "notice") {
    throw Conflict("Cannot delete a bed that has an active or notice tenancy.");
  }
  await tx.delete(bed).where(eq(bed.id, b.id));
  await tx.update(room).set({ capacity: Math.max(0, r.capacity - 1) }).where(eq(room.id, r.id));
  await recordAudit(tx, principal, "bed.delete", "bed", b.id);
  return json(undefined, 204);
});
