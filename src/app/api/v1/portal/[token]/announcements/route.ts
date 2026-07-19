/** GET /api/v1/portal/[token]/announcements — org-wide + own-property notices (portal.py). */
import { and, desc, eq, isNull, or } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { announcement } from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = handle(async ({ params }) => {
  const { tenancy: tc, principal } = await resolvePortal(params.token);
  const propertyId = principal.propertyId;

  const audienceFilter = propertyId
    ? or(isNull(announcement.propertyId), eq(announcement.propertyId, propertyId))
    : isNull(announcement.propertyId);

  const rows = await adminDb
    .select()
    .from(announcement)
    .where(and(eq(announcement.orgId, tc.orgId), audienceFilter))
    .orderBy(desc(announcement.createdAt));

  return json(rows.map((a) => ({ id: a.id, message: a.message, created_at: a.createdAt })));
});
