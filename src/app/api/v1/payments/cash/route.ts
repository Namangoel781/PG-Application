/** POST /api/v1/payments/cash — staff records a cash/manual payment (verified on entry). */
import { z } from "zod";
import { eq, and } from "drizzle-orm";

import { bed, invoice, payment, room, tenancy } from "@/lib/server/db/schema";
import { loadProperty } from "@/lib/server/domain/property";
import { todayISO } from "@/lib/server/domain/tenant";
import { parseBody } from "@/lib/server/http/body";
import { NotFound, BadRequest, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";

export const runtime = "nodejs";

const CashPaymentRequest = z.object({
  invoice_id: z.string().uuid(),
  amount_paise: z.number().int().positive(),
  utr: z.string().nullish(),
});

export const POST = orgRoute("payments:record", async ({ req, principal, tx }) => {
  const body = await parseBody(req, CashPaymentRequest);

  const [inv] = await tx.select().from(invoice).where(eq(invoice.id, body.invoice_id)).limit(1);
  if (!inv) throw NotFound("Invoice not found");

  if (inv.status === "paid") {
    throw BadRequest("This invoice is already marked as paid.");
  }

  const [existingVerified] = await tx
    .select()
    .from(payment)
    .where(and(eq(payment.invoiceId, inv.id), eq(payment.status, "verified")))
    .limit(1);
  if (existingVerified) {
    throw BadRequest("A verified payment record already exists for this invoice.");
  }

  // Managers may only collect for their assigned property.
  const [tc] = await tx.select().from(tenancy).where(eq(tenancy.id, inv.tenancyId)).limit(1);
  if (tc?.bedId) {
    const [b] = await tx.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
    if (b?.roomId) {
      const [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);
      if (r?.propertyId) {
        await loadProperty(tx, principal, r.propertyId);
      }
    }
  }

  const now = new Date();

  // 1. Insert verified cash payment
  const [p] = await tx
    .insert(payment)
    .values({
      orgId: principal.orgId!,
      invoiceId: inv.id,
      amountPaise: body.amount_paise,
      paidOn: todayISO(),
      mode: "cash",
      utr: body.utr ?? null,
      status: "verified",
      enteredByUserId: principal.userId,
      verifiedByUserId: principal.userId,
      verifiedAt: now,
    })
    .returning();

  // 2. Mark invoice as paid
  await tx
    .update(invoice)
    .set({
      status: "paid",
      updatedAt: now,
    })
    .where(eq(invoice.id, inv.id));

  return json({ id: p.id, status: p.status, amount_paise: p.amountPaise }, 201);
});
