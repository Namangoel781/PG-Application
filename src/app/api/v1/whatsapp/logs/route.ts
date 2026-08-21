/**
 * GET /api/v1/whatsapp/logs — Outbox & audit history of sent notifications.
 */
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { notificationLog } from "@/lib/server/db/schema";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = orgRoute("whatsapp:read", async ({ req, principal, tx }) => {
  const url = new URL(req.url);
  const search = url.searchParams.get("search")?.trim() || null;
  const eventType = url.searchParams.get("event_type")?.trim() || null;
  const limit = Math.min(100, parseInt(url.searchParams.get("limit") || "50", 10));

  const filters = [eq(notificationLog.orgId, principal.orgId!)];

  if (eventType && eventType !== "all") {
    filters.push(eq(notificationLog.eventType, eventType));
  }

  if (search) {
    filters.push(
      or(
        ilike(notificationLog.recipientName, `%${search}%`),
        ilike(notificationLog.recipientPhone, `%${search}%`),
        ilike(notificationLog.message, `%${search}%`)
      )!
    );
  }

  const rows = await tx
    .select()
    .from(notificationLog)
    .where(and(...filters))
    .orderBy(desc(notificationLog.createdAt))
    .limit(limit);

  return json(
    rows.map((r) => ({
      id: r.id,
      org_id: r.orgId,
      event_type: r.eventType,
      recipient_name: r.recipientName,
      recipient_phone: r.recipientPhone,
      message: r.message,
      channel: r.channel,
      status: r.status,
      wa_link: r.waLink,
      metadata: r.metadata,
      created_at: r.createdAt.toISOString(),
      updated_at: r.updatedAt.toISOString(),
    }))
  );
});
