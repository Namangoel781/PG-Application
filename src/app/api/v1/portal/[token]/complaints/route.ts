/** GET/POST /api/v1/portal/[token]/complaints — resident's own complaints (portal.py). */
import { z } from "zod";
import { desc, eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { bed, complaint, room } from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { parseBody } from "@/lib/server/http/body";
import { json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = handle(async ({ params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const rows = await adminDb
    .select()
    .from(complaint)
    .where(eq(complaint.tenancyId, tc.id))
    .orderBy(desc(complaint.createdAt));
  return json(
    rows.map((c) => ({
      id: c.id,
      category: c.category,
      description: c.description,
      photos: c.photos,
      status: c.status,
      timeline: c.timeline,
      resolution_note: c.resolutionNote,
      created_at: c.createdAt,
    })),
  );
});

const ComplaintCreate = z.object({
  category: z.string().min(1).max(40),
  description: z.string().min(1),
  photos: z.array(z.string()).default([]),
});

export const POST = handle(async ({ req, params }) => {
  const { tenancy: tc, principal } = await resolvePortal(params.token);
  const body = await parseBody(req, ComplaintCreate);

  const [b] = await adminDb.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = await adminDb.select().from(room).where(eq(room.id, b.roomId)).limit(1);

  const timelineItem = {
    status: "open",
    note: "Complaint raised by resident via portal",
    at: new Date().toISOString(),
    by: principal.tenantId,
  };

  const [c] = await adminDb
    .insert(complaint)
    .values({
      orgId: tc.orgId,
      tenancyId: tc.id,
      propertyId: r.propertyId,
      category: body.category,
      description: body.description,
      photos: body.photos,
      status: "open",
      timeline: [timelineItem],
    })
    .returning();
  return json({ id: c.id, status: c.status }, 201);
});
