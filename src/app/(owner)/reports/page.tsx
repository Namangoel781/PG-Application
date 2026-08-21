"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Property } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Field, Select } from "@/components/ui/Field";
import { Skeleton } from "@/components/ui/Misc";
import { useAuth } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { BarChart3, TrendingUp, CheckCircle2, AlertCircle, Receipt } from "lucide-react";

interface CollectionReport {
  property_id: string | null;
  billed_paise: number;
  collected_paise: number;
  collection_pct: number;
}

export default function ReportsPage() {
  const { me } = useAuth();
  const isManager = me?.role === "property_manager";
  const [propertyId, setPropertyId] = useState("");

  const { data: properties } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
    enabled: !isManager,
  });

  const { data: report, isLoading } = useQuery({
    queryKey: ["report-collection", propertyId],
    queryFn: () => {
      const params = new URLSearchParams();
      if (propertyId) params.append("property_id", propertyId);
      return api<CollectionReport>(`/reports/collection?${params.toString()}`);
    },
  });

  const outstanding = report ? Math.max(report.billed_paise - report.collected_paise, 0) : 0;
  const pct = report?.collection_pct ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink tracking-tight">Portfolio Financial Reports</h1>
          <p className="text-sm text-ink-2">Collection efficiency across your {isManager ? "property" : "portfolio"}.</p>
        </div>
        {!isManager && (
          <div className="w-56">
            <Field label="Property">
              <Select value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
                <option value="">All properties</option>
                {properties?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        )}
      </div>

      {isLoading || !report ? (
        <div className="space-y-4">
          <Skeleton className="h-28 w-full" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      ) : (
        <>
          <Card className="p-6 border border-line">
            <div className="flex items-center justify-between">
              <span className="caps-label text-accent-deep flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-accent" /> Collection Efficiency Rate
              </span>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                {pct >= 85 ? "Optimal Cashflow" : "Follow-ups Needed"}
              </span>
            </div>
            <div className="mt-2 flex items-end gap-3">
              <div className="font-mono text-4xl font-extrabold text-ink">{pct}%</div>
              <div className="pb-1 text-sm text-ink-2">
                {formatMoney(report.collected_paise)} of {formatMoney(report.billed_paise)} collected
              </div>
            </div>
            <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-100 border border-line">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${Math.min(pct, 100)}%` }}
              />
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card className="border border-line p-5">
              <span className="caps-label text-ink-3 flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-indigo-500" /> Billed Receivables
              </span>
              <div className="mt-2 font-mono text-2xl font-extrabold text-ink">
                {formatMoney(report.billed_paise)}
              </div>
            </Card>
            <Card className="border border-line p-5">
              <span className="caps-label text-good-text flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Realized Collections
              </span>
              <div className="mt-2 font-mono text-2xl font-extrabold text-emerald-600">
                {formatMoney(report.collected_paise)}
              </div>
            </Card>
            <Card className="border border-line p-5">
              <span className="caps-label text-warn-text flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-500" /> Outstanding Due
              </span>
              <div className="mt-2 font-mono text-2xl font-extrabold text-amber-600">{formatMoney(outstanding)}</div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
