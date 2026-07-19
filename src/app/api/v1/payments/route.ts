/** GET /api/v1/payments — list recorded payments with invoice labels (payments.py::list_payments). */
import { and, eq } from "drizzle-orm";

import { bed, invoice, payment, room, tenancy } from "@/lib/server/db/schema";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { isManager } from "@/lib/server/rbac/principal";

export const runtime = "nodejs";

export const GET = orgRoute("payments:record", async ({ req, principal, tx }) => {
  const tenancyId = new URL(req.url).searchParams.get("tenancy_id");

  const filters = [eq(payment.orgId, principal.orgId!)];
  if (tenancyId) filters.push(eq(invoice.tenancyId, tenancyId));

  const rows = await tx
    .select({
      p: payment,
      invoiceNumber: invoice.number,
      propId: room.propertyId,
    })
    .from(payment)
    .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
    .leftJoin(tenancy, eq(invoice.tenancyId, tenancy.id))
    .leftJoin(bed, eq(tenancy.bedId, bed.id))
    .leftJoin(room, eq(bed.roomId, room.id))
    .where(and(...filters));

  const out = rows
    .filter((r) => !(isManager(principal) && principal.propertyId !== r.propId))
    .map((r) => ({
      id: r.p.id,
      invoice_id: r.p.invoiceId,
      invoice_number: r.invoiceNumber,
      amount_paise: r.p.amountPaise,
      paid_on: r.p.paidOn,
      mode: r.p.mode,
      utr: r.p.utr,
      status: r.p.status,
    }));
  return json(out);
});
