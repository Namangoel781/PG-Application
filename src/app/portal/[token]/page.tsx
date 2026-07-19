"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, TextInput } from "@/components/ui/Field";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/Toast";
import { formatMoney } from "@/lib/format";

interface TenantProfile {
  tenant_id: string;
  full_name: string;
  phone: string;
  property_name: string | null;
  room_number: string | null;
  bed_label: string | null;
  agreed_rent_paise: number;
  deposit_paise: number;
  join_date: string;
  status: string;
}

interface InvoiceItem {
  id: string;
  number: string;
  period_month: string;
  amount_paise: number;
  due_date: string;
  status: string;
  line_items: Array<{ label: string; amount_paise: number; note?: string }>;
}

export default function TenantDashboardPage() {
  const params = useParams();
  const qc = useQueryClient();
  const { push } = useToast();
  const token = params.token as string;

  const [payOpen, setPayOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceItem | null>(null);
  const [utr, setUtr] = useState("");

  // Queries
  const { data: profile } = useQuery<TenantProfile>({
    queryKey: ["portal-me", token],
    queryFn: () => api<TenantProfile>(`/portal/${token}/me`),
  });

  const { data: invoices, isLoading: loadingInvoices } = useQuery<InvoiceItem[]>({
    queryKey: ["portal-invoices", token],
    queryFn: () => api<InvoiceItem[]>(`/portal/${token}/invoices`),
  });

  // Submit payment claim mutation
  const payMutation = useMutation({
    mutationFn: () =>
      api(`/portal/${token}/pay`, {
        method: "POST",
        body: {
          invoice_id: selectedInvoice?.id,
          utr: utr || null,
        },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["portal-invoices", token] });
      push("Payment claim submitted successfully! Awaiting manager verification.");
      setPayOpen(false);
      setUtr("");
      setSelectedInvoice(null);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Find due invoices
  const dueInvoices = invoices?.filter((inv) => inv.status !== "paid") ?? [];

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-accent text-white p-6 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold">Welcome back, {profile?.full_name}!</h1>
          <p className="text-sm opacity-90 mt-1">
            Stay updated with your room status and payments for Room {profile?.room_number ?? "—"}.
          </p>
        </div>
        <div className="bg-white/10 px-4 py-3 rounded-lg text-sm">
          <div>Bed assigned: <strong className="font-mono">{profile?.bed_label ?? "—"}</strong></div>
          <div className="mt-1">Monthly Rent: <strong>{profile ? formatMoney(profile.agreed_rent_paise) : "—"}</strong></div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Outstanding Dues Column */}
        <div className="md:col-span-2 space-y-6">
          <Card className="p-5 space-y-4">
            <h2 className="text-base font-bold text-ink border-b border-line pb-2">Rent &amp; Utility Bills</h2>
            {loadingInvoices ? (
              <Skeleton className="h-20 w-full" />
            ) : dueInvoices.length === 0 ? (
              <EmptyState title="All settled!" icon="✨" hint="You have no outstanding invoices. Keep it up!" />
            ) : (
              <div className="divide-y divide-line">
                {dueInvoices.map((inv) => (
                  <div key={inv.id} className="py-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-ink">{inv.number}</span>
                          <span className="text-xs text-ink-3">({inv.period_month})</span>
                        </div>
                        <div className="text-xs text-ink-2 mt-1">Due on {new Date(inv.due_date).toLocaleDateString()}</div>
                      </div>
                      <div className="flex items-center gap-4 justify-between sm:justify-end">
                        <div className="text-sm font-bold font-mono text-ink">{formatMoney(inv.amount_paise)}</div>
                        <Button
                          className="text-xs px-3 py-1.5"
                          onClick={() => {
                            setSelectedInvoice(inv);
                            setPayOpen(true);
                          }}
                        >
                          Claim Paid
                        </Button>
                      </div>
                    </div>

                    {inv.line_items?.length > 0 && (
                      <div className="mt-3 space-y-1 rounded-lg bg-bg/60 p-3">
                        <div className="caps-label mb-1">Bill breakdown</div>
                        {inv.line_items.map((li, i) => (
                          <div key={i} className="flex items-start justify-between gap-3 text-xs">
                            <div>
                              <span className="text-ink-2">{li.label}</span>
                              {li.note && <span className="block text-[10px] text-ink-3">{li.note}</span>}
                            </div>
                            <span className="shrink-0 font-mono text-ink-2">{formatMoney(li.amount_paise)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Info Column */}
        <div className="space-y-6">
          <Card className="p-5 space-y-4">
            <h2 className="text-base font-bold text-ink border-b border-line pb-2">Tenancy Details</h2>
            <div className="space-y-3 text-sm">
              <div>
                <span className="caps-label">Joined On</span>
                <p className="font-semibold text-ink mt-0.5">
                  {profile?.join_date ? new Date(profile.join_date).toLocaleDateString("en-IN") : "—"}
                </p>
              </div>
              <div>
                <span className="caps-label">Security Deposit</span>
                <p className="font-semibold text-ink mt-0.5">
                  {profile ? formatMoney(profile.deposit_paise) : "—"}
                </p>
              </div>
              <div>
                <span className="caps-label">Status</span>
                <div className="mt-1">
                  <StatusPill status={profile?.status ?? "active"} />
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Claim Payment Modal */}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={`Claim Payment for ${selectedInvoice?.number}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            payMutation.mutate();
          }}
          className="space-y-4"
        >
          <p className="text-sm text-ink-2">
            Submit a payment claim for <strong>{selectedInvoice ? formatMoney(selectedInvoice.amount_paise) : ""}</strong>. Please enter the Transaction ID / UTR number below to help the manager verify the transfer.
          </p>

          <Field label="Transaction ID / UTR (Optional)">
            <TextInput
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              placeholder="e.g. UPI Ref 3498..."
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setPayOpen(false);
                setUtr("");
                setSelectedInvoice(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" loading={payMutation.isPending}>
              Submit Claim
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
