/**
 * POST /api/v1/properties/[id]/rooms/batch — create an explicit list of heterogeneous rooms
 * (each with its own type/capacity/attributes), used by the room-setup wizard. Unlike
 * /rooms/bulk (a uniform numeric range on one floor), this accepts a full building layout.
 * Existing room numbers are skipped, not errored. Returns the refreshed grid.
 */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { bed, room } from "@/lib/server/db/schema";
import { bedLabel, buildGrid, loadProperty } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const RoomSpec = z.object({
  number: z.string().min(1).max(20),
  floor: z.string().min(1).max(20),
  capacity: z.number().int().min(1).max(20),
  has_ac: z.boolean().default(false),
  has_balcony: z.boolean().default(false),
  has_attached_bath: z.boolean().default(false),
  default_rate_paise: z.number().int().min(0).default(0),
});

const BatchCreate = z.object({ rooms: z.array(RoomSpec).min(1).max(500) });

export const POST = orgRoute("rooms:create", async ({ req, params, principal, tx }) => {
  const prop = await loadProperty(tx, principal, params.id);
  const body = await parseBody(req, BatchCreate);

  const existing = await tx
    .select({ number: room.number })
    .from(room)
    .where(eq(room.propertyId, params.id));
  const taken = new Set(existing.map((r) => r.number));

  // Guard against duplicate numbers within the same batch too.
  const seen = new Set<string>();
  for (const spec of body.rooms) {
    if (seen.has(spec.number)) throw BadRequest(`Duplicate room number in request: ${spec.number}`);
    seen.add(spec.number);
  }

  let created = 0;
  let skipped = 0;
  for (const spec of body.rooms) {
    if (taken.has(spec.number)) {
      skipped += 1;
      continue;
    }
    taken.add(spec.number);
    const [r] = await tx
      .insert(room)
      .values({
        propertyId: params.id,
        number: spec.number,
        floor: spec.floor,
        capacity: spec.capacity,
        hasAc: spec.has_ac,
        hasBalcony: spec.has_balcony,
        hasAttachedBath: spec.has_attached_bath,
        defaultRatePaise: spec.default_rate_paise,
      })
      .returning({ id: room.id });
    await tx.insert(bed).values(
      Array.from({ length: spec.capacity }, (_, i) => ({
        roomId: r.id,
        label: bedLabel(spec.number, i),
      })),
    );
    created += 1;
  }

  await recordAudit(tx, principal, "room.batch_create", "property", params.id, null, {
    created,
    skipped,
  });
  const grid = await buildGrid(tx, prop);
  return json({ created, skipped, ...grid }, 201);
});
