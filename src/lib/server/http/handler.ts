/**
 * Route-handler wrappers — the Next.js equivalent of FastAPI's dependency chain
 * (get_current_principal + require(perm) + get_db). Every ported endpoint uses one of:
 *
 *   handle(fn)        — bare error boundary (HttpError -> {"detail"} JSON).
 *   authRoute(fn)     — + resolves the staff Principal (admin connection).
 *   orgRoute(p, fn)   — + checks permission `p` + runs the body inside withOrgTx so
 *                       Layer-1 RLS is enforced for the caller's org. `tx` is the
 *                       org-scoped Drizzle handle; use it for ALL org data access.
 *
 * super_admin / auth endpoints (no org context) use authRoute + the admin db directly.
 */
import "server-only";
import { NextResponse } from "next/server";

import { withOrgTx } from "@/lib/server/db/context";
import type { Tx } from "@/lib/server/db/pools";
import { Forbidden, HttpError, jsonError } from "@/lib/server/http/errors";
import { requirePermission } from "@/lib/server/rbac/guards";
import { getCurrentPrincipal, type Principal } from "@/lib/server/rbac/principal";

// Next 15 passes route params as a Promise in the second arg.
type RouteCtx = { params: Promise<Record<string, string>> };

async function resolveParams(ctx: RouteCtx | undefined): Promise<Record<string, string>> {
  return (await ctx?.params) ?? {};
}

function toResponse(err: unknown): NextResponse {
  if (err instanceof HttpError) return jsonError(err.status, err.message);
  console.error("Unhandled route error:", err);
  return jsonError(500, "Internal server error");
}

export function handle(
  fn: (args: { req: Request; params: Record<string, string> }) => Promise<Response>,
) {
  return async (req: Request, ctx: RouteCtx): Promise<Response> => {
    try {
      return await fn({ req, params: await resolveParams(ctx) });
    } catch (err) {
      return toResponse(err);
    }
  };
}

export function authRoute(
  fn: (args: {
    req: Request;
    params: Record<string, string>;
    principal: Principal;
  }) => Promise<Response>,
) {
  return async (req: Request, ctx: RouteCtx): Promise<Response> => {
    try {
      const principal = await getCurrentPrincipal(req);
      return await fn({ req, params: await resolveParams(ctx), principal });
    } catch (err) {
      return toResponse(err);
    }
  };
}

export function orgRoute(
  permission: string,
  fn: (args: {
    req: Request;
    params: Record<string, string>;
    principal: Principal;
    tx: Tx;
  }) => Promise<Response>,
) {
  return async (req: Request, ctx: RouteCtx): Promise<Response> => {
    try {
      const principal = await getCurrentPrincipal(req);
      requirePermission(principal, permission);
      if (!principal.orgId) throw Forbidden("No organisation context");
      const params = await resolveParams(ctx);
      return await withOrgTx(principal.orgId, (tx) => fn({ req, params, principal, tx }));
    } catch (err) {
      return toResponse(err);
    }
  };
}
