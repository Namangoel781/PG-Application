"use client";

import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, TextInput } from "@/components/ui/Field";
import { Skeleton, EmptyState } from "@/components/ui/Misc";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import {
  Wallet,
  ArrowDownRight,
  CheckCircle2,
  User,
  ShieldCheck,
  Building,
  HelpCircle,
  Search,
  ArrowRight,
  Banknote,
  Receipt,
  History,
} from "lucide-react";

interface ManagerSummary {
  manager_id: string;
  manager_name: string;
  email: string;
  phone: string;
  property_name?: string | null;
  total_collected_paise: number;
  total_settled_paise: number;
  cash_in_hand_paise: number;
}

interface CashLedgerResponse {
  manager_summaries: ManagerSummary[];
  total_unsettled_cash_paise: number;
  owner_direct_collected_paise?: number;
  total_collected_cash_paise?: number;
  total_settled_cash_paise?: number;
  recent_settlements: Array<{
    id: string;
    managerUserId: string;
    managerName?: string | null;
    amountPaise: number;
    notes: string | null;
    settledAt: string;
  }>;
  recent_cash_collections: Array<{
    id: string;
    amountPaise: number;
    paidOn: string;
    verifiedByUserId: string;
    collectorName?: string | null;
    createdAt: string;
    invoiceNumber?: string | null;
    tenantName?: string | null;
    roomNumber?: string | null;
    propertyName?: string | null;
  }>;
}

interface Props {
  isOwner: boolean;
}

export function ManagerCashLedgerTab({ isOwner }: Props) {
  const { push } = useToast();
  const qc = useQueryClient();

  const [showHowItWorks, setShowHowItWorks] = useState(true);
  const [historyTab, setHistoryTab] = useState<"handovers" | "collections">("handovers");
  const [historySearch, setHistorySearch] = useState("");

  const [settleModalOpen, setSettleModalOpen] = useState(false);
  const [selectedManager, setSelectedManager] = useState<ManagerSummary | null>(null);
  const [settleAmount, setSettleAmount] = useState<string>("");
  const [settleNotes, setSettleNotes] = useState<string>("");

  const { data: ledger, isLoading } = useQuery({
    queryKey: ["cash-ledger"],
    queryFn: () => api<CashLedgerResponse>("/payments/cash-ledger"),
  });

  const settleMutation = useMutation({
    mutationFn: async (payload: {
      manager_user_id: string;
      amount_paise: number;
      notes?: string;
    }) => {
      return api("/payments/cash-ledger", {
        method: "POST",
        body: payload,
      });
    },
    onSuccess: () => {
      push(
        `✓ Cash deposit of ₹${(Number(settleAmount) || 0).toLocaleString("en-IN")} accepted & settled!`
      );
      qc.invalidateQueries({ queryKey: ["cash-ledger"] });
      setSettleModalOpen(false);
      setSelectedManager(null);
      setSettleAmount("");
      setSettleNotes("");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const handleOpenSettle = (mgr: ManagerSummary) => {
    setSelectedManager(mgr);
    setSettleAmount((mgr.cash_in_hand_paise / 100).toString());
    setSettleNotes(`Weekly physical cash handover from ${mgr.manager_name}`);
    setSettleModalOpen(true);
  };

  const handleSettleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedManager) return;
    const amountPaise = Math.round(Number(settleAmount) * 100);
    if (isNaN(amountPaise) || amountPaise <= 0) {
      push("Please enter a valid positive amount", "error");
      return;
    }

    settleMutation.mutate({
      manager_user_id: selectedManager.manager_id,
      amount_paise: amountPaise,
      notes: settleNotes || undefined,
    });
  };

  const summaries = ledger?.manager_summaries || [];
  const totalUnsettled = ledger?.total_unsettled_cash_paise || 0;
  const totalCollected = ledger?.total_collected_cash_paise ?? summaries.reduce((acc, m) => acc + m.total_collected_paise, 0);
  const totalSettled = ledger?.total_settled_cash_paise ?? summaries.reduce((acc, m) => acc + m.total_settled_paise, 0);

  // Filtered Handover History
  const filteredSettlements = useMemo(() => {
    const list = ledger?.recent_settlements || [];
    if (!historySearch.trim()) return list;
    const q = historySearch.toLowerCase().trim();
    return list.filter((s) => {
      const mgr = summaries.find((m) => m.manager_id === s.managerUserId);
      const name = (s.managerName || mgr?.manager_name || "").toLowerCase();
      const notes = (s.notes || "").toLowerCase();
      return name.includes(q) || notes.includes(q);
    });
  }, [ledger?.recent_settlements, historySearch, summaries]);

  // Filtered Collections History
  const filteredCollections = useMemo(() => {
    const list = ledger?.recent_cash_collections || [];
    if (!historySearch.trim()) return list;
    const q = historySearch.toLowerCase().trim();
    return list.filter((c) => {
      const tenant = (c.tenantName || "").toLowerCase();
      const room = (c.roomNumber || "").toLowerCase();
      const prop = (c.propertyName || "").toLowerCase();
      const inv = (c.invoiceNumber || "").toLowerCase();
      const collector = (c.collectorName || "").toLowerCase();
      return (
        tenant.includes(q) ||
        room.includes(q) ||
        prop.includes(q) ||
        inv.includes(q) ||
        collector.includes(q)
      );
    });
  }, [ledger?.recent_cash_collections, historySearch]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 3-Step Visual Workflow Banner */}
      <Card className="p-4 bg-gradient-to-r from-amber-500/10 via-accent/5 to-emerald-500/10 border border-line">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Banknote className="w-5 h-5 text-amber-600" />
            <h3 className="text-sm font-bold text-ink">How Manager Cash Flow Works</h3>
          </div>
          <button
            onClick={() => setShowHowItWorks(!showHowItWorks)}
            className="text-xs font-semibold text-ink-2 hover:text-ink flex items-center gap-1"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{showHowItWorks ? "Hide Guide" : "Show Guide"}</span>
          </button>
        </div>

        {showHowItWorks && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3 pt-3 border-t border-line/60">
            <div className="bg-surface/80 p-3 rounded-xl border border-line/70 flex items-start gap-2.5 shadow-2xs">
              <div className="w-6 h-6 rounded-full bg-amber-100 text-amber-900 font-bold text-xs flex items-center justify-center shrink-0">
                1
              </div>
              <div>
                <span className="font-bold text-xs text-ink block">Resident Pays Cash</span>
                <p className="text-[11px] text-ink-2 mt-0.5">
                  Manager scans resident QR or verifies payment. The invoice is marked Paid.
                </p>
              </div>
            </div>

            <div className="bg-surface/80 p-3 rounded-xl border border-line/70 flex items-start gap-2.5 shadow-2xs">
              <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-900 font-bold text-xs flex items-center justify-center shrink-0">
                2
              </div>
              <div>
                <span className="font-bold text-xs text-ink block">Cash Liability Tracked</span>
                <p className="text-[11px] text-ink-2 mt-0.5">
                  Money is added to manager&apos;s &quot;Cash in Hand&quot; balance so zero currency goes missing.
                </p>
              </div>
            </div>

            <div className="bg-surface/80 p-3 rounded-xl border border-line/70 flex items-start gap-2.5 shadow-2xs">
              <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-900 font-bold text-xs flex items-center justify-center shrink-0">
                3
              </div>
              <div>
                <span className="font-bold text-xs text-ink block">Handover to Owner</span>
                <p className="text-[11px] text-ink-2 mt-0.5">
                  Manager deposits cash to the Owner. Owner clicks &quot;Accept&quot; to clear balance to ₹0.
                </p>
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* Top 3 Financial Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Card 1: Direct Owner Cash or Manager Unsettled Cash */}
        {summaries.length === 0 ? (
          <Card className="p-4 bg-emerald-500/10 border border-emerald-500/25">
            <div className="flex items-center justify-between">
              <span className="caps-label text-emerald-900 text-[10px]">Owner Direct Cash Collected</span>
              <div className="h-8 w-8 rounded-xl bg-emerald-500/20 text-emerald-800 flex items-center justify-center">
                <Wallet className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black font-mono text-emerald-950 mt-1">
              {formatMoney(ledger?.owner_direct_collected_paise ?? totalCollected)}
            </div>
            <p className="text-[11px] text-emerald-900/80 mt-1">
              Physical cash collected directly by you (Already in Owner account)
            </p>
          </Card>
        ) : (
          <Card className="p-4 bg-amber-500/10 border border-amber-500/25">
            <div className="flex items-center justify-between">
              <span className="caps-label text-amber-900 text-[10px]">Unsettled Manager Cash in Hand</span>
              <div className="h-8 w-8 rounded-xl bg-amber-500/20 text-amber-800 flex items-center justify-center">
                <Wallet className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black font-mono text-amber-950 mt-1">
              {formatMoney(totalUnsettled)}
            </div>
            <p className="text-[11px] text-amber-900/80 mt-1">
              Physical cash held by on-site managers awaiting deposit to Owner
            </p>
          </Card>
        )}

        {/* Card 2: Total Cash Collected */}
        <Card className="p-4 bg-accent-soft/15 border border-accent/25">
          <div className="flex items-center justify-between">
            <span className="caps-label text-accent-deep text-[10px]">Total Physical Cash Collected</span>
            <div className="h-8 w-8 rounded-xl bg-accent-soft/30 text-accent-deep flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black font-mono text-ink mt-1">
            {formatMoney(totalCollected)}
          </div>
          <p className="text-[11px] text-ink-2 mt-1">
            Lifetime cash received from all residents across properties
          </p>
        </Card>

        {/* Card 3: Deposited / Handover Status */}
        {summaries.length === 0 ? (
          <Card className="p-4 bg-good-bg/15 border border-good-text/25">
            <div className="flex items-center justify-between">
              <span className="caps-label text-good-text text-[10px]">Handover Status</span>
              <div className="h-8 w-8 rounded-xl bg-good-bg/25 text-good-text flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </div>
            </div>
            <div className="text-xl font-bold font-sans text-good-text mt-1.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <span>100% Direct Owner</span>
            </div>
            <p className="text-[11px] text-ink-2 mt-1">
              No middle managers — you hold all physical cash collections
            </p>
          </Card>
        ) : (
          <Card className="p-4 bg-good-bg/15 border border-good-text/25">
            <div className="flex items-center justify-between">
              <span className="caps-label text-good-text text-[10px]">Deposited to Owner</span>
              <div className="h-8 w-8 rounded-xl bg-good-bg/25 text-good-text flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-black font-mono text-ink mt-1">
              {formatMoney(totalSettled)}
            </div>
            <p className="text-[11px] text-ink-2 mt-1">
              Physical cash safely received and counter-signed from managers
            </p>
          </Card>
        )}
      </div>

      {/* Property Managers Cash Liability Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-ink">Property Managers &amp; Balances</h3>
            <p className="text-xs text-ink-2">
              Individual cash-in-hand liability and deposit controls.
            </p>
          </div>
        </div>

        {summaries.length === 0 ? (
          <Card className="p-6 border border-line bg-surface text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
              <User className="w-6 h-6" />
            </div>
            <div className="max-w-md mx-auto space-y-1">
              <h4 className="font-bold text-ink text-sm">Direct Owner Mode Active</h4>
              <p className="text-xs text-ink-2">
                You haven&apos;t added any <strong>Property Managers</strong> yet. All physical cash collections ({formatMoney(ledger?.owner_direct_collected_paise ?? totalCollected)}) are collected directly by you and already in your possession.
              </p>
              <p className="text-[11px] text-ink-3 pt-1">
                💡 When you assign on-site managers in the Residents &amp; Staff settings, their individual cash collections and handover deposit buttons will automatically appear here.
              </p>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {summaries.map((mgr) => (
              <Card
                key={mgr.manager_id}
                className="p-4 border border-line space-y-3.5 hover:border-accent/40 transition shadow-xs"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-full bg-accent-soft/40 text-accent-deep font-black text-sm flex items-center justify-center">
                      {mgr.manager_name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="font-bold text-ink text-sm leading-tight">
                        {mgr.manager_name}
                      </div>
                      <div className="text-[10px] text-ink-3 font-mono mt-0.5">
                        {mgr.phone || mgr.email}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      mgr.cash_in_hand_paise > 0
                        ? "bg-amber-100 text-amber-900 border-amber-300"
                        : "bg-emerald-100 text-emerald-900 border-emerald-300"
                    }`}
                  >
                    {mgr.cash_in_hand_paise > 0 ? "Holds Cash" : "✓ Settled"}
                  </span>
                </div>

                {/* Assigned Property */}
                {mgr.property_name && (
                  <div className="flex items-center gap-1.5 text-[11px] text-ink-2 bg-bg px-2.5 py-1 rounded-lg">
                    <Building className="w-3.5 h-3.5 text-ink-3" />
                    <span>Assigned: <strong>{mgr.property_name}</strong></span>
                  </div>
                )}

                {/* Metrics Breakdown */}
                <div className="bg-bg/60 p-3 rounded-xl border border-line space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-ink-2">Total Collected:</span>
                    <span className="font-mono font-semibold text-ink">
                      {formatMoney(mgr.total_collected_paise)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-2">Deposited to Owner:</span>
                    <span className="font-mono font-semibold text-good-text">
                      {formatMoney(mgr.total_settled_paise)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-line pt-1.5 font-bold">
                    <span className="text-ink">Current Cash in Hand:</span>
                    <span
                      className={`font-mono text-sm ${
                        mgr.cash_in_hand_paise > 0
                          ? "text-amber-700 font-extrabold"
                          : "text-good-text"
                      }`}
                    >
                      {formatMoney(mgr.cash_in_hand_paise)}
                    </span>
                  </div>
                </div>

                {/* Settle Action Button */}
                {isOwner && mgr.cash_in_hand_paise > 0 ? (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => handleOpenSettle(mgr)}
                    className="w-full text-xs font-bold gap-1.5 shadow-sm"
                  >
                    <ArrowDownRight className="w-3.5 h-3.5" />
                    <span>Accept Cash Deposit ({formatMoney(mgr.cash_in_hand_paise)})</span>
                  </Button>
                ) : (
                  <div className="text-center py-1 text-[11px] text-good-text font-semibold flex items-center justify-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>All collected cash has been handed over</span>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Activity History & Audit Tabs */}
      <div className="space-y-3 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-2">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setHistoryTab("handovers")}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                historyTab === "handovers"
                  ? "bg-accent-soft text-accent-deep"
                  : "text-ink-2 hover:text-ink hover:bg-bg"
              }`}
            >
              🤝 Cash Handover History ({ledger?.recent_settlements?.length || 0})
            </button>
            <button
              onClick={() => setHistoryTab("collections")}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition ${
                historyTab === "collections"
                  ? "bg-accent-soft text-accent-deep"
                  : "text-ink-2 hover:text-ink hover:bg-bg"
              }`}
            >
              🧾 Tenant Cash Collections ({ledger?.recent_cash_collections?.length || 0})
            </button>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input
              type="text"
              placeholder={
                historyTab === "handovers"
                  ? "Search handovers..."
                  : "Search resident, room, invoice..."
              }
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1 text-xs bg-bg/50 border border-line rounded-lg text-ink focus:outline-none focus:border-accent"
            />
          </div>
        </div>

        {/* Tab 1: Handover Settlements */}
        {historyTab === "handovers" && (
          <div>
            {filteredSettlements.length === 0 ? (
              <EmptyState
                icon="🤝"
                title="No cash handovers recorded"
                hint="When managers physically deposit cash to the owner, settled records will appear here."
              />
            ) : (
              <Card className="overflow-hidden border border-line">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-bg text-ink-2 border-b border-line uppercase tracking-wider text-[10px] font-bold">
                      <th className="p-3">Date &amp; Time</th>
                      <th className="p-3">Manager</th>
                      <th className="p-3">Amount Deposited</th>
                      <th className="p-3">Handover Notes</th>
                      <th className="p-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredSettlements.map((s) => {
                      const mgr = summaries.find((m) => m.manager_id === s.managerUserId);
                      return (
                        <tr key={s.id} className="hover:bg-bg/20">
                          <td className="p-3 font-mono text-ink-2">
                            {new Date(s.settledAt).toLocaleString("en-IN")}
                          </td>
                          <td className="p-3 font-bold text-ink">
                            {s.managerName || mgr?.manager_name || "Property Manager"}
                          </td>
                          <td className="p-3 font-mono font-extrabold text-good-text text-sm">
                            {formatMoney(s.amountPaise)}
                          </td>
                          <td className="p-3 text-ink-2 max-w-md truncate">
                            {s.notes || <span className="text-ink-3 italic">Physical cash deposit</span>}
                          </td>
                          <td className="p-3 text-right">
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-100 text-emerald-950 border border-emerald-300 px-2 py-0.5 rounded-full">
                              ✓ Received by Owner
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        )}

        {/* Tab 2: Tenant Cash Collections */}
        {historyTab === "collections" && (
          <div>
            {filteredCollections.length === 0 ? (
              <EmptyState
                icon="🧾"
                title="No cash collections found"
                hint="When cash rent is collected from residents, each transaction will be listed here."
              />
            ) : (
              <Card className="overflow-hidden border border-line">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-bg text-ink-2 border-b border-line uppercase tracking-wider text-[10px] font-bold">
                      <th className="p-3">Date</th>
                      <th className="p-3">Resident</th>
                      <th className="p-3">Property / Room</th>
                      <th className="p-3">Invoice #</th>
                      <th className="p-3">Amount</th>
                      <th className="p-3 text-right">Collected By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredCollections.map((c) => (
                      <tr key={c.id} className="hover:bg-bg/20">
                        <td className="p-3 font-mono text-ink-2">
                          {new Date(c.paidOn || c.createdAt).toLocaleDateString("en-IN")}
                        </td>
                        <td className="p-3 font-bold text-ink">
                          {c.tenantName || "Resident"}
                        </td>
                        <td className="p-3 text-ink-2">
                          {c.propertyName ? `${c.propertyName} (Rm ${c.roomNumber || "—"})` : "—"}
                        </td>
                        <td className="p-3 font-mono text-ink">
                          {c.invoiceNumber || "—"}
                        </td>
                        <td className="p-3 font-mono font-extrabold text-ink">
                          {formatMoney(c.amountPaise)}
                        </td>
                        <td className="p-3 text-right font-bold text-accent-deep">
                          {c.collectorName || "Staff / Manager"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </div>
        )}
      </div>

      {/* Owner Accept Settlement Modal */}
      <Modal
        open={settleModalOpen}
        onClose={() => setSettleModalOpen(false)}
        title="Accept Physical Cash Deposit"
      >
        {selectedManager && (
          <form onSubmit={handleSettleSubmit} className="space-y-4 text-xs">
            <div className="p-3 bg-bg rounded-xl border border-line space-y-1">
              <div className="font-bold text-ink text-sm">
                Manager: {selectedManager.manager_name}
              </div>
              <div className="text-[11px] text-ink-2">
                Current Cash in Hand liability:{" "}
                <strong className="text-amber-700 font-mono font-bold">
                  {formatMoney(selectedManager.cash_in_hand_paise)}
                </strong>
              </div>
            </div>

            <Field label="Cash Amount Handed Over (₹)" hint="Enter physical cash currency received">
              <TextInput
                type="number"
                min="1"
                step="1"
                value={settleAmount}
                onChange={(e) => setSettleAmount(e.target.value)}
                required
                className="font-mono text-lg font-bold"
              />
            </Field>

            <Field label="Handover Notes / Memo" hint="Optional reference notes">
              <textarea
                rows={2}
                value={settleNotes}
                onChange={(e) => setSettleNotes(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface p-2.5 text-xs text-ink outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                placeholder="e.g. Received weekly cash deposit in currency notes."
              />
            </Field>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setSettleModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                className="font-bold gap-1.5 shadow-sm"
                loading={settleMutation.isPending}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirm &amp; Clear Cash Balance</span>
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
