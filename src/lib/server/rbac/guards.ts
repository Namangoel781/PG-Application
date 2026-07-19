/**
 * Layer-2 guards (ported from backend/app/core/deps.py). RLS is the hard org wall;
 * these are the application-layer permission / scope / ownership checks that must ALSO
 * pass. Each throws HttpError, which the route wrapper converts to a JSON response.
 */
import "server-only";

import { Forbidden } from "@/lib/server/http/errors";
import { hasPerm, ORG_WIDE_ROLES } from "@/lib/server/rbac/permissions";
import { isSuperAdmin, isTenant, type Principal } from "@/lib/server/rbac/principal";

/** Require a resource:action permission (honours wildcards). */
export function requirePermission(principal: Principal, permission: string): void {
  if (!hasPerm(principal.permissions, permission)) {
    throw Forbidden(`Missing permission: ${permission}`);
  }
}

export function requireSuperAdmin(principal: Principal): void {
  if (!isSuperAdmin(principal)) throw Forbidden("Super-admin only");
}

/** Org-wide roles pass; a manager may only touch its single assigned property. */
export function assertPropertyAccess(principal: Principal, propertyId: string): void {
  if (ORG_WIDE_ROLES.has(principal.role)) return;
  if (principal.propertyId !== propertyId) throw Forbidden("No access to this property");
}

/** Resident own-records guard. */
export function assertOwns(principal: Principal, resourceTenantId: string): void {
  if (isTenant(principal) && principal.tenantId !== resourceTenantId) {
    throw Forbidden("Not your record");
  }
}

/** Defense-in-depth cross-org guard (RLS is the hard wall; this is Layer 2). */
export function ensureOrgAccess(principal: Principal, orgId: string | null): void {
  if (isSuperAdmin(principal)) return;
  if (!orgId || principal.orgId !== orgId) {
    throw Forbidden("Resource belongs to another organisation");
  }
}
