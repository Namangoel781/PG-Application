/**
 * RBAC — the four-role authorization model (ported from backend/app/core/rbac.py,
 * authoritative source RBAC_Model.md). Layer 2 of the two-layer model; Layer 1 is the
 * Postgres RLS org wall (drizzle/migrations/0002_rls.sql + withOrgTx).
 *
 * Four FIXED roles => no DB-backed roles/permissions tables. The permission map below
 * is the single source of truth for what each role can do (resource:action).
 */
import type { Role } from "@/lib/server/db/schema";

export const PERMISSIONS: Record<string, Set<string>> = {
  org_owner: new Set([
    "properties:*", "rooms:*", "beds:*", "tenants:*", "bookings:*",
    "payments:*", "invoices:*", "complaints:*", "documents:*",
    "announcements:*", "managers:*", "reports:*", "expenses:*",
    "financials:read", "financials:export", "org_settings:*",
    "leads:*", "meals:*", "settlements:*", "visitors:*", "whatsapp:*",
  ]),
  property_manager: new Set([
    "properties:read", "rooms:read", "rooms:update",
    "beds:read", "beds:update",
    "tenants:create", "tenants:read", "tenants:update",
    "bookings:create", "bookings:read", "bookings:update",
    "payments:read", "payments:record", // see dues + record cash
    "invoices:read",
    "complaints:read", "complaints:update", "complaints:resolve",
    "documents:read", "documents:update", "documents:verify",
    "announcements:create", "announcements:read", "announcements:update",
    "reports:read", "expenses:*", // operational reports and expenses
    "leads:*", "meals:*", "settlements:*", "visitors:*", "whatsapp:*",
    // NO financials:*  -> no P&L, revenue
  ]),
  tenant: new Set([
    "payments:read_own", "payments:pay",
    "documents:create_own", "documents:read_own",
    "complaints:create_own", "complaints:read_own",
    "announcements:read_targeted",
  ]),
  // super_admin handled on the platform path, not through this map.
};

/** True if `needed` (e.g. 'payments:record') is granted, honouring 'resource:*' wildcards. */
export function hasPerm(perms: Set<string>, needed: string): boolean {
  if (perms.has(needed)) return true;
  const resource = needed.split(":", 1)[0];
  return perms.has(`${resource}:*`);
}

export function permissionsFor(role: Role | string): Set<string> {
  return new Set(PERMISSIONS[role] ?? []);
}

// Roles that see every property in their org (skip property-scope checks).
export const ORG_WIDE_ROLES = new Set<string>(["org_owner", "super_admin"]);
