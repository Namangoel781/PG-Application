import { z } from "zod";
import { parseBody } from "@/lib/server/http/body";
import { json, Forbidden } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { getManagerCashLedger, recordManagerCashSettlement } from "@/lib/server/services/cashHandshake";

export const runtime = "nodejs";

const RecordSettlementRequest = z.object({
  manager_user_id: z.string().uuid(),
  amount_paise: z.number().int().positive(),
  notes: z.string().optional(),
});

// GET: Returns Cash-in-Hand summary for all managers and recent settlements
export const GET = orgRoute("payments:read", async ({ principal, tx }) => {
  const ledger = await getManagerCashLedger(tx, principal.orgId!);
  return json(ledger);
});

// POST: Owner accepts physical cash deposit from a manager
export const POST = orgRoute("payments:record", async ({ req, principal, tx }) => {
  // Only Org Owner can accept settlements
  if (principal.role !== "org_owner") {
    throw Forbidden("Only the PG Owner can settle physical cash deposits from managers.");
  }

  const body = await parseBody(req, RecordSettlementRequest);

  const settlement = await recordManagerCashSettlement(tx, principal.orgId!, principal.userId!, {
    manager_user_id: body.manager_user_id,
    amount_paise: body.amount_paise,
    notes: body.notes,
  });

  return json(
    {
      success: true,
      message: "Manager cash settlement recorded successfully",
      settlement,
    },
    201
  );
});
