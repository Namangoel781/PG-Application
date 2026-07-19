/**
 * POST /api/v1/tenants/bookings/[id]/checkout — settle a tenancy: record deductions,
 * refund the remaining deposit, archive the tenancy, free the bed (tenants.py::checkout_settlement).
 */
import { eq } from "drizzle-orm";

import { bed, depositEntry, room, tenancy } from "@/lib/server/db/schema";
import { loadProperty } from "@/lib/server/domain/property";
import { tenancyRead, todayISO } from "@/lib/server/domain/tenant";
import { BadRequest, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

export const POST = orgRoute("bookings:update", async ({ req, params, principal, tx }) => {
  const url = new URL(req.url);
  const deductionsPaise = Math.max(0, Number(url.searchParams.get("deductions_paise") ?? 0) || 0);
  const deductionReason = url.searchParams.get("deduction_reason") || null;

  const [tc] = await tx.select().from(tenancy).where(eq(tenancy.id, params.id)).limit(1);
  if (!tc) throw NotFound("Booking not found");

  const [b] = await tx.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);
  await loadProperty(tx, principal, r.propertyId);

  if (tc.status === "archived") throw BadRequest("Booking is already settled");

  if (deductionsPaise > 0) {
    await tx.insert(depositEntry).values({
      orgId: principal.orgId!,
      tenancyId: tc.id,
      entryType: "deduction",
      amountPaise: deductionsPaise,
      note: deductionReason || "Deduction on checkout",
      authorUserId: principal.userId,
    });
  }

  const refundAmount = Math.max(0, tc.depositPaise - deductionsPaise);
  if (refundAmount > 0) {
    await tx.insert(depositEntry).values({
      orgId: principal.orgId!,
      tenancyId: tc.id,
      entryType: "refunded",
      amountPaise: refundAmount,
      note: "Refund of security deposit",
      authorUserId: principal.userId,
    });
  }

  const today = todayISO();
  const [updated] = await tx
    .update(tenancy)
    .set({ status: "archived", moveOutDate: today, tokenRevoked: true })
    .where(eq(tenancy.id, tc.id))
    .returning();
  await tx.update(bed).set({ status: "vacant" }).where(eq(bed.id, b.id));

  await recordAudit(tx, principal, "booking.checkout", "tenancy", tc.id, null, {
    move_out_date: today,
    deductions_paise: deductionsPaise,
    refund_amount: refundAmount,
  });
  return json(tenancyRead(updated));
});
