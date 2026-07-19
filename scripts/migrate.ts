/**
 * Minimal forward-only migration runner. Applies drizzle/migrations/*.sql in filename
 * order on the ADMIN connection, recording applied files in a `_migrations` table so
 * re-runs are safe. 0002_rls.sql's @app_user@ / @app_password@ tokens are substituted
 * from env (password single-quotes escaped, matching the original Alembic migration).
 *
 * Run with:  npm run db:migrate   (see package.json — uses tsx + dotenv)
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import postgres from "postgres";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = join(__dirname, "..", "drizzle", "migrations");

function requiredEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

function render(name: string, sqlText: string): string {
  if (!name.includes("rls")) return sqlText;
  const user = process.env.APP_DB_USER ?? "app_user";
  const password = requiredEnv("APP_DB_PASSWORD").replace(/'/g, "''");
  // @app_user@ is an identifier we control (from env); @app_password@ is escaped above.
  return sqlText.replace(/@app_user@/g, user).replace(/@app_password@/g, password);
}

async function main() {
  const ssl = process.env.DB_SSL === "false" ? false : "require";
  const sql = postgres(requiredEnv("DATABASE_URL"), {
    prepare: false,
    max: 1,
    ssl,
  });
  try {
    await sql`CREATE TABLE IF NOT EXISTS _migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`;

    const files = readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    const applied = new Set(
      (await sql<{ name: string }[]>`SELECT name FROM _migrations`).map((r) => r.name),
    );

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`· skip ${file} (already applied)`);
        continue;
      }
      const text = render(file, readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
      console.log(`▶ apply ${file}`);
      await sql.unsafe(text); // file wraps its own BEGIN/COMMIT
      await sql`INSERT INTO _migrations (name) VALUES (${file})`;
      console.log(`✓ done ${file}`);
    }
    console.log("Migrations up to date.");
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
