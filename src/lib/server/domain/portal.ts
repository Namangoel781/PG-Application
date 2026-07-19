/**
 * Tenant portal identity — resolve a magic-link token to a tenancy + tenant Principal.
 * Uses the ADMIN connection (like staff auth): the token is the identity and must be
 * resolvable before any org context. Every portal route then scopes to this tenancy.
 */
import "server-only";
import { eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { bed, room, tenancy, type Tenancy } from "@/lib/server/db/schema";
import { HttpError, NotFound } from "@/lib/server/http/errors";
import { permissionsFor } from "@/lib/server/rbac/permissions";
import type { Principal } from "@/lib/server/rbac/principal";

export async function resolvePortal(
  token: string,
): Promise<{ tenancy: Tenancy; principal: Principal }> {
  const [tc] = await adminDb.select().from(tenancy).where(eq(tenancy.magicToken, token)).limit(1);
  if (!tc) throw NotFound("Invalid link");
  if (tc.tokenRevoked) throw new HttpError(410, "This link has expired — contact your PG manager");

  const [b] = await adminDb.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = b ? await adminDb.select().from(room).where(eq(room.id, b.roomId)).limit(1) : [];

  const principal: Principal = {
    kind: "tenant",
    role: "tenant",
    orgId: tc.orgId,
    userId: null,
    tenantId: tc.tenantId,
    propertyId: r?.propertyId ?? null,
    permissions: permissionsFor("tenant"),
    actorLabel: "tenant (portal)",
  };
  return { tenancy: tc, principal };
}
