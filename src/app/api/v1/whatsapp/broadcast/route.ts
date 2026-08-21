/**
 * POST /api/v1/whatsapp/broadcast — Send batch WhatsApp communications to active residents.
 */
import { z } from "zod";
import { and, eq, ne } from "drizzle-orm";

import { bed, property, room, tenancy, tenant } from "@/lib/server/db/schema";
import { parseBody } from "@/lib/server/http/body";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { logAndPrepareWhatsApp } from "@/lib/server/services/whatsapp";
import type { WhatsAppEventType } from "@/lib/types";

export const runtime = "nodejs";

const BroadcastSchema = z.object({
  property_id: z.string().nullish(),
  event_type: z.string().default("announcement"),
  custom_message: z.string().nullish(),
  variables: z.record(z.union([z.string(), z.number(), z.null(), z.undefined()])).optional(),
});

export const POST = orgRoute("whatsapp:send", async ({ req, principal, tx }) => {
  const body = await parseBody(req, BroadcastSchema);

  // Find target active tenants
  const tenantFilters = [
    eq(tenant.orgId, principal.orgId!),
    ne(tenancy.status, "archived"),
  ];

  if (body.property_id && body.property_id !== "all" && body.property_id.trim() !== "") {
    tenantFilters.push(eq(room.propertyId, body.property_id));
  }

  const rows = await tx
    .select({ tenant, tenancy, room, property, bed })
    .from(tenant)
    .innerJoin(tenancy, eq(tenancy.tenantId, tenant.id))
    .innerJoin(bed, eq(tenancy.bedId, bed.id))
    .innerJoin(room, eq(bed.roomId, room.id))
    .innerJoin(property, eq(room.propertyId, property.id))
    .where(and(...tenantFilters));

  const currentMonth = new Date().toLocaleString("en-IN", { month: "long", year: "numeric" });
  const portalBase = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  const results = [];
  for (const r of rows) {
    const formattedAmount = r.tenancy.agreedRentPaise
      ? `₹${(r.tenancy.agreedRentPaise / 100).toLocaleString("en-IN")}`
      : "—";
    const magicLink = r.tenancy.magicToken ? `${portalBase}/portal/${r.tenancy.magicToken}` : `${portalBase}/portal`;

    const vars = {
      name: r.tenant.fullName,
      tenant_name: r.tenant.fullName,
      room: r.room.number,
      bed: r.bed.label,
      property: r.property.name,
      org: r.property.name,
      month: currentMonth,
      amount: formattedAmount,
      due_date: `05 ${currentMonth}`,
      date: new Date().toLocaleDateString("en-IN"),
      link: magicLink,
      ...(body.variables || {}),
    };

    const res = await logAndPrepareWhatsApp(tx, principal.orgId!, {
      eventType: body.event_type as WhatsAppEventType,
      recipientName: r.tenant.fullName,
      recipientPhone: r.tenant.phone,
      variables: vars,
      customMessage: body.custom_message,
      metadata: {
        broadcast: true,
        tenant_id: r.tenant.id,
        property_id: r.property.id,
      },
    });

    results.push({
      tenant_id: r.tenant.id,
      name: r.tenant.fullName,
      phone: r.tenant.phone,
      wa_link: res.waLink,
      message: res.message,
    });
  }

  return json({
    success: true,
    total_recipients: results.length,
    broadcast_items: results,
  });
});
