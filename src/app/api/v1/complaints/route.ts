/** GET/POST /api/v1/complaints — list + staff-create complaints (complaints.py). */
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";

import { bed, complaint, room, tenancy, tenant } from "@/lib/server/db/schema";
import { complaintRead, enrichComplaint } from "@/lib/server/domain/complaint";
import { loadProperty } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { HttpError, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { isManager } from "@/lib/server/rbac/principal";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

export const GET = orgRoute("complaints:read", async ({ req, principal, tx }) => {
  const statusFilter = new URL(req.url).searchParams.get("status_filter") || null;

  const filters = [eq(complaint.orgId, principal.orgId!)];
  if (statusFilter) filters.push(eq(complaint.status, statusFilter as never));

  const rows = await tx
    .select({ c: complaint, tenantName: tenant.fullName, roomNumber: room.number })
    .from(complaint)
    .leftJoin(tenancy, eq(complaint.tenancyId, tenancy.id))
    .leftJoin(tenant, eq(tenancy.tenantId, tenant.id))
    .leftJoin(bed, eq(tenancy.bedId, bed.id))
    .leftJoin(room, eq(bed.roomId, room.id))
    .where(and(...filters))
    .orderBy(desc(complaint.createdAt));

  const out = rows
    .filter((r) => !(isManager(principal) && principal.propertyId !== r.c.propertyId))
    .map((r) => complaintRead(r.c, r.tenantName, r.roomNumber));
  return json(out);
});

const ComplaintCreate = z.object({
  category: z.string().min(1).max(40),
  description: z.string().min(1),
  tenancy_id: z.string().uuid().nullish(),
  photos: z.array(z.string()).default([]),
});

export const POST = orgRoute("complaints:create", async ({ req, principal, tx }) => {
  const body = await parseBody(req, ComplaintCreate);
  if (!body.tenancy_id) throw new HttpError(422, "tenancy_id is required for staff entries");

  const [tc] = await tx.select().from(tenancy).where(eq(tenancy.id, body.tenancy_id)).limit(1);
  if (!tc) throw NotFound("Tenancy not found");

  const [b] = await tx.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);
  await loadProperty(tx, principal, r.propertyId); // manager scope + org wall

  const timelineItem = {
    status: "open",
    note: "Ticket raised by staff",
    at: new Date().toISOString(),
    by: principal.userId,
  };

  const [c] = await tx
    .insert(complaint)
    .values({
      orgId: principal.orgId!,
      tenancyId: tc.id,
      propertyId: r.propertyId,
      category: body.category,
      description: body.description,
      photos: body.photos,
      status: "open",
      timeline: [timelineItem],
    })
    .returning();

  await recordAudit(tx, principal, "complaint.create", "complaint", c.id);
  const { tenantName, roomNumber } = await enrichComplaint(tx, c);
  return json(complaintRead(c, tenantName, roomNumber), 201);
});
