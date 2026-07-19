import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import {
  payment,
  invoice,
  depositEntry,
  complaint,
  tenancy,
  tenant,
  electricityReading,
  announcement,
  auditLog,
  bed,
} from "../src/lib/server/db/schema";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Missing required env var: DATABASE_URL");
  const ssl = process.env.DB_SSL === "false" ? false : "require";
  const sql = postgres(url, { prepare: false, ssl, max: 1 });
  const db = drizzle(sql);

  try {
    console.log("Starting DB operational data cleanup...");

    // 1. Delete payments
    await db.delete(payment);
    console.log("✓ Deleted payment records.");

    // 2. Delete invoices
    await db.delete(invoice);
    console.log("✓ Deleted invoice records.");

    // 3. Delete deposit entries
    await db.delete(depositEntry);
    console.log("✓ Deleted depositEntry records.");

    // 4. Delete complaints
    await db.delete(complaint);
    console.log("✓ Deleted complaint records.");

    // 5. Delete tenancies
    await db.delete(tenancy);
    console.log("✓ Deleted tenancy records.");

    // 6. Delete tenants
    await db.delete(tenant);
    console.log("✓ Deleted tenant records.");

    // 7. Delete electricity readings
    await db.delete(electricityReading);
    console.log("✓ Deleted electricityReading records.");

    // 8. Delete announcements
    await db.delete(announcement);
    console.log("✓ Deleted announcement records.");

    // 9. Delete audit logs
    await db.delete(auditLog);
    console.log("✓ Deleted auditLog records.");

    // 10. Reset bed status to vacant
    await db.update(bed).set({ status: "vacant", blockedReason: null });
    console.log("✓ Reset all beds to vacant status.");

    console.log("Operational data cleanup complete!");
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error("Cleanup failed:", err);
  process.exit(1);
});
