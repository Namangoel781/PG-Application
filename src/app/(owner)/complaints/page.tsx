"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { TenantDirectoryItem } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, Select } from "@/components/ui/Field";
import { EmptyState, FilterChips, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/Toast";
import { openWhatsApp } from "@/lib/whatsapp";
import { WhatsAppIcon } from "@/components/ui/Icons";

interface Complaint {
  id: string;
  category: string;
  description: string;
  photos: string[];
  status: string;
  tenancy_id: string;
  resolution_note: string | null;
  timeline: Array<{ status: string; note: string; at: string; by: string | null }>;
  created_at: string;
  tenant_name: string;
  room_number: string | null;
}

const CATEGORIES = ["Plumbing", "Electrical", "Cleaning", "Internet", "Appliance", "Other"];

export default function ComplaintsPage() {
  const qc = useQueryClient();
  const { push } = useToast();
  const [statusFilter, setStatusFilter] = useState("all");
  const [raiseOpen, setRaiseOpen] = useState(false);
  const [selected, setSelected] = useState<Complaint | null>(null);

  // Raise form
  const [tenancyId, setTenancyId] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [description, setDescription] = useState("");
  const [resolutionNote, setResolutionNote] = useState("");

  const { data: complaints, isLoading } = useQuery({
    queryKey: ["complaints", statusFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.append("status_filter", statusFilter);
      return api<Complaint[]>(`/complaints?${params.toString()}`);
    },
  });

  // Active residents (for the raise form — needs a tenancy_id).
  const { data: residents } = useQuery({
    queryKey: ["tenants", "", "active"],
    queryFn: () => api<TenantDirectoryItem[]>("/tenants?status_filter=active"),
    enabled: raiseOpen,
  });

  const raiseMutation = useMutation({
    mutationFn: () =>
      api("/complaints", {
        method: "POST",
        body: { tenancy_id: tenancyId, category, description },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["complaints"] });
      push("Complaint raised.");
      setRaiseOpen(false);
      setTenancyId("");
      setDescription("");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const updateMutation = useMutation({
    mutationFn: (vars: { id: string; status?: string; resolution_note?: string }) =>
      api(`/complaints/${vars.id}`, {
        method: "PATCH",
        body: { status: vars.status, resolution_note: vars.resolution_note },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["complaints"] });
      push("Complaint updated.");
      setSelected(null);
      setResolutionNote("");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const chips = [
    { key: "all", label: "All" },
    { key: "open", label: "Open" },
    { key: "in_progress", label: "In Progress" },
    { key: "resolved", label: "Resolved" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink">Complaints &amp; Repairs</h1>
          <p className="text-sm text-ink-2">Track and solve tenant complaints and repair requests.</p>
        </div>
        <Button onClick={() => setRaiseOpen(true)}>+ Add Complaint</Button>
      </div>

      <FilterChips chips={chips} active={statusFilter} onChange={setStatusFilter} />

      {isLoading ? (
        <Card className="space-y-4 p-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      ) : !complaints || complaints.length === 0 ? (
        <EmptyState icon="🛠️" title="No complaints" hint="Complaints reported by tenants or staff appear here." />
      ) : (
        <Card className="overflow-hidden border border-line">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-bg font-semibold text-ink-2">
                <tr className="border-b border-line">
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Tenant</th>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-surface">
                {complaints.map((c) => (
                  <tr key={c.id} className="hover:bg-bg/40">
                    <td className="px-4 py-3 font-semibold text-ink">{c.category}</td>
                    <td className="px-4 py-3 text-ink-2">{c.tenant_name}</td>
                    <td className="px-4 py-3 text-ink-2">{c.room_number ?? "—"}</td>
                    <td className="px-4 py-3 text-ink-2">{new Date(c.created_at).toLocaleDateString()}</td>
                    <td className="px-4 py-3 text-center">
                      <StatusPill status={c.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="secondary"
                        className="px-2 py-1 text-xs"
                        onClick={() => {
                          setSelected(c);
                          setResolutionNote(c.resolution_note ?? "");
                        }}
                      >
                        Update
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Raise complaint */}
      <Modal open={raiseOpen} onClose={() => setRaiseOpen(false)} title="Add Complaint">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (tenancyId) raiseMutation.mutate();
          }}
          className="space-y-4"
        >
          <Field label="Tenant">
            <Select value={tenancyId} onChange={(e) => setTenancyId(e.target.value)} required>
              <option value="">-- Select tenant --</option>
              {residents
                ?.filter((r) => r.tenancy_id)
                .map((r) => (
                  <option key={r.tenancy_id} value={r.tenancy_id!}>
                    {r.full_name} · {r.property_name} {r.bed_label}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Description">
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain the problem in detail…"
              required
              rows={3}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRaiseOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={raiseMutation.isPending} disabled={!tenancyId}>
              Save Complaint
            </Button>
          </div>
        </form>
      </Modal>

      {/* Manage complaint */}
      <Modal open={!!selected} onClose={() => setSelected(null)} title="Manage Complaint">
        {selected && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <div className="font-bold text-ink">{selected.category}</div>
                <div className="text-xs text-ink-3">
                  {selected.tenant_name} · Room {selected.room_number ?? "—"}
                </div>
              </div>
              <StatusPill status={selected.status} />
            </div>

            <p className="text-ink-2">{selected.description}</p>

            {selected.photos?.length > 0 && (
              <div className="space-y-1">
                <span className="caps-label block">Attached photos</span>
                <div className="flex flex-wrap gap-2">
                  {selected.photos.map((url, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <a key={i} href={url} target="_blank" rel="noreferrer">
                      <img
                        src={url}
                        alt={`attachment ${i + 1}`}
                        className="h-16 w-16 rounded-lg border border-line object-cover"
                      />
                    </a>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <span className="caps-label block border-b border-line pb-1">Timeline</span>
              {selected.timeline?.map((t, i) => (
                <div key={i} className="flex justify-between py-1 text-xs">
                  <span className="text-ink-2">{t.note}</span>
                  <span className="text-ink-3">{new Date(t.at).toLocaleString()}</span>
                </div>
              ))}
            </div>

            <Field label="Resolution note (shown to the resident)">
              <textarea
                value={resolutionNote}
                onChange={(e) => setResolutionNote(e.target.value)}
                rows={2}
                placeholder="e.g. Replaced the washer"
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </Field>

            <div className="flex flex-wrap justify-end items-center gap-2 border-t border-line pt-3">
              <Button
                variant="secondary"
                className="bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 gap-1.5 text-xs"
                onClick={() => {
                  const msg = `🛠️ *Complaint Status Update*\nHi ${selected.tenant_name}, your complaint regarding *${selected.category}* (Room ${selected.room_number ?? ""}) is currently *${selected.status.toUpperCase()}*.\nNote: ${resolutionNote || selected.resolution_note || "Our maintenance team is addressing this."}`;
                  openWhatsApp("", msg);
                }}
                title="Send WhatsApp update to resident"
              >
                <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-600" />
                <span>WhatsApp Resident</span>
              </Button>
              <Button
                variant="secondary"
                loading={updateMutation.isPending}
                disabled={resolutionNote === (selected.resolution_note ?? "")}
                onClick={() =>
                  updateMutation.mutate({ id: selected.id, resolution_note: resolutionNote })
                }
              >
                Save Note
              </Button>
              {selected.status === "open" && (
                <Button
                  variant="secondary"
                  loading={updateMutation.isPending}
                  onClick={() => updateMutation.mutate({ id: selected.id, status: "in_progress" })}
                >
                  Mark In Progress
                </Button>
              )}
              {selected.status !== "resolved" && (
                <Button
                  loading={updateMutation.isPending}
                  onClick={() =>
                    updateMutation.mutate({
                      id: selected.id,
                      status: "resolved",
                      resolution_note: resolutionNote || undefined,
                    })
                  }
                >
                  Mark Resolved
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
