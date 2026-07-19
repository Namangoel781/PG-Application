/** PATCH /api/v1/rooms/[id]/rate — set a room's advertising rate (properties.py::update_room_rate). */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { room } from "@/lib/server/db/schema";
import { loadRoom, roomReadById } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const RateUpdate = z.object({ default_rate_paise: z.number().int().min(0) });

export const PATCH = orgRoute("rooms:update", async ({ req, params, principal, tx }) => {
  const { room: r } = await loadRoom(tx, principal, params.id);
  const body = await parseBody(req, RateUpdate);
  await tx.update(room).set({ defaultRatePaise: body.default_rate_paise }).where(eq(room.id, r.id));
  await recordAudit(tx, principal, "room.rate", "room", r.id, null, {
    rate: body.default_rate_paise,
  });
  return json(await roomReadById(tx, r.id));
});
