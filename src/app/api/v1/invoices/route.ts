/** GET /api/v1/invoices — list invoices with tenant/room/property labels (invoices.py::list_invoices). */
import { and, desc, eq } from "drizzle-orm";

import { bed, invoice, property, room, tenancy, tenant } from "@/lib/server/db/schema";
import { invoiceOut } from "@/lib/server/domain/invoice";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { isManager } from "@/lib/server/rbac/principal";

export const runtime = "nodejs";

export const GET = orgRoute("invoices:read", async ({ req, principal, tx }) => {
  const url = new URL(req.url);
  const tenancyId = url.searchParams.get("tenancy_id");
  const statusFilter = url.searchParams.get("status_filter");
  const periodMonth = url.searchParams.get("period_month");

  const filters = [eq(invoice.orgId, principal.orgId!)];
  if (tenancyId) filters.push(eq(invoice.tenancyId, tenancyId));
  if (statusFilter) filters.push(eq(invoice.status, statusFilter as never));
  if (periodMonth) filters.push(eq(invoice.periodMonth, periodMonth));

  const rows = await tx
    .select({
      inv: invoice,
      tenantName: tenant.fullName,
      roomNumber: room.number,
      propertyName: property.name,
      propId: room.propertyId,
    })
    .from(invoice)
    .leftJoin(tenancy, eq(invoice.tenancyId, tenancy.id))
    .leftJoin(tenant, eq(tenancy.tenantId, tenant.id))
    .leftJoin(bed, eq(tenancy.bedId, bed.id))
    .leftJoin(room, eq(bed.roomId, room.id))
    .leftJoin(property, eq(room.propertyId, property.id))
    .where(and(...filters))
    .orderBy(desc(invoice.createdAt));

  const out = rows
    .filter((r) => !(isManager(principal) && principal.propertyId !== r.propId))
    .map((r) => invoiceOut(r.inv, r.tenantName, r.roomNumber, r.propertyName));
  return json(out);
});
