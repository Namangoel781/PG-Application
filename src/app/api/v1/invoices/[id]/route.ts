/** GET /api/v1/invoices/[id] — invoice detail (invoices.py::get_invoice). */
import { and, eq } from "drizzle-orm";

import { bed, invoice, payment, property, room, tenancy, tenant, userAccount } from "@/lib/server/db/schema";
import { invoiceOut } from "@/lib/server/domain/invoice";
import { loadProperty } from "@/lib/server/domain/property";
import { NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = orgRoute("invoices:read", async ({ params, principal, tx }) => {
  const [inv] = await tx.select().from(invoice).where(eq(invoice.id, params.id)).limit(1);
  if (!inv) throw NotFound("Invoice not found");

  const [tc] = await tx.select().from(tenancy).where(eq(tenancy.id, inv.tenancyId)).limit(1);
  const [b] = await tx.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);
  await loadProperty(tx, principal, r.propertyId); // manager scope + org wall

  const [t] = await tx.select().from(tenant).where(eq(tenant.id, tc.tenantId)).limit(1);
  const [p] = await tx.select().from(property).where(eq(property.id, r.propertyId)).limit(1);
  const [pRec] = await tx
    .select({
      mode: payment.mode,
      paidOn: payment.paidOn,
      collectorName: userAccount.fullName,
    })
    .from(payment)
    .leftJoin(userAccount, eq(payment.enteredByUserId, userAccount.id))
    .where(and(eq(payment.invoiceId, inv.id), eq(payment.status, "verified")))
    .limit(1);

  return json(
    invoiceOut(
      inv,
      t?.fullName ?? null,
      r.number,
      p?.name ?? null,
      t?.phone ?? null,
      pRec?.mode ?? null,
      pRec?.paidOn ?? null,
      pRec?.collectorName ?? null
    )
  );
});
