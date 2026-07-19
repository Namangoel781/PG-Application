/**
 * Billing engine — ported from backend/app/services/billing.py.
 * Pro-rata (join mid-month), GST (inclusive/exclusive, split CGST+SGST), and electricity
 * split across a room's active occupants. All money in integer paise; rounding matches
 * the Python side (round-half, floor for splits). Callers pass the org-scoped `tx`.
 *
 * NOTE: electricity_reading is not under RLS (added after migration 0002, matching prod);
 * it is scoped via its parent room/property in the app layer.
 */
import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";

import type { Tx } from "@/lib/server/db/pools";
import {
  bed,
  electricityReading,
  invoice,
  organisation,
  room,
  tenancy,
  type Invoice,
  type Tenancy,
} from "@/lib/server/db/schema";

export const daysInMonth = (year: number, month: number) => new Date(year, month, 0).getDate();

/** If the tenancy joined during the period month, prorate; else full rent (0 if not yet joined). */
export function calculateRentProrated(
  agreedRent: number,
  joinDate: string, // "YYYY-MM-DD"
  periodMonthStr: string, // "YYYY-MM"
): number {
  const [py, pm] = periodMonthStr.split("-").map(Number);
  if (!py || !pm) return agreedRent;
  const total = daysInMonth(py, pm);

  const [jy, jm, jd] = joinDate.split("-").map(Number);
  const joinKey = jy * 10000 + jm * 100 + jd;
  const startKey = py * 10000 + pm * 100 + 1;
  const endKey = py * 10000 + pm * 100 + total;

  if (joinKey > endKey) return 0;
  if (joinKey <= startKey) return agreedRent;
  const billableDays = total - jd + 1;
  return Math.round((billableDays / total) * agreedRent);
}

/** Returns [taxable_value, cgst_paise, sgst_paise]. */
export function calculateGst(
  baseRent: number,
  gstRate: number,
  gstType: string,
): [number, number, number] {
  if (gstRate <= 0) return [baseRent, 0, 0];
  let taxableValue: number;
  let gstTotal: number;
  if (gstType === "inclusive") {
    taxableValue = Math.round(baseRent / (1 + gstRate));
    gstTotal = baseRent - taxableValue;
  } else {
    taxableValue = baseRent;
    gstTotal = Math.round(baseRent * gstRate);
  }
  const cgst = Math.floor(gstTotal / 2);
  const sgst = gstTotal - cgst;
  return [taxableValue, cgst, sgst];
}

type LineItem = { label: string; amount_paise: number; note: string };

/** Generate one tenancy's invoice for a period, or null if it already exists / nothing due. */
export async function generateTenancyInvoice(
  tx: Tx,
  tc: Tenancy,
  periodMonth: string,
): Promise<Invoice | null> {
  const [existing] = await tx
    .select({ id: invoice.id })
    .from(invoice)
    .where(and(eq(invoice.tenancyId, tc.id), eq(invoice.periodMonth, periodMonth)))
    .limit(1);
  if (existing) return null;

  const [org] = await tx.select().from(organisation).where(eq(organisation.id, tc.orgId)).limit(1);
  if (!org) return null;

  const rentDue = calculateRentProrated(tc.agreedRentPaise, tc.joinDate, periodMonth);
  if (rentDue <= 0) return null;

  const lineItems: LineItem[] = [];

  const [b] = await tx.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);

  // Electricity: split unbilled readings for this room/month across active occupants.
  const readings = await tx
    .select()
    .from(electricityReading)
    .where(
      and(
        eq(electricityReading.roomId, r.id),
        eq(electricityReading.billingMonth, periodMonth),
        eq(electricityReading.isBilled, false),
      ),
    );

  let electricityPaise = 0;
  if (readings.length) {
    const occupants = await tx
      .select({ id: tenancy.id })
      .from(tenancy)
      .innerJoin(bed, eq(tenancy.bedId, bed.id))
      .where(and(eq(bed.roomId, r.id), inArray(tenancy.status, ["active", "notice"])));
    const occupantCount = occupants.length || 1;

    const occupantIds = occupants.map((o) => o.id);
    const existingInvoices = occupantIds.length
      ? await tx
          .select({ tenancyId: invoice.tenancyId })
          .from(invoice)
          .where(
            and(
              inArray(invoice.tenancyId, occupantIds),
              eq(invoice.periodMonth, periodMonth),
            ),
          )
      : [];
    const existingInvoiceTenancyIds = new Set(existingInvoices.map((inv) => inv.tenancyId));
    const invoicedOccupantsCount = existingInvoiceTenancyIds.has(tc.id)
      ? existingInvoiceTenancyIds.size
      : existingInvoiceTenancyIds.size + 1;

    for (const reading of readings) {
      const split = Math.floor(reading.totalAmountPaise / occupantCount);
      electricityPaise += split;
      lineItems.push({
        label: "Electricity Bill Split",
        amount_paise: split,
        note: `Units: ${reading.currentReading - reading.previousReading} split between ${occupantCount} occupants`,
      });

      if (invoicedOccupantsCount >= occupantCount) {
        await tx
          .update(electricityReading)
          .set({ isBilled: true })
          .where(eq(electricityReading.id, reading.id));
      }
    }
  }

  const [taxable, cgst, sgst] = calculateGst(rentDue, org.gstRate, org.gstType);
  if (org.gstRate > 0) {
    lineItems.push({ label: "Room Rent (Taxable)", amount_paise: taxable, note: "" });
    lineItems.push({ label: "CGST", amount_paise: cgst, note: `Rate: ${org.gstRate * 50}%` });
    lineItems.push({ label: "SGST", amount_paise: sgst, note: `Rate: ${org.gstRate * 50}%` });
  } else {
    lineItems.push({ label: "Room Rent", amount_paise: rentDue, note: "" });
  }

  const totalAmountPaise = taxable + cgst + sgst + electricityPaise;
  const [py, pm] = periodMonth.split("-").map(Number);
  const dueDay = Math.min(org.invoiceDueDay, daysInMonth(py, pm));
  const dueDate = `${py}-${String(pm).padStart(2, "0")}-${String(dueDay).padStart(2, "0")}`;
  const number = `INV-${periodMonth.replace("-", "")}-${randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase()}`;

  const [inv] = await tx
    .insert(invoice)
    .values({
      orgId: tc.orgId,
      tenancyId: tc.id,
      number,
      periodMonth,
      lineItems,
      amountPaise: totalAmountPaise,
      dueDate,
      status: "sent",
      sentAt: new Date(),
    })
    .returning();
  return inv;
}

/** Sweep all active/notice tenancies in the org, generating any missing invoices. */
export async function runBillingSweep(
  tx: Tx,
  orgId: string,
  periodMonth?: string | null,
): Promise<Invoice[]> {
  const period =
    periodMonth ?? `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;

  const tenancies = await tx
    .select()
    .from(tenancy)
    .where(and(eq(tenancy.orgId, orgId), inArray(tenancy.status, ["active", "notice"])));

  const out: Invoice[] = [];
  for (const tc of tenancies) {
    const inv = await generateTenancyInvoice(tx, tc, period);
    if (inv) out.push(inv);
  }
  return out;
}
