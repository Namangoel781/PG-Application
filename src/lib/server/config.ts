/**
 * Server-side configuration (ported from backend/app/core/config.py).
 *
 * Read from process.env. This module is server-only — never import it from a
 * "use client" component. Values are validated lazily so a missing var fails
 * fast on first use with a clear message, rather than silently at query time.
 */
import "server-only";

function cleanEnvValue(v: string | undefined): string | undefined {
  if (v === undefined) return undefined;
  // Strip enclosing single or double quotes
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  return v;
}

function required(name: string): string {
  const v = cleanEnvValue(process.env[name]);
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

function optional(name: string, fallback: string): string {
  return cleanEnvValue(process.env[name]) ?? fallback;
}

export const config = {
  appName: optional("APP_NAME", "PG Management SaaS"),
  environment: optional("NODE_ENV", "development"),
  apiV1Prefix: "/api/v1",

  // ADMIN/superuser connection (Supabase `postgres` role): migrations, seed, auth
  // resolution, super_admin platform endpoints. Owns the tables → bypasses RLS
  // (tables are ENABLE, not FORCE — see drizzle/migrations/0002_rls.sql).
  get databaseUrl() {
    return required("DATABASE_URL");
  },
  // RLS-enforced connection (non-superuser `app_user`): every org-scoped handler.
  // Falls back to DATABASE_URL only for local convenience — NEVER in production.
  get appDatabaseUrl() {
    return cleanEnvValue(process.env.APP_DATABASE_URL) ?? required("DATABASE_URL");
  },
  appDbUser: optional("APP_DB_USER", "app_user"),
  get appDbPassword() {
    return required("APP_DB_PASSWORD");
  },

  // Security
  get jwtSecret() {
    return required("JWT_SECRET");
  },
  jwtAlgorithm: "HS256" as const,
  accessTokenTtlMinutes: Number(optional("ACCESS_TOKEN_TTL_MINUTES", String(60 * 12))),
  refreshTokenTtlDays: Number(optional("REFRESH_TOKEN_TTL_DAYS", "30")),

  // File storage (local disk in v1; Supabase Storage is a later option).
  storageBackend: optional("STORAGE_BACKEND", "local"),
  uploadDir: optional("UPLOAD_DIR", "./.uploads"),
  publicBaseUrl: optional("PUBLIC_BASE_URL", "http://localhost:3000"),

  get supabaseUrl() {
    return required("SUPABASE_URL");
  },
  get supabaseServiceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY");
  },
  get supabaseStorageBucket() {
    return optional("SUPABASE_STORAGE_BUCKET", "uploads");
  },

  // Razorpay Gateway
  razorpayKeyId: optional("RAZORPAY_KEY_ID", "rzp_test_TS6nO2ppvllCsD"),
  razorpayKeySecret: optional("RAZORPAY_KEY_SECRET", "i1aORJOHigV778vPgLilesde"),
  razorpayWebhookSecret: optional("RAZORPAY_WEBHOOK_SECRET", "mock_webhook_secret_for_dev"),
};


