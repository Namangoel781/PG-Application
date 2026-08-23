/** GET /api/v1/invoices — list invoices with tenant/room/property labels (invoices.py::list_invoices). */
import { and, desc, eq } from "drizzle-orm";

import { bed, invoice, payment, property, room, tenancy, tenant, userAccount } from "@/lib/server/db/schema";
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
      tenantPhone: tenant.phone,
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

  // Map latest verified payment for each invoice
  const paymentMap = new Map<
    string,
    { mode: string; paidOn: string | null; collectedByName: string | null }
  >();
  if (rows.length > 0) {
    const verifiedPayments = await tx
      .select({
        invoiceId: payment.invoiceId,
        mode: payment.mode,
        paidOn: payment.paidOn,
        collectorName: userAccount.fullName,
      })
      .from(payment)
      .leftJoin(userAccount, eq(payment.enteredByUserId, userAccount.id))
      .where(and(eq(payment.orgId, principal.orgId!), eq(payment.status, "verified")))
      .orderBy(desc(payment.createdAt));

    for (const p of verifiedPayments) {
      if (p.invoiceId && !paymentMap.has(p.invoiceId)) {
        paymentMap.set(p.invoiceId, {
          mode: p.mode,
          paidOn: p.paidOn,
          collectedByName: p.collectorName ?? null,
        });
      }
    }
  }

  // De-duplicate rows by invoice.id to guarantee 1 row per invoice
  const seenInvoiceIds = new Set<string>();
  const out = rows
    .filter((r) => {
      if (seenInvoiceIds.has(r.inv.id)) return false;
      seenInvoiceIds.add(r.inv.id);
      return !(isManager(principal) && principal.propertyId !== r.propId);
    })
    .map((r) => {
      const pInfo = paymentMap.get(r.inv.id);
      return invoiceOut(
        r.inv,
        r.tenantName,
        r.roomNumber,
        r.propertyName,
        r.tenantPhone,
        pInfo?.mode ?? null,
        pInfo?.paidOn ?? null,
        pInfo?.collectedByName ?? null
      );
    });
  return json(out);
});
