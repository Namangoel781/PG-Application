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
    .select({ p: payment })
    .from(payment)
    .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
    .where(eq(invoice.tenancyId, tc.id))
    .orderBy(desc(payment.createdAt));
  return json(
    rows.map(({ p }) => ({
      id: p.id,
      amount_paise: p.amountPaise,
      mode: p.mode,
      status: p.status,
    })),
  );
});
