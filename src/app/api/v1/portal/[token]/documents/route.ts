/** GET /api/v1/portal/[token]/documents — resident's KYC docs (portal.py::my_documents). */
import { eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { tenant } from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = handle(async ({ params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const [t] = await adminDb.select().from(tenant).where(eq(tenant.id, tc.tenantId)).limit(1);
  return json({ documents: t?.documents ?? [] });
});
