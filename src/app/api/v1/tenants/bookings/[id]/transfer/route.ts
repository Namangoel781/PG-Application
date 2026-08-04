/**
 * POST /api/v1/tenants/bookings/[id]/transfer — transfer a tenancy to another vacant bed.
 */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { bed, room, tenancy } from "@/lib/server/db/schema";
import { loadProperty } from "@/lib/server/domain/property";
import { tenancyRead } from "@/lib/server/domain/tenant";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const TenancyTransfer = z.object({
  bed_id: z.string().uuid(),
  agreed_rent_paise: z.number().int().positive().optional(),
});

export const POST = orgRoute("bookings:update", async ({ req, params, principal, tx }) => {
  const body = await parseBody(req, TenancyTransfer);

  // 1. Fetch active/notice tenancy
  const [tc] = await tx.select().from(tenancy).where(eq(tenancy.id, params.id)).limit(1);
  if (!tc) throw NotFound("Booking not found");
  if (tc.status === "archived") throw BadRequest("Cannot transfer an archived booking");

  // 2. Fetch old bed and verify permission
  const [oldB] = await tx.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  if (!oldB) throw NotFound("Original bed not found");
  const [oldR] = await tx.select().from(room).where(eq(room.id, oldB.roomId)).limit(1);
  if (!oldR) throw NotFound("Original room not found");
  await loadProperty(tx, principal, oldR.propertyId);

  // 3. Fetch new bed and verify permission + vacancy
  const [newB] = await tx.select().from(bed).where(eq(bed.id, body.bed_id)).limit(1);
  if (!newB) throw NotFound("Target bed not found");
  const [newR] = await tx.select().from(room).where(eq(room.id, newB.roomId)).limit(1);
  if (!newR) throw NotFound("Target room not found");
  await loadProperty(tx, principal, newR.propertyId);

  if (newB.status !== "vacant") throw BadRequest(`Target bed ${newB.label} is currently ${newB.status}`);

  // 4. Perform database updates
  const newRent = body.agreed_rent_paise ?? tc.agreedRentPaise;

  // Free old bed
  await tx.update(bed).set({ status: "vacant" }).where(eq(bed.id, oldB.id));

  // Occupy new bed
  await tx.update(bed).set({ status: "occupied" }).where(eq(bed.id, newB.id));

  // Update tenancy details
  const [updated] = await tx
    .update(tenancy)
    .set({ bedId: body.bed_id, agreedRentPaise: newRent })
    .where(eq(tenancy.id, tc.id))
    .returning();

  // 5. Record audit log
  await recordAudit(tx, principal, "booking.transfer", "tenancy", tc.id, null, {
    old_bed_id: oldB.id,
    new_bed_id: newB.id,
    old_rent_paise: tc.agreedRentPaise,
    new_rent_paise: newRent,
  });

  return json(tenancyRead(updated));
});
