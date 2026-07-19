/** GET /api/v1/payments/tenancy/[tenancyId]/invoices — invoices for one tenancy (payments.py). */
import { desc, eq } from "drizzle-orm";

import { invoice, tenancy } from "@/lib/server/db/schema";
import { NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = orgRoute("tenants:read", async ({ params, principal, tx }) => {
  const [tc] = await tx.select().from(tenancy).where(eq(tenancy.id, params.tenancyId)).limit(1);
  if (!tc) throw NotFound("Tenancy not found");

  const rows = await tx
    .select()
    .from(invoice)
    .where(eq(invoice.tenancyId, params.tenancyId))
    .orderBy(desc(invoice.createdAt));

  return json(
    rows.map((inv) => ({
      id: inv.id,
      number: inv.number,
      period_month: inv.periodMonth,
      amount_paise: inv.amountPaise,
      due_date: inv.dueDate,
      status: inv.status,
    })),
  );
});
