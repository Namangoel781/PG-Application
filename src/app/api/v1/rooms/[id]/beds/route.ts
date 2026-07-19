/** POST /api/v1/rooms/[id]/beds — add a bed to a room (properties.py::add_bed_to_room). */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { bed, room } from "@/lib/server/db/schema";
import { loadRoom, roomReadById } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { Conflict, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const BedCreate = z.object({ label: z.string().min(1).max(30) });

export const POST = orgRoute("rooms:update", async ({ req, params, principal, tx }) => {
  const { room: r, beds } = await loadRoom(tx, principal, params.id);
  const body = await parseBody(req, BedCreate);

  if (beds.some((b) => b.label.toLowerCase() === body.label.toLowerCase())) {
    throw Conflict("A bed with this label already exists in this room");
  }

  const [newBed] = await tx
    .insert(bed)
    .values({ roomId: r.id, label: body.label, status: "vacant" })
    .returning({ id: bed.id });
  await tx.update(room).set({ capacity: r.capacity + 1 }).where(eq(room.id, r.id));
  await recordAudit(tx, principal, "bed.create", "bed", newBed.id, null, { label: body.label });
  return json(await roomReadById(tx, r.id), 201);
});
