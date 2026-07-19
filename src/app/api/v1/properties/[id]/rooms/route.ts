/** POST /api/v1/properties/[id]/rooms — create a room + its beds (properties.py::create_room). */
import { z } from "zod";

import { bed, room } from "@/lib/server/db/schema";
import { bedLabel, loadProperty, roomReadById } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const RoomCreate = z.object({
  number: z.string().min(1).max(20),
  floor: z.string().max(20).default("Ground"),
  capacity: z.number().int().min(1).max(20).default(1),
  has_ac: z.boolean().default(false),
  has_balcony: z.boolean().default(false),
  has_attached_bath: z.boolean().default(false),
  default_rate_paise: z.number().int().min(0).default(0),
});

export const POST = orgRoute("rooms:create", async ({ req, params, principal, tx }) => {
  await loadProperty(tx, principal, params.id);
  const body = await parseBody(req, RoomCreate);

  const [r] = await tx
    .insert(room)
    .values({
      propertyId: params.id,
      number: body.number,
      floor: body.floor,
      capacity: body.capacity,
      hasAc: body.has_ac,
      hasBalcony: body.has_balcony,
      hasAttachedBath: body.has_attached_bath,
      defaultRatePaise: body.default_rate_paise,
    })
    .returning();

  const beds = Array.from({ length: body.capacity }, (_, i) => ({
    roomId: r.id,
    label: bedLabel(body.number, i),
  }));
  if (beds.length) await tx.insert(bed).values(beds);

  await recordAudit(tx, principal, "room.create", "room", r.id, null, { number: body.number });
  return json(await roomReadById(tx, r.id), 201);
});
