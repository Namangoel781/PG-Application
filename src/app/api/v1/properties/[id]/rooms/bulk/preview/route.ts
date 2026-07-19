/** POST /api/v1/properties/[id]/rooms/bulk/preview — preview a bulk room range (no writes). */
import { z } from "zod";

import { bedLabel, loadProperty } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";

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
  await loadProperty(tx, principal, params.id);
  const body = await parseBody(req, BulkRoomRequest);

  if (body.end_number < body.start_number) throw BadRequest("end_number must be >= start_number");
  if (body.end_number - body.start_number > 200) throw BadRequest("Range too large (max 200 rooms)");

  const rooms = [];
  for (let n = body.start_number; n <= body.end_number; n++) {
    rooms.push({
      number: String(n),
      bed_labels: Array.from({ length: body.beds_per_room }, (_, i) => bedLabel(String(n), i)),
    });
  }
  return json({
    rooms,
    total_rooms: rooms.length,
    total_beds: rooms.length * body.beds_per_room,
  });
});
