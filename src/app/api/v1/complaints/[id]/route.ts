/** PATCH /api/v1/complaints/[id] — status / assignment / resolution updates (complaints.py). */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { complaint } from "@/lib/server/db/schema";
import { complaintRead, enrichComplaint } from "@/lib/server/domain/complaint";
import { parseBody } from "@/lib/server/http/body";
import { NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const ComplaintUpdate = z.object({
  status: z.enum(["open", "in_progress", "resolved"]).optional(),
  assigned_to_user_id: z.string().uuid().nullish(),
  resolution_note: z.string().nullish(),
});

export const PATCH = orgRoute("complaints:update", async ({ req, params, principal, tx }) => {
  const [c] = await tx.select().from(complaint).where(eq(complaint.id, params.id)).limit(1);
  if (!c) throw NotFound("Complaint not found");
  assertPropertyAccess(principal, c.propertyId);

  const body = await parseBody(req, ComplaintUpdate);
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const patch: Record<string, unknown> = {};
  let timeline = [...(c.timeline as unknown[])];
  const now = () => new Date().toISOString();

  if (body.status && body.status !== c.status) {
    before.status = c.status;
    patch.status = body.status;
    after.status = body.status;
    let note: string;
    if (body.status === "in_progress") {
      patch.inProgressAt = new Date();
      note = "Status changed to In Progress";
    } else if (body.status === "resolved") {
      patch.resolvedAt = new Date();
      note = "Status changed to Resolved";
    } else {
      note = `Status changed to ${body.status}`;
    }
    timeline.push({ status: body.status, note, at: now(), by: principal.userId });
  }

  if (body.assigned_to_user_id != null) {
    before.assigned_to_user_id = c.assignedToUserId;
    patch.assignedToUserId = body.assigned_to_user_id;
    after.assigned_to_user_id = body.assigned_to_user_id;
    timeline.push({
      status: (patch.status as string) ?? c.status,
      note: "Ticket assigned",
      at: now(),
      by: principal.userId,
    });
  }

  if (body.resolution_note != null) {
    before.resolution_note = c.resolutionNote;
    patch.resolutionNote = body.resolution_note;
    after.resolution_note = body.resolution_note;
  }

  if (timeline.length !== (c.timeline as unknown[]).length) patch.timeline = timeline;

  const [updated] = Object.keys(patch).length
    ? await tx.update(complaint).set(patch).where(eq(complaint.id, c.id)).returning()
    : [c];

  await recordAudit(tx, principal, "complaint.update", "complaint", c.id, before, after);
  const { tenantName, roomNumber } = await enrichComplaint(tx, updated);
  return json(complaintRead(updated, tenantName, roomNumber));
});
