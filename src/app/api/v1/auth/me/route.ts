/** GET /api/v1/auth/me — ported from backend/app/api/v1/auth.py::me */
import { eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { userAccount } from "@/lib/server/db/schema";
import { json } from "@/lib/server/http/errors";
import { authRoute } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = authRoute(async ({ principal }) => {
  const [user] = principal.userId
    ? await adminDb.select().from(userAccount).where(eq(userAccount.id, principal.userId)).limit(1)
    : [];
  return json({
    id: user?.id ?? principal.userId,
    email: user?.email ?? null,
    full_name: user?.fullName ?? null,
    role: principal.role,
    org_id: principal.orgId,
    property_id: principal.propertyId,
  });
});
