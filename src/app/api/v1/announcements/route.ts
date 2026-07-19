/** GET/POST /api/v1/announcements — list + create/broadcast (announcements.py). */
import { z } from "zod";
import { and, desc, eq, inArray } from "drizzle-orm";

import { announcement, bed, property, room, tenancy, type Announcement } from "@/lib/server/db/schema";
import { parseBody } from "@/lib/server/http/body";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { isManager } from "@/lib/server/rbac/principal";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const annRead = (a: Announcement, propName: string | null) => ({
  id: a.id,
  org_id: a.orgId,
  property_id: a.propertyId,
  posted_by_user_id: a.postedByUserId,
  message: a.message,
  audience_count: a.audienceCount,
  sent_count: a.sentCount,
  sent_to: a.sentTo,
  created_at: a.createdAt,
  updated_at: a.updatedAt,
  property_name: propName ?? "All Properties",
});

export const GET = orgRoute("announcements:read", async ({ principal, tx }) => {
  const rows = await tx
    .select({ a: announcement, propName: property.name })
    .from(announcement)
    .leftJoin(property, eq(announcement.propertyId, property.id))
    .where(eq(announcement.orgId, principal.orgId!))
    .orderBy(desc(announcement.createdAt));

  const out = rows
    .filter(
      (r) =>
        !(isManager(principal) && r.a.propertyId !== null && r.a.propertyId !== principal.propertyId),
    )
    .map((r) => annRead(r.a, r.propName));
  return json(out);
});

const AnnouncementCreate = z.object({
  property_id: z.string().uuid().nullish(),
  message: z.string().min(1),
});

export const POST = orgRoute("announcements:create", async ({ req, principal, tx }) => {
  const body = await parseBody(req, AnnouncementCreate);

  let propertyId = body.property_id ?? null;
  if (isManager(principal)) {
    if (!propertyId) propertyId = principal.propertyId;
    else assertPropertyAccess(principal, propertyId);
  }

  // Audience = active/notice tenancies, scoped to the target property or the whole org.
  const audience = propertyId
    ? await tx
        .select({ id: tenancy.id })
        .from(tenancy)
        .innerJoin(bed, eq(tenancy.bedId, bed.id))
        .innerJoin(room, eq(bed.roomId, room.id))
        .where(and(inArray(tenancy.status, ["active", "notice"]), eq(room.propertyId, propertyId)))
    : await tx
        .select({ id: tenancy.id })
        .from(tenancy)
        .where(and(eq(tenancy.orgId, principal.orgId!), inArray(tenancy.status, ["active", "notice"])));

  const sentTo = audience.map((t) => t.id);

  const [ann] = await tx
    .insert(announcement)
    .values({
      orgId: principal.orgId!,
      propertyId,
      postedByUserId: principal.userId,
      message: body.message,
      audienceCount: audience.length,
      sentCount: audience.length, // v1: simulate immediate broadcast
      sentTo,
    })
    .returning();

  await recordAudit(tx, principal, "announcement.create", "announcement", ann.id);

  const propName = ann.propertyId
    ? (await tx.select({ name: property.name }).from(property).where(eq(property.id, ann.propertyId)).limit(1))[0]?.name ?? null
    : null;
  return json(annRead(ann, propName), 201);
});
