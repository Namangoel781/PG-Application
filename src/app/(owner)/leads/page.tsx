"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Property } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, Select, TextInput } from "@/components/ui/Field";
import { EmptyState, FilterChips, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/Toast";
import { Target, Plus, Phone, UserPlus, Edit2, Trash2, Search } from "lucide-react";

interface Lead {
  id: string;
  property_id: string;
  property_name: string;
  full_name: string;
  phone: string;
  email: string | null;
  source: string;
  status: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

const SOURCES = [
  { value: "walk-in", label: "Walk-in" },
  { value: "google", label: "Google Search/Maps" },
  { value: "justdial", label: "Justdial" },
  { value: "friend", label: "Friend Recommendation" },
  { value: "website", label: "Website Inquiry" },
  { value: "facebook", label: "Facebook" },
  { value: "instagram", label: "Instagram" },
  { value: "other", label: "Other" },
];

const STATUSES = [
  { value: "new", label: "New Lead", tone: "neutral" as const },
  { value: "contacted", label: "Contacted", tone: "warn" as const },
  { value: "visit_scheduled", label: "Visit Scheduled", tone: "warn" as const },
  { value: "onboarded", label: "Onboarded", tone: "good" as const },
  { value: "lost", label: "Lost", tone: "critical" as const },
];

export default function LeadCenterPage() {
  const qc = useQueryClient();
  const { push } = useToast();
  const { me } = useAuth();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [propertyFilter, setPropertyFilter] = useState("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Partial<Lead> | null>(null);

  // Fetch properties (for dropdown selection)
  const { data: properties } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
  });

  const isManager = me?.role === "property_manager";
  const managerPropertyId = me?.property_id;

  // Fetch leads
  const { data: leads, isLoading } = useQuery({
    queryKey: ["leads", search, statusFilter, propertyFilter, managerPropertyId],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search) params.append("search", search);
      if (statusFilter !== "all") params.append("status", statusFilter);
      
      const propId = isManager ? managerPropertyId : (propertyFilter !== "all" ? propertyFilter : null);
      if (propId) params.append("property_id", propId);

      return api<Lead[]>(`/leads?${params.toString()}`);
    },
  });

  // Create/Update lead mutation
  const saveLeadMutation = useMutation({
    mutationFn: async (leadForm: Partial<Lead>) => {
      const isEdit = !!leadForm.id;
      const url = isEdit ? `/leads/${leadForm.id}` : "/leads";
      const method = isEdit ? "PATCH" : "POST";
      return api<Lead>(url, { method, body: leadForm });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      push(editingLead?.id ? "Lead updated successfully!" : "Lead added successfully!");
      setModalOpen(false);
      setEditingLead(null);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Delete lead mutation
  const deleteLeadMutation = useMutation({
    mutationFn: async (id: string) => {
      return api(`/leads/${id}`, { method: "DELETE" });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      push("Lead deleted successfully!");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const chips = [
    { key: "all", label: "All Leads" },
    { key: "new", label: "New" },
    { key: "contacted", label: "Contacted" },
    { key: "visit_scheduled", label: "Visit Scheduled" },
    { key: "onboarded", label: "Onboarded" },
    { key: "lost", label: "Lost" },
  ];

  const getStatusTone = (val: string) => STATUSES.find((s) => s.value === val)?.tone ?? "neutral";
  const getSourceLabel = (val: string) => SOURCES.find((s) => s.value === val)?.label ?? val;

  const handleOpenAdd = () => {
    setEditingLead({
      full_name: "",
      phone: "",
      email: "",
      property_id: isManager ? (managerPropertyId ?? "") : (properties?.[0]?.id ?? ""),
      source: "other",
      status: "new",
      notes: "",
    });
    setModalOpen(true);
  };

  const handleOpenEdit = (l: Lead) => {
    setEditingLead(l);
    setModalOpen(true);
  };

  const handleDelete = (id: string) => {
    if (confirm("Are you sure you want to delete this lead?")) {
      deleteLeadMutation.mutate(id);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink">Lead Center</h1>
          <p className="text-sm text-ink-2">Track inquiries, schedule visits, and onboard new residents.</p>
        </div>
        <div>
          <Button onClick={handleOpenAdd} className="gap-1.5 shadow-sm">
            <Plus className="w-3.5 h-3.5" />
            <span>Add Lead</span>
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-4 md:flex-row md:items-center justify-between">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center w-full md:max-w-xl">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or phone..."
            className="w-full sm:max-w-xs rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent min-h-[40px]"
          />
          {!isManager && (
            <select
              value={propertyFilter}
              onChange={(e) => setPropertyFilter(e.target.value)}
              className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent min-h-[40px]"
            >
              <option value="all">All Properties</option>
              {properties?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <FilterChips chips={chips} active={statusFilter} onChange={setStatusFilter} />
      </div>

      {isLoading ? (
        <Card className="p-4 space-y-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      ) : !leads || leads.length === 0 ? (
        <EmptyState
          icon="👥"
          title="No leads found"
          hint="Add your first prospective resident to start tracking inquiries."
        />
      ) : (
        <Card className="overflow-hidden border border-line">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-bg text-ink-2 font-semibold">
                <tr className="border-b border-line">
                  <th className="px-4 py-3">Lead Name</th>
                  <th className="px-4 py-3">Contact Details</th>
                  <th className="px-4 py-3">Property</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Notes</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-surface">
                {leads.map((l) => (
                  <tr key={l.id} className="hover:bg-bg/40">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink">{l.full_name}</div>
                      <div className="text-[10px] text-ink-3">
                        Inquired: {new Date(l.created_at).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono">
                      <div className="text-ink font-mono">{l.phone}</div>
                      {l.email && <div className="text-xs text-ink-2 font-mono">{l.email}</div>}
                    </td>
                    <td className="px-4 py-3 text-ink-2">{l.property_name}</td>
                    <td className="px-4 py-3 text-ink-2 text-xs">{getSourceLabel(l.source)}</td>
                    <td className="px-4 py-3">
                      <StatusPill status={l.status} tone={getStatusTone(l.status)} />
                    </td>
                    <td className="px-4 py-3 text-ink-2 text-xs max-w-xs truncate" title={l.notes || ""}>
                      {l.notes || "—"}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      {l.status !== "onboarded" && (
                        <Link href={`/tenants/onboard?lead_id=${l.id}`}>
                          <Button variant="success" className="px-2.5 py-1 text-xs min-h-0">
                            Onboard
                          </Button>
                        </Link>
                      )}
                      <Button
                        variant="secondary"
                        className="px-2.5 py-1 text-xs min-h-0"
                        onClick={() => handleOpenEdit(l)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="danger"
                        className="px-2.5 py-1 text-xs min-h-0"
                        onClick={() => handleDelete(l.id)}
                      >
                        Delete
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Add / Edit Lead Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingLead?.id ? "Edit Lead Inquiry" : "Add Lead Inquiry"}
      >
        {editingLead && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveLeadMutation.mutate(editingLead);
            }}
            className="space-y-4"
          >
            <Field label="Full Name">
              <TextInput
                value={editingLead.full_name ?? ""}
                onChange={(e) => setEditingLead({ ...editingLead, full_name: e.target.value })}
                required
                placeholder="e.g. John Doe"
              />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Phone Number">
                <TextInput
                  value={editingLead.phone ?? ""}
                  onChange={(e) => setEditingLead({ ...editingLead, phone: e.target.value })}
                  required
                  placeholder="e.g. 9876543210"
                />
              </Field>
              <Field label="Email Address (Optional)">
                <TextInput
                  type="email"
                  value={editingLead.email ?? ""}
                  onChange={(e) => setEditingLead({ ...editingLead, email: e.target.value || null })}
                  placeholder="e.g. john@example.com"
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Target Property">
                <Select
                  value={editingLead.property_id ?? ""}
                  disabled={isManager}
                  onChange={(e) => setEditingLead({ ...editingLead, property_id: e.target.value })}
                  required
                >
                  {isManager ? (
                    <option value={managerPropertyId ?? ""}>
                      {properties?.find((p) => p.id === managerPropertyId)?.name ?? "Assigned Property"}
                    </option>
                  ) : (
                    properties?.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))
                  )}
                </Select>
              </Field>
              <Field label="Lead Source">
                <Select
                  value={editingLead.source ?? "other"}
                  onChange={(e) => setEditingLead({ ...editingLead, source: e.target.value })}
                >
                  {SOURCES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <Field label="Lead Status">
              <Select
                value={editingLead.status ?? "new"}
                onChange={(e) => setEditingLead({ ...editingLead, status: e.target.value })}
              >
                {STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Inquiry Notes / Preferences">
              <textarea
                value={editingLead.notes ?? ""}
                onChange={(e) => setEditingLead({ ...editingLead, notes: e.target.value || null })}
                rows={3}
                placeholder="e.g. Looking for AC Double Sharing room, visiting tomorrow..."
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </Field>

            <div className="flex justify-end gap-2 pt-4 border-t border-line">
              <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={saveLeadMutation.isPending}>
                {editingLead.id ? "Save Details" : "Add Lead"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
