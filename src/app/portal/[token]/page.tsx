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
import { PaymentGatewayModal } from "@/components/portal/PaymentGatewayModal";
import { ReceiptModal } from "@/components/portal/ReceiptModal";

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

interface PaymentItem {
  id: string;
  invoice_id: string;
  amount_paise: number;
  mode: string;
  status: string;
  utr: string | null;
  paid_on: string;
}

export default function TenantDashboardPage() {
  const params = useParams();
  const qc = useQueryClient();
  const { push } = useToast();
  const token = params.token as string;

  // Modals state
  const [gatewayOpen, setGatewayOpen] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceItem | null>(null);
  const [activeReceiptPaymentId, setActiveReceiptPaymentId] = useState<string | null>(null);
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

  const { data: payments } = useQuery<PaymentItem[]>({
    queryKey: ["portal-payments", token],
    queryFn: () => api<PaymentItem[]>(`/portal/${token}/payments`),
  });

  // Submit offline payment claim mutation
  const claimMutation = useMutation({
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
      qc.invalidateQueries({ queryKey: ["portal-payments", token] });
      push("Payment claim submitted successfully! Awaiting manager verification.");
      setClaimOpen(false);
      setUtr("");
      setSelectedInvoice(null);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Due & Paid invoices
  const dueInvoices = invoices?.filter((inv) => inv.status !== "paid") ?? [];
  const paidInvoices = invoices?.filter((inv) => inv.status === "paid") ?? [];

  const handleOpenReceiptForInvoice = (invoiceId: string) => {
    // Find verified payment for this invoice
    const p = payments?.find((x) => x.invoice_id === invoiceId && x.status === "verified");
    if (p) {
      setActiveReceiptPaymentId(p.id);
      setReceiptOpen(true);
    } else if (payments && payments.length > 0) {
      // Fallback to latest verified payment
      const latest = payments.find((x) => x.status === "verified") ?? payments[0];
      setActiveReceiptPaymentId(latest.id);
      setReceiptOpen(true);
    } else {
      push("No verified payment receipt found for this invoice yet.", "info");
    }
  };

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-accent to-accent-deep text-white p-6 rounded-xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider bg-white/20 px-2.5 py-0.5 rounded-full">
            Resident Portal
          </span>
          <h1 className="text-xl font-extrabold mt-1">Welcome back, {profile?.full_name}!</h1>
          <p className="text-xs opacity-90 mt-1">
            {profile?.property_name ?? "PG Residency"} • Room {profile?.room_number ?? "—"} (Bed {profile?.bed_label ?? "—"})
          </p>
        </div>
        <div className="bg-white/10 backdrop-blur-sm px-4 py-3 rounded-lg text-xs border border-white/15">
          <div className="text-white/80">Monthly Agreed Rent</div>
          <div className="text-lg font-extrabold font-mono mt-0.5">
            {profile ? formatMoney(profile.agreed_rent_paise) : "—"}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Main Column */}
        <div className="md:col-span-2 space-y-6">
          {/* Outstanding Invoices Card */}
          <Card className="p-5 space-y-4 border border-line">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h2 className="text-base font-bold text-ink">Rent &amp; Utility Dues</h2>
                <p className="text-xs text-ink-3">Pay securely online with instant settlement or submit a manual claim.</p>
              </div>
              <span className="text-xs font-mono font-bold bg-accent-soft text-accent-deep px-2.5 py-1 rounded-full">
                {dueInvoices.length} Pending
              </span>
            </div>

            {loadingInvoices ? (
              <Skeleton className="h-24 w-full" />
            ) : dueInvoices.length === 0 ? (
              <EmptyState title="All settled up!" icon="✨" hint="You have no outstanding invoices. Thank you for paying on time!" />
            ) : (
              <div className="divide-y divide-line">
                {dueInvoices.map((inv) => (
                  <div key={inv.id} className="py-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-ink">{inv.number}</span>
                          <span className="text-xs font-mono bg-bg px-2 py-0.5 rounded border border-line text-ink-2">
                            {inv.period_month}
                          </span>
                        </div>
                        <div className="text-xs text-ink-2 mt-1">Due on {new Date(inv.due_date).toLocaleDateString()}</div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 justify-between sm:justify-end">
                        <div className="text-base font-extrabold font-mono text-ink text-left sm:text-right">
                          {formatMoney(inv.amount_paise)}
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="primary"
                            className="text-xs px-3 py-1.5 shadow-sm bg-accent hover:bg-accent-deep"
                            onClick={() => {
                              setSelectedInvoice(inv);
                              setGatewayOpen(true);
                            }}
                          >
                            ⚡ Pay via Razorpay
                          </Button>
                          <Button
                            variant="secondary"
                            className="text-xs px-2.5 py-1.5"
                            onClick={() => {
                              setSelectedInvoice(inv);
                              setClaimOpen(true);
                            }}
                          >
                            Claim Transfer
                          </Button>
                        </div>
                      </div>
                    </div>

                    {/* Bill breakdown */}
                    {inv.line_items?.length > 0 && (
                      <div className="space-y-1.5 rounded-xl bg-bg/60 p-3 border border-line">
                        <div className="caps-label mb-1 text-[10px] text-ink-3">Line item details</div>
                        {inv.line_items.map((li, i) => (
                          <div key={i} className="flex items-start justify-between gap-3 text-xs">
                            <div>
                              <span className="text-ink font-medium">{li.label}</span>
                              {li.note && <span className="block text-[10px] text-ink-3">{li.note}</span>}
                            </div>
                            <span className="shrink-0 font-mono text-ink-2 font-semibold">
                              {formatMoney(li.amount_paise)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Settled Invoices with Receipts */}
          {paidInvoices.length > 0 && (
            <Card className="p-5 space-y-4 border border-line">
              <h2 className="text-base font-bold text-ink border-b border-line pb-2">Settled Invoices &amp; Receipts</h2>
              <div className="divide-y divide-line">
                {paidInvoices.map((inv) => (
                  <div key={inv.id} className="py-3 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-ink">{inv.number}</span>
                        <span className="text-[10px] font-mono text-ink-3">({inv.period_month})</span>
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-good-bg/15 text-good-text">
                          ✓ Paid
                        </span>
                      </div>
                      <div className="text-xs font-mono font-bold text-ink mt-0.5">
                        {formatMoney(inv.amount_paise)}
                      </div>
                    </div>

                    <Button
                      variant="secondary"
                      className="text-xs py-1 px-3"
                      onClick={() => handleOpenReceiptForInvoice(inv.id)}
                    >
                      🧾 View Receipt
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* Info Sidebar Column */}
        <div className="space-y-6">
          <Card className="p-5 space-y-4 border border-line">
            <h2 className="text-base font-bold text-ink border-b border-line pb-2">Tenancy Overview</h2>
            <div className="space-y-3.5 text-xs">
              <div>
                <span className="caps-label text-[10px] text-ink-3">Resident Name</span>
                <p className="font-bold text-ink mt-0.5">{profile?.full_name}</p>
                <p className="text-ink-3 text-[10px]">{profile?.phone}</p>
              </div>
              <div>
                <span className="caps-label text-[10px] text-ink-3">Joined Date</span>
                <p className="font-semibold text-ink mt-0.5">
                  {profile?.join_date ? new Date(profile.join_date).toLocaleDateString("en-IN") : "—"}
                </p>
              </div>
              <div>
                <span className="caps-label text-[10px] text-ink-3">Security Deposit</span>
                <p className="font-extrabold font-mono text-ink mt-0.5">
                  {profile ? formatMoney(profile.deposit_paise) : "—"}
                </p>
              </div>
              <div>
                <span className="caps-label text-[10px] text-ink-3">Account Status</span>
                <div className="mt-1">
                  <StatusPill status={profile?.status ?? "active"} />
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-4 bg-accent-soft/20 border border-accent/20 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-accent-deep">
              <span>🛡️</span> Instant Auto-Settlement
            </div>
            <p className="text-[11px] text-ink-2 leading-relaxed">
              When you pay via our Online Gateway (UPI / Card / NetBanking), your invoice is marked as paid instantly and an official GST tax receipt is generated automatically.
            </p>
          </Card>
        </div>
      </div>

      {/* 1. Payment Gateway Modal */}
      <PaymentGatewayModal
        open={gatewayOpen}
        onClose={() => setGatewayOpen(false)}
        token={token}
        invoice={selectedInvoice}
        orgName={profile?.property_name ?? "PG Residency"}
        onSuccess={(paymentId) => {
          setActiveReceiptPaymentId(paymentId);
          setReceiptOpen(true);
        }}
      />

      {/* 2. Official Receipt Modal */}
      <ReceiptModal
        open={receiptOpen}
        onClose={() => {
          setReceiptOpen(false);
          setActiveReceiptPaymentId(null);
        }}
        token={token}
        paymentId={activeReceiptPaymentId}
      />

      {/* 3. Offline / Manual Claim Modal */}
      <Modal
        open={claimOpen}
        onClose={() => setClaimOpen(false)}
        title={`Claim Direct Transfer for ${selectedInvoice?.number}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            claimMutation.mutate();
          }}
          className="space-y-4 text-xs"
        >
          <div className="p-3 bg-bg rounded-lg border border-line space-y-1">
            <div className="text-ink font-semibold">Direct Bank / UPI Transfer Claim</div>
            <p className="text-ink-3 text-[11px]">
              If you have already paid <strong>{selectedInvoice ? formatMoney(selectedInvoice.amount_paise) : ""}</strong> directly to the PG owner&apos;s bank account or QR code, enter the reference UTR number below.
            </p>
          </div>

          <Field label="Transaction ID / UTR / Reference Number" hint="Found on your GPay/PhonePe/Bank debit SMS">
            <TextInput
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              placeholder="e.g. 423987102938"
              required
            />
          </Field>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setClaimOpen(false);
                setUtr("");
                setSelectedInvoice(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" loading={claimMutation.isPending}>
              Submit Claim for Verification
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
