"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, TextInput, Select } from "@/components/ui/Field";
import { Skeleton, EmptyState } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth";
import type { Property, PaymentTransactionItem } from "@/lib/types";
import { formatMoney } from "@/lib/format";
import { openWhatsApp } from "@/lib/whatsapp";
import { WhatsAppIcon } from "@/components/ui/Icons";
import {
  CreditCard,
  CheckCircle2,
  Clock,
  Plus,
  Zap,
  FileText,
  Receipt,
  Calendar,
  AlertTriangle,
  Camera,
  Wallet,
} from "lucide-react";
import { CashQrScannerModal } from "@/components/billing/CashQrScannerModal";
import { ManagerCashLedgerTab } from "@/components/billing/ManagerCashLedgerTab";

interface InvoiceItem {
  id: string;
  number: string;
  period_month: string;
  amount_paise: number;
  due_date: string;
  status: string;
  tenant_name: string;
  room_number: string;
  property_name: string;
  line_items: Array<{ label: string; amount_paise: number; note: string }>;
}

export default function BillingPage() {
  const { me } = useAuth();
  const qc = useQueryClient();
  const { push } = useToast();
  const isManager = me?.role === "property_manager";

  // Active view tab: 'invoices' | 'approvals' | 'ledger' | 'cash_ledger'
  const [activeTab, setActiveTab] = useState<"invoices" | "approvals" | "ledger" | "cash_ledger">("invoices");

  // Modals state
  const [sweepOpen, setSweepOpen] = useState(false);
  const [elecOpen, setElecOpen] = useState(false);
  const [cashOpen, setCashOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);

  // Form states
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceItem | null>(null);
  const [sweepMonth, setSweepMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });

  // Electricity form
  const [selectedPropertyId, setSelectedPropertyId] = useState("");
  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [elecMonth, setElecMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [prevReading, setPrevReading] = useState("");
  const [currReading, setCurrReading] = useState("");
  const [ratePerUnit, setRatePerUnit] = useState("10");

  // Filters
  const [filterStatus, setFilterStatus] = useState("");
  const [filterMonth, setFilterMonth] = useState("");

  // Queries
  const { data: properties } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
  });

  const { data: rooms } = useQuery({
    queryKey: ["property-rooms", selectedPropertyId],
    queryFn: () => {
      if (!selectedPropertyId) return [];
      return api<any>(`/properties/${selectedPropertyId}`).then((r) => r.rooms || []);
    },
    enabled: !!selectedPropertyId,
  });

  const { data: invoices, isLoading: loadingInvoices, refetch: refetchInvoices } = useQuery({
    queryKey: ["invoices", filterStatus, filterMonth],
    queryFn: () => {
      const params = new URLSearchParams();
      if (filterStatus) params.append("status_filter", filterStatus);
      if (filterMonth) params.append("period_month", filterMonth);
      return api<InvoiceItem[]>(`/invoices?${params.toString()}`);
    },
  });

  const { data: allPayments, isLoading: loadingPayments, refetch: refetchPayments } = useQuery({
    queryKey: ["all-payments"],
    queryFn: () => api<PaymentTransactionItem[]>("/payments"),
  });

  // Mutations
  const runSweepMutation = useMutation({
    mutationFn: () =>
      api(`/invoices/sweep?period_month=${sweepMonth}`, {
        method: "POST",
      }),
    onSuccess: (data: any) => {
      refetchInvoices();
      push(`Billing sweep complete! Generated ${data.count} invoices.`);
      setSweepOpen(false);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const recordElecMutation = useMutation({
    mutationFn: () =>
      api(`/invoices/electricity`, {
        method: "POST",
        body: {
          room_id: selectedRoomId,
          billing_month: elecMonth,
          previous_reading: parseFloat(prevReading),
          current_reading: parseFloat(currReading),
          rate_per_unit_paise: Math.round(parseFloat(ratePerUnit) * 100),
        },
      }),
    onSuccess: () => {
      push("Electricity meter reading recorded successfully!");
      setElecOpen(false);
      setPrevReading("");
      setCurrReading("");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const recordCashMutation = useMutation({
    mutationFn: (invoiceId: string) => {
      const inv = invoices?.find((x) => x.id === invoiceId);
      if (!inv) throw new Error("Invoice not found");
      return api(`/payments/cash`, {
        method: "POST",
        body: {
          invoice_id: invoiceId,
          amount_paise: inv.amount_paise,
        },
      });
    },
    onSuccess: () => {
      refetchInvoices();
      refetchPayments();
      push("Cash payment recorded & invoice marked paid.");
      setCashOpen(false);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Verify Claimed Payment
  const verifyClaimMutation = useMutation({
    mutationFn: (paymentId: string) =>
      api(`/payments/${paymentId}/verify`, { method: "POST" }),
    onSuccess: () => {
      refetchPayments();
      refetchInvoices();
      push("Payment claim verified and settled!");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Reject Claimed Payment
  const rejectClaimMutation = useMutation({
    mutationFn: (paymentId: string) =>
      api(`/payments/${paymentId}/reject`, { method: "POST" }),
    onSuccess: () => {
      refetchPayments();
      push("Payment claim rejected.");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Calculations for overview stats
  const totalInvoiced = invoices?.reduce((acc, inv) => acc + inv.amount_paise, 0) || 0;
  const totalCollected =
    invoices?.filter((inv) => inv.status === "paid").reduce((acc, inv) => acc + inv.amount_paise, 0) || 0;
  const totalOutstanding = totalInvoiced - totalCollected;

  const pendingClaims = allPayments?.filter((p) => p.status === "claimed") ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-ink">Billing &amp; Collections</h1>
          <p className="text-xs text-ink-2">Generate invoices, track dues, verify payment claims, and manage online gateway settlements.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() => setQrScannerOpen(true)}
            className="gap-1.5 bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100 font-bold shadow-xs"
          >
            <Camera className="w-3.5 h-3.5 text-amber-700" />
            <span>Scan Cash QR</span>
          </Button>
          <Button variant="secondary" onClick={() => setElecOpen(true)} className="gap-1.5">
            <Zap className="w-3.5 h-3.5 text-amber-500" />
            <span>Record Electricity</span>
          </Button>
          <Button variant="primary" onClick={() => setSweepOpen(true)} className="gap-1.5 shadow-sm">
            <FileText className="w-3.5 h-3.5" />
            <span>Run Billing Sweep</span>
          </Button>
        </div>
      </div>

      {/* Financial Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="p-4 bg-accent-soft/10 border border-accent/20">
          <span className="caps-label text-accent-deep text-[10px]">Total Invoiced</span>
          <div className="text-2xl font-extrabold text-ink mt-1 font-mono">{formatMoney(totalInvoiced)}</div>
        </Card>
        <Card className="p-4 bg-good-bg/10 border border-good-text/20">
          <span className="caps-label text-good-text text-[10px]">Collections (Paid)</span>
          <div className="text-2xl font-extrabold text-ink mt-1 font-mono">{formatMoney(totalCollected)}</div>
        </Card>
        <Card className="p-4 bg-warn-bg/10 border border-warn-text/20">
          <span className="caps-label text-warn-text text-[10px]">Dues (Outstanding)</span>
          <div className="text-2xl font-extrabold text-ink mt-1 font-mono">{formatMoney(totalOutstanding)}</div>
        </Card>
        <Card className="p-4 bg-purple-500/10 border border-purple-500/20 cursor-pointer" onClick={() => setActiveTab("approvals")}>
          <span className="caps-label text-purple-700 text-[10px]">Pending Approvals</span>
          <div className="text-2xl font-extrabold text-purple-900 mt-1 font-mono flex items-center justify-between">
            <span>{pendingClaims.length}</span>
            {pendingClaims.length > 0 && (
              <span className="text-xs font-sans bg-purple-600 text-white px-2 py-0.5 rounded-full animate-pulse">
                Action Required
              </span>
            )}
          </div>
        </Card>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-line gap-4 text-xs font-bold">
        <button
          onClick={() => setActiveTab("invoices")}
          className={`pb-2.5 transition-all border-b-2 flex items-center gap-1.5 ${
            activeTab === "invoices"
              ? "border-accent text-accent"
              : "border-transparent text-ink-3 hover:text-ink"
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Invoices ({invoices?.length ?? 0})</span>
        </button>
        <button
          onClick={() => setActiveTab("approvals")}
          className={`pb-2.5 transition-all border-b-2 flex items-center gap-1.5 ${
            activeTab === "approvals"
              ? "border-accent text-accent"
              : "border-transparent text-ink-3 hover:text-ink"
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Payment Claims</span>
          {pendingClaims.length > 0 && (
            <span className="bg-purple-600 text-white text-[10px] px-1.5 py-0.2 rounded-full">
              {pendingClaims.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab("ledger")}
          className={`pb-2.5 transition-all border-b-2 flex items-center gap-1.5 ${
            activeTab === "ledger"
              ? "border-accent text-accent"
              : "border-transparent text-ink-3 hover:text-ink"
          }`}
        >
          <CreditCard className="w-3.5 h-3.5" />
          <span>Transaction Ledger ({allPayments?.length ?? 0})</span>
        </button>
        <button
          onClick={() => setActiveTab("cash_ledger")}
          className={`pb-2.5 transition-all border-b-2 flex items-center gap-1.5 ${
            activeTab === "cash_ledger"
              ? "border-accent text-accent"
              : "border-transparent text-ink-3 hover:text-ink"
          }`}
        >
          <Wallet className="w-3.5 h-3.5" />
          <span>Manager Cash Ledger</span>
        </button>
      </div>

      {/* TAB 1: INVOICES LIST */}
      {activeTab === "invoices" && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface p-3.5 rounded-xl border border-line">
            <div className="flex flex-wrap items-center gap-3">
              <div className="w-40">
                <Select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
                  <option value="">All Statuses</option>
                  <option value="sent">Sent / Unpaid</option>
                  <option value="paid">Paid</option>
                </Select>
              </div>
              <div className="w-40">
                <TextInput
                  type="month"
                  placeholder="Filter Month (YYYY-MM)"
                  value={filterMonth}
                  onChange={(e) => setFilterMonth(e.target.value)}
                  className="py-1.5 text-xs"
                />
              </div>
              {(filterStatus || filterMonth) && (
                <button
                  onClick={() => {
                    setFilterStatus("");
                    setFilterMonth("");
                  }}
                  className="text-xs text-crit-text hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>

          {loadingInvoices ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : !invoices || invoices.length === 0 ? (
            <Card className="p-8 text-center text-ink-3 text-xs">No invoices matching the current filters.</Card>
          ) : (
            <Card className="overflow-hidden border border-line">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-bg text-ink-2 border-b border-line uppercase tracking-wider text-[10px] font-bold">
                    <th className="p-3">Invoice #</th>
                    <th className="p-3">Resident</th>
                    <th className="p-3">Property / Room</th>
                    <th className="p-3">Period</th>
                    <th className="p-3">Amount</th>
                    <th className="p-3">Due Date</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-bg/20">
                      <td className="p-3 font-semibold font-mono text-ink">{inv.number}</td>
                      <td className="p-3 font-bold text-ink">{inv.tenant_name}</td>
                      <td className="p-3 text-ink-2">
                        {inv.property_name} (Rm {inv.room_number})
                      </td>
                      <td className="p-3 text-ink-2 font-mono">{inv.period_month}</td>
                      <td className="p-3 font-bold font-mono text-ink">{formatMoney(inv.amount_paise)}</td>
                      <td className="p-3 text-ink-2">{new Date(inv.due_date).toLocaleDateString()}</td>
                      <td className="p-3">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded font-bold text-[10px] ${
                            inv.status === "paid" ? "bg-good-bg/15 text-good-text" : "bg-warn-bg/15 text-warn-text"
                          }`}
                        >
                          {inv.status}
                        </span>
                      </td>
                      <td className="p-3 text-right space-x-2">
                        <Button
                          variant="secondary"
                          className="px-2 py-1 text-[10px]"
                          onClick={() => {
                            setSelectedInvoice(inv);
                            setDetailOpen(true);
                          }}
                        >
                          Details
                        </Button>
                        <Button
                          variant="secondary"
                          className="px-2 py-1 text-[10px] bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 gap-1"
                          onClick={() => {
                            const msg = `Hi ${inv.tenant_name}, your PG rent invoice for ${inv.period_month} of ${formatMoney(inv.amount_paise)} (${inv.property_name}, Rm ${inv.room_number}) is due on ${new Date(inv.due_date).toLocaleDateString("en-IN")}. Please pay online or via UPI.`;
                            openWhatsApp("", msg);
                          }}
                          title="Send WhatsApp Reminder"
                        >
                          <WhatsAppIcon className="w-3 h-3 text-emerald-600" />
                          <span>WhatsApp</span>
                        </Button>
                        {inv.status === "sent" && (
                          <Button
                            variant="secondary"
                            className="px-2 py-1 text-[10px] border-good-text/25 text-good-text hover:bg-good-bg/10"
                            onClick={() => {
                              setSelectedInvoice(inv);
                              setCashOpen(true);
                            }}
                          >
                            Collect Cash
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* TAB 2: PENDING APPROVALS */}
      {activeTab === "approvals" && (
        <div className="space-y-4">
          <div className="bg-bg/60 p-3 rounded-xl border border-line text-xs text-ink-2">
            Review offline bank transfers &amp; manual UPI claims submitted by residents from their portal.
          </div>

          {loadingPayments ? (
            <Skeleton className="h-24 w-full" />
          ) : pendingClaims.length === 0 ? (
            <EmptyState
              icon="✓"
              title="No pending payment claims"
              hint="All resident claims have been verified or settled via the online payment gateway."
            />
          ) : (
            <Card className="overflow-hidden border border-line">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-bg text-ink-2 border-b border-line uppercase tracking-wider text-[10px] font-bold">
                    <th className="p-3">Resident</th>
                    <th className="p-3">Property / Room</th>
                    <th className="p-3">Invoice #</th>
                    <th className="p-3">Claimed UTR / Ref</th>
                    <th className="p-3">Claim Date</th>
                    <th className="p-3">Amount</th>
                    <th className="p-3 text-right">Verification Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {pendingClaims.map((p) => (
                    <tr key={p.id} className="hover:bg-bg/20">
                      <td className="p-3 font-bold text-ink">{p.tenant_name}</td>
                      <td className="p-3 text-ink-2">{p.property_name} (Rm {p.room_number})</td>
                      <td className="p-3 font-mono text-ink">{p.invoice_number ?? "Invoice"}</td>
                      <td className="p-3 font-mono font-bold text-accent">
                        {p.utr ? p.utr : <span className="text-ink-3 italic">No UTR provided</span>}
                      </td>
                      <td className="p-3 text-ink-2">{p.paid_on ? new Date(p.paid_on).toLocaleDateString("en-IN") : "—"}</td>
                      <td className="p-3 font-extrabold font-mono text-ink">{formatMoney(p.amount_paise)}</td>
                      <td className="p-3 text-right space-x-2">
                        <Button
                          variant="secondary"
                          className="px-2.5 py-1 text-[11px] border-good-text/30 text-good-text hover:bg-good-bg/10 font-bold"
                          loading={verifyClaimMutation.isPending}
                          onClick={() => verifyClaimMutation.mutate(p.id)}
                        >
                          ✓ Verify &amp; Settle
                        </Button>
                        <Button
                          variant="danger"
                          className="px-2 py-1 text-[11px]"
                          loading={rejectClaimMutation.isPending}
                          onClick={() => {
                            if (confirm(`Reject payment claim of ${formatMoney(p.amount_paise)} from ${p.tenant_name}?`)) {
                              rejectClaimMutation.mutate(p.id);
                            }
                          }}
                        >
                          ✕ Reject
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* TAB 3: TRANSACTION LEDGER */}
      {activeTab === "ledger" && (
        <div className="space-y-4">
          <div className="bg-bg/60 p-3 rounded-xl border border-line text-xs text-ink-2">
            Complete transaction ledger across all payment channels: Online Gateway (UPI, Cards, NetBanking), Cash, and Direct Bank Transfers.
          </div>

          {loadingPayments ? (
            <Skeleton className="h-24 w-full" />
          ) : !allPayments || allPayments.length === 0 ? (
            <EmptyState
              icon="💳"
              title="No payment records found"
              hint="When payments are captured or verified, they will appear here in the real-time ledger."
            />
          ) : (
            <Card className="overflow-hidden border border-line">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-bg text-ink-2 border-b border-line uppercase tracking-wider text-[10px] font-bold">
                    <th className="p-3">Date</th>
                    <th className="p-3">Resident</th>
                    <th className="p-3">Invoice #</th>
                    <th className="p-3">Channel / Mode</th>
                    <th className="p-3">Gateway Ref / UTR</th>
                    <th className="p-3">Amount</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {allPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-bg/20">
                      <td className="p-3 text-ink-2 font-mono">
                        {p.paid_on ? new Date(p.paid_on).toLocaleDateString("en-IN") : "—"}
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-ink">{p.tenant_name}</div>
                        <div className="text-[10px] text-ink-3">{p.property_name} (Rm {p.room_number})</div>
                      </td>
                      <td className="p-3 font-mono text-ink">{p.invoice_number ?? "Invoice"}</td>
                      <td className="p-3 font-semibold uppercase text-ink">
                        {p.mode === "upi" ? "⚡ UPI / QR" : p.mode === "bank" ? "🏛 Bank/Card" : "💵 Cash"}
                      </td>
                      <td className="p-3 font-mono text-xs text-ink-2 max-w-[200px] truncate" title={p.utr ?? ""}>
                        {p.utr ? p.utr : "—"}
                      </td>
                      <td className="p-3 font-extrabold font-mono text-ink">{formatMoney(p.amount_paise)}</td>
                      <td className="p-3 text-center">
                        <StatusPill status={p.status} />
                      </td>
                      <td className="p-3 text-right">
                        {p.status === "verified" && (
                          <Button
                            variant="secondary"
                            size="sm"
                            className="px-2 py-1 text-[10px] bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 gap-1"
                            onClick={() => {
                              const msg = `Hi ${p.tenant_name}, thank you! We have verified your rent payment of ${formatMoney(p.amount_paise)} for invoice ${p.invoice_number ?? ""}. Your official GST receipt is recorded.`;
                              openWhatsApp("", msg);
                            }}
                            title="Send WhatsApp Receipt"
                          >
                            <WhatsAppIcon className="w-3 h-3 text-emerald-600" />
                            <span>WhatsApp Receipt</span>
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>
      )}

      {/* TAB 4: MANAGER CASH-IN-HAND LEDGER */}
      {activeTab === "cash_ledger" && (
        <ManagerCashLedgerTab isOwner={!isManager} />
      )}

      {/* Sweep Modal */}
      <Modal open={sweepOpen} onClose={() => setSweepOpen(false)} title="Trigger Billing Sweep">
        <div className="space-y-4">
          <p className="text-xs text-ink-2">
            This will scan all active residents and generate monthly rent invoices (including GST and sub-meter splits if recorded) for the chosen month.
          </p>
          <Field label="Billing Month">
            <TextInput
              type="month"
              value={sweepMonth}
              onChange={(e) => setSweepMonth(e.target.value)}
              required
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSweepOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => runSweepMutation.mutate()}
              loading={runSweepMutation.isPending}
            >
              Generate Invoices
            </Button>
          </div>
        </div>
      </Modal>

      {/* Electricity Modal */}
      <Modal open={elecOpen} onClose={() => setElecOpen(false)} title="Record Electricity Reading">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            recordElecMutation.mutate();
          }}
          className="space-y-4"
        >
          <Field label="Select Property">
            <Select
              value={selectedPropertyId}
              onChange={(e) => {
                setSelectedPropertyId(e.target.value);
                setSelectedRoomId("");
              }}
              required
            >
              <option value="">-- Choose Property --</option>
              {properties?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Select Room">
            <Select
              value={selectedRoomId}
              onChange={(e) => setSelectedRoomId(e.target.value)}
              required
              disabled={!selectedPropertyId}
            >
              <option value="">-- Choose Room --</option>
              {rooms?.map((rm: any) => (
                <option key={rm.id} value={rm.id}>
                  Room {rm.number} ({rm.floor})
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Billing Month">
            <TextInput
              type="month"
              value={elecMonth}
              onChange={(e) => setElecMonth(e.target.value)}
              required
            />
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Previous Reading (kWh)">
              <TextInput
                type="number"
                step="any"
                value={prevReading}
                onChange={(e) => setPrevReading(e.target.value)}
                placeholder="e.g. 1040.2"
                required
              />
            </Field>
            <Field label="Current Reading (kWh)">
              <TextInput
                type="number"
                step="any"
                value={currReading}
                onChange={(e) => setCurrReading(e.target.value)}
                placeholder="e.g. 1120.5"
                required
              />
            </Field>
          </div>

          <Field label="Rate per unit (₹)">
            <TextInput
              type="number"
              step="any"
              value={ratePerUnit}
              onChange={(e) => setRatePerUnit(e.target.value)}
              placeholder="e.g. 10"
              required
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setElecOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={recordElecMutation.isPending}>
              Save Reading
            </Button>
          </div>
        </form>
      </Modal>

      {/* Collect Cash Modal */}
      <Modal open={cashOpen} onClose={() => setCashOpen(false)} title="Record Cash Payment">
        <div className="space-y-4">
          <p className="text-xs text-ink-2">
            Are you sure you want to record cash payment of{" "}
            <span className="font-bold text-ink">{selectedInvoice && formatMoney(selectedInvoice.amount_paise)}</span> for{" "}
            <span className="font-bold text-ink">{selectedInvoice?.tenant_name}</span>? This will instantly settle the invoice dues.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCashOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              className="bg-good-bg hover:bg-good-bg/90 border-none text-white"
              onClick={() => selectedInvoice && recordCashMutation.mutate(selectedInvoice.id)}
              loading={recordCashMutation.isPending}
            >
              Confirm Cash Received
            </Button>
          </div>
        </div>
      </Modal>

      {/* Details Modal */}
      <Modal open={detailOpen} onClose={() => setDetailOpen(false)} title="Invoice Details">
        {selectedInvoice && (
          <div className="space-y-4 text-xs">
            <div className="flex justify-between items-center border-b border-line pb-3">
              <div>
                <div className="font-bold text-sm text-ink">{selectedInvoice.number}</div>
                <div className="text-ink-3">Period: {selectedInvoice.period_month}</div>
              </div>
              <div className="text-right">
                <div className="font-bold font-mono text-base text-ink">{formatMoney(selectedInvoice.amount_paise)}</div>
                <span className={`inline-block px-1.5 py-0.5 rounded font-bold text-[10px] mt-1 ${
                  selectedInvoice.status === "paid" ? "bg-good-bg/15 text-good-text" : "bg-warn-bg/15 text-warn-text"
                }`}>
                  {selectedInvoice.status}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 bg-bg p-3 rounded-lg">
              <div>
                <span className="caps-label block">Tenant</span>
                <span className="font-bold text-ink">{selectedInvoice.tenant_name}</span>
              </div>
              <div>
                <span className="caps-label block">Property &amp; Room</span>
                <span className="font-bold text-ink">{selectedInvoice.property_name} (Rm {selectedInvoice.room_number})</span>
              </div>
            </div>

            <div className="space-y-2">
              <span className="caps-label block border-b border-line pb-1">Line Items</span>
              <div className="space-y-1 divide-y divide-line">
                {selectedInvoice.line_items?.map((item, idx) => (
                  <div key={idx} className="flex justify-between py-2 items-center">
                    <div>
                      <div className="font-bold text-ink">{item.label}</div>
                      {item.note && <div className="text-[10px] text-ink-3">{item.note}</div>}
                    </div>
                    <div className="font-bold font-mono text-ink">{formatMoney(item.amount_paise)}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-line pt-3">
              <Button variant="secondary" onClick={() => setDetailOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Cash QR & 4-Digit OTP Scanner Modal */}
      <CashQrScannerModal
        open={qrScannerOpen}
        onClose={() => setQrScannerOpen(false)}
        onVerified={() => {
          qc.invalidateQueries({ queryKey: ["invoices"] });
          qc.invalidateQueries({ queryKey: ["payments"] });
          qc.invalidateQueries({ queryKey: ["cash-ledger"] });
        }}
      />
    </div>
  );
}
