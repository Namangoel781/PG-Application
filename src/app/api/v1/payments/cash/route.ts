/** POST /api/v1/payments/cash — staff records a cash/UPI payment (verified on entry) (payments.py). */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { bed, invoice, payment, room, tenancy } from "@/lib/server/db/schema";
import { loadProperty } from "@/lib/server/domain/property";
import { todayISO } from "@/lib/server/domain/tenant";
import { parseBody } from "@/lib/server/http/body";
import { NotFound, json } from "@/lib/server/http/errors";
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

  // Managers may only collect for their assigned property.
  const [tc] = await tx.select().from(tenancy).where(eq(tenancy.id, inv.tenancyId)).limit(1);
  const [b] = await tx.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);
  await loadProperty(tx, principal, r.propertyId);

  const [p] = await tx
    .insert(payment)
    .values({
      orgId: principal.orgId!,
      invoiceId: inv.id,
      amountPaise: body.amount_paise,
      paidOn: todayISO(),
      mode: "cash",
      utr: body.utr ?? null,
      status: "verified", // cash recorded by staff is verified on entry
      enteredByUserId: principal.userId,
      verifiedByUserId: principal.userId,
      verifiedAt: new Date(),
    })
    .returning();

  return json({ id: p.id, status: p.status, amount_paise: p.amountPaise }, 201);
});
