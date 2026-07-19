/**
 * Dual-pool setup for the two-layer authz model (ported from backend/app/db/session.py).
 *
 *   adminSql / adminDb — Supabase `postgres` role. Owns the tables, so with tables
 *                        ENABLE (not FORCE) RLS it BYPASSES the org wall. Used for
 *                        migrations, seed, auth resolution and super_admin endpoints.
 *   appSql   / appDb   — non-superuser `app_user`. Subject to RLS. Every org-scoped
 *                        request goes through withOrgTx() (see context.ts) so the
 *                        `app.current_org_id` GUC is set per transaction.
 *
 * IMPORTANT (Supabase pooling): when connecting through the Supavisor **transaction**
 * pooler (port 6543), prepared statements must be disabled. We set `prepare: false`
 * to be safe on both the pooler and a direct connection. The per-transaction
 * `set_config(..., true)` (= SET LOCAL) is exactly what makes transaction pooling safe:
 * the org context is scoped to the transaction and cannot leak to the next borrower.
 *
 * In dev, Next.js hot-reload re-imports modules; we cache the clients on globalThis
 * so we don't exhaust connections with a new pool per reload.
 */
import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";

import { config } from "@/lib/server/config";
import { schema } from "@/lib/server/db/schema";

type Clients = {
  adminSql: Sql;
  appSql: Sql;
};

const globalForDb = globalThis as unknown as { __pgClients?: Clients };

function makeClients(): Clients {
  // ssl:"require" -> TLS without strict CA verification (Supabase pooler needs TLS).
  // prepare:false -> required by the transaction pooler (6543); harmless on the session pooler.
  const ssl = process.env.DB_SSL === "false" ? false : "require";
  const opts = { prepare: false, max: 10, ssl } as const;
  return {
    adminSql: postgres(config.databaseUrl, opts),
    appSql: postgres(config.appDatabaseUrl, opts),
  };
}

const clients = globalForDb.__pgClients ?? makeClients();
if (config.environment !== "production") globalForDb.__pgClients = clients;

export const adminSql = clients.adminSql;
export const appSql = clients.appSql;

/** Superuser Drizzle handle (RLS-bypassing). Auth + super_admin platform paths. */
export const adminDb = drizzle(adminSql, { schema });

/**
 * RLS-enforced Drizzle handle. Do NOT query this directly for org data — go through
 * withOrgTx() so the org context is set. Exposed only for withOrgTx's internal use
 * and for the acceptance tests that assert the default-deny behaviour.
 */
export const appDb = drizzle(appSql, { schema });

export type Db = typeof adminDb;
export type Tx = Parameters<Parameters<typeof appDb.transaction>[0]>[0];
