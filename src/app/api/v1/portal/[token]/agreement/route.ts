/** GET /api/v1/portal/[token]/agreement — the resident's own rent agreement (null if none). */
import { eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { agreement } from "@/lib/server/db/schema";
import { agreementRead } from "@/lib/server/domain/agreement";
import { resolvePortal } from "@/lib/server/domain/portal";
import { json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = handle(async ({ params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const [a] = await adminDb.select().from(agreement).where(eq(agreement.tenancyId, tc.id)).limit(1);
  return json(a ? agreementRead(a) : null);
});
