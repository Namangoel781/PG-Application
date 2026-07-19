/**
 * GET /api/v1/financials/dashboard — owner-only P&L summary (financials.py).
 * The operational-vs-financial split: managers lack financials:read, so this is invisible
 * to them even though it reads the same payments table they can record against.
 */
import { and, eq, sql } from "drizzle-orm";

import { invoice, payment } from "@/lib/server/db/schema";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = orgRoute("financials:read", async ({ principal, tx }) => {
  const [{ billed }] = await tx
    .select({ billed: sql<number>`coalesce(sum(${invoice.amountPaise}), 0)::bigint` })
    .from(invoice)
    .where(eq(invoice.orgId, principal.orgId!));

  const [{ collected }] = await tx
    .select({ collected: sql<number>`coalesce(sum(${payment.amountPaise}), 0)::bigint` })
    .from(payment)
    .where(and(eq(payment.orgId, principal.orgId!), eq(payment.status, "verified")));

  const billedN = Number(billed);
  const collectedN = Number(collected);
  return json({
    billed_paise: billedN,
    collected_paise: collectedN,
    outstanding_paise: Math.max(billedN - collectedN, 0),
  });
});
