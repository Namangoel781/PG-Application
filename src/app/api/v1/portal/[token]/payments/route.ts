/** GET /api/v1/portal/[token]/payments — resident's own payments (portal.py::my_payments). */
import { desc, eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { invoice, payment } from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = handle(async ({ params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const rows = await adminDb
    .select({
      p: payment,
      invoiceNumber: invoice.number,
      periodMonth: invoice.periodMonth,
    })
    .from(payment)
    .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
    .where(eq(invoice.tenancyId, tc.id))
    .orderBy(desc(payment.createdAt));

  return json(
    rows.map(({ p, invoiceNumber, periodMonth }) => ({
      id: p.id,
      invoice_id: p.invoiceId,
      invoice_number: invoiceNumber,
      period_month: periodMonth,
      amount_paise: p.amountPaise,
      paid_on: p.paidOn,
      mode: p.mode,
      utr: p.utr,
      status: p.status,
      reject_reason: p.rejectReason,
      verified_at: p.verifiedAt,
      created_at: p.createdAt,
    })),
  );
});

