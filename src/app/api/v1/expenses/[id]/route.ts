/**
 * DELETE /api/v1/expenses/[id] — delete an expense.
 */
import { eq } from "drizzle-orm";

import { expense } from "@/lib/server/db/schema";
import { NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { isManager } from "@/lib/server/rbac/principal";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

export const DELETE = orgRoute("expenses:delete", async ({ params, principal, tx }) => {
  const [e] = await tx.select().from(expense).where(eq(expense.id, params.id)).limit(1);
  if (!e) throw NotFound("Expense not found");

  if (isManager(principal)) {
    assertPropertyAccess(principal, e.propertyId);
  }

  await tx.delete(expense).where(eq(expense.id, e.id));
  await recordAudit(tx, principal, "expense.delete", "expense", e.id);

  return json(undefined, 204);
});
