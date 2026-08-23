/** Invoice list/detail serializer (snake_case) — invoices.py. */
import "server-only";

import type { Invoice } from "@/lib/server/db/schema";

export const invoiceOut = (
  inv: Invoice,
  tenantName: string | null,
  roomNumber: string | null,
  propertyName: string | null,
  tenantPhone?: string | null,
  paymentMode?: string | null,
  paidOn?: string | null,
  collectedByName?: string | null,
) => ({
  id: inv.id,
  number: inv.number,
  period_month: inv.periodMonth,
  amount_paise: inv.amountPaise,
  due_date: inv.dueDate,
  status: inv.status,
  tenant_name: tenantName ?? "—",
  tenant_phone: tenantPhone ?? null,
  payment_mode: paymentMode ?? null,
  paid_on: paidOn ?? null,
  collected_by_name: collectedByName ?? null,
  room_number: roomNumber,
  property_name: propertyName ?? "—",
  line_items: inv.lineItems,
});
