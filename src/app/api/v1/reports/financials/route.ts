/**
 * GET /api/v1/reports/financials — Comprehensive Financial Analytics & P&L Report
 * Computes:
 * - Summary: Revenue, Expenses, Net Profit (P&L), Profit Margin %, Collection Efficiency, Dues, Occupancy
 * - Monthly Trends: Month-on-month Income, Expense, Net Profit, and Invoiced values
 * - Category Breakdown: Spending by category with % and count
 * - Property Breakdown: Income, Expense, Profit, Margin, Dues, and Occupancy per PG
 * - Payment Modes: Split across UPI/Gateway, Cash, and Bank Transfers
 */
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";

import {
  bed,
  expense,
  invoice,
  payment,
  property,
  room,
  tenancy,
} from "@/lib/server/db/schema";
import { NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { isManager } from "@/lib/server/rbac/principal";

export const runtime = "nodejs";

export const GET = orgRoute("reports:read", async ({ req, principal, tx }) => {
  const url = new URL(req.url);
  let propertyId = url.searchParams.get("property_id") || null;
  const timeRange = url.searchParams.get("time_range") || "all"; // '3m' | '6m' | '12m' | 'all'

  if (isManager(principal)) {
    if (!propertyId) propertyId = principal.propertyId;
    assertPropertyAccess(principal, propertyId!);
  } else if (propertyId) {
    const [p] = await tx
      .select()
      .from(property)
      .where(and(eq(property.id, propertyId), eq(property.orgId, principal.orgId!)))
      .limit(1);
    if (!p) throw NotFound("Property not found");
  }

  // 1. Fetch Organization Properties
  const propFilters = [eq(property.orgId, principal.orgId!), eq(property.isArchived, false)];
  if (propertyId) propFilters.push(eq(property.id, propertyId));
  const propertiesList = await tx.select().from(property).where(and(...propFilters));
  const propertyMap = new Map(propertiesList.map((p) => [p.id, p]));

  // 2. Fetch Beds & Rooms for Occupancy
  const bedQuery = tx
    .select({
      bedId: bed.id,
      bedStatus: bed.status,
      roomId: room.id,
      roomNumber: room.number,
      propertyId: room.propertyId,
    })
    .from(bed)
    .innerJoin(room, eq(bed.roomId, room.id))
    .innerJoin(property, eq(room.propertyId, property.id))
    .where(and(...propFilters));

  const allBeds = await bedQuery;
  const scopedBeds = propertyId
    ? allBeds.filter((b) => b.propertyId === propertyId)
    : allBeds;

  const totalBeds = scopedBeds.length;
  const occupiedBeds = scopedBeds.filter((b) => b.bedStatus === "occupied" || b.bedStatus === "notice").length;
  const vacantBeds = scopedBeds.filter((b) => b.bedStatus === "vacant").length;
  const occupancyPct = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

  // 3. Fetch Invoices with room / property association
  const invoiceQuery = tx
    .select({
      id: invoice.id,
      number: invoice.number,
      periodMonth: invoice.periodMonth,
      amountPaise: invoice.amountPaise,
      dueDate: invoice.dueDate,
      status: invoice.status,
      tenancyId: invoice.tenancyId,
      propertyId: room.propertyId,
      propertyName: property.name,
      createdAt: invoice.createdAt,
    })
    .from(invoice)
    .innerJoin(tenancy, eq(invoice.tenancyId, tenancy.id))
    .innerJoin(bed, eq(tenancy.bedId, bed.id))
    .innerJoin(room, eq(bed.roomId, room.id))
    .innerJoin(property, eq(room.propertyId, property.id))
    .where(
      and(
        eq(invoice.orgId, principal.orgId!),
        propertyId ? eq(room.propertyId, propertyId) : undefined
      )
    );

  const allInvoices = await invoiceQuery;

  // 4. Fetch Verified Payments with invoice / property association
  const paymentQuery = tx
    .select({
      id: payment.id,
      invoiceId: payment.invoiceId,
      amountPaise: payment.amountPaise,
      paidOn: payment.paidOn,
      mode: payment.mode,
      utr: payment.utr,
      status: payment.status,
      propertyId: room.propertyId,
      propertyName: property.name,
      periodMonth: invoice.periodMonth,
    })
    .from(payment)
    .innerJoin(invoice, eq(payment.invoiceId, invoice.id))
    .innerJoin(tenancy, eq(invoice.tenancyId, tenancy.id))
    .innerJoin(bed, eq(tenancy.bedId, bed.id))
    .innerJoin(room, eq(bed.roomId, room.id))
    .innerJoin(property, eq(room.propertyId, property.id))
    .where(
      and(
        eq(payment.orgId, principal.orgId!),
        eq(payment.status, "verified"),
        propertyId ? eq(room.propertyId, propertyId) : undefined
      )
    );

  const allPayments = await paymentQuery;

  // 5. Fetch Expenses
  const expenseFilters = [eq(expense.orgId, principal.orgId!)];
  if (propertyId) expenseFilters.push(eq(expense.propertyId, propertyId));
  const allExpenses = await tx
    .select({
      id: expense.id,
      propertyId: expense.propertyId,
      category: expense.category,
      amountPaise: expense.amountPaise,
      spentOn: expense.spentOn,
      description: expense.description,
    })
    .from(expense)
    .where(and(...expenseFilters));

  // Determine cutoff date for timeRange filtering
  let startDateCutoff: Date | null = null;
  const now = new Date();
  if (timeRange === "3m") {
    startDateCutoff = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  } else if (timeRange === "6m") {
    startDateCutoff = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  } else if (timeRange === "12m") {
    startDateCutoff = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  }

  const cutoffStr = startDateCutoff ? startDateCutoff.toISOString().substring(0, 7) : null;
  const cutoffDateStr = startDateCutoff ? startDateCutoff.toISOString().split("T")[0] : null;

  // Filter datasets if time range applied
  const filteredInvoices = cutoffStr
    ? allInvoices.filter((i) => i.periodMonth >= cutoffStr)
    : allInvoices;

  const filteredPayments = cutoffDateStr
    ? allPayments.filter((p) => p.paidOn >= cutoffDateStr)
    : allPayments;

  const filteredExpenses = cutoffDateStr
    ? allExpenses.filter((e) => e.spentOn >= cutoffDateStr)
    : allExpenses;

  // 6. Aggregate Summary Metrics
  const totalBilledPaise = filteredInvoices.reduce((acc, i) => acc + i.amountPaise, 0);
  const totalIncomePaise = filteredPayments.reduce((acc, p) => acc + p.amountPaise, 0);
  const totalExpensePaise = filteredExpenses.reduce((acc, e) => acc + e.amountPaise, 0);
  const netProfitPaise = totalIncomePaise - totalExpensePaise;
  const profitMarginPct = totalIncomePaise > 0 ? Math.round((netProfitPaise / totalIncomePaise) * 1000) / 10 : 0;
  const collectionPct = totalBilledPaise > 0 ? Math.round((totalIncomePaise / totalBilledPaise) * 1000) / 10 : 100;
  const outstandingDuesPaise = Math.max(0, totalBilledPaise - totalIncomePaise);
  const revPerBedPaise = totalBeds > 0 ? Math.round(totalIncomePaise / totalBeds) : 0;

  // 7. Month-on-Month Trends (P&L Timeline)
  // Collect all unique months from past 6-12 months or data
  const monthsSet = new Set<string>();
  
  // Default to at least last 6 months timeline if not 'all'
  const minMonthsCount = timeRange === "12m" ? 12 : timeRange === "3m" ? 3 : 6;
  for (let idx = minMonthsCount - 1; idx >= 0; idx--) {
    const d = new Date(now.getFullYear(), now.getMonth() - idx, 1);
    const mStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    monthsSet.add(mStr);
  }

  // Also add months present in actual records
  filteredInvoices.forEach((i) => monthsSet.add(i.periodMonth));
  filteredPayments.forEach((p) => monthsSet.add(p.paidOn.substring(0, 7)));
  filteredExpenses.forEach((e) => monthsSet.add(e.spentOn.substring(0, 7)));

  const sortedMonths = Array.from(monthsSet).sort();

  const monthNames = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
  ];

  const monthlyTrends = sortedMonths.map((m) => {
    const [yr, mo] = m.split("-").map(Number);
    const label = `${monthNames[(mo || 1) - 1]} ${yr}`;

    const monthBilled = allInvoices
      .filter((i) => i.periodMonth === m)
      .reduce((sum, i) => sum + i.amountPaise, 0);

    const monthIncome = allPayments
      .filter((p) => p.paidOn.startsWith(m))
      .reduce((sum, p) => sum + p.amountPaise, 0);

    const monthExpense = allExpenses
      .filter((e) => e.spentOn.startsWith(m))
      .reduce((sum, e) => sum + e.amountPaise, 0);

    const monthProfit = monthIncome - monthExpense;
    const margin = monthIncome > 0 ? Math.round((monthProfit / monthIncome) * 1000) / 10 : 0;

    return {
      month: m,
      month_label: label,
      billed_paise: monthBilled,
      income_paise: monthIncome,
      expense_paise: monthExpense,
      net_profit_paise: monthProfit,
      profit_margin_pct: margin,
      is_profit: monthProfit >= 0,
    };
  });

  // 8. Category Breakdown for Expenses
  const categoryMap = new Map<string, { amount: number; count: number }>();
  const STANDARD_CATEGORIES = [
    "Repairs & Maintenance",
    "Electricity, Water & WiFi",
    "Staff Salaries",
    "Building Rent",
    "Taxes & Fees",
    "Food & Groceries",
    "Other Expenses",
  ];

  STANDARD_CATEGORIES.forEach((cat) => {
    categoryMap.set(cat, { amount: 0, count: 0 });
  });

  for (const exp of filteredExpenses) {
    let cat = exp.category;
    // Map legacy categories if present
    if (cat === "Maintenance") cat = "Repairs & Maintenance";
    else if (cat.startsWith("Utility")) cat = "Electricity, Water & WiFi";
    else if (cat.startsWith("Salary")) cat = "Staff Salaries";
    else if (cat.startsWith("Rent")) cat = "Building Rent";
    else if (cat.startsWith("Taxes")) cat = "Taxes & Fees";
    else if (cat.startsWith("Food")) cat = "Food & Groceries";
    else if (!STANDARD_CATEGORIES.includes(cat)) cat = "Other Expenses";

    const current = categoryMap.get(cat) || { amount: 0, count: 0 };
    categoryMap.set(cat, {
      amount: current.amount + exp.amountPaise,
      count: current.count + 1,
    });
  }

  const categoryBreakdown = Array.from(categoryMap.entries())
    .map(([category, stats]) => ({
      category,
      amount_paise: stats.amount,
      count: stats.count,
      percentage: totalExpensePaise > 0 ? Math.round((stats.amount / totalExpensePaise) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amount_paise - a.amount_paise);

  // 9. Property-by-Property Breakdown
  const propertyBreakdown = propertiesList.map((p) => {
    const propBeds = allBeds.filter((b) => b.propertyId === p.id);
    const pTotalBeds = propBeds.length;
    const pOccupied = propBeds.filter((b) => b.bedStatus === "occupied" || b.bedStatus === "notice").length;
    const pOccPct = pTotalBeds > 0 ? Math.round((pOccupied / pTotalBeds) * 100) : 0;

    const pBilled = filteredInvoices
      .filter((i) => i.propertyId === p.id)
      .reduce((sum, i) => sum + i.amountPaise, 0);

    const pIncome = filteredPayments
      .filter((pay) => pay.propertyId === p.id)
      .reduce((sum, pay) => sum + pay.amountPaise, 0);

    const pExpense = filteredExpenses
      .filter((e) => e.propertyId === p.id)
      .reduce((sum, e) => sum + e.amountPaise, 0);

    const pProfit = pIncome - pExpense;
    const pMargin = pIncome > 0 ? Math.round((pProfit / pIncome) * 1000) / 10 : 0;
    const pDues = Math.max(0, pBilled - pIncome);

    return {
      property_id: p.id,
      property_name: p.name,
      property_type: p.propertyType,
      total_beds: pTotalBeds,
      occupied_beds: pOccupied,
      occupancy_pct: pOccPct,
      billed_paise: pBilled,
      income_paise: pIncome,
      expense_paise: pExpense,
      net_profit_paise: pProfit,
      profit_margin_pct: pMargin,
      dues_paise: pDues,
    };
  });

  // 10. Payment Mode Split
  const modeStats = {
    upi: { amount: 0, count: 0, label: "⚡ UPI / Online Gateway" },
    cash: { amount: 0, count: 0, label: "💵 Cash" },
    bank: { amount: 0, count: 0, label: "🏛 Bank Transfer / IMPS" },
  };

  for (const pay of filteredPayments) {
    const m = pay.mode;
    if (m in modeStats) {
      modeStats[m as keyof typeof modeStats].amount += pay.amountPaise;
      modeStats[m as keyof typeof modeStats].count += 1;
    }
  }

  const paymentModes = Object.entries(modeStats).map(([mode, stats]) => ({
    mode,
    label: stats.label,
    amount_paise: stats.amount,
    count: stats.count,
    percentage: totalIncomePaise > 0 ? Math.round((stats.amount / totalIncomePaise) * 1000) / 10 : 0,
  }));

  return json({
    property_id: propertyId,
    time_range: timeRange,
    summary: {
      total_income_paise: totalIncomePaise,
      total_billed_paise: totalBilledPaise,
      total_expense_paise: totalExpensePaise,
      net_profit_paise: netProfitPaise,
      profit_margin_pct: profitMarginPct,
      collection_pct: collectionPct,
      outstanding_dues_paise: outstandingDuesPaise,
      total_beds: totalBeds,
      occupied_beds: occupiedBeds,
      occupancy_pct: occupancyPct,
      rev_per_bed_paise: revPerBedPaise,
    },
    monthly_trends: monthlyTrends,
    category_breakdown: categoryBreakdown,
    property_breakdown: propertyBreakdown,
    payment_modes: paymentModes,
  });
});
