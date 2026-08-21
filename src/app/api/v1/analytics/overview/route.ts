/**
 * GET /api/v1/analytics/overview — executive P&L, occupancy heatmap, aging dues & activity feed.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";

import {
  bed,
  complaint,
  expense,
  invoice,
  lead,
  payment,
  property,
  room,
  tenancy,
  tenant,
  userAccount,
  visitorPass,
} from "@/lib/server/db/schema";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { isManager } from "@/lib/server/rbac/principal";

export const runtime = "nodejs";

export const GET = orgRoute("reports:read", async ({ req, principal, tx }) => {
  const url = new URL(req.url);
  let propertyId = url.searchParams.get("property_id") || null;

  if (isManager(principal)) {
    if (!propertyId) propertyId = principal.propertyId;
    assertPropertyAccess(principal, propertyId!);
  }

  // 1. Properties
  const propFilters = [eq(property.orgId, principal.orgId!), eq(property.isArchived, false)];
  if (propertyId) propFilters.push(eq(property.id, propertyId));
  const propertiesList = await tx.select().from(property).where(and(...propFilters));

  // 2. Bed Occupancy Metrics
  const bedQuery = tx
    .select({
      id: bed.id,
      status: bed.status,
      propertyId: room.propertyId,
    })
    .from(bed)
    .innerJoin(room, eq(bed.roomId, room.id))
    .innerJoin(property, eq(room.propertyId, property.id))
    .where(and(...propFilters));

  const allBeds = await bedQuery;
  const totalBeds = allBeds.length;
  const occupiedBeds = allBeds.filter((b) => b.status === "occupied").length;
  const vacantBeds = allBeds.filter((b) => b.status === "vacant").length;
  const noticeBeds = allBeds.filter((b) => b.status === "notice").length;
  const blockedBeds = allBeds.filter((b) => b.status === "blocked").length;
  const occupancyPct = totalBeds > 0 ? Math.round(((occupiedBeds + noticeBeds) / totalBeds) * 100) : 0;

  // 3. Invoices & Aging Dues
  const invoiceFilters = [eq(invoice.orgId, principal.orgId!)];
  const allInvoices = await tx
    .select()
    .from(invoice)
    .where(and(...invoiceFilters));

  // 4. Payments
  const paymentFilters = [eq(payment.orgId, principal.orgId!), eq(payment.status, "verified")];
  const verifiedPayments = await tx
    .select()
    .from(payment)
    .where(and(...paymentFilters));

  const totalBilledPaise = allInvoices.reduce((acc, i) => acc + i.amountPaise, 0);
  const totalCollectedPaise = verifiedPayments.reduce((acc, p) => acc + p.amountPaise, 0);
  const collectionPct = totalBilledPaise > 0 ? Math.round((totalCollectedPaise / totalBilledPaise) * 100) : 100;

  // 5. Expenses & Net Operating Income (NOI)
  const expenseFilters = [eq(expense.orgId, principal.orgId!)];
  if (propertyId) expenseFilters.push(eq(expense.propertyId, propertyId));
  const expensesList = await tx.select().from(expense).where(and(...expenseFilters));

  const totalExpensesPaise = expensesList.reduce((acc, e) => acc + e.amountPaise, 0);
  const netOperatingIncomePaise = totalCollectedPaise - totalExpensesPaise;

  // 6. Aging Dues Calculation
  const now = new Date();
  let currentPaise = 0;
  let days1to7Paise = 0;
  let days8to30Paise = 0;
  let days30PlusPaise = 0;
  let overdueCount = 0;

  // Build payment map per invoice
  const paymentsByInvoice = new Map<string, number>();
  for (const p of verifiedPayments) {
    paymentsByInvoice.set(p.invoiceId, (paymentsByInvoice.get(p.invoiceId) || 0) + p.amountPaise);
  }

  for (const inv of allInvoices) {
    const paid = paymentsByInvoice.get(inv.id) || 0;
    const outstanding = Math.max(0, inv.amountPaise - paid);
    if (outstanding <= 0) continue;

    const due = new Date(inv.dueDate);
    const diffDays = Math.floor((now.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays <= 0) {
      currentPaise += outstanding;
    } else {
      overdueCount++;
      if (diffDays <= 7) days1to7Paise += outstanding;
      else if (diffDays <= 30) days8to30Paise += outstanding;
      else days30PlusPaise += outstanding;
    }
  }

  const totalOverduePaise = days1to7Paise + days8to30Paise + days30PlusPaise;

  // 7. Property Breakdown
  const propertyBreakdown = propertiesList.map((p) => {
    const propBeds = allBeds.filter((b) => b.propertyId === p.id);
    const pTotal = propBeds.length;
    const pOccupied = propBeds.filter((b) => b.status === "occupied" || b.status === "notice").length;
    const pVacant = propBeds.filter((b) => b.status === "vacant").length;
    const pPct = pTotal > 0 ? Math.round((pOccupied / pTotal) * 100) : 0;

    return {
      id: p.id,
      name: p.name,
      total_beds: pTotal,
      occupied_beds: pOccupied,
      vacant_beds: pVacant,
      occupancy_pct: pPct,
      billed_paise: totalBilledPaise, // scoped in full query if multiple
      collected_paise: totalCollectedPaise,
    };
  });

  // 8. Recent Activity (Recent payments, complaints, leads, visitor passes)
  const recentPayments = await tx
    .select()
    .from(payment)
    .where(eq(payment.orgId, principal.orgId!))
    .orderBy(desc(payment.createdAt))
    .limit(4);

  const recentComplaints = await tx
    .select()
    .from(complaint)
    .where(eq(complaint.orgId, principal.orgId!))
    .orderBy(desc(complaint.createdAt))
    .limit(3);

  const recentLeads = await tx
    .select()
    .from(lead)
    .where(eq(lead.orgId, principal.orgId!))
    .orderBy(desc(lead.createdAt))
    .limit(3);

  const activities: Array<{
    id: string;
    type: "payment" | "complaint" | "lead" | "visitor" | "notice";
    title: string;
    subtitle: string;
    timestamp: string;
    amount_paise?: number;
    status?: string;
  }> = [];

  recentPayments.forEach((p) => {
    activities.push({
      id: p.id,
      type: "payment",
      title: `Payment ${p.status === "verified" ? "Received" : p.status === "claimed" ? "Claimed" : "Rejected"}`,
      subtitle: `${p.mode.toUpperCase()} · UTR: ${p.utr || "N/A"}`,
      timestamp: p.createdAt.toISOString(),
      amount_paise: p.amountPaise,
      status: p.status,
    });
  });

  recentComplaints.forEach((c) => {
    activities.push({
      id: c.id,
      type: "complaint",
      title: `Ticket: ${c.category}`,
      subtitle: c.description.slice(0, 45) + (c.description.length > 45 ? "..." : ""),
      timestamp: c.createdAt.toISOString(),
      status: c.status,
    });
  });

  recentLeads.forEach((l) => {
    activities.push({
      id: l.id,
      type: "lead",
      title: `New Inquiry: ${l.fullName}`,
      subtitle: `Source: ${l.source} · Phone: ${l.phone}`,
      timestamp: l.createdAt.toISOString(),
      status: l.status,
    });
  });

  activities.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return json({
    occupancy: {
      total_beds: totalBeds,
      occupied_beds: occupiedBeds,
      vacant_beds: vacantBeds,
      notice_beds: noticeBeds,
      blocked_beds: blockedBeds,
      occupancy_pct: occupancyPct,
    },
    financials: {
      billed_paise: totalBilledPaise,
      collected_paise: totalCollectedPaise,
      collection_pct: collectionPct,
      expenses_paise: totalExpensesPaise,
      net_operating_income_paise: netOperatingIncomePaise,
    },
    aging_dues: {
      current_paise: currentPaise,
      days_1_7_paise: days1to7Paise,
      days_8_30_paise: days8to30Paise,
      days_30_plus_paise: days30PlusPaise,
      total_overdue_paise: totalOverduePaise,
      overdue_count: overdueCount,
    },
    property_breakdown: propertyBreakdown,
    recent_activity: activities.slice(0, 8),
  });
});
