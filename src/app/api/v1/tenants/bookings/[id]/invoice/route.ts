/** POST /api/v1/tenants/bookings/[id]/invoice — quick "mock" invoice (tenants.py::generate_mock_invoice). */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";

import { invoice, tenancy } from "@/lib/server/db/schema";
import { NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

export const POST = orgRoute("tenants:update", async ({ params, principal, tx }) => {
  const [tc] = await tx.select().from(tenancy).where(eq(tenancy.id, params.id)).limit(1);
  if (!tc) throw NotFound("Tenancy booking not found");

  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
  const number = `INV-${ym}-${randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase()}`;
  const periodMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const dueDate = new Date(now.getTime() + 5 * 86400000).toISOString().slice(0, 10);

  const [inv] = await tx
    .insert(invoice)
    .values({
      orgId: principal.orgId!,
      tenancyId: tc.id,
      number,
      periodMonth,
      amountPaise: tc.agreedRentPaise,
      dueDate,
      status: "sent",
      lineItems: [{ label: "Monthly Rent", amount_paise: tc.agreedRentPaise, note: "" }],
    })
    .returning();

  await recordAudit(tx, principal, "invoice.create_mock", "invoice", inv.id);
  return json({ id: inv.id, number: inv.number, status: inv.status });
});
