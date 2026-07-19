/** GET /api/v1/portal/[token]/payments/[paymentId] — own payment detail, own-records guarded. */
import { eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { invoice, payment, tenancy } from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { NotFound, json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";
import { assertOwns } from "@/lib/server/rbac/guards";

export const runtime = "nodejs";

export const GET = handle(async ({ params }) => {
  const { principal } = await resolvePortal(params.token);
  const [p] = await adminDb.select().from(payment).where(eq(payment.id, params.paymentId)).limit(1);
  if (!p) throw NotFound("Payment not found");

  const [inv] = await adminDb.select().from(invoice).where(eq(invoice.id, p.invoiceId)).limit(1);
  const [tc] = await adminDb.select().from(tenancy).where(eq(tenancy.id, inv.tenancyId)).limit(1);
  assertOwns(principal, tc.tenantId); // resident isolation

  return json({ id: p.id, amount_paise: p.amountPaise, status: p.status });
});
