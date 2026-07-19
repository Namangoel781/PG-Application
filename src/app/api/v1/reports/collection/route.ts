/**
 * GET /api/v1/reports/collection — operational collection efficiency (reports.py).
 * Owner: any/all properties. Manager: only its own property. Unlike /financials, a manager
 * CAN see collection % for its property (reports:read) but never revenue/P&L.
 */
import { and, eq, sql } from "drizzle-orm";

import { bed, invoice, payment, property, room, tenancy } from "@/lib/server/db/schema";
import { NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { isManager } from "@/lib/server/rbac/principal";

export const runtime = "nodejs";

export const GET = orgRoute("reports:read", async ({ req, principal, tx }) => {
  let propertyId = new URL(req.url).searchParams.get("property_id");

  if (isManager(principal)) {
    if (!propertyId) propertyId = principal.propertyId;
    assertPropertyAccess(principal, propertyId!);
  } else if (propertyId) {
    const [p] = await tx.select().from(property).where(eq(property.id, propertyId)).limit(1);
    if (!p) throw NotFound("Property not found");
  }

  const invFilters = [eq(invoice.orgId, principal.orgId!)];
  const payFilters = [eq(payment.orgId, principal.orgId!), eq(payment.status, "verified")];
  if (propertyId) {
    invFilters.push(eq(room.propertyId, propertyId));
    payFilters.push(eq(room.propertyId, propertyId));
  }

  const [{ billed }] = await tx
    .select({ billed: sql<number>`coalesce(sum(${invoice.amountPaise}), 0)::bigint` })
    .from(invoice)
    .innerJoin(tenancy, eq(invoice.tenancyId, tenancy.id))
    .innerJoin(bed, eq(tenancy.bedId, bed.id))
    .innerJoin(room, eq(bed.roomId, room.id))
    .where(and(...invFilters));

  const [{ collected }] = await tx
    .select({ collected: sql<number>`coalesce(sum(${payment.amountPaise}), 0)::bigint` })
    .from(payment)
    .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
    .innerJoin(tenancy, eq(invoice.tenancyId, tenancy.id))
    .innerJoin(bed, eq(tenancy.bedId, bed.id))
    .innerJoin(room, eq(bed.roomId, room.id))
    .where(and(...payFilters));

  const billedN = Number(billed);
  const collectedN = Number(collected);
  return json({
    property_id: propertyId ?? null,
    billed_paise: billedN,
    collected_paise: collectedN,
    collection_pct: billedN ? Math.round((1000 * collectedN) / billedN) / 10 : 0,
  });
});
