/**
 * Principal — the resolved identity for a request (a staff user OR a tenant magic-link).
 * Ported from the Principal dataclass + get_current_principal in backend/app/core.
 */
import "server-only";
import { eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { userAccount } from "@/lib/server/db/schema";
import { decodeToken } from "@/lib/server/auth/jwt";
import { Unauthorized } from "@/lib/server/http/errors";
import { permissionsFor } from "@/lib/server/rbac/permissions";

export interface Principal {
  kind: "user" | "tenant";
  role: string;
  orgId: string | null;
  userId: string | null;
  tenantId: string | null;
  propertyId: string | null; // manager: the ONE assigned property
  permissions: Set<string>;
  actorLabel: string;
}

export const isSuperAdmin = (p: Principal) => p.role === "super_admin";
export const isOrgOwner = (p: Principal) => p.role === "org_owner";
export const isManager = (p: Principal) => p.role === "property_manager";
export const isTenant = (p: Principal) => p.kind === "tenant";

function bearer(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice("Bearer ".length).trim() || null;
}

/**
 * Resolve a staff JWT into a Principal. Uses the ADMIN (RLS-bypassing) connection:
 * identity must be resolvable before any org context exists, and RLS on user_account
 * would otherwise block the lookup. Tenant portal auth is handled per-route by
 * magic-link token (see the portal routes).
 */
export async function getCurrentPrincipal(req: Request): Promise<Principal> {
  const token = bearer(req);
  if (!token) throw Unauthorized("Not authenticated");

  let payload;
  try {
    payload = await decodeToken(token);
  } catch {
    throw Unauthorized("Invalid or expired token");
  }
  if (payload.type !== "access") throw Unauthorized("Wrong token type");

  const userId = typeof payload.sub === "string" ? payload.sub : null;
  const [user] = userId
    ? await adminDb.select().from(userAccount).where(eq(userAccount.id, userId)).limit(1)
    : [];
  if (!user || !user.isActive) throw Unauthorized("User not found or inactive");

  return {
    kind: "user",
    role: user.role,
    orgId: user.orgId,
    userId: user.id,
    tenantId: null,
    propertyId: user.propertyId,
    permissions: permissionsFor(user.role),
    actorLabel: `${user.fullName} (${user.role})`,
  };
}
