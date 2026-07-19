/** POST /api/v1/admin/impersonate — mint a scoped owner token for support (admin.py). Audit-logged. */
import { z } from "zod";
import { and, eq } from "drizzle-orm";

import { adminDb, type Tx } from "@/lib/server/db/pools";
import { organisation, userAccount } from "@/lib/server/db/schema";
import { createAccessToken, createRefreshToken } from "@/lib/server/auth/jwt";
import { parseBody } from "@/lib/server/http/body";
import { NotFound, json } from "@/lib/server/http/errors";
import { authRoute } from "@/lib/server/http/handler";
import { requireSuperAdmin } from "@/lib/server/rbac/guards";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const ImpersonateRequest = z.object({ org_id: z.string().uuid() });

export const POST = authRoute(async ({ req, principal }) => {
  requireSuperAdmin(principal);
  const body = await parseBody(req, ImpersonateRequest);

  const [org] = await adminDb
    .select()
    .from(organisation)
    .where(eq(organisation.id, body.org_id))
    .limit(1);
  if (!org) throw NotFound("Organisation not found");

  const [owner] = await adminDb
    .select()
    .from(userAccount)
    .where(and(eq(userAccount.orgId, org.id), eq(userAccount.role, "org_owner")))
    .limit(1);
  if (!owner) throw NotFound("Organisation has no owner to impersonate");

  await recordAudit(adminDb as unknown as Tx, principal, "org.impersonate", "organisation", org.id, null, {
    owner_id: owner.id,
  });

  return json({
    access_token: await createAccessToken(owner.id, owner.role, org.id),
    refresh_token: await createRefreshToken(owner.id),
  });
});
