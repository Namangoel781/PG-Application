/**
 * POST /api/v1/properties/[id]/rooms/batch — create or update heterogeneous rooms
 * (each with its own type/capacity/attributes), used by the room-setup wizard.
 * Creates new rooms & updates existing room attributes without dropping active beds/tenants.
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

  const existingRooms = await tx
    .select()
    .from(room)
    .where(eq(room.propertyId, params.id));
  const existingByNumber = new Map(existingRooms.map((r) => [r.number, r]));

  // Guard against duplicate numbers within the same batch.
  const seen = new Set<string>();
  for (const spec of body.rooms) {
    if (seen.has(spec.number)) throw BadRequest(`Duplicate room number in request: ${spec.number}`);
    seen.add(spec.number);
  }

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const spec of body.rooms) {
    const existing = existingByNumber.get(spec.number);
    if (existing) {
      // Update room properties if changed
      await tx
        .update(room)
        .set({
          floor: spec.floor,
          hasAc: spec.has_ac,
          hasBalcony: spec.has_balcony,
          hasAttachedBath: spec.has_attached_bath,
          defaultRatePaise: spec.default_rate_paise,
        })
        .where(eq(room.id, existing.id));

      // If capacity increased, add the new beds
      if (spec.capacity > existing.capacity) {
        const existingBeds = await tx.select().from(bed).where(eq(bed.roomId, existing.id));
        const existingLabels = new Set(existingBeds.map((b) => b.label));
        for (let i = 0; i < spec.capacity; i++) {
          const label = bedLabel(spec.number, i);
          if (!existingLabels.has(label)) {
            await tx.insert(bed).values({
              roomId: existing.id,
              label,
            });
          }
        }
        await tx.update(room).set({ capacity: spec.capacity }).where(eq(room.id, existing.id));
      }
      updated += 1;
      continue;
    }

    // New room creation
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
    updated,
    skipped,
  });

  const grid = await buildGrid(tx, prop);
  return json({ created, updated, skipped, ...grid }, 201);
});
