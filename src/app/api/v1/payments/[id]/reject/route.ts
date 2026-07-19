/** POST /api/v1/payments/[id]/reject — reject a claimed payment (payments.py::reject_payment_claim). */
import { eq } from "drizzle-orm";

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

  await tx.update(payment).set({ status: "rejected" }).where(eq(payment.id, p.id));
  await recordAudit(tx, principal, "payment.reject", "payment", p.id);
  return json({ id: p.id, status: "rejected" });
});
