"use client";

import { useState } from "react";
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
  Clock,
  User,
  ShieldCheck,
  Building,
  DollarSign,
  Plus,
} from "lucide-react";

interface ManagerSummary {
  manager_id: string;
  manager_name: string;
  email: string;
  phone: string;
  total_collected_paise: number;
  total_settled_paise: number;
  cash_in_hand_paise: number;
}

interface CashLedgerResponse {
  manager_summaries: ManagerSummary[];
  total_unsettled_cash_paise: number;
  recent_settlements: Array<{
    id: string;
    managerUserId: string;
    amountPaise: number;
    notes: string | null;
    settledAt: string;
  }>;
  recent_cash_collections: Array<{
    id: string;
    amountPaise: number;
    paidOn: string;
    verifiedByUserId: string;
    createdAt: string;
  }>;
}

interface Props {
  isOwner: boolean;
}

export function ManagerCashLedgerTab({ isOwner }: Props) {
  const { push } = useToast();
  const qc = useQueryClient();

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
    setSettleNotes(`Weekly physical cash deposit for ${mgr.manager_name}`);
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

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      </div>
    );
  }

  const summaries = ledger?.manager_summaries || [];
  const totalUnsettled = ledger?.total_unsettled_cash_paise || 0;

  return (
    <div className="space-y-6">
      {/* Overview Stat Ribbon */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5 border border-line">
          <div className="flex items-center justify-between">
            <span className="caps-label text-ink-3">Total Cash in Hand (Unsettled)</span>
            <div className="h-8 w-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black font-mono text-ink mt-2">
            {formatMoney(totalUnsettled)}
          </div>
          <p className="text-[11px] text-ink-3 mt-1">
            Physical cash collected by managers awaiting deposit to Owner
          </p>
        </Card>

        <Card className="p-5 border border-line">
          <div className="flex items-center justify-between">
            <span className="caps-label text-ink-3">Active Cash Handlers</span>
            <div className="h-8 w-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <User className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black font-mono text-ink mt-2">
            {summaries.length}
          </div>
          <p className="text-[11px] text-ink-3 mt-1">
            Property managers authorized to verify physical cash
          </p>
        </Card>

        <Card className="p-5 border border-line">
          <div className="flex items-center justify-between">
            <span className="caps-label text-ink-3">Physical Handover Audit</span>
            <div className="h-8 w-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-sm font-bold text-good-text mt-2 flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
            100% Immutable Ledger
          </div>
          <p className="text-[11px] text-ink-3 mt-1">
            Every handover is digitally counter-signed with timestamp
          </p>
        </Card>
      </div>

      {/* Managers Cash Balance Cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-ink">Property Managers &amp; Cash Liability</h3>
            <p className="text-xs text-ink-3">
              Track collected cash vs. deposited cash for each property manager.
            </p>
          </div>
        </div>

        {summaries.length === 0 ? (
          <EmptyState
            icon="💵"
            title="No property managers found"
            hint="When you add property managers, their cash-in-hand balances will appear here."
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {summaries.map((mgr) => (
              <Card key={mgr.manager_id} className="p-5 border border-line space-y-4 hover:border-accent/40 transition">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-ink text-sm flex items-center gap-1.5">
                      <User className="w-4 h-4 text-accent" />
                      <span>{mgr.manager_name}</span>
                    </div>
                    <div className="text-[11px] text-ink-3 font-mono mt-0.5">{mgr.email}</div>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      mgr.cash_in_hand_paise > 0
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : "bg-emerald-50 text-emerald-800 border-emerald-200"
                    }`}
                  >
                    {mgr.cash_in_hand_paise > 0 ? "Holds Cash" : "Settled"}
                  </span>
                </div>

                <div className="bg-slate-50 p-3 rounded-xl border border-line space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-ink-3">Total Cash Collected:</span>
                    <span className="font-mono font-semibold text-ink">
                      {formatMoney(mgr.total_collected_paise)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-ink-3">Deposited to Owner:</span>
                    <span className="font-mono font-semibold text-emerald-700">
                      {formatMoney(mgr.total_settled_paise)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-line pt-1.5 font-bold">
                    <span className="text-ink">Current Cash In Hand:</span>
                    <span
                      className={`font-mono text-sm ${
                        mgr.cash_in_hand_paise > 0 ? "text-amber-600 font-extrabold" : "text-ink"
                      }`}
                    >
                      {formatMoney(mgr.cash_in_hand_paise)}
                    </span>
                  </div>
                </div>

                {isOwner && mgr.cash_in_hand_paise > 0 && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => handleOpenSettle(mgr)}
                    className="w-full text-xs font-bold gap-1.5 shadow-sm"
                  >
                    <ArrowDownRight className="w-3.5 h-3.5" />
                    <span>Accept Physical Cash Handover</span>
                  </Button>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Recent Physical Handover Settlements History */}
      {ledger?.recent_settlements && ledger.recent_settlements.length > 0 && (
        <div className="space-y-3 pt-4 border-t border-line">
          <h3 className="text-sm font-bold text-ink">Recent Physical Cash Handover History</h3>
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
                {ledger.recent_settlements.map((s) => {
                  const mgr = summaries.find((m) => m.manager_id === s.managerUserId);
                  return (
                    <tr key={s.id} className="hover:bg-bg/20">
                      <td className="p-3 font-mono text-ink-2">
                        {new Date(s.settledAt).toLocaleString("en-IN")}
                      </td>
                      <td className="p-3 font-bold text-ink">
                        {mgr?.manager_name || "Property Manager"}
                      </td>
                      <td className="p-3 font-mono font-extrabold text-emerald-700">
                        {formatMoney(s.amountPaise)}
                      </td>
                      <td className="p-3 text-ink-2 max-w-md truncate">
                        {s.notes || <span className="text-ink-3 italic">Physical cash deposit</span>}
                      </td>
                      <td className="p-3 text-right">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">
                          ✓ Settled &amp; Signed
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {/* Owner Accept Settlement Modal */}
      <Modal
        open={settleModalOpen}
        onClose={() => setSettleModalOpen(false)}
        title="Accept Physical Cash Deposit"
      >
        {selectedManager && (
          <form onSubmit={handleSettleSubmit} className="space-y-4 text-xs">
            <div className="p-3 bg-slate-50 rounded-xl border border-line">
              <div className="font-bold text-ink text-sm">
                Manager: {selectedManager.manager_name}
              </div>
              <div className="text-[11px] text-ink-3 mt-0.5">
                Current Cash in Hand liability:{" "}
                <strong className="text-amber-600 font-mono font-bold">
                  {formatMoney(selectedManager.cash_in_hand_paise)}
                </strong>
              </div>
            </div>

            <Field label="Cash Amount Handed Over (₹)" hint="Enter physical cash received from the manager">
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

            <Field label="Deposit Notes / Handover Memo" hint="Optional reference or weekly period details">
              <textarea
                rows={2}
                value={settleNotes}
                onChange={(e) => setSettleNotes(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface p-2.5 text-xs text-ink outline-none focus:border-accent focus:ring-1 focus:ring-accent"
                placeholder="e.g. Received weekly cash deposit in physical currency notes."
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
