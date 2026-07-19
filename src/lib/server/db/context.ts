/**
 * Org-context transaction helper — the linchpin of Layer 1 (the Postgres RLS org wall).
 *
 * Mirrors the SQLAlchemy `begin` event in backend/app/db/session.py: every org-scoped
 * unit of work runs inside a transaction that FIRST sets `app.current_org_id`, so the
 * RLS policies (`org_id = current_setting('app.current_org_id')::uuid`) resolve to the
 * caller's org. `set_config(name, value, true)` uses is_local=true — equivalent to
 * SET LOCAL — so the setting reverts at COMMIT/ROLLBACK and never leaks to the next
 * borrower of a pooled connection. This is the pooling-safe pattern the RBAC model
 * calls out as the most dangerous bug to get wrong.
 *
 * The orgId is a UUID minted by us from the verified JWT — NEVER raw user input, and
 * NEVER a request body/param. It is passed as a bound parameter, not string-interpolated.
 */
import "server-only";
import { sql } from "drizzle-orm";

import { adminDb, appDb, type Tx } from "@/lib/server/db/pools";

/**
 * Run `fn` inside an org-scoped RLS transaction. All queries via `tx` see only rows
 * belonging to `orgId`; writes to other orgs' rows are rejected by the WITH CHECK clause.
 */
export async function withOrgTx<T>(
  orgId: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return appDb.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.current_org_id', ${orgId}, true)`);
    return fn(tx);
  });
}

/**
 * Run `fn` on the admin (RLS-bypassing) connection. Auth resolution and super_admin
 * platform endpoints only — identity must be resolvable before any org context exists.
 */
export async function withAdmin<T>(fn: (db: typeof adminDb) => Promise<T>): Promise<T> {
  return fn(adminDb);
}
