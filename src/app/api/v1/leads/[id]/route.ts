/**
 * GET/PATCH/DELETE /api/v1/leads/[id] — retrieve, update or delete a single lead.
 */
import { z } from "zod";
import { and, eq } from "drizzle-orm";

import { lead, property } from "@/lib/server/db/schema";
import { parseBody } from "@/lib/server/http/body";
import { Forbidden, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { isManager } from "@/lib/server/rbac/principal";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const LeadUpdate = z.object({
  property_id: z.string().uuid().optional(),
  full_name: z.string().min(1).max(200).optional(),
  phone: z.string().min(1).max(20).optional(),
  email: z
    .string()
    .trim()
    .email()
    .max(255)
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  source: z.string().max(50).optional(),
  status: z.string().max(30).optional(),
  temperature: z.enum(["hot", "warm", "cold"]).optional(),
  notes: z.string().nullish(),
  remarks: z.string().nullish(),
  last_contacted_at: z.string().nullish(),
  last_contacted_by_name: z.string().nullish(),
});

async function getLead(tx: any, orgId: string, id: string) {
  const [l] = await tx.select().from(lead).where(and(eq(lead.id, id), eq(lead.orgId, orgId))).limit(1);
  if (!l) throw NotFound("Lead not found");
  return l;
}

export const GET = orgRoute("leads:read", async ({ params, principal, tx }) => {
  const { id } = params;
  const l = await getLead(tx, principal.orgId!, id);

  if (isManager(principal)) {
    assertPropertyAccess(principal, l.propertyId);
  }

  const [p] = await tx.select().from(property).where(eq(property.id, l.propertyId)).limit(1);

  return json({
    id: l.id,
    property_id: l.propertyId,
    property_name: p?.name ?? null,
    full_name: l.fullName,
    phone: l.phone,
    email: l.email,
    source: l.source,
    status: l.status,
    temperature: l.temperature,
    notes: l.notes,
    remarks: l.remarks,
    last_contacted_at: l.lastContactedAt,
    last_contacted_by_name: l.lastContactedByName,
    created_at: l.createdAt,
    updated_at: l.updatedAt,
  });
});

export const PATCH = orgRoute("leads:update", async ({ req, params, principal, tx }) => {
  const { id } = params;
  const l = await getLead(tx, principal.orgId!, id);

  if (isManager(principal)) {
    assertPropertyAccess(principal, l.propertyId);
  }

  const body = await parseBody(req, LeadUpdate);

  if (body.property_id) {
    const [p] = await tx.select().from(property).where(eq(property.id, body.property_id)).limit(1);
    if (!p) throw NotFound("Property not found");
    if (isManager(principal)) {
      assertPropertyAccess(principal, body.property_id);
    }
  }

  const values: Record<string, any> = {};
  if (body.property_id !== undefined) values.propertyId = body.property_id;
  if (body.full_name !== undefined) values.fullName = body.full_name;
  if (body.phone !== undefined) values.phone = body.phone;
  if (body.email !== undefined) values.email = body.email;
  if (body.source !== undefined) values.source = body.source;
  if (body.status !== undefined) values.status = body.status;
  if (body.temperature !== undefined) values.temperature = body.temperature;
  if (body.notes !== undefined) values.notes = body.notes;
  if (body.remarks !== undefined) values.remarks = body.remarks;
  if (body.last_contacted_at !== undefined) {
    values.lastContactedAt = body.last_contacted_at ? new Date(body.last_contacted_at) : null;
    values.lastContactedByName = body.last_contacted_by_name ?? principal.actorLabel;
    values.lastContactedByUserId = principal.userId;
  }

  const [updated] = await tx
    .update(lead)
    .set(values)
    .where(and(eq(lead.id, id), eq(lead.orgId, principal.orgId!)))
    .returning();

  await recordAudit(tx, principal, "lead.update", "lead", id, l, body);

  return json({
    id: updated.id,
    property_id: updated.propertyId,
    full_name: updated.fullName,
    phone: updated.phone,
    email: updated.email,
    source: updated.source,
    status: updated.status,
    temperature: updated.temperature,
    notes: updated.notes,
    remarks: updated.remarks,
    last_contacted_at: updated.lastContactedAt,
    last_contacted_by_name: updated.lastContactedByName,
    created_at: updated.createdAt,
    updated_at: updated.updatedAt,
  });
});

export const DELETE = orgRoute("leads:delete", async ({ params, principal, tx }) => {
  const { id } = params;
  const l = await getLead(tx, principal.orgId!, id);

  if (isManager(principal)) {
    assertPropertyAccess(principal, l.propertyId);
  }

  await tx.delete(lead).where(and(eq(lead.id, id), eq(lead.orgId, principal.orgId!)));
  await recordAudit(tx, principal, "lead.delete", "lead", id, l, null);

  return json({ success: true });
});
