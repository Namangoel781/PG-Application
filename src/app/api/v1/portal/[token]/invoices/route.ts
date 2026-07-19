/** GET /api/v1/portal/[token]/invoices — resident's own invoices (portal.py::my_invoices). */
import { desc, eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { invoice } from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = handle(async ({ params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const rows = await adminDb
    .select()
    .from(invoice)
    .where(eq(invoice.tenancyId, tc.id))
    .orderBy(desc(invoice.createdAt));
  return json(
    rows.map((inv) => ({
      id: inv.id,
      number: inv.number,
      period_month: inv.periodMonth,
      amount_paise: inv.amountPaise,
      due_date: inv.dueDate,
      status: inv.status,
      line_items: inv.lineItems,
    })),
  );
});
