/**
 * Idempotent seed (ported from backend/app/seed/seed.py + reset.py): a platform
 * super-admin + a permanently-seeded fake "Demo Organisation" so the product can be
 * shown without exposing a real PG's data.
 *
 *   npm run db:seed            # create super-admin + demo org if missing
 *   npm run db:seed -- --reset # delete all is_demo orgs first, then re-seed
 *
 * Runs on the ADMIN connection (bypasses RLS): the super-admin has no org, and seeding
 * spans orgs. Imports the schema directly (no @/ alias / server-only) so tsx can run it.
 */
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, inArray } from "drizzle-orm";
import bcrypt from "bcryptjs";

import { organisation, userAccount, property, room, bed } from "../src/lib/server/db/schema";

const DEMO_ORG_NAME = "Sunrise PG (Demo)";

const CREDS = {
  superadmin: {
    email: process.env.SEED_SUPERADMIN_EMAIL ?? "akash@pgsaas.internal",
    password: process.env.SEED_SUPERADMIN_PASSWORD ?? "superadmin123",
  },
  owner: {
    email: process.env.SEED_OWNER_EMAIL ?? "owner@demo.pg",
    password: process.env.SEED_OWNER_PASSWORD ?? "owner123",
  },
  manager: {
    email: process.env.SEED_MANAGER_EMAIL ?? "manager@demo.pg",
    password: process.env.SEED_MANAGER_PASSWORD ?? "manager123",
  },
};

const hash = (pw: string) => bcrypt.hashSync(pw, 10);

type RoomDef = {
  number: string;
  floor: string;
  capacity: number;
  hasAc: boolean;
  hasBalcony: boolean;
  hasAttachedBath: boolean;
  defaultRatePaise: number;
};

function makeRooms(
  floor: string,
  start: number,
  end: number,
  beds: number,
  ac: boolean,
  rate: number,
): RoomDef[] {
  const out: RoomDef[] = [];
  for (let n = start; n <= end; n++) {
    out.push({
      number: String(n),
      floor,
      capacity: beds,
      hasAc: ac,
      hasBalcony: n % 3 === 0,
      hasAttachedBath: ac,
      defaultRatePaise: rate,
    });
  }
  return out;
}

const bedLabel = (roomNumber: string, i: number) => `${roomNumber}-${String.fromCharCode(65 + i)}`;

type Db = ReturnType<typeof drizzle>;

async function ensureSuperadmin(db: Db): Promise<void> {
  const [existing] = await db
    .select({ id: userAccount.id })
    .from(userAccount)
    .where(eq(userAccount.email, CREDS.superadmin.email))
    .limit(1);
  if (existing) return;
  await db.insert(userAccount).values({
    email: CREDS.superadmin.email,
    fullName: "Akash (Super-admin)",
    passwordHash: hash(CREDS.superadmin.password),
    role: "super_admin",
    orgId: null,
  });
}

/** Insert one property with its rooms + beds; returns the bed ids in insertion order. */
async function insertPropertyWithRooms(
  db: Db,
  orgId: string,
  name: string,
  address: string,
  roomDefs: RoomDef[],
): Promise<{ propertyId: string; bedIds: string[] }> {
  const [prop] = await db
    .insert(property)
    .values({ orgId, name, address })
    .returning({ id: property.id });

  const bedIds: string[] = [];
  for (const rd of roomDefs) {
    const [r] = await db
      .insert(room)
      .values({ propertyId: prop.id, ...rd })
      .returning({ id: room.id });
    for (let i = 0; i < rd.capacity; i++) {
      const [b] = await db
        .insert(bed)
        .values({ roomId: r.id, label: bedLabel(rd.number, i) })
        .returning({ id: bed.id });
      bedIds.push(b.id);
    }
  }
  return { propertyId: prop.id, bedIds };
}

async function ensureDemoOrg(db: Db): Promise<void> {
  const [existing] = await db
    .select({ id: organisation.id })
    .from(organisation)
    .where(eq(organisation.name, DEMO_ORG_NAME))
    .limit(1);
  if (existing) return;

  const [org] = await db
    .insert(organisation)
    .values({
      name: DEMO_ORG_NAME,
      isDemo: true,
      accentColor: "#2a5fc4",
      upiVpa: "sunrisepg@okhdfcbank",
      invoiceGenerationDay: 28,
      invoiceDueDay: 5,
    })
    .returning({ id: organisation.id });

  await db.insert(userAccount).values({
    email: CREDS.owner.email,
    fullName: "Rajesh Kumar",
    phone: "9810011111",
    passwordHash: hash(CREDS.owner.password),
    role: "org_owner",
    orgId: org.id,
  });

  // Property 1 — rooms/beds with a believable status mix.
  const prop1 = await insertPropertyWithRooms(
    db,
    org.id,
    "Sunrise PG — Sector 62",
    "A-12, Sector 62, Noida",
    [
      ...makeRooms("1st Floor", 101, 106, 3, false, 850000),
      ...makeRooms("2nd Floor", 201, 204, 2, true, 1150000),
    ],
  );

  // Property 2 — plain, all vacant.
  await insertPropertyWithRooms(
    db,
    org.id,
    "Sunrise PG — Sector 15",
    "B-7, Sector 15, Noida",
    makeRooms("Ground", 1, 5, 2, false, 800000),
  );

  // A manager bound to exactly ONE property (1:1).
  await db.insert(userAccount).values({
    email: CREDS.manager.email,
    fullName: "Suresh Kannan",
    phone: "9810022222",
    passwordHash: hash(CREDS.manager.password),
    role: "property_manager",
    orgId: org.id,
    propertyId: prop1.propertyId,
    discountLimitPaise: 100000, // ₹1,000
  });

  // Grid mix: first 8 occupied, one notice, one blocked.
  const { bedIds } = prop1;
  if (bedIds.length >= 8) {
    await db.update(bed).set({ status: "occupied" }).where(inArray(bed.id, bedIds.slice(0, 8)));
  }
  if (bedIds.length > 9) {
    await db.update(bed).set({ status: "notice" }).where(eq(bed.id, bedIds[9]));
  }
  if (bedIds.length > 11) {
    await db
      .update(bed)
      .set({ status: "blocked", blockedReason: "Under repair" })
      .where(eq(bed.id, bedIds[11]));
  }
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Missing required env var: DATABASE_URL");
  const ssl = process.env.DB_SSL === "false" ? false : "require";
  const sql = postgres(url, { prepare: false, ssl, max: 1 });
  const db = drizzle(sql);

  try {
    if (process.argv.includes("--reset")) {
      const demos = await db
        .select({ id: organisation.id })
        .from(organisation)
        .where(eq(organisation.isDemo, true));
      if (demos.length) {
        await db.delete(organisation).where(
          inArray(
            organisation.id,
            demos.map((d) => d.id),
          ),
        );
        console.log(`Deleted ${demos.length} demo org(s) (cascaded).`);
      }
    }

    await ensureSuperadmin(db);
    await ensureDemoOrg(db);

    console.log("Seed complete.");
    console.log(`  Super-admin: ${CREDS.superadmin.email} / ${CREDS.superadmin.password}`);
    console.log(`  Owner:       ${CREDS.owner.email} / ${CREDS.owner.password}`);
    console.log(`  Manager:     ${CREDS.manager.email} / ${CREDS.manager.password}`);
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
