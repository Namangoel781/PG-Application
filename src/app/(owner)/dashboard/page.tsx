"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { AnalyticsOverviewData, Property } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Field";
import { Skeleton } from "@/components/ui/Misc";
import { useAuth } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import {
  TrendingUp,
  Users,
  CreditCard,
  Receipt,
  Utensils,
  UserCheck,
  Wrench,
  Target,
  DollarSign,
  AlertTriangle,
  Building2,
  Sparkles,
  Plus,
  UserPlus,
} from "lucide-react";

export default function ExecutiveDashboardPage() {
  const { me } = useAuth();
  const isManager = me?.role === "property_manager";
  const [selectedPropertyId, setSelectedPropertyId] = useState("");

  const { data: properties } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
    enabled: !isManager,
  });

  const { data: analytics, isLoading } = useQuery({
    queryKey: ["analytics-overview", selectedPropertyId],
    queryFn: () => {
      const params = new URLSearchParams();
      if (selectedPropertyId) params.append("property_id", selectedPropertyId);
      return api<AnalyticsOverviewData>(`/analytics/overview?${params.toString()}`);
    },
  });

  const occ = analytics?.occupancy;
  const fin = analytics?.financials;
  const dues = analytics?.aging_dues;

  return (
    <div className="space-y-6">
      {/* Top Welcome Header & Property Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">
            Dashboard
          </h1>
          <p className="text-xs sm:text-sm text-ink-2">
            {isManager
              ? "See your rent collected, expenses, and rooms for this PG."
              : "See your total rent collected, expenses, occupied beds, and daily activity."}
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          {!isManager && properties && properties.length > 1 && (
            <div className="w-full sm:w-52">
              <Select
                value={selectedPropertyId}
                onChange={(e) => setSelectedPropertyId(e.target.value)}
              >
                <option value="">All PGs ({properties.length})</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <Link href="/tenants/onboard" className="w-full sm:w-auto">
            <Button className="w-full sm:w-auto gap-1.5 shadow-sm justify-center">
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Tenant</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Quick Action Shortcuts Bar */}
      <div className="flex gap-2 items-center overflow-x-auto pb-1 no-scrollbar sm:flex-wrap">
        <Link href="/mess" className="shrink-0">
          <Button variant="secondary" size="sm" className="gap-1.5 text-xs">
            <Utensils className="w-3.5 h-3.5 text-rose-500" />
            <span>Food &amp; Meals</span>
          </Button>
        </Link>
        <Link href="/visitors" className="shrink-0">
          <Button variant="secondary" size="sm" className="gap-1.5 text-xs">
            <UserCheck className="w-3.5 h-3.5 text-violet-500" />
            <span>Visitors</span>
          </Button>
        </Link>
        <Link href="/billing" className="shrink-0">
          <Button variant="secondary" size="sm" className="gap-1.5 text-xs">
            <CreditCard className="w-3.5 h-3.5 text-emerald-500" />
            <span>Rent Bills</span>
          </Button>
        </Link>
        <Link href="/expenses" className="shrink-0">
          <Button variant="secondary" size="sm" className="gap-1.5 text-xs">
            <Receipt className="w-3.5 h-3.5 text-amber-500" />
            <span>Add Expense</span>
          </Button>
        </Link>
        <Link href="/complaints" className="shrink-0">
          <Button variant="secondary" size="sm" className="gap-1.5 text-xs">
            <Wrench className="w-3.5 h-3.5 text-orange-500" />
            <span>Complaints</span>
          </Button>
        </Link>
        <Link href="/leads" className="shrink-0">
          <Button variant="secondary" size="sm" className="gap-1.5 text-xs">
            <Target className="w-3.5 h-3.5 text-blue-500" />
            <span>Inquiries</span>
          </Button>
        </Link>
      </div>

      {/* Hero Financial & Occupancy KPI Cards (4 columns) */}
      {isLoading || !analytics ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* 1. Net Profit */}
          <Card className="p-5 border border-line hover:border-accent/40 transition">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-3">
              <span>Net Profit</span>
              <span className="text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded text-[10px]">
                Income
              </span>
            </div>
            <div className={`mt-2 font-mono text-2xl font-extrabold ${fin && fin.net_operating_income_paise >= 0 ? "text-emerald-700" : "text-crit-text"}`}>
              {fin ? formatMoney(fin.net_operating_income_paise) : "₹0"}
            </div>
            <div className="mt-2 text-xs text-ink-3">
              Rent collected minus expenses
            </div>
          </Card>

          {/* 2. Total Collected & Efficiency */}
          <Card className="p-5 border border-line hover:border-accent/40 transition">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-3">
              <span>Rent Collected</span>
              <span className="text-accent-deep bg-accent-soft px-1.5 py-0.5 rounded text-[10px] font-bold">
                {fin?.collection_pct ?? 0}% Paid
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-ink">
              {fin ? formatMoney(fin.collected_paise) : "₹0"}
            </div>
            <div className="mt-2 text-xs text-ink-3">
              of {fin ? formatMoney(fin.billed_paise) : "₹0"} total billed
            </div>
          </Card>

          {/* 3. Total Expenses */}
          <Card className="p-5 border border-line hover:border-accent/40 transition">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-3">
              <span>Total Expenses</span>
              <Link href="/expenses" className="text-accent-deep hover:underline text-[10px]">
                View all →
              </Link>
            </div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-ink">
              {fin ? formatMoney(fin.expenses_paise) : "₹0"}
            </div>
            <div className="mt-2 text-xs text-ink-3">
              Repairs, electricity &amp; staff
            </div>
          </Card>

          {/* 4. Total Beds Occupied */}
          <Card className="p-5 border border-line hover:border-accent/40 transition">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-3">
              <span>Occupied Beds</span>
              <span className="text-accent-deep bg-accent-soft px-1.5 py-0.5 rounded text-[10px] font-bold">
                {occ?.occupancy_pct ?? 0}% Full
              </span>
            </div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-ink">
              {(occ?.occupied_beds ?? 0) + (occ?.notice_beds ?? 0)} / {occ?.total_beds ?? 0}
            </div>
            <div className="mt-2 text-xs text-ink-3">
              {occ?.vacant_beds ?? 0} empty beds available
            </div>
          </Card>
        </div>
      )}

      {/* Middle Section: Occupancy Breakdown & Aging Dues Radar */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Occupancy Heatmap Bar (2 cols) */}
        <Card className="p-5 lg:col-span-2 border border-line space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-ink">Room &amp; Bed Status</h2>
              <p className="text-xs text-ink-3">Current occupancy across all rooms.</p>
            </div>
            <Link href="/properties">
              <Button variant="secondary" size="sm">
                View Rooms &amp; Beds
              </Button>
            </Link>
          </div>

          {/* Progress segments bar */}
          <div className="h-4 w-full overflow-hidden rounded-full bg-neutral-100 flex">
            {occ && occ.total_beds > 0 && (
              <>
                <div
                  style={{ width: `${(occ.occupied_beds / occ.total_beds) * 100}%` }}
                  className="bg-emerald-500 transition-all"
                  title={`Occupied: ${occ.occupied_beds}`}
                />
                <div
                  style={{ width: `${(occ.notice_beds / occ.total_beds) * 100}%` }}
                  className="bg-amber-400 transition-all"
                  title={`On Notice: ${occ.notice_beds}`}
                />
                <div
                  style={{ width: `${(occ.blocked_beds / occ.total_beds) * 100}%` }}
                  className="bg-rose-400 transition-all"
                  title={`Blocked: ${occ.blocked_beds}`}
                />
                <div
                  style={{ width: `${(occ.vacant_beds / occ.total_beds) * 100}%` }}
                  className="bg-indigo-300 transition-all"
                  title={`Vacant: ${occ.vacant_beds}`}
                />
              </>
            )}
          </div>

          {/* Legend Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="p-3 rounded-lg border border-line bg-bg/20">
              <div className="flex items-center gap-2 text-xs font-bold text-ink">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 shrink-0" />
                <span>Occupied</span>
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-ink">{occ?.occupied_beds ?? 0}</div>
            </div>

            <div className="p-3 rounded-lg border border-line bg-bg/20">
              <div className="flex items-center gap-2 text-xs font-bold text-ink">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400 shrink-0" />
                <span>Leaving Soon</span>
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-amber-700">{occ?.notice_beds ?? 0}</div>
            </div>

            <div className="p-3 rounded-lg border border-line bg-bg/20">
              <div className="flex items-center gap-2 text-xs font-bold text-ink">
                <span className="h-2.5 w-2.5 rounded-full bg-indigo-300 shrink-0" />
                <span>Empty / Free</span>
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-indigo-700">{occ?.vacant_beds ?? 0}</div>
            </div>

            <div className="p-3 rounded-lg border border-line bg-bg/20">
              <div className="flex items-center gap-2 text-xs font-bold text-ink">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400 shrink-0" />
                <span>Reserved / Blocked</span>
              </div>
              <div className="mt-1 font-mono text-lg font-bold text-rose-700">{occ?.blocked_beds ?? 0}</div>
            </div>
          </div>
        </Card>

        {/* Unpaid Rent (1 col) */}
        <Card className="p-5 border border-line space-y-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-ink">Unpaid Rent</h2>
              <span className="text-[11px] font-bold text-crit-text bg-crit-bg px-2 py-0.5 rounded-full">
                {dues?.overdue_count ?? 0} Unpaid
              </span>
            </div>
            <p className="text-xs text-ink-3 mt-1">Pending payments grouped by days late.</p>

            <div className="mt-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs p-2 rounded-lg bg-bg/40 border border-line/60">
                <span className="font-medium text-ink-2">1 to 7 Days Late</span>
                <span className="font-mono font-bold text-ink">
                  {dues ? formatMoney(dues.days_1_7_paise) : "₹0"}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs p-2 rounded-lg bg-amber-50/40 border border-amber-200/60">
                <span className="font-medium text-amber-800">8 to 30 Days Late</span>
                <span className="font-mono font-bold text-amber-800">
                  {dues ? formatMoney(dues.days_8_30_paise) : "₹0"}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs p-2 rounded-lg bg-rose-50/50 border border-rose-200/60">
                <span className="font-medium text-rose-800">More than 30 Days Late</span>
                <span className="font-mono font-bold text-rose-800">
                  {dues ? formatMoney(dues.days_30_plus_paise) : "₹0"}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-line">
            <Link href="/billing">
              <Button variant="secondary" size="sm" className="w-full">
                View &amp; Send Reminders →
              </Button>
            </Link>
          </div>
        </Card>
      </div>

      {/* Bottom Section: Property Cards & Live Activity Stream */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Properties Grid (2 cols) */}
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-base font-bold text-ink">Your PG Buildings</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {analytics?.property_breakdown.map((p) => (
              <Link key={p.id} href={`/properties/${p.id}`}>
                <Card className="p-4 border border-line hover:border-accent group transition cursor-pointer flex flex-col justify-between h-full">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="caps-label text-accent-deep">PG Building</span>
                      <span className="text-xs font-bold text-ink">{p.occupancy_pct}% Full</span>
                    </div>
                    <h3 className="mt-1 text-base font-bold text-ink">{p.name}</h3>
                  </div>

                  <div className="mt-4 pt-3 border-t border-line/60 flex items-center justify-between text-xs">
                    <span className="text-ink-2">
                      <strong>{p.occupied_beds}</strong> occupied · <strong>{p.vacant_beds}</strong> free
                    </span>
                    <span className="font-semibold text-accent-deep group-hover:translate-x-0.5 transition-transform">
                      View rooms →
                    </span>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </div>

        {/* Live Activity Stream (1 col) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">Recent Activity</h2>
            <span className="text-[10px] font-semibold text-ink-3 bg-bg border border-line px-2 py-0.5 rounded-full">
              Past 7 days
            </span>
          </div>

          <Card className="p-3 border border-line divide-y divide-line/60 bg-surface">
            {analytics?.recent_activity.length === 0 ? (
              <div className="text-xs text-ink-3 py-6 text-center">No activity in the past 7 days.</div>
            ) : (
              analytics?.recent_activity.map((act) => {
                const isPayment = act.type === "payment";
                const isComplaint = act.type === "complaint";

                return (
                  <div key={act.id} className="py-2 first:pt-0 last:pb-0 text-xs flex items-start gap-2.5">
                    {/* Compact visual badge */}
                    <div
                      className={`mt-0.5 shrink-0 w-6 h-6 rounded-md flex items-center justify-center text-[11px] font-bold ${
                        isPayment
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : isComplaint
                          ? "bg-amber-50 text-amber-700 border border-amber-200"
                          : "bg-blue-50 text-blue-700 border border-blue-200"
                      }`}
                    >
                      {isPayment ? "₹" : isComplaint ? "🛠" : "👤"}
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                          <span className="font-bold text-ink truncate">
                            {act.person_name || act.title}
                          </span>

                          {act.room_number && (
                            <span className="text-[10px] font-semibold font-mono text-ink bg-bg border border-line px-1.5 py-0.2 rounded shrink-0">
                              Rm {act.room_number}
                            </span>
                          )}

                          {act.person_name && (
                            <span className="text-[10px] text-ink-3 truncate">
                              · {act.title}
                            </span>
                          )}
                        </div>

                        <span className="text-[10px] text-ink-3 shrink-0">
                          {new Date(act.timestamp).toLocaleDateString([], { month: "short", day: "numeric" })},{" "}
                          {new Date(act.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <div className="text-ink-2 text-[11px] truncate">{act.subtitle}</div>
                        {act.amount_paise != null && (
                          <div className="font-mono text-emerald-600 font-bold text-[11px] shrink-0">
                            {formatMoney(act.amount_paise)}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
