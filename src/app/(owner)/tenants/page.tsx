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
    { key: "active", label: "Active" },
    { key: "notice", label: "Notice" },
    { key: "moved_out", label: "Moved Out" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink">Residents Directory</h1>
          <p className="text-sm text-ink-2">Manage tenant profiles, active bookings, and notice periods.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => setImportOpen(true)} className="gap-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Import Excel</span>
          </Button>
          <Link href="/tenants/onboard">
            <Button className="gap-1.5">
              <UserPlus className="w-3.5 h-3.5" />
              <span>Onboard Resident</span>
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
      ) : !tenants || tenants.length === 0 ? (
        <EmptyState
          icon="👥"
          title="No residents found"
          hint="Try searching with a different keyword or start onboarding your first resident now."
        />
      ) : (
        <Card className="overflow-hidden border border-line">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-bg text-ink-2 font-semibold">
                <tr className="border-b border-line">
                  <th className="px-4 py-3">Resident Name</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Property</th>
                  <th className="px-4 py-3">Room / Bed</th>
                  <th className="px-4 py-3">Monthly Rent</th>
                  <th className="px-4 py-3">Security Deposit</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-surface">
                {tenants.map((t) => (
                  <tr key={t.id} className="hover:bg-bg/40">
                    <td className="px-4 py-3 font-semibold text-ink">
                      <Link href={`/tenants/${t.id}`} className="hover:underline hover:text-accent">
                        {t.full_name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-ink-2">{t.phone}</td>
                    <td className="px-4 py-3 text-ink-2">{t.property_name ?? "—"}</td>
                    <td className="px-4 py-3 font-medium text-ink">
                      {t.room_number ? `${t.room_number} - Bed ${t.bed_label}` : "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink">
                      {t.agreed_rent_paise ? formatMoney(t.agreed_rent_paise) : "—"}
                    </td>
                    <td className="px-4 py-3 font-mono text-ink">
                      {t.deposit_paise ? formatMoney(t.deposit_paise) : "—"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <StatusPill status={t.status} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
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
                          <span>View Profile</span>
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
    </div>
  );
}
