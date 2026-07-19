"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { formatMoney } from "@/lib/format";

interface PaymentItem {
  id: string;
  amount_paise: number;
  mode: string;
  status: string;
}

export default function TenantPaymentHistoryPage() {
  const params = useParams();
  const token = params.token as string;

  const { data: payments, isLoading } = useQuery<PaymentItem[]>({
    queryKey: ["portal-payments", token],
    queryFn: () => api<PaymentItem[]>(`/portal/${token}/payments`),
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-ink">Payment History &amp; Ledger</h1>
        <p className="text-sm text-ink-2">Verify your rent payment claims and historical transaction receipts.</p>
      </div>

      {isLoading ? (
        <Card className="p-4 space-y-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </Card>
      ) : !payments || payments.length === 0 ? (
        <EmptyState
          icon="🧾"
          title="No transactions yet"
          hint="Once you claim a payment or a manager logs cash, your transaction details will appear here."
        />
      ) : (
        <Card className="overflow-hidden border border-line">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-bg text-ink-2 font-semibold">
                <tr className="border-b border-line">
                  <th className="px-4 py-3">Transaction ID</th>
                  <th className="px-4 py-3">Payment Mode</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-surface">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-bg/40">
                    <td className="px-4 py-3 font-mono text-xs text-ink">{p.id}</td>
                    <td className="px-4 py-3 text-ink-2 uppercase">{p.mode}</td>
                    <td className="px-4 py-3 font-bold font-mono text-ink">{formatMoney(p.amount_paise)}</td>
                    <td className="px-4 py-3 text-center">
                      <StatusPill status={p.status} />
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
