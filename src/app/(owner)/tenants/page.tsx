"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { TenantDirectoryItem } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field } from "@/components/ui/Field";
import { EmptyState, FilterChips, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/Toast";
import { formatMoney } from "@/lib/format";
import { SendWhatsAppModal, type SendWhatsAppTarget } from "@/components/whatsapp/SendWhatsAppModal";
import { WhatsAppIcon } from "@/components/ui/Icons";
import { UserPlus, FileSpreadsheet, Search, Eye } from "lucide-react";

export default function TenantsDirectoryPage() {
  const qc = useQueryClient();
  const { push } = useToast();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [importOpen, setImportOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [waTarget, setWaTarget] = useState<SendWhatsAppTarget | null>(null);

  // Extend stay modal state
  const [extendModalOpen, setExtendModalOpen] = useState(false);
  const [selectedExtendTenant, setSelectedExtendTenant] = useState<TenantDirectoryItem | null>(null);
  const [extendDays, setExtendDays] = useState("3");
  const [extendDailyRate, setExtendDailyRate] = useState("");
  const [extendNotes, setExtendNotes] = useState("");

  // Extend Stay Mutation
  const extendMutation = useMutation({
    mutationFn: async (tenantId: string) => {
      return api(`/tenants/${tenantId}/extend-stay`, {
        method: "POST",
        body: {
          additional_days: parseInt(extendDays, 10),
          daily_rate_paise: extendDailyRate ? Math.round(parseFloat(extendDailyRate) * 100) : undefined,
          notes: extendNotes || undefined,
        },
      });
    },
    onSuccess: (data: any) => {
      push(data.message || "Stay extended successfully!");
      qc.invalidateQueries({ queryKey: ["tenants"] });
      setExtendModalOpen(false);
      setSelectedExtendTenant(null);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Fetch tenants
  const { data: tenants, isLoading } = useQuery({
    queryKey: ["tenants", search, statusFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search) params.append("search", search);
      if (statusFilter !== "all") params.append("status_filter", statusFilter);
      return api<TenantDirectoryItem[]>(`/tenants?${params.toString()}`);
    },
  });

  // Excel Import Mutation
  const importMutation = useMutation({
    mutationFn: async (uploadFile: File) => {
      const formData = new FormData();
      formData.append("file", uploadFile);

      const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "/api/v1";
      const token = localStorage.getItem("pg_access");

      const response = await fetch(`${API_BASE}/tenants/excel-import`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ detail: "Import failed" }));
        throw new Error(errorData.detail ?? "Import failed");
      }

      return response.json();
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["tenants"] });
      push(`Successfully imported ${data.imported} tenants!`);
      setImportOpen(false);
      setFile(null);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const chips = [
    { key: "all", label: "All Residents" },
    { key: "monthly", label: "Monthly" },
    { key: "short_term", label: "⚡ Short-Term Guests" },
    { key: "active", label: "Active" },
    { key: "notice", label: "Notice" },
    { key: "moved_out", label: "Moved Out" },
  ];

  const filteredTenants = (tenants || []).filter((t) => {
    if (statusFilter === "all") return true;
    if (statusFilter === "short_term") return t.stay_type === "short_term";
    if (statusFilter === "monthly") return t.stay_type !== "short_term" && t.status === "active";
    return t.status === statusFilter;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink">Residents &amp; Guests Directory</h1>
          <p className="text-sm text-ink-2">Manage monthly residents, short-term guests, and active bookings.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => setImportOpen(true)} className="gap-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Import Excel</span>
          </Button>
          <Link href="/tenants/onboard">
            <Button className="gap-1.5">
              <UserPlus className="w-3.5 h-3.5" />
              <span>Onboard Resident / Guest</span>
            </Button>
          </Link>
        </div>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center justify-between">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or phone..."
          className="w-full sm:max-w-xs rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent min-h-[40px]"
        />
        <FilterChips chips={chips} active={statusFilter} onChange={setStatusFilter} />
      </div>

      {isLoading ? (
        <Card className="p-4 space-y-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      ) : filteredTenants.length === 0 ? (
        <EmptyState
          icon="👥"
          title="No residents or guests found"
          hint="Try searching with a different keyword or onboard a new resident or guest."
        />
      ) : (
        <Card className="overflow-hidden border border-line">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-bg text-ink-2 font-semibold">
                <tr className="border-b border-line text-xs">
                  <th className="px-4 py-3">Resident / Guest</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Property</th>
                  <th className="px-4 py-3">Room / Bed</th>
                  <th className="px-4 py-3">Rent / Stay Fee</th>
                  <th className="px-4 py-3">Deposit</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-surface">
                {filteredTenants.map((t) => (
                  <tr key={t.id} className="hover:bg-bg/40">
                    <td className="px-4 py-3 font-semibold text-ink">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5">
                          <Link href={`/tenants/${t.id}`} className="hover:underline hover:text-accent font-bold">
                            {t.full_name}
                          </Link>
                          {t.stay_type === "short_term" && (
                            <span className="inline-flex items-center text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.2 rounded-full">
                              ⚡ {t.total_days || 1}d Guest
                            </span>
                          )}
                        </div>
                        {t.stay_type === "short_term" && t.check_out_date && (
                          <span className="text-[11px] text-ink-3 font-medium">
                            Checkout: {new Date(t.check_out_date).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-ink-2 font-mono text-xs">{t.phone}</td>
                    <td className="px-4 py-3 text-ink-2 text-xs">{t.property_name ?? "—"}</td>
                    <td className="px-4 py-3 font-medium text-ink text-xs">
                      {t.room_number ? `Rm ${t.room_number} (${t.bed_label})` : "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink text-xs">
                      {t.agreed_rent_paise ? formatMoney(t.agreed_rent_paise) : "—"}
                      {t.stay_type === "short_term" && t.daily_rate_paise ? (
                        <div className="text-[10px] text-ink-3">({formatMoney(t.daily_rate_paise)}/day)</div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink text-xs">
                      {t.deposit_paise ? formatMoney(t.deposit_paise) : "—"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <StatusPill status={t.status} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5">
                      {t.stay_type === "short_term" && t.status === "active" && (
                        <Button
                          variant="secondary"
                          size="sm"
                          className="px-2 py-1 text-xs bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100 font-bold"
                          onClick={() => {
                            setSelectedExtendTenant(t);
                            setExtendDays("3");
                            setExtendDailyRate(
                              t.daily_rate_paise ? (t.daily_rate_paise / 100).toString() : ""
                            );
                            setExtendModalOpen(true);
                          }}
                          title="Extend Short-Term Stay"
                        >
                          +Extend
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        className="px-2 py-1 text-xs bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 gap-1"
                        onClick={() =>
                          setWaTarget({
                            name: t.full_name,
                            phone: t.phone,
                            property_name: t.property_name,
                            room_number: t.room_number,
                            bed_label: t.bed_label,
                            agreed_rent_paise: t.agreed_rent_paise,
                            magic_token: t.magic_token,
                          })
                        }
                        title="Send WhatsApp Message"
                      >
                        <WhatsAppIcon className="w-3 h-3 text-emerald-600" />
                        <span>WhatsApp</span>
                      </Button>
                      <Link href={`/tenants/${t.id}`}>
                        <Button variant="secondary" className="px-2 py-1 text-xs gap-1">
                          <Eye className="w-3 h-3 text-ink-3" />
                          <span>View</span>
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Excel Import Modal */}
      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Import Residents via Excel">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (file) importMutation.mutate(file);
          }}
          className="space-y-4"
        >
          <div className="rounded-lg border border-accent/20 bg-accent-soft/30 p-3 text-xs text-ink-2 space-y-2">
            <div>
              <p className="font-semibold text-ink mb-1">Need a template?</p>
              <p>Download our pre-formatted sample Excel sheet, add your data, and upload it below.</p>
            </div>
            <a 
              href="/sample_tenants.xlsx" 
              download="sample_tenants.xlsx"
              className="inline-flex items-center gap-1.5 font-semibold text-accent hover:text-accent-deep hover:underline"
            >
              📥 Download Sample Excel Template
            </a>
          </div>

          <p className="text-xs text-ink-2">
            Ensure your Excel sheet includes the correct headers:
            <br />
            <code className="text-accent bg-bg px-1.5 py-0.5 rounded font-mono text-[10px] block mt-1 overflow-x-auto whitespace-nowrap">
              Full Name | Phone | Property | Room Number | Bed Label | Rent | Deposit | Join Date | Prorata Mode | Emergency Contact Name | Emergency Contact Phone | Parent Contact Name | Parent Contact Phone
            </code>
          </p>

          <Field label="Choose Excel File">
            <input
              type="file"
              accept=".xlsx, .xls"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              required
              className="w-full text-sm text-ink-2 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-accent-soft file:text-accent-deep hover:file:bg-accent-soft/80"
            />
          </Field>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setImportOpen(false);
                setFile(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" loading={importMutation.isPending} disabled={!file}>
              Upload &amp; Import
            </Button>
          </div>
        </form>
      </Modal>

      {/* WhatsApp Message Composer Modal with All Saved Templates */}
      <SendWhatsAppModal
        open={!!waTarget}
        onClose={() => setWaTarget(null)}
        target={waTarget}
      />

      {/* Extend Stay Modal */}
      <Modal
        open={extendModalOpen}
        onClose={() => {
          setExtendModalOpen(false);
          setSelectedExtendTenant(null);
        }}
        title="Extend Short-Term Stay"
      >
        {selectedExtendTenant && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              extendMutation.mutate(selectedExtendTenant.id);
            }}
            className="space-y-4 text-xs"
          >
            <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200 space-y-1">
              <div className="font-bold text-ink text-sm flex items-center justify-between">
                <span>{selectedExtendTenant.full_name}</span>
                <span className="text-[11px] font-mono text-amber-800 font-extrabold">
                  Rm {selectedExtendTenant.room_number || "—"}
                </span>
              </div>
              <div className="text-[11px] text-ink-3">
                Current Scheduled Checkout:{" "}
                <strong className="text-ink">
                  {selectedExtendTenant.check_out_date
                    ? new Date(selectedExtendTenant.check_out_date).toLocaleDateString()
                    : "—"}
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Additional Nights to Add" hint="e.g. 2, 3, 7 days">
                <input
                  type="number"
                  min="1"
                  max="90"
                  value={extendDays}
                  onChange={(e) => setExtendDays(e.target.value)}
                  className="w-full rounded-lg border border-line bg-surface p-2.5 text-xs text-ink font-mono font-bold outline-none focus:border-accent"
                  required
                />
              </Field>
              <Field label="Rate per Night (₹)" hint="Daily extension rate">
                <input
                  type="number"
                  value={extendDailyRate}
                  onChange={(e) => setExtendDailyRate(e.target.value)}
                  placeholder="700"
                  className="w-full rounded-lg border border-line bg-surface p-2.5 text-xs text-ink font-mono font-bold outline-none focus:border-accent"
                  required
                />
              </Field>
            </div>

            {/* Extension Calculation Summary */}
            <div className="p-3 rounded-xl bg-slate-50 border border-line flex items-center justify-between">
              <div>
                <span className="text-[10px] text-ink-3 uppercase font-bold">Extension Invoice Amount</span>
                <div className="text-base font-extrabold font-mono text-emerald-700">
                  ₹{((parseInt(extendDays, 10) || 0) * (parseFloat(extendDailyRate) || 0)).toLocaleString("en-IN")}
                </div>
              </div>
              <span className="text-[11px] text-ink-3 font-medium">
                +{extendDays} days × ₹{extendDailyRate || 0}/day
              </span>
            </div>

            <Field label="Extension Notes" hint="Optional memo for invoice and audit ledger">
              <input
                type="text"
                value={extendNotes}
                onChange={(e) => setExtendNotes(e.target.value)}
                placeholder="e.g. Guest extended stay for project work"
                className="w-full rounded-lg border border-line bg-surface p-2 text-xs text-ink outline-none focus:border-accent"
              />
            </Field>

            <div className="flex justify-end gap-2 pt-2 border-t border-line">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setExtendModalOpen(false);
                  setSelectedExtendTenant(null);
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                className="font-bold gap-1 shadow-sm"
                loading={extendMutation.isPending}
              >
                Confirm Extension &amp; Send Bill
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
