"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { formatMoney } from "@/lib/format";

interface AgreementRow {
  id: string;
  tenant_name: string;
  property_name: string;
  unit_no: string | null;
  bed_label: string | null;
  monthly_rent_paise: number | null;
  status: string;
  signed_at: string | null;
  created_at: string;
}

export default function AgreementsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["agreements"],
    queryFn: () => api<AgreementRow[]>("/agreements"),
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-ink">Rent Agreements</h1>
        <p className="text-sm text-ink-2">Every onboarded resident&apos;s leave &amp; license agreement.</p>
      </div>

      {isLoading ? (
        <Card className="space-y-4 p-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      ) : !data || data.length === 0 ? (
        <EmptyState icon="📄" title="No agreements yet" hint="Agreements are created automatically when you onboard a resident." />
      ) : (
        <Card className="overflow-hidden border border-line">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-bg font-semibold text-ink-2">
                <tr className="border-b border-line">
                  <th className="px-4 py-3">Resident</th>
                  <th className="px-4 py-3">Property · Unit</th>
                  <th className="px-4 py-3">Rent</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-surface">
                {data.map((a) => (
                  <tr key={a.id} className="hover:bg-bg/40">
                    <td className="px-4 py-3 font-semibold text-ink">{a.tenant_name}</td>
                    <td className="px-4 py-3 text-ink-2">
                      {a.property_name} {a.unit_no ? `· ${a.unit_no}/${a.bed_label}` : ""}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink">
                      {a.monthly_rent_paise != null ? formatMoney(a.monthly_rent_paise) : "—"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <StatusPill status={a.status === "signed" ? "verified" : "sent"} tone={a.status === "signed" ? "good" : "neutral"} />
                      <span className="ml-1 text-[10px] uppercase text-ink-3">{a.status}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/agreements/${a.id}`} className="text-sm font-semibold text-accent hover:underline">
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
