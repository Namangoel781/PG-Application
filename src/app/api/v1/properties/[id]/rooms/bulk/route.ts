/** POST /api/v1/properties/[id]/rooms/bulk — create a range of rooms (skips existing numbers). */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { bed, room } from "@/lib/server/db/schema";
import { bedLabel, buildGrid, loadProperty } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const BulkRoomRequest = z.object({
  floor: z.string().max(20).default("Ground"),
  start_number: z.number().int().min(0),
  end_number: z.number().int().min(0),
  beds_per_room: z.number().int().min(1).max(20),
  has_ac: z.boolean().default(false),
  has_balcony: z.boolean().default(false),
  has_attached_bath: z.boolean().default(false),
  default_rate_paise: z.number().int().min(0).default(0),
});

export const POST = orgRoute("rooms:create", async ({ req, params, principal, tx }) => {
  const prop = await loadProperty(tx, principal, params.id);
  const body = await parseBody(req, BulkRoomRequest);
  if (body.end_number < body.start_number) throw BadRequest("end_number must be >= start_number");

  const existing = await tx
    .select({ number: room.number })
    .from(room)
    .where(eq(room.propertyId, params.id));
  const taken = new Set(existing.map((r) => r.number));

  let created = 0;
  for (let n = body.start_number; n <= body.end_number; n++) {
    const number = String(n);
    if (taken.has(number)) continue;
    const [r] = await tx
      .insert(room)
      .values({
        propertyId: params.id,
        number,
        floor: body.floor,
        capacity: body.beds_per_room,
        hasAc: body.has_ac,
        hasBalcony: body.has_balcony,
        hasAttachedBath: body.has_attached_bath,
        defaultRatePaise: body.default_rate_paise,
      })
      .returning({ id: room.id });
    await tx.insert(bed).values(
      Array.from({ length: body.beds_per_room }, (_, i) => ({
        roomId: r.id,
        label: bedLabel(number, i),
      })),
    );
    created += 1;
  }

  await recordAudit(tx, principal, "room.bulk_create", "property", params.id, null, {
    rooms: created,
  });
  return json(await buildGrid(tx, prop), 201);
});
