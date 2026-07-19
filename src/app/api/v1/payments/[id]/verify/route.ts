/** POST /api/v1/payments/[id]/verify — verify a claimed payment; mark invoice paid if covered. */
import { and, eq } from "drizzle-orm";

import { bed, invoice, payment, room, tenancy } from "@/lib/server/db/schema";
import { loadProperty } from "@/lib/server/domain/property";
import { NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

export const POST = orgRoute("payments:record", async ({ params, principal, tx }) => {
  const [p] = await tx.select().from(payment).where(eq(payment.id, params.id)).limit(1);
  if (!p) throw NotFound("Payment not found");

  const [inv] = await tx.select().from(invoice).where(eq(invoice.id, p.invoiceId)).limit(1);
  const [tc] = await tx.select().from(tenancy).where(eq(tenancy.id, inv.tenancyId)).limit(1);
  const [b] = await tx.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);
  await loadProperty(tx, principal, r.propertyId);

  await tx
    .update(payment)
    .set({ status: "verified", verifiedByUserId: principal.userId, verifiedAt: new Date() })
    .where(eq(payment.id, p.id));

  const verified = await tx
    .select({ amt: payment.amountPaise })
    .from(payment)
    .where(and(eq(payment.invoiceId, inv.id), eq(payment.status, "verified")));
  const totalPaid = verified.reduce((s, x) => s + x.amt, 0);

  let invoiceStatus = inv.status;
  if (totalPaid >= inv.amountPaise) {
    invoiceStatus = "paid";
    await tx.update(invoice).set({ status: "paid" }).where(eq(invoice.id, inv.id));
  }

  await recordAudit(tx, principal, "payment.verify", "payment", p.id);
  return json({ id: p.id, status: "verified", invoice_status: invoiceStatus });
});
