/**
 * GET/POST /api/v1/portal/[token]/visitors — resident visitor passes & gate requests.
 */
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { bed, property, room, tenancy, visitorPass } from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = handle(async ({ params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);

  // Find property
  const [b] = await adminDb.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = b ? await adminDb.select().from(room).where(eq(room.id, b.roomId)).limit(1) : [];
  const [p] = r ? await adminDb.select().from(property).where(eq(property.id, r.propertyId)).limit(1) : [];

  if (p && !p.hasVisitors) {
    return json([]);
  }

  const list = await adminDb
    .select()
    .from(visitorPass)
    .where(eq(visitorPass.tenancyId, tc.id))
    .orderBy(desc(visitorPass.createdAt));

  return json(
    list.map((v) => ({
      id: v.id,
      visitor_name: v.visitorName,
      phone: v.phone,
      relation: v.relation,
      visit_type: v.visitType,
      expected_arrival: v.expectedArrival.toISOString(),
      expected_departure: v.expectedDeparture ? v.expectedDeparture.toISOString() : null,
      actual_check_in: v.actualCheckIn ? v.actualCheckIn.toISOString() : null,
      actual_check_out: v.actualCheckOut ? v.actualCheckOut.toISOString() : null,
      status: v.status,
      overnight_charge_paise: v.overnightChargePaise,
      notes: v.notes,
      created_at: v.createdAt.toISOString(),
    }))
  );
});

const CreateVisitorPassSchema = z.object({
  visitor_name: z.string().min(2).max(200),
  phone: z.string().min(10).max(20),
  relation: z.string().min(1).max(50),
  visit_type: z.enum(["day_visit", "overnight_stay"]).default("day_visit"),
  expected_arrival: z.string(), // ISO string or datetime-local
  expected_departure: z.string().optional(),
  notes: z.string().max(500).optional(),
});

export const POST = handle(async ({ req, params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const body = await parseBody(req, CreateVisitorPassSchema);

  // Find property ID
  const [b] = await adminDb.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = b ? await adminDb.select().from(room).where(eq(room.id, b.roomId)).limit(1) : [];
  const [p] = r ? await adminDb.select().from(property).where(eq(property.id, r.propertyId)).limit(1) : [];

  if (p && !p.hasVisitors) {
    throw BadRequest("Visitor passes and guest desk are disabled for this property.");
  }

  const [pass] = await adminDb
    .insert(visitorPass)
    .values({
      orgId: tc.orgId,
      propertyId: r.propertyId,
      tenancyId: tc.id,
      visitorName: body.visitor_name,
      phone: body.phone,
      relation: body.relation,
      visitType: body.visit_type,
      expectedArrival: new Date(body.expected_arrival),
      expectedDeparture: body.expected_departure ? new Date(body.expected_departure) : null,
      status: "pending",
      overnightChargePaise: body.visit_type === "overnight_stay" ? 50000 : 0, // ₹500 default overnight fee
      notes: body.notes || null,
    })
    .returning();

  return json(pass, 201);
});
