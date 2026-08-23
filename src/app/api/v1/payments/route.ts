/** GET /api/v1/payments — list recorded payments with invoice labels (payments.py::list_payments). */
import { and, desc, eq } from "drizzle-orm";

import { bed, invoice, payment, property, room, tenancy, tenant } from "@/lib/server/db/schema";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { isManager } from "@/lib/server/rbac/principal";

export const runtime = "nodejs";

export const GET = orgRoute("payments:record", async ({ req, principal, tx }) => {
  const url = new URL(req.url);
  const tenancyId = url.searchParams.get("tenancy_id");
  const status = url.searchParams.get("status");

  const filters = [eq(payment.orgId, principal.orgId!)];
  if (tenancyId) filters.push(eq(invoice.tenancyId, tenancyId));
  if (status) filters.push(eq(payment.status, status as any));

  const rows = await tx
    .select({
      p: payment,
      invoiceNumber: invoice.number,
      propId: room.propertyId,
      propertyName: property.name,
      roomNumber: room.number,
      tenantName: tenant.fullName,
      tenantPhone: tenant.phone,
    })
    .from(payment)
    .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
    .leftJoin(tenancy, eq(invoice.tenancyId, tenancy.id))
    .leftJoin(tenant, eq(tenancy.tenantId, tenant.id))
    .leftJoin(bed, eq(tenancy.bedId, bed.id))
    .leftJoin(room, eq(bed.roomId, room.id))
    .leftJoin(property, eq(room.propertyId, property.id))
    .where(and(...filters))
    .orderBy(desc(payment.createdAt));

  // De-duplicate records by payment.id and invoice.id to prevent duplicate rows
  const seenPaymentIds = new Set<string>();
  const seenInvoiceIds = new Set<string>();

  const out = rows
    .filter((r) => {
      if (seenPaymentIds.has(r.p.id)) return false;
      seenPaymentIds.add(r.p.id);

      if (r.p.invoiceId) {
        if (seenInvoiceIds.has(r.p.invoiceId)) return false;
        seenInvoiceIds.add(r.p.invoiceId);
      }

      return !(isManager(principal) && principal.propertyId !== r.propId);
    })
    .map((r) => ({
      id: r.p.id,
      invoice_id: r.p.invoiceId,
      invoice_number: r.invoiceNumber,
      tenant_name: r.tenantName ?? "Resident",
      tenant_phone: r.tenantPhone ?? null,
      room_number: r.roomNumber ?? "—",
      property_name: r.propertyName ?? "PG Property",
      amount_paise: r.p.amountPaise,
      paid_on: r.p.paidOn,
      mode: r.p.mode,
      utr: r.p.utr,
      status: r.p.status,
      reject_reason: r.p.rejectReason,
      verified_at: r.p.verifiedAt,
    }));
  return json(out);
});

