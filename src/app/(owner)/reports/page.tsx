"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Property } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Field, Select } from "@/components/ui/Field";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { useToast } from "@/components/ui/Toast";
import { formatMoney } from "@/lib/format";
import { downloadFinancialCsv, downloadFinancialExcel } from "@/lib/export-financials";
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Receipt,
  Download,
  Building2,
  PieChart,
  BarChart3,
  CheckCircle2,
  AlertCircle,
  Clock,
  Sparkles,
  Wallet,
  ArrowUpRight,
  ArrowDownRight,
  Bed,
  Users,
  ShieldCheck,
  Calendar,
  Layers,
} from "lucide-react";

interface FinancialReportResponse {
  property_id: string | null;
  time_range: string;
  summary: {
    total_income_paise: number;
    total_billed_paise: number;
    total_expense_paise: number;
    net_profit_paise: number;
    profit_margin_pct: number;
    collection_pct: number;
    outstanding_dues_paise: number;
    total_beds: number;
    occupied_beds: number;
    occupancy_pct: number;
    rev_per_bed_paise: number;
  };
  monthly_trends: Array<{
    month: string;
    month_label: string;
    billed_paise: number;
    income_paise: number;
    expense_paise: number;
    net_profit_paise: number;
    profit_margin_pct: number;
    is_profit: boolean;
  }>;
  category_breakdown: Array<{
    category: string;
    amount_paise: number;
    count: number;
    percentage: number;
  }>;
  property_breakdown: Array<{
    property_id: string;
    property_name: string;
    property_type: string;
    total_beds: number;
    occupied_beds: number;
    occupancy_pct: number;
    billed_paise: number;
    income_paise: number;
    expense_paise: number;
    net_profit_paise: number;
    profit_margin_pct: number;
    dues_paise: number;
  }>;
  payment_modes: Array<{
    mode: string;
    label: string;
    amount_paise: number;
    count: number;
    percentage: number;
  }>;
}

const CATEGORY_ICONS: Record<string, { icon: string; color: string; bg: string }> = {
  "Repairs & Maintenance": { icon: "🔧", color: "text-blue-700", bg: "bg-blue-500" },
  "Electricity, Water & WiFi": { icon: "⚡", color: "text-amber-700", bg: "bg-amber-500" },
  "Staff Salaries": { icon: "👥", color: "text-indigo-700", bg: "bg-indigo-500" },
  "Building Rent": { icon: "🏢", color: "text-emerald-700", bg: "bg-emerald-500" },
  "Taxes & Fees": { icon: "🏛️", color: "text-slate-700", bg: "bg-slate-500" },
  "Food & Groceries": { icon: "🍽️", color: "text-pink-700", bg: "bg-pink-500" },
  "Other Expenses": { icon: "📦", color: "text-purple-700", bg: "bg-purple-500" },
};

export default function ReportsPage() {
  const { me } = useAuth();
  const { push } = useToast();
  const isManager = me?.role === "property_manager";

  // Filter States
  const [propertyId, setPropertyId] = useState(isManager ? me?.property_id ?? "" : "");
  const [timeRange, setTimeRange] = useState<"3m" | "6m" | "12m" | "all">("6m");
  const [activeChartMetric, setActiveChartMetric] = useState<"all" | "income" | "expense" | "profit">("all");

  // Fetch Properties List
  const { data: properties } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
    enabled: !isManager,
  });

  // Fetch Financial Analytics Data
  const { data: report, isLoading } = useQuery({
    queryKey: ["reports-financials", propertyId, timeRange],
    queryFn: () => {
      const params = new URLSearchParams();
      if (propertyId) params.append("property_id", propertyId);
      if (timeRange) params.append("time_range", timeRange);
      return api<FinancialReportResponse>(`/reports/financials?${params.toString()}`);
    },
  });

  const selectedPropertyName = useMemo(() => {
    if (!propertyId) return "All PG Buildings";
    const found = properties?.find((p) => p.id === propertyId);
    return found?.name || "Selected PG";
  }, [propertyId, properties]);

  // Handle CSV Download with Live Formulas
  const handleDownloadCsv = () => {
    if (!report) return;
    try {
      downloadFinancialCsv(report, "PG Management", selectedPropertyName);
      push("Calculated Financial CSV downloaded successfully!");
    } catch (e: any) {
      push(e.message || "Failed to download CSV", "error");
    }
  };

  // Handle Native Excel (.xlsx) Download
  const handleDownloadExcel = () => {
    if (!report) return;
    try {
      downloadFinancialExcel(report, "PG Management", selectedPropertyName);
      push("Formatted Excel (.xlsx) Report downloaded successfully!");
    } catch (e: any) {
      push(e.message || "Failed to download Excel file", "error");
    }
  };

  // Max value calculation for scaling chart bars
  const maxChartValue = useMemo(() => {
    if (!report?.monthly_trends || report.monthly_trends.length === 0) return 1;
    let max = 0;
    report.monthly_trends.forEach((m) => {
      if (m.income_paise > max) max = m.income_paise;
      if (m.expense_paise > max) max = m.expense_paise;
      if (Math.abs(m.net_profit_paise) > max) max = Math.abs(m.net_profit_paise);
    });
    return max || 1;
  }, [report]);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-ink tracking-tight flex items-center gap-2">
              <span>📈</span> Income &amp; Financial Reports
            </h1>
            <span className="text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
              Live P&amp;L Analytics
            </span>
          </div>
          <p className="text-sm text-ink-2 mt-0.5">
            Complete profit, loss, operational spending, and occupancy revenue across your PG business.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {!isManager && (
            <div className="w-48">
              <Select value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
                <option value="">All PG Buildings</option>
                {properties?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {/* Time Range Selector */}
          <div className="flex rounded-lg border border-line bg-surface p-0.5 text-xs font-bold">
            {(
              [
                { key: "3m", label: "3M" },
                { key: "6m", label: "6M" },
                { key: "12m", label: "1Y" },
                { key: "all", label: "All" },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTimeRange(t.key)}
                className={`px-2.5 py-1.5 rounded-md transition ${
                  timeRange === t.key
                    ? "bg-accent-deep text-white shadow-2xs font-extrabold"
                    : "text-ink-2 hover:text-ink"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Download Buttons */}
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              onClick={handleDownloadCsv}
              disabled={!report || isLoading}
              className="gap-1.5 bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100 font-bold shadow-xs text-xs"
              title="Download CSV report with spreadsheet formulas"
            >
              <Download className="w-3.5 h-3.5 text-emerald-700" />
              <span>CSV (Formulas)</span>
            </Button>
            <Button
              variant="secondary"
              onClick={handleDownloadExcel}
              disabled={!report || isLoading}
              className="gap-1.5 bg-indigo-50 text-indigo-800 border-indigo-300 hover:bg-indigo-100 font-bold shadow-xs text-xs"
              title="Download native Excel (.xlsx) file"
            >
              <Download className="w-3.5 h-3.5 text-indigo-700" />
              <span>Excel (.xlsx)</span>
            </Button>
          </div>
        </div>
      </div>

      {isLoading || !report ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
          <Skeleton className="h-80 w-full" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Skeleton className="h-60 w-full" />
            <Skeleton className="h-60 w-full" />
          </div>
        </div>
      ) : (
        <>
          {/* TOP KPI HERO CARDS */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* 1. Total Income */}
            <Card className="p-5 border border-emerald-200/80 bg-emerald-50/20 shadow-xs relative overflow-hidden flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Total Rent Collected
                  </span>
                  <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200">
                    {report.summary.collection_pct}% Billed
                  </span>
                </div>
                <div className="text-2xl lg:text-3xl font-black text-ink mt-2 font-mono">
                  {formatMoney(report.summary.total_income_paise)}
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-emerald-200/60 text-xs text-ink-2 flex items-center justify-between">
                <span>Total Billed:</span>
                <span className="font-mono font-bold text-ink">{formatMoney(report.summary.total_billed_paise)}</span>
              </div>
            </Card>

            {/* 2. Total Expenses */}
            <Card className="p-5 border border-amber-200/80 bg-amber-50/20 shadow-xs relative overflow-hidden flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-800 uppercase tracking-wider flex items-center gap-1.5">
                    <TrendingDown className="w-4 h-4 text-amber-600" /> Total Spending
                  </span>
                  <span className="text-[10px] font-extrabold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full border border-amber-200">
                    {report.category_breakdown.length} Categories
                  </span>
                </div>
                <div className="text-2xl lg:text-3xl font-black text-ink mt-2 font-mono">
                  {formatMoney(report.summary.total_expense_paise)}
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-amber-200/60 text-xs text-ink-2 flex items-center justify-between truncate">
                <span>Top Category:</span>
                <span className="font-bold text-ink truncate ml-1">
                  {report.category_breakdown[0]?.category || "None"}
                </span>
              </div>
            </Card>

            {/* 3. Net Profit / Loss (HERO CARD) */}
            <Card className={`p-5 shadow-xs relative overflow-hidden flex flex-col justify-between border-2 ${
              report.summary.net_profit_paise >= 0
                ? "border-accent/80 bg-accent-soft/20"
                : "border-rose-300 bg-rose-50/40"
            }`}>
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-accent-deep uppercase tracking-wider flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-accent" /> Net Profit (P&amp;L)
                  </span>
                  <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                    report.summary.net_profit_paise >= 0
                      ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                      : "bg-rose-100 text-rose-800 border-rose-300"
                  }`}>
                    {report.summary.net_profit_paise >= 0 ? "✅ Net Profit" : "⚠️ Operating Loss"}
                  </span>
                </div>
                <div className={`text-2xl lg:text-3xl font-black mt-2 font-mono ${
                  report.summary.net_profit_paise >= 0 ? "text-accent-deep" : "text-rose-600"
                }`}>
                  {formatMoney(report.summary.net_profit_paise)}
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-line text-xs text-ink-2 flex items-center justify-between">
                <span>Profit Margin:</span>
                <span className={`font-mono font-extrabold ${
                  report.summary.profit_margin_pct >= 0 ? "text-emerald-700" : "text-rose-600"
                }`}>
                  {report.summary.profit_margin_pct}%
                </span>
              </div>
            </Card>

            {/* 4. Outstanding Dues */}
            <Card className="p-5 border border-line bg-surface shadow-xs relative overflow-hidden flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-ink-3 uppercase tracking-wider flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-amber-500" /> Pending Rent Dues
                  </span>
                  <span className="text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200 px-2 py-0.5 rounded-full">
                    Unpaid
                  </span>
                </div>
                <div className="text-2xl lg:text-3xl font-black text-ink mt-2 font-mono">
                  {formatMoney(report.summary.outstanding_dues_paise)}
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-line text-xs text-ink-2 flex items-center justify-between">
                <span>Rev Per Bed (RevPAB):</span>
                <span className="font-mono font-bold text-ink">{formatMoney(report.summary.rev_per_bed_paise)}</span>
              </div>
            </Card>
          </div>

          {/* Secondary Banner: Occupancy & Room Capacity */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-bg/50 p-3.5 rounded-xl border border-line text-xs">
            <div className="flex items-center gap-2.5">
              <span className="h-8 w-8 rounded-lg bg-indigo-50 text-accent flex items-center justify-center font-bold">
                <Bed className="w-4 h-4" />
              </span>
              <div>
                <div className="text-ink-3">Total Bed Capacity</div>
                <div className="font-bold text-ink">{report.summary.total_beds} Total Beds across {properties?.length || 1} PGs</div>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold">
                <Users className="w-4 h-4" />
              </span>
              <div>
                <div className="text-ink-3">Occupied Beds</div>
                <div className="font-bold text-ink">{report.summary.occupied_beds} Occupied / Active Tenants</div>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="h-8 w-8 rounded-lg bg-purple-50 text-purple-700 flex items-center justify-center font-bold">
                <ShieldCheck className="w-4 h-4" />
              </span>
              <div>
                <div className="text-ink-3">Occupancy Rate</div>
                <div className="font-bold text-ink">{report.summary.occupancy_pct}% Current Occupancy</div>
              </div>
            </div>
          </div>

          {/* GRAPHICAL SECTION 1: MONTH-ON-MONTH P&L BAR CHART */}
          <Card className="p-5 border border-line space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-3">
              <div>
                <h2 className="text-base font-extrabold text-ink tracking-tight flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-accent" /> Month-on-Month Financial Performance
                </h2>
                <p className="text-xs text-ink-3">
                  Visual breakdown of collected income, operational spending, and net profit over time.
                </p>
              </div>

              {/* Chart Series Toggle Pills */}
              <div className="flex items-center gap-1.5 bg-bg p-1 rounded-lg border border-line text-[11px] font-bold">
                {(
                  [
                    { key: "all", label: "All Series" },
                    { key: "income", label: "Income Only" },
                    { key: "expense", label: "Expenses Only" },
                    { key: "profit", label: "Net Profit Only" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setActiveChartMetric(m.key)}
                    className={`px-2 py-1 rounded transition ${
                      activeChartMetric === m.key
                        ? "bg-surface text-ink font-extrabold shadow-2xs"
                        : "text-ink-3 hover:text-ink"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Bar Chart Visualization */}
            {report.monthly_trends.length === 0 ? (
              <div className="py-12 text-center text-xs text-ink-3">No monthly records found for this period.</div>
            ) : (
              <div className="space-y-6 pt-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                  {report.monthly_trends.map((m) => {
                    const incHeight = Math.max(8, Math.round((m.income_paise / maxChartValue) * 120));
                    const expHeight = Math.max(8, Math.round((m.expense_paise / maxChartValue) * 120));
                    const profitHeight = Math.max(8, Math.round((Math.abs(m.net_profit_paise) / maxChartValue) * 120));

                    return (
                      <div
                        key={m.month}
                        className="bg-bg/40 p-3 rounded-xl border border-line flex flex-col justify-between hover:border-accent transition group"
                      >
                        <div className="text-center pb-2 border-b border-line/60">
                          <span className="font-bold text-xs text-ink block">{m.month_label}</span>
                          <span className={`text-[10px] font-extrabold ${m.is_profit ? "text-emerald-700" : "text-rose-600"}`}>
                            {m.profit_margin_pct}% Margin
                          </span>
                        </div>

                        {/* Bars Container */}
                        <div className="h-36 flex items-end justify-center gap-1.5 pt-3 pb-1">
                          {(activeChartMetric === "all" || activeChartMetric === "income") && (
                            <div className="flex flex-col items-center gap-1 flex-1 max-w-[20px]">
                              <span className="text-[9px] font-mono text-ink-3 opacity-0 group-hover:opacity-100 transition whitespace-nowrap">
                                ₹{Math.round(m.income_paise / 100000)}k
                              </span>
                              <div
                                style={{ height: `${incHeight}px` }}
                                className="w-full rounded-t-md bg-emerald-500 hover:bg-emerald-600 transition shadow-2xs"
                                title={`Income: ${formatMoney(m.income_paise)}`}
                              />
                            </div>
                          )}

                          {(activeChartMetric === "all" || activeChartMetric === "expense") && (
                            <div className="flex flex-col items-center gap-1 flex-1 max-w-[20px]">
                              <span className="text-[9px] font-mono text-ink-3 opacity-0 group-hover:opacity-100 transition whitespace-nowrap">
                                ₹{Math.round(m.expense_paise / 100000)}k
                              </span>
                              <div
                                style={{ height: `${expHeight}px` }}
                                className="w-full rounded-t-md bg-amber-500 hover:bg-amber-600 transition shadow-2xs"
                                title={`Expenses: ${formatMoney(m.expense_paise)}`}
                              />
                            </div>
                          )}

                          {(activeChartMetric === "all" || activeChartMetric === "profit") && (
                            <div className="flex flex-col items-center gap-1 flex-1 max-w-[20px]">
                              <span className="text-[9px] font-mono text-ink-3 opacity-0 group-hover:opacity-100 transition whitespace-nowrap">
                                ₹{Math.round(m.net_profit_paise / 100000)}k
                              </span>
                              <div
                                style={{ height: `${profitHeight}px` }}
                                className={`w-full rounded-t-md transition shadow-2xs ${
                                  m.is_profit
                                    ? "bg-accent-deep hover:bg-accent"
                                    : "bg-rose-500 hover:bg-rose-600"
                                }`}
                                title={`Net Profit: ${formatMoney(m.net_profit_paise)}`}
                              />
                            </div>
                          )}
                        </div>

                        {/* Numeric Stats */}
                        <div className="pt-2 border-t border-line/60 space-y-1 text-[11px]">
                          <div className="flex justify-between">
                            <span className="text-ink-3">Income:</span>
                            <span className="font-mono font-bold text-emerald-700">{formatMoney(m.income_paise)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-ink-3">Expense:</span>
                            <span className="font-mono font-semibold text-amber-700">{formatMoney(m.expense_paise)}</span>
                          </div>
                          <div className="flex justify-between pt-1 border-t border-line/40 font-bold">
                            <span className="text-ink">Net Profit:</span>
                            <span className={`font-mono ${m.is_profit ? "text-accent-deep" : "text-rose-600"}`}>
                              {formatMoney(m.net_profit_paise)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Chart Legend */}
                <div className="flex flex-wrap items-center justify-center gap-6 pt-2 border-t border-line text-xs font-semibold text-ink-2">
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full bg-emerald-500 shadow-2xs"></span>
                    <span>Collected Income</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full bg-amber-500 shadow-2xs"></span>
                    <span>Operating Expenses</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full bg-accent-deep shadow-2xs"></span>
                    <span>Net Profit (P&amp;L)</span>
                  </div>
                </div>
              </div>
            )}
          </Card>

          {/* TWO-COLUMN GRAPHICAL SECTION: EXPENSE BREAKDOWN & PAYMENT METHODS */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 Cols: Category Spending Breakdown */}
            <Card className="p-5 border border-line lg:col-span-2 space-y-4">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-ink tracking-tight flex items-center gap-2">
                    <PieChart className="w-4 h-4 text-accent" /> Expense Breakdown &amp; Spending Distribution
                  </h2>
                  <p className="text-xs text-ink-3">
                    Where your operational money is being spent across categories.
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-ink">
                  Total: {formatMoney(report.summary.total_expense_paise)}
                </span>
              </div>

              {/* Progress Distribution Bar */}
              {report.category_breakdown.length > 0 && (
                <div className="h-3 w-full rounded-full overflow-hidden flex bg-bg border border-line">
                  {report.category_breakdown.map((cat, idx) => {
                    const meta = CATEGORY_ICONS[cat.category] || { bg: "bg-slate-400" };
                    if (cat.percentage <= 0) return null;
                    return (
                      <div
                        key={idx}
                        style={{ width: `${cat.percentage}%` }}
                        className={`${meta.bg} transition-all`}
                        title={`${cat.category}: ${cat.percentage}% (${formatMoney(cat.amount_paise)})`}
                      />
                    );
                  })}
                </div>
              )}

              {/* Category Grid Items */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {report.category_breakdown.map((cat) => {
                  const meta = CATEGORY_ICONS[cat.category] || { icon: "📦", color: "text-slate-700", bg: "bg-slate-500" };
                  return (
                    <div
                      key={cat.category}
                      className="p-3 rounded-xl border border-line bg-bg/30 flex items-center justify-between hover:bg-bg/60 transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-base shrink-0">{meta.icon}</span>
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-ink truncate">{cat.category}</div>
                          <div className="text-[10px] text-ink-3 font-medium">{cat.count} recorded entries</div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold font-mono text-xs text-ink">{formatMoney(cat.amount_paise)}</div>
                        <span className="text-[10px] font-extrabold text-accent-deep">{cat.percentage}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            {/* Right 1 Col: Payment Channel Distribution */}
            <Card className="p-5 border border-line lg:col-span-1 space-y-4 flex flex-col justify-between">
              <div>
                <div className="border-b border-line pb-3">
                  <h2 className="text-base font-extrabold text-ink tracking-tight flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-amber-600" /> Payment Channels
                  </h2>
                  <p className="text-xs text-ink-3">Collections split by mode.</p>
                </div>

                <div className="space-y-3 pt-3">
                  {report.payment_modes.map((pm) => (
                    <div key={pm.mode} className="p-3 rounded-xl border border-line bg-bg/40 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-ink">{pm.label}</span>
                        <span className="font-mono font-bold text-emerald-700">{formatMoney(pm.amount_paise)}</span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-ink-3">
                        <span>{pm.count} transactions</span>
                        <span className="font-bold text-ink">{pm.percentage}%</span>
                      </div>
                      <div className="h-1.5 w-full bg-bg rounded-full overflow-hidden border border-line">
                        <div
                          style={{ width: `${pm.percentage}%` }}
                          className="h-full bg-accent-deep rounded-full transition-all"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>All payments are verified and recorded in the audit log.</span>
              </div>
            </Card>
          </div>

          {/* PROPERTY-BY-PROPERTY PERFORMANCE COMPARISON MATRIX */}
          {report.property_breakdown.length > 1 && (
            <Card className="p-5 border border-line space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-ink tracking-tight flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-accent" /> PG Building Performance Matrix
                  </h2>
                  <p className="text-xs text-ink-3">Compare profitability, occupancy, and dues across your PG properties.</p>
                </div>
                <span className="text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-1 rounded-full">
                  {report.property_breakdown.length} Active PGs
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-bg text-ink-2 border-b border-line uppercase tracking-wider text-[10px] font-bold">
                      <th className="p-3">PG Building</th>
                      <th className="p-3">Occupancy</th>
                      <th className="p-3">Revenue Collected</th>
                      <th className="p-3">Operating Expenses</th>
                      <th className="p-3">Net Profit</th>
                      <th className="p-3">Profit Margin</th>
                      <th className="p-3 text-right">Unpaid Dues</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {report.property_breakdown.map((p, idx) => (
                      <tr key={p.property_id} className="hover:bg-bg/25 transition">
                        <td className="p-3 font-bold text-ink">
                          <div className="flex items-center gap-2">
                            <span>{p.property_name}</span>
                            {idx === 0 && (
                              <span className="text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-300 px-1.5 py-0.2 rounded-full">
                                ★ Top Profit
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-ink-3 font-normal capitalize">
                            {p.property_type} · {p.total_beds} Beds
                          </span>
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-ink">{p.occupancy_pct}%</span>
                            <span className="text-[10px] text-ink-3">({p.occupied_beds}/{p.total_beds})</span>
                          </div>
                          <div className="h-1.5 w-24 bg-bg rounded-full overflow-hidden border border-line mt-1">
                            <div style={{ width: `${p.occupancy_pct}%` }} className="h-full bg-accent rounded-full" />
                          </div>
                        </td>
                        <td className="p-3 font-mono font-bold text-emerald-700">
                          {formatMoney(p.income_paise)}
                        </td>
                        <td className="p-3 font-mono text-amber-700">
                          {formatMoney(p.expense_paise)}
                        </td>
                        <td className="p-3 font-mono font-extrabold">
                          <span className={`px-2 py-0.5 rounded-full text-xs ${
                            p.net_profit_paise >= 0
                              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                              : "bg-rose-50 text-rose-800 border border-rose-200"
                          }`}>
                            {formatMoney(p.net_profit_paise)}
                          </span>
                        </td>
                        <td className="p-3 font-mono font-bold text-ink">
                          {p.profit_margin_pct}%
                        </td>
                        <td className="p-3 text-right font-mono font-semibold text-amber-700">
                          {formatMoney(p.dues_paise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* DETAILED MONTH-BY-MONTH AUDIT TABLE */}
          <Card className="p-5 border border-line space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-3">
              <div>
                <h2 className="text-base font-extrabold text-ink tracking-tight flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-accent" /> Monthly Profit &amp; Loss Statement Ledger
                </h2>
                <p className="text-xs text-ink-3">Complete month-by-month financial statement.</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleDownloadCsv}
                className="gap-1.5 font-bold text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export to Excel / CSV</span>
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-bg text-ink-2 border-b border-line uppercase tracking-wider text-[10px] font-bold">
                    <th className="p-3">Month</th>
                    <th className="p-3">Billed Rent</th>
                    <th className="p-3">Collected Income</th>
                    <th className="p-3">Operating Expenses</th>
                    <th className="p-3">Net Profit / (Loss)</th>
                    <th className="p-3">Profit Margin</th>
                    <th className="p-3 text-right">Collection Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {report.monthly_trends.map((m) => (
                    <tr key={m.month} className="hover:bg-bg/25 transition">
                      <td className="p-3 font-bold text-ink">{m.month_label}</td>
                      <td className="p-3 font-mono text-ink-2">{formatMoney(m.billed_paise)}</td>
                      <td className="p-3 font-mono font-bold text-emerald-700">{formatMoney(m.income_paise)}</td>
                      <td className="p-3 font-mono text-amber-700">{formatMoney(m.expense_paise)}</td>
                      <td className="p-3 font-mono font-bold">
                        <span className={`px-2 py-0.5 rounded text-xs ${
                          m.is_profit
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-rose-50 text-rose-800"
                        }`}>
                          {formatMoney(m.net_profit_paise)}
                        </span>
                      </td>
                      <td className="p-3 font-mono font-semibold text-ink">{m.profit_margin_pct}%</td>
                      <td className="p-3 text-right font-mono font-bold text-accent-deep">
                        {m.billed_paise > 0 ? `${Math.round((m.income_paise / m.billed_paise) * 100)}%` : "100%"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
