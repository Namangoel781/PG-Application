/** POST /api/v1/tenants/bookings/[id]/notice — serve notice on a tenancy (tenants.py::serve_notice). */
import { eq } from "drizzle-orm";

import { bed, room, tenancy } from "@/lib/server/db/schema";
import { loadProperty } from "@/lib/server/domain/property";
import { tenancyRead, todayISO } from "@/lib/server/domain/tenant";
import { BadRequest, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

export const POST = orgRoute("bookings:update", async ({ req, params, principal, tx }) => {
  const [tc] = await tx.select().from(tenancy).where(eq(tenancy.id, params.id)).limit(1);
  if (!tc) throw NotFound("Booking not found");

  const [b] = await tx.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);
  await loadProperty(tx, principal, r.propertyId);

  if (tc.status !== "active") throw BadRequest("Booking is not active");

  const noticeDate = new URL(req.url).searchParams.get("notice_date") || todayISO();

  const [updated] = await tx
    .update(tenancy)
    .set({ status: "notice", noticeDate })
    .where(eq(tenancy.id, tc.id))
    .returning();
  await tx.update(bed).set({ status: "notice" }).where(eq(bed.id, b.id));

  await recordAudit(tx, principal, "booking.notice", "tenancy", tc.id, null, {
    notice_date: noticeDate,
  });
  return json(tenancyRead(updated));
});
