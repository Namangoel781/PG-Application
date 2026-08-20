"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { formatMoney } from "@/lib/format";
import { ReceiptModal } from "@/components/portal/ReceiptModal";

interface PaymentItem {
  id: string;
  invoice_id: string;
  invoice_number?: string;
  period_month?: string;
  amount_paise: number;
  paid_on: string;
  mode: string;
  utr: string | null;
  status: string;
  reject_reason?: string | null;
  verified_at?: string | null;
  created_at: string;
}

export default function TenantPaymentHistoryPage() {
  const params = useParams();
  const token = params.token as string;

  const [receiptOpen, setReceiptOpen] = useState(false);
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>("all");

  const { data: payments, isLoading } = useQuery<PaymentItem[]>({
    queryKey: ["portal-payments", token],
    queryFn: () => api<PaymentItem[]>(`/portal/${token}/payments`),
  });

  const filteredPayments = payments?.filter((p) => {
    if (filterStatus === "all") return true;
    return p.status === filterStatus;
  }) ?? [];

  const handleOpenReceipt = (paymentId: string) => {
    setSelectedPaymentId(paymentId);
    setReceiptOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-ink">Payment History &amp; Ledger</h1>
          <p className="text-xs text-ink-2 mt-0.5">
            Track all online gateway settlements, cash receipts, and claimed bank transfers.
          </p>
        </div>

        {/* Filter Pills */}
        <div className="flex gap-1.5 bg-bg p-1 rounded-xl border border-line self-start">
          {["all", "verified", "claimed", "rejected"].map((st) => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1 text-xs font-semibold rounded-lg capitalize transition-all ${
                filterStatus === st
                  ? "bg-surface text-accent shadow-sm border border-line font-bold"
                  : "text-ink-3 hover:text-ink"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <Card className="p-5 space-y-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      ) : !payments || payments.length === 0 ? (
        <EmptyState
          icon="🧾"
          title="No transactions yet"
          hint="Once you pay via the Online Gateway or submit a transfer claim, your receipts and transaction records will appear here."
        />
      ) : filteredPayments.length === 0 ? (
        <Card className="p-8 text-center text-xs text-ink-3">
          No transactions matching status &quot;{filterStatus}&quot;.
        </Card>
      ) : (
        <Card className="overflow-hidden border border-line">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-bg text-ink-2 font-bold uppercase tracking-wider text-[10px] border-b border-line">
                <tr>
                  <th className="px-4 py-3">Invoice &amp; Period</th>
                  <th className="px-4 py-3">Paid Date</th>
                  <th className="px-4 py-3">Method &amp; Ref</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-surface">
                {filteredPayments.map((p) => (
                  <tr key={p.id} className="hover:bg-bg/40 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-bold text-ink">{p.invoice_number ?? "Invoice"}</div>
                      <div className="text-[10px] text-ink-3 font-mono">{p.period_month ?? "—"}</div>
                    </td>
                    <td className="px-4 py-3 text-ink-2">
                      {p.paid_on ? new Date(p.paid_on).toLocaleDateString("en-IN") : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold uppercase text-ink flex items-center gap-1.5">
                        <span>{p.mode === "upi" ? "⚡ UPI" : p.mode === "bank" ? "🏛 Bank/Card" : "💵 Cash"}</span>
                      </div>
                      {p.utr && (
                        <div className="text-[10px] text-ink-3 font-mono truncate max-w-[180px]" title={p.utr}>
                          Ref: {p.utr}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-extrabold font-mono text-ink">
                      {formatMoney(p.amount_paise)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <StatusPill status={p.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {p.status === "verified" ? (
                        <Button
                          variant="secondary"
                          className="text-[11px] py-1 px-2.5 shadow-sm hover:border-accent"
                          onClick={() => handleOpenReceipt(p.id)}
                        >
                          🧾 View Receipt
                        </Button>
                      ) : (
                        <span className="text-[10px] text-ink-3 italic">
                          {p.status === "claimed" ? "Pending Approval" : "Rejected"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Receipt Modal */}
      <ReceiptModal
        open={receiptOpen}
        onClose={() => {
          setReceiptOpen(false);
          setSelectedPaymentId(null);
        }}
        token={token}
        paymentId={selectedPaymentId}
      />
    </div>
  );
}
