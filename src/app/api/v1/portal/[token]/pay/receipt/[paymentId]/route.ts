/**
 * GET /api/v1/portal/[token]/pay/receipt/[paymentId]
 * Generates structured digital receipt data for a verified payment.
 */
import { eq, and } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import {
  invoice,
  payment,
  organisation,
  tenant,
  tenancy,
  bed,
  room,
  property,
} from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { Forbidden, NotFound, json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = handle(async ({ params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const paymentId = params.paymentId;

  // 1. Fetch payment
  const [p] = await adminDb
    .select()
    .from(payment)
    .where(eq(payment.id, paymentId))
    .limit(1);

  if (!p) throw NotFound("Payment not found");

  // 2. Fetch associated invoice
  const [inv] = await adminDb
    .select()
    .from(invoice)
    .where(eq(invoice.id, p.invoiceId))
    .limit(1);

  if (!inv) throw NotFound("Invoice not found");
  if (inv.tenancyId !== tc.id) throw Forbidden("Not authorized to view this receipt");

  // 3. Fetch organisation details
  const [org] = await adminDb
    .select()
    .from(organisation)
    .where(eq(organisation.id, tc.orgId))
    .limit(1);

  // 4. Fetch tenant details
  const [t] = await adminDb
    .select()
    .from(tenant)
    .where(eq(tenant.id, tc.tenantId))
    .limit(1);

  // 5. Fetch bed, room, property
  const [b] = await adminDb
    .select()
    .from(bed)
    .where(eq(bed.id, tc.bedId))
    .limit(1);

  const [r] = b
    ? await adminDb
        .select()
        .from(room)
        .where(eq(room.id, b.roomId))
        .limit(1)
    : [];

  const [prop] = r
    ? await adminDb
        .select()
        .from(property)
        .where(eq(property.id, r.propertyId))
        .limit(1)
    : [];

  const bd = org?.businessDetails as Record<string, string> | undefined;
  const receiptNum = `RCP-${inv.periodMonth.replace("-", "")}-${p.id.slice(0, 6).toUpperCase()}`;

  const receiptData = {
    receipt_number: receiptNum,
    payment_id: p.id,
    invoice_id: inv.id,
    invoice_number: inv.number,
    period_month: inv.periodMonth,
    paid_on: p.paidOn,
    mode: p.mode,
    utr: p.utr,
    status: p.status,
    amount_paise: p.amountPaise,
    org_name: org?.name ?? "PG Residency",
    org_logo: org?.logoUrl ?? null,
    org_gstin: org?.gstin ?? null,
    org_address: prop?.address ?? bd?.owner_address ?? null,
    tenant_name: t?.fullName ?? "Resident",
    tenant_phone: t?.phone ?? "",
    property_name: prop?.name ?? "PG Property",
    room_number: r?.number ?? "—",
    bed_label: b?.label ?? "—",
    line_items: (inv.lineItems as Array<{ label: string; amount_paise: number; note?: string }>) ?? [],
  };

  return json(receiptData);
});
