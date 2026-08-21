/**
 * GET/POST /api/v1/visitors — gate pass desk & visitor log.
 */
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";

import { bed, property, room, tenancy, tenant, userAccount, visitorPass } from "@/lib/server/db/schema";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { isManager } from "@/lib/server/rbac/principal";

export const runtime = "nodejs";

export const GET = orgRoute("visitors:read", async ({ req, principal, tx }) => {
  const url = new URL(req.url);
  let propertyId = url.searchParams.get("property_id") || null;
  const statusFilter = url.searchParams.get("status_filter") || null;

  if (isManager(principal)) {
    if (!propertyId) propertyId = principal.propertyId;
    assertPropertyAccess(principal, propertyId!);
  }

  const filters = [eq(visitorPass.orgId, principal.orgId!)];
  if (propertyId) filters.push(eq(visitorPass.propertyId, propertyId));
  if (statusFilter && statusFilter !== "all") {
    filters.push(eq(visitorPass.status, statusFilter as any));
  }

  const list = await tx
    .select({
      id: visitorPass.id,
      property_id: visitorPass.propertyId,
      tenancy_id: visitorPass.tenancyId,
      visitor_name: visitorPass.visitorName,
      phone: visitorPass.phone,
      relation: visitorPass.relation,
      visit_type: visitorPass.visitType,
      expected_arrival: visitorPass.expectedArrival,
      expected_departure: visitorPass.expectedDeparture,
      actual_check_in: visitorPass.actualCheckIn,
      actual_check_out: visitorPass.actualCheckOut,
      status: visitorPass.status,
      overnight_charge_paise: visitorPass.overnightChargePaise,
      notes: visitorPass.notes,
      created_at: visitorPass.createdAt,
      tenant_name: tenant.fullName,
      room_number: room.number,
      property_name: property.name,
    })
    .from(visitorPass)
    .innerJoin(tenancy, eq(visitorPass.tenancyId, tenancy.id))
    .innerJoin(tenant, eq(tenancy.tenantId, tenant.id))
    .innerJoin(bed, eq(tenancy.bedId, bed.id))
    .innerJoin(room, eq(bed.roomId, room.id))
    .innerJoin(property, eq(room.propertyId, property.id))
    .where(and(...filters))
    .orderBy(desc(visitorPass.createdAt));

  return json(
    list.map((v) => ({
      ...v,
      expected_arrival: v.expected_arrival.toISOString(),
      expected_departure: v.expected_departure ? v.expected_departure.toISOString() : null,
      actual_check_in: v.actual_check_in ? v.actual_check_in.toISOString() : null,
      actual_check_out: v.actual_check_out ? v.actual_check_out.toISOString() : null,
      created_at: v.created_at.toISOString(),
    }))
  );
});

const VisitorPassActionSchema = z.object({
  pass_id: z.string().uuid(),
  action: z.enum(["approve", "reject", "check_in", "check_out"]),
  overnight_charge_paise: z.number().int().min(0).optional(),
});

export const POST = orgRoute("visitors:update", async ({ req, principal, tx }) => {
  const body = await parseBody(req, VisitorPassActionSchema);

  const [pass] = await tx
    .select()
    .from(visitorPass)
    .where(and(eq(visitorPass.orgId, principal.orgId!), eq(visitorPass.id, body.pass_id)))
    .limit(1);

  if (!pass) throw NotFound("Visitor pass not found");

  const now = new Date();
  let updated;

  switch (body.action) {
    case "approve":
      [updated] = await tx
        .update(visitorPass)
        .set({
          status: "approved",
          approvedByUserId: principal.userId,
          overnightChargePaise: body.overnight_charge_paise ?? pass.overnightChargePaise,
          updatedAt: now,
        })
        .where(eq(visitorPass.id, pass.id))
        .returning();
      break;

    case "reject":
      [updated] = await tx
        .update(visitorPass)
        .set({
          status: "rejected",
          approvedByUserId: principal.userId,
          updatedAt: now,
        })
        .where(eq(visitorPass.id, pass.id))
        .returning();
      break;

    case "check_in":
      [updated] = await tx
        .update(visitorPass)
        .set({
          status: "checked_in",
          actualCheckIn: now,
          updatedAt: now,
        })
        .where(eq(visitorPass.id, pass.id))
        .returning();
      break;

    case "check_out":
      [updated] = await tx
        .update(visitorPass)
        .set({
          status: "checked_out",
          actualCheckOut: now,
          updatedAt: now,
        })
        .where(eq(visitorPass.id, pass.id))
        .returning();
      break;
  }

  return json(updated);
});
