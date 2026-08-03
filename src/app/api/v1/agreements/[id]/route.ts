/** GET /api/v1/agreements/[id] — full agreement (for the owner document view). */
import { eq } from "drizzle-orm";

import { agreement } from "@/lib/server/db/schema";
import { agreementRead } from "@/lib/server/domain/agreement";
import { json, NotFound } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = orgRoute("tenants:read", async ({ params, principal, tx }) => {
  const [a] = await tx.select().from(agreement).where(eq(agreement.id, params.id)).limit(1);
  if (!a) throw NotFound("Agreement not found"); // RLS: other-org id -> not found
  return json(agreementRead(a));
});
