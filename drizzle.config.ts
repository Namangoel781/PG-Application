import type { Config } from "drizzle-kit";

/**
 * Drizzle Kit config — used for `drizzle-kit generate` / `studio`. Runtime migrations
 * are applied by scripts/migrate.ts (which also handles the RLS role + token
 * substitution that drizzle-kit can't express). Point DATABASE_URL at the ADMIN
 * (owner) connection.
 */
export default {
  schema: "./src/lib/server/db/schema.ts",
  out: "./drizzle/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
} satisfies Config;
