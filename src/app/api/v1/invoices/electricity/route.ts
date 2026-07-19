/** POST /api/v1/invoices/electricity — record a room's monthly meter reading (invoices.py). */
import { z } from "zod";
import { and, eq } from "drizzle-orm";

import { electricityReading, room } from "@/lib/server/db/schema";
import { loadProperty } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, Conflict, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const ElectricityReadingCreate = z.object({
  room_id: z.string().uuid(),
  billing_month: z.string().regex(/^\d{4}-\d{2}$/),
  previous_reading: z.number().min(0),
  current_reading: z.number().min(0),
  rate_per_unit_paise: z.number().int().min(0).default(1000),
});

export const POST = orgRoute("invoices:update", async ({ req, principal, tx }) => {
  const body = await parseBody(req, ElectricityReadingCreate);

  const [r] = await tx.select().from(room).where(eq(room.id, body.room_id)).limit(1);
  if (!r) throw NotFound("Room not found");
  await loadProperty(tx, principal, r.propertyId); // manager scope + org wall

  if (body.current_reading < body.previous_reading) {
    throw BadRequest("Current reading cannot be less than previous reading");
  }

  const [dup] = await tx
    .select({ id: electricityReading.id })
    .from(electricityReading)
    .where(
      and(eq(electricityReading.roomId, r.id), eq(electricityReading.billingMonth, body.billing_month)),
    )
    .limit(1);
  if (dup) throw Conflict("Electricity reading already exists for this room and month");

  const totalAmountPaise = Math.round(
    (body.current_reading - body.previous_reading) * body.rate_per_unit_paise,
  );

  const [reading] = await tx
    .insert(electricityReading)
    .values({
      orgId: principal.orgId!,
      roomId: r.id,
      billingMonth: body.billing_month,
      previousReading: body.previous_reading,
      currentReading: body.current_reading,
      ratePerUnitPaise: body.rate_per_unit_paise,
      totalAmountPaise,
      isBilled: false,
    })
    .returning();

  await recordAudit(tx, principal, "electricity.record", "room", r.id);
  return json(
    { id: reading.id, total_amount_paise: reading.totalAmountPaise, is_billed: reading.isBilled },
    201,
  );
});
