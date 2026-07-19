/** POST /api/v1/invoices/sweep — generate invoices for all active/notice tenancies (invoices.py). */
import { runBillingSweep } from "@/lib/server/services/billing";
import { HttpError, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

export const POST = orgRoute("invoices:update", async ({ req, principal, tx }) => {
  const periodMonth = new URL(req.url).searchParams.get("period_month");
  if (periodMonth && !/^\d{4}-\d{2}$/.test(periodMonth)) {
    throw new HttpError(422, "period_month must be YYYY-MM");
  }

  const invoices = await runBillingSweep(tx, principal.orgId!, periodMonth);
  await recordAudit(tx, principal, "billing.sweep", "organisation", principal.orgId, null, {
    count: invoices.length,
  });
  return json({ status: "success", count: invoices.length });
});
