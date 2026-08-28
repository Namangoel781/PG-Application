"use client";

import { useState, useMemo, useEffect } from "react";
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
  Zap,
  FileText,
  Camera,
  Wallet,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CalendarRange,
  X,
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
  tenant_phone?: string | null;
  payment_mode?: "upi" | "cash" | "bank" | "gateway" | null;
  paid_on?: string | null;
  collected_by_name?: string | null;
  room_number: string;
  property_name: string;
  line_items: Array<{ label: string; amount_paise: number; note: string }>;
}

export default function BillingPage() {
  const { me } = useAuth();
  const qc = useQueryClient();
  const { push } = useToast();
  const isManager = me?.role === "property_manager";

  // Active view tab: 'invoices' | 'ledger' | 'cash_ledger'
  const [activeTab, setActiveTab] = useState<"invoices" | "ledger" | "cash_ledger">("invoices");

  // Modals state
  const [sweepOpen, setSweepOpen] = useState(false);
  const [elecOpen, setElecOpen] = useState(false);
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

  // Invoice Filters & Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Invoice Pagination state
  const [invoicePage, setInvoicePage] = useState(1);
  const [invoicePageSize, setInvoicePageSize] = useState(10);

  // Transaction Ledger Filters & Pagination
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [ledgerMode, setLedgerMode] = useState("");
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerPageSize, setLedgerPageSize] = useState(10);

  // Reset page when filters change
  useEffect(() => {
    setInvoicePage(1);
  }, [searchQuery, filterStatus, startDate, endDate, invoicePageSize]);

  useEffect(() => {
    setLedgerPage(1);
  }, [ledgerSearch, ledgerMode, ledgerPageSize]);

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
    queryKey: ["invoices", filterStatus],
    queryFn: () => {
      const params = new URLSearchParams();
      if (filterStatus) params.append("status_filter", filterStatus);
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

  const recordCashDirectMutation = useMutation({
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
      qc.invalidateQueries({ queryKey: ["invoices"] });
      qc.invalidateQueries({ queryKey: ["payments"] });
      qc.invalidateQueries({ queryKey: ["cash-ledger"] });
      push("✓ Cash payment recorded & invoice marked paid!");
      setDetailOpen(false);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Calculations for overview stats
  const totalInvoiced = invoices?.reduce((acc, inv) => acc + inv.amount_paise, 0) || 0;
  const totalCollected =
    invoices?.filter((inv) => inv.status === "paid").reduce((acc, inv) => acc + inv.amount_paise, 0) || 0;
  const totalOutstanding = totalInvoiced - totalCollected;

  // Filtered and Paginated Invoices
  const filteredInvoices = useMemo(() => {
    const uniqueInvoices = Array.from(new Map((invoices || []).map((inv) => [inv.id, inv])).values());
    return uniqueInvoices.filter((inv) => {
      // Status filter
      if (filterStatus && inv.status !== filterStatus) return false;
      // Due date range filter
      if (startDate && inv.due_date < startDate) return false;
      if (endDate && inv.due_date > endDate) return false;
      // Search query (tenant name, room number, invoice number, property)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchTenant = inv.tenant_name?.toLowerCase().includes(q);
        const matchRoom = inv.room_number?.toLowerCase().includes(q);
        const matchNumber = inv.number?.toLowerCase().includes(q);
        const matchProp = inv.property_name?.toLowerCase().includes(q);
        if (!matchTenant && !matchRoom && !matchNumber && !matchProp) return false;
      }
      return true;
    });
  }, [invoices, filterStatus, startDate, endDate, searchQuery]);

  const totalInvoicePages = Math.ceil(filteredInvoices.length / invoicePageSize) || 1;
  const safeInvoicePage = Math.min(invoicePage, totalInvoicePages);
  const paginatedInvoices = useMemo(() => {
    const start = (safeInvoicePage - 1) * invoicePageSize;
    return filteredInvoices.slice(start, start + invoicePageSize);
  }, [filteredInvoices, safeInvoicePage, invoicePageSize]);

  // Filtered and Paginated Ledger Payments
  const filteredPayments = useMemo(() => {
    const uniquePayments = Array.from(
      new Map(
        (allPayments || []).map((p) => [
          p.invoice_id ? `inv_${p.invoice_id}` : p.id,
          p,
        ])
      ).values()
    );
    return uniquePayments.filter((p) => {
      if (ledgerMode && p.mode !== ledgerMode) return false;
      if (ledgerSearch.trim()) {
        const q = ledgerSearch.toLowerCase().trim();
        const matchTenant = p.tenant_name?.toLowerCase().includes(q);
        const matchRoom = p.room_number?.toLowerCase().includes(q);
        const matchInvoice = p.invoice_number?.toLowerCase().includes(q);
        const matchUtr = p.utr?.toLowerCase().includes(q);
        if (!matchTenant && !matchRoom && !matchInvoice && !matchUtr) return false;
      }
      return true;
    });
  }, [allPayments, ledgerMode, ledgerSearch]);

  const totalLedgerPages = Math.ceil(filteredPayments.length / ledgerPageSize) || 1;
  const safeLedgerPage = Math.min(ledgerPage, totalLedgerPages);
  const paginatedPayments = useMemo(() => {
    const start = (safeLedgerPage - 1) * ledgerPageSize;
    return filteredPayments.slice(start, start + ledgerPageSize);
  }, [filteredPayments, safeLedgerPage, ledgerPageSize]);

  const hasActiveInvoiceFilters = Boolean(
    searchQuery || filterStatus || startDate || endDate
  );

  const clearInvoiceFilters = () => {
    setSearchQuery("");
    setFilterStatus("");
    setStartDate("");
    setEndDate("");
  };

  const renderPaymentModeBadge = (inv: InvoiceItem) => {
    if (inv.status !== "paid") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-300 shadow-2xs">
          ⏳ Unpaid / Pending
        </span>
      );
    }
    const mode = inv.payment_mode;
    if (mode === "upi" || mode === "gateway") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200 shadow-2xs">
          ⚡ UPI / Online
        </span>
      );
    }
    if (mode === "cash") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300 shadow-2xs">
          💵 Cash
        </span>
      );
    }
    if (mode === "bank") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 shadow-2xs">
          🏛 Bank Transfer
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        ✓ Paid
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-ink">Rent Bills &amp; Payments</h1>
          <p className="text-xs text-ink-2">Create monthly bills, record cash or UPI payments, and track unpaid rent.</p>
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
            <span>Add Electricity Bill</span>
          </Button>
          <Button variant="primary" onClick={() => setSweepOpen(true)} className="gap-1.5 shadow-sm">
            <FileText className="w-3.5 h-3.5" />
            <span>Create Monthly Bills</span>
          </Button>
        </div>
      </div>

      {/* Financial Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 bg-accent-soft/10 border border-accent/20">
          <span className="caps-label text-accent-deep text-[10px]">Total Billed</span>
          <div className="text-2xl font-extrabold text-ink mt-1 font-mono">{formatMoney(totalInvoiced)}</div>
        </Card>
        <Card className="p-4 bg-good-bg/10 border border-good-text/20">
          <span className="caps-label text-good-text text-[10px]">Total Collected</span>
          <div className="text-2xl font-extrabold text-ink mt-1 font-mono">{formatMoney(totalCollected)}</div>
        </Card>
        <Card className="p-4 bg-warn-bg/10 border border-warn-text/20">
          <span className="caps-label text-warn-text text-[10px]">Pending Dues</span>
          <div className="text-2xl font-extrabold text-ink mt-1 font-mono">{formatMoney(totalOutstanding)}</div>
        </Card>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-line gap-2 text-xs font-bold pt-1 overflow-x-auto no-scrollbar flex-nowrap">
        <button
          onClick={() => setActiveTab("invoices")}
          className={`pb-2.5 px-3 pt-1.5 transition-all border-b-2 flex items-center gap-2 rounded-t-lg shrink-0 cursor-pointer ${
            activeTab === "invoices"
              ? "border-accent text-accent-deep bg-accent-soft/40 font-extrabold"
              : "border-transparent text-ink hover:text-ink-deep hover:bg-bg/80 font-bold"
          }`}
        >
          <FileText className="w-4 h-4 text-accent" />
          <span>Bills ({invoices?.length ?? 0})</span>
        </button>
        <button
          onClick={() => setActiveTab("ledger")}
          className={`pb-2.5 px-3 pt-1.5 transition-all border-b-2 flex items-center gap-2 rounded-t-lg shrink-0 cursor-pointer ${
            activeTab === "ledger"
              ? "border-accent text-accent-deep bg-accent-soft/40 font-extrabold"
              : "border-transparent text-ink hover:text-ink-deep hover:bg-bg/80 font-bold"
          }`}
        >
          <CreditCard className="w-4 h-4 text-ink-2" />
          <span>Payment History ({filteredPayments.length})</span>
        </button>
        <button
          onClick={() => setActiveTab("cash_ledger")}
          className={`pb-2.5 px-3 pt-1.5 transition-all border-b-2 flex items-center gap-2 rounded-t-lg shrink-0 cursor-pointer ${
            activeTab === "cash_ledger"
              ? "border-accent text-accent-deep bg-accent-soft/40 font-extrabold"
              : "border-transparent text-ink-2 hover:text-ink hover:bg-bg/80 font-bold"
          }`}
        >
          <Wallet className="w-4 h-4 text-amber-700" />
          <span>Cash in Hand</span>
        </button>
      </div>

      {/* TAB 1: INVOICES LIST WITH FILTERS & PAGINATION */}
      {activeTab === "invoices" && (
        <div className="space-y-4">
          {/* Single-Line Filter Bar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 bg-surface p-2.5 rounded-xl border border-line">
            <div className="flex flex-wrap lg:flex-nowrap items-center gap-2.5 flex-1 min-w-0">
              {/* Search resident / room / invoice */}
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
                <input
                  type="text"
                  placeholder="Search resident, room # or invoice #..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-7 py-1.5 text-xs bg-bg/50 border border-line rounded-lg text-ink focus:outline-none focus:border-accent"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Status Filter */}
              <div className="w-36 shrink-0">
                <Select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
                  <option value="">All Statuses</option>
                  <option value="paid">✓ Paid</option>
                  <option value="sent">⌛ Sent / Unpaid</option>
                  <option value="overdue">⚠️ Overdue</option>
                  <option value="draft">Draft</option>
                </Select>
              </div>

              {/* Due Date Range Filter */}
              <div className="flex items-center gap-1.5 shrink-0 bg-bg/60 border border-line rounded-lg px-2.5 py-1 text-xs text-ink-2">
                <CalendarRange className="w-3.5 h-3.5 text-ink-3 shrink-0" />
                <span className="text-[11px] text-ink-3 whitespace-nowrap">Due:</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="bg-transparent border-0 text-xs text-ink p-0 focus:outline-none w-[112px]"
                  title="From Due Date"
                />
                <span className="text-ink-3 text-[10px]">to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="bg-transparent border-0 text-xs text-ink p-0 focus:outline-none w-[112px]"
                  title="To Due Date"
                />
              </div>

              {hasActiveInvoiceFilters && (
                <button
                  onClick={clearInvoiceFilters}
                  className="text-xs text-crit-text font-semibold hover:underline flex items-center gap-1 shrink-0 px-2 py-1 rounded hover:bg-crit-bg/10"
                  title="Clear all filters"
                >
                  <X className="w-3 h-3" /> Clear
                </button>
              )}
            </div>
          </div>

          {loadingInvoices ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : filteredInvoices.length === 0 ? (
            <Card className="p-8 text-center text-ink-3 text-xs">
              {hasActiveInvoiceFilters
                ? "No invoices match the selected search and filter criteria."
                : "No invoices found. Generate new invoices using Run Billing Sweep."}
            </Card>
          ) : (
            <Card className="overflow-hidden border border-line">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-bg text-ink-2 border-b border-line uppercase tracking-wider text-[10px] font-bold">
                      <th className="p-3">Bill #</th>
                      <th className="p-3">Tenant</th>
                      <th className="p-3">PG &amp; Room</th>
                      <th className="p-3">Month</th>
                      <th className="p-3">Amount</th>
                      <th className="p-3">Due Date</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Payment Mode</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {paginatedInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-bg/20 transition-colors">
                        <td className="p-3 font-semibold font-mono text-ink">{inv.number}</td>
                        <td className="p-3">
                          <div className="font-bold text-ink">{inv.tenant_name}</div>
                          {inv.tenant_phone && (
                            <div className="text-[10px] text-ink-3 font-mono">{inv.tenant_phone}</div>
                          )}
                        </td>
                        <td className="p-3 text-ink-2">
                          {inv.property_name} (Rm {inv.room_number})
                        </td>
                        <td className="p-3 text-ink-2 font-mono">{inv.period_month}</td>
                        <td className="p-3 font-bold font-mono text-ink">{formatMoney(inv.amount_paise)}</td>
                        <td className="p-3 text-ink-2">{new Date(inv.due_date).toLocaleDateString()}</td>
                        <td className="p-3">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded font-bold text-[10px] ${inv.status === "paid" ? "bg-good-bg/15 text-good-text" : "bg-warn-bg/15 text-warn-text"
                              }`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="p-3">
                          {renderPaymentModeBadge(inv)}
                        </td>
                        <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                          <Button
                            variant="secondary"
                            size="sm"
                            className="px-2.5 py-1 text-xs font-semibold text-ink"
                            onClick={() => {
                              setSelectedInvoice(inv);
                              setDetailOpen(true);
                            }}
                          >
                            Details
                          </Button>
                          <Button
                            variant="whatsapp"
                            size="sm"
                            className="px-2.5 py-1 text-xs gap-1.5 font-bold"
                            onClick={() => {
                              const msg =
                                inv.status === "paid"
                                  ? `Hi ${inv.tenant_name}, thank you! Your PG rent payment of ${formatMoney(inv.amount_paise)} for ${inv.period_month} (${inv.property_name}, Rm ${inv.room_number}) has been recorded as PAID. Official receipt is available in your resident portal.`
                                  : `Hi ${inv.tenant_name}, your PG rent invoice for ${inv.period_month} of ${formatMoney(inv.amount_paise)} (${inv.property_name}, Rm ${inv.room_number}) is due on ${new Date(inv.due_date).toLocaleDateString("en-IN")}. Please pay online or via UPI.`;
                              openWhatsApp(inv.tenant_phone || "", msg);
                            }}
                            title={inv.status === "paid" ? "Send WhatsApp Payment Receipt" : "Send WhatsApp Due Reminder"}
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5 text-white" />
                            <span>{inv.status === "paid" ? "WhatsApp Receipt" : "WhatsApp"}</span>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Lazy Loaded Pagination Controls */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 bg-bg/40 border-t border-line text-xs">
                <div className="flex items-center gap-3 text-ink-3">
                  <span>
                    Showing{" "}
                    <strong>
                      {(safeInvoicePage - 1) * invoicePageSize + 1}–
                      {Math.min(safeInvoicePage * invoicePageSize, filteredInvoices.length)}
                    </strong>{" "}
                    of <strong>{filteredInvoices.length}</strong> invoices
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px]">Rows:</span>
                    <select
                      value={invoicePageSize}
                      onChange={(e) => setInvoicePageSize(Number(e.target.value))}
                      className="bg-surface border border-line rounded px-1.5 py-0.5 text-xs text-ink"
                    >
                      <option value={10}>10</option>
                      <option value={25}>25</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setInvoicePage(1)}
                    disabled={safeInvoicePage <= 1}
                    className="p-1 rounded hover:bg-bg disabled:opacity-30 disabled:cursor-not-allowed text-ink"
                    title="First page"
                  >
                    <ChevronsLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setInvoicePage((p) => Math.max(1, p - 1))}
                    disabled={safeInvoicePage <= 1}
                    className="p-1 rounded hover:bg-bg disabled:opacity-30 disabled:cursor-not-allowed text-ink"
                    title="Previous page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <span className="px-2 font-mono text-[11px] font-semibold text-ink">
                    Page {safeInvoicePage} of {totalInvoicePages}
                  </span>

                  <button
                    onClick={() => setInvoicePage((p) => Math.min(totalInvoicePages, p + 1))}
                    disabled={safeInvoicePage >= totalInvoicePages}
                    className="p-1 rounded hover:bg-bg disabled:opacity-30 disabled:cursor-not-allowed text-ink"
                    title="Next page"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setInvoicePage(totalInvoicePages)}
                    disabled={safeInvoicePage >= totalInvoicePages}
                    className="p-1 rounded hover:bg-bg disabled:opacity-30 disabled:cursor-not-allowed text-ink"
                    title="Last page"
                  >
                    <ChevronsRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* TAB 2: TRANSACTION LEDGER WITH SEARCH & PAGINATION */}
      {activeTab === "ledger" && (
        <div className="space-y-4">
          {/* Ledger Search Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface p-3 rounded-xl border border-line">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
              <input
                type="text"
                placeholder="Search transactions by resident, room, invoice, or UTR..."
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-bg/50 border border-line rounded-lg text-ink focus:outline-none focus:border-accent"
              />
            </div>
            <div className="w-40">
              <Select value={ledgerMode} onChange={(e) => setLedgerMode(e.target.value)}>
                <option value="">All Payment Modes</option>
                <option value="upi">⚡ UPI / Gateway</option>
                <option value="cash">💵 Cash</option>
                <option value="bank">🏛 Bank / Card</option>
              </Select>
            </div>
          </div>

          {loadingPayments ? (
            <Skeleton className="h-24 w-full" />
          ) : filteredPayments.length === 0 ? (
            <EmptyState
              icon="💳"
              title="No payment records found"
              hint="When payments are captured or verified, they will appear here in the real-time ledger."
            />
          ) : (
            <Card className="overflow-hidden border border-line">
              <div className="overflow-x-auto">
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
                    {paginatedPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-bg/20 transition-colors">
                        <td className="p-3 text-ink-2 font-mono">
                          {p.paid_on ? new Date(p.paid_on).toLocaleDateString("en-IN") : "—"}
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-ink">{p.tenant_name}</div>
                          <div className="text-[10px] text-ink-3">{p.property_name} (Rm {p.room_number})</div>
                        </td>
                        <td className="p-3 font-mono text-ink">{p.invoice_number ?? "Invoice"}</td>
                        <td className="p-3 font-semibold uppercase text-ink">
                          {p.mode === "upi" ? (
                            <span className="text-purple-700 font-bold">⚡ UPI / QR</span>
                          ) : p.mode === "bank" ? (
                            <span className="text-blue-700 font-bold">🏛 Bank/Card</span>
                          ) : (
                            <span className="text-amber-800 font-bold">💵 Cash</span>
                          )}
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
                              className="px-2.5 py-1 text-[11px] font-bold bg-emerald-100 text-emerald-950 border border-emerald-400 hover:bg-emerald-200 gap-1.5 shadow-2xs"
                              onClick={() => {
                                const msg = `Hi ${p.tenant_name}, thank you! We have verified your rent payment of ${formatMoney(p.amount_paise)} for invoice ${p.invoice_number ?? ""}. Your official GST receipt is recorded.`;
                                openWhatsApp(p.tenant_phone || "", msg);
                              }}
                              title="Send WhatsApp Receipt"
                            >
                              <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-700" />
                              <span>WhatsApp Receipt</span>
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Ledger Pagination */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 bg-bg/40 border-t border-line text-xs">
                <div className="flex items-center gap-3 text-ink-3">
                  <span>
                    Showing{" "}
                    <strong>
                      {(safeLedgerPage - 1) * ledgerPageSize + 1}–
                      {Math.min(safeLedgerPage * ledgerPageSize, filteredPayments.length)}
                    </strong>{" "}
                    of <strong>{filteredPayments.length}</strong> payments
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setLedgerPage((p) => Math.max(1, p - 1))}
                    disabled={safeLedgerPage <= 1}
                    className="p-1 rounded hover:bg-bg disabled:opacity-30 disabled:cursor-not-allowed text-ink"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="px-2 font-mono text-[11px] font-semibold text-ink">
                    Page {safeLedgerPage} of {totalLedgerPages}
                  </span>
                  <button
                    onClick={() => setLedgerPage((p) => Math.min(totalLedgerPages, p + 1))}
                    disabled={safeLedgerPage >= totalLedgerPages}
                    className="p-1 rounded hover:bg-bg disabled:opacity-30 disabled:cursor-not-allowed text-ink"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* TAB 3: MANAGER CASH-IN-HAND LEDGER */}
      {activeTab === "cash_ledger" && (
        <ManagerCashLedgerTab isOwner={!isManager} />
      )}

      {/* Sweep Modal */}
      <Modal open={sweepOpen} onClose={() => setSweepOpen(false)} title="Create Monthly Bills">
        <div className="space-y-4">
          <p className="text-xs text-ink-2">
            This will generate rent bills for all active tenants for the selected month (including electricity charges if recorded).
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
              Generate Bills
            </Button>
          </div>
        </div>
      </Modal>

      {/* Electricity Modal */}
      <Modal open={elecOpen} onClose={() => setElecOpen(false)} title="Add Electricity Meter Reading">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            recordElecMutation.mutate();
          }}
          className="space-y-4"
        >
          <Field label="Select PG">
            <Select
              value={selectedPropertyId}
              onChange={(e) => {
                setSelectedPropertyId(e.target.value);
                setSelectedRoomId("");
              }}
              required
            >
              <option value="">-- Choose PG --</option>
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
            <Field label="Previous Reading (Units / kWh)">
              <TextInput
                type="number"
                step="any"
                value={prevReading}
                onChange={(e) => setPrevReading(e.target.value)}
                placeholder="e.g. 1040.2"
                required
              />
            </Field>
            <Field label="Current Reading (Units / kWh)">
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

          <Field label="Rate Per Unit (₹)">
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
                <span className={`inline-block px-1.5 py-0.5 rounded font-bold text-[10px] mt-1 ${selectedInvoice.status === "paid" ? "bg-good-bg/15 text-good-text" : "bg-warn-bg/15 text-warn-text"
                  }`}>
                  {selectedInvoice.status}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 bg-bg p-3 rounded-lg">
              <div>
                <span className="caps-label block">Tenant</span>
                <span className="font-bold text-ink">{selectedInvoice.tenant_name}</span>
                {selectedInvoice.tenant_phone && (
                  <span className="text-[10px] text-ink-3 font-mono block">{selectedInvoice.tenant_phone}</span>
                )}
              </div>
              <div>
                <span className="caps-label block">Property &amp; Room</span>
                <span className="font-bold text-ink">{selectedInvoice.property_name} (Rm {selectedInvoice.room_number})</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-bg/50 p-3 rounded-lg border border-line">
              <div>
                <span className="caps-label block text-[10px] text-ink-3">Payment Method</span>
                <div className="mt-1">{renderPaymentModeBadge(selectedInvoice)}</div>
              </div>
              <div>
                <span className="caps-label block text-[10px] text-ink-3">Paid Date</span>
                <span className="font-mono text-ink font-semibold text-xs mt-1 block">
                  {selectedInvoice.paid_on ? new Date(selectedInvoice.paid_on).toLocaleDateString("en-IN") : "—"}
                </span>
              </div>
              <div>
                <span className="caps-label block text-[10px] text-ink-3">
                  {selectedInvoice.payment_mode === "cash" ? "Cash Collected By" : "Settled / Handled By"}
                </span>
                <span className="font-bold text-ink text-xs mt-1 block">
                  {selectedInvoice.collected_by_name
                    ? selectedInvoice.collected_by_name
                    : selectedInvoice.status === "paid"
                    ? selectedInvoice.payment_mode === "cash"
                      ? "Staff / Property Manager"
                      : "Online Payment Gateway"
                    : "—"}
                </span>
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

            <div className="flex flex-wrap justify-between items-center gap-2 border-t border-line pt-3">
              <div className="flex items-center gap-2">
                <Button
                  variant="whatsapp"
                  size="sm"
                  className="px-2.5 py-1 text-xs gap-1.5 font-bold"
                  onClick={() => {
                    const msg =
                      selectedInvoice.status === "paid"
                        ? `Hi ${selectedInvoice.tenant_name}, thank you! Your PG rent payment of ${formatMoney(selectedInvoice.amount_paise)} for ${selectedInvoice.period_month} (${selectedInvoice.property_name}, Rm ${selectedInvoice.room_number}) has been recorded as PAID. Official receipt is available in your resident portal.`
                        : `Hi ${selectedInvoice.tenant_name}, your PG rent invoice for ${selectedInvoice.period_month} of ${formatMoney(selectedInvoice.amount_paise)} (${selectedInvoice.property_name}, Rm ${selectedInvoice.room_number}) is due on ${new Date(selectedInvoice.due_date).toLocaleDateString("en-IN")}. Please pay online or via UPI.`;
                    openWhatsApp(selectedInvoice.tenant_phone || "", msg);
                  }}
                >
                  <WhatsAppIcon className="w-3.5 h-3.5 text-white" />
                  <span>{selectedInvoice.status === "paid" ? "Send Paid Receipt" : "Send WhatsApp Notice"}</span>
                </Button>

                {selectedInvoice.status !== "paid" && (
                  <Button
                    variant="primary"
                    size="sm"
                    className="px-2.5 py-1 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white gap-1.5"
                    loading={recordCashDirectMutation.isPending}
                    onClick={() => {
                      if (
                        confirm(
                          `Record cash payment of ${formatMoney(
                            selectedInvoice.amount_paise
                          )} from ${selectedInvoice.tenant_name}?`
                        )
                      ) {
                        recordCashDirectMutation.mutate(selectedInvoice.id);
                      }
                    }}
                  >
                    <span>💵 Record Cash Received</span>
                  </Button>
                )}
              </div>
              <Button variant="secondary" size="sm" onClick={() => setDetailOpen(false)}>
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
