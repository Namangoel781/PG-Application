/**
 * GET/POST /api/v1/leads — list or create leads.
 */
import { z } from "zod";
import { and, eq, ilike, or, desc } from "drizzle-orm";

import { lead, property } from "@/lib/server/db/schema";
import { parseBody } from "@/lib/server/http/body";
import { Forbidden, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { isManager } from "@/lib/server/rbac/principal";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const LeadCreate = z.object({
  property_id: z.string().uuid(),
  full_name: z.string().min(1).max(200),
  phone: z.string().min(1).max(20),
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

export const GET = orgRoute("leads:read", async ({ req, principal, tx }) => {
  const url = new URL(req.url);
  const search = url.searchParams.get("search")?.trim() || null;
  const statusFilter = url.searchParams.get("status")?.trim() || null;
  const tempFilter = url.searchParams.get("temperature")?.trim() || null;
  let propertyId = url.searchParams.get("property_id") || null;

  if (isManager(principal)) {
    if (propertyId && propertyId !== principal.propertyId) {
      throw Forbidden("No access to this property");
    }
    propertyId = principal.propertyId;
  }

  const filters = [eq(lead.orgId, principal.orgId!)];
  if (propertyId) {
    filters.push(eq(lead.propertyId, propertyId));
  }
  if (statusFilter && statusFilter !== "all") {
    filters.push(eq(lead.status, statusFilter));
  }
  if (tempFilter && tempFilter !== "all") {
    filters.push(eq(lead.temperature, tempFilter));
  }
  if (search) {
    filters.push(or(ilike(lead.fullName, `%${search}%`), ilike(lead.phone, `%${search}%`))!);
  }

  const list = await tx
    .select({
      lead,
      propertyName: property.name,
    })
    .from(lead)
    .innerJoin(property, eq(lead.propertyId, property.id))
    .where(and(...filters))
    .orderBy(desc(lead.createdAt));

  const formatted = list.map((item) => ({
    id: item.lead.id,
    property_id: item.lead.propertyId,
    property_name: item.propertyName,
    full_name: item.lead.fullName,
    phone: item.lead.phone,
    email: item.lead.email,
    source: item.lead.source,
    status: item.lead.status,
    temperature: item.lead.temperature,
    notes: item.lead.notes,
    remarks: item.lead.remarks,
    last_contacted_at: item.lead.lastContactedAt,
    last_contacted_by_name: item.lead.lastContactedByName,
    created_at: item.lead.createdAt,
    updated_at: item.lead.updatedAt,
  }));

  return json(formatted);
});

export const POST = orgRoute("leads:create", async ({ req, principal, tx }) => {
  const body = await parseBody(req, LeadCreate);

  // Check property exists and verify manager permissions
  const [p] = await tx.select().from(property).where(eq(property.id, body.property_id)).limit(1);
  if (!p) throw NotFound("Property not found");

  if (isManager(principal)) {
    assertPropertyAccess(principal, body.property_id);
  }

  const [l] = await tx
    .insert(lead)
    .values({
      orgId: principal.orgId!,
      propertyId: body.property_id,
      fullName: body.full_name,
      phone: body.phone,
      email: body.email || null,
      source: body.source || "other",
      status: body.status || "new",
      temperature: body.temperature || "warm",
      notes: body.notes || null,
      remarks: body.remarks || null,
      lastContactedAt: body.last_contacted_at ? new Date(body.last_contacted_at) : null,
      lastContactedByName: body.last_contacted_by_name || null,
      lastContactedByUserId: principal.userId,
    })
    .returning();

  await recordAudit(tx, principal, "lead.create", "lead", l.id, null, {
    property_id: body.property_id,
    full_name: body.full_name,
    phone: body.phone,
    source: body.source || "other",
    status: body.status || "new",
    temperature: l.temperature,
  });

  return json({
    id: l.id,
    property_id: l.propertyId,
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
