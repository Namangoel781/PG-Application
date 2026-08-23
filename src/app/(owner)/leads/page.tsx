"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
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
import {
  Plus,
  Phone,
  PhoneCall,
  Edit2,
  Trash2,
  Search,
  MessageSquare,
  Flame,
  Zap,
  Snowflake,
  Clock,
  User,
} from "lucide-react";

interface Lead {
  id: string;
  property_id: string;
  property_name: string;
  full_name: string;
  phone: string;
  email: string | null;
  source: string;
  status: string;
  temperature: "hot" | "warm" | "cold";
  notes: string | null;
  remarks: string | null;
  last_contacted_at: string | null;
  last_contacted_by_name: string | null;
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

const TEMPERATURES = [
  {
    value: "hot",
    label: "Hot",
    icon: Flame,
    color: "bg-red-50 text-red-700 border-red-200 hover:bg-red-100",
    badge: "bg-red-100 text-red-800 border-red-200",
  },
  {
    value: "warm",
    label: "Warm",
    icon: Zap,
    color: "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100",
    badge: "bg-amber-100 text-amber-800 border-amber-200",
  },
  {
    value: "cold",
    label: "Cold",
    icon: Snowflake,
    color: "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100",
    badge: "bg-blue-100 text-blue-800 border-blue-200",
  },
];

function formatContactedTime(isoString: string | null | undefined): string {
  if (!isoString) return "Not contacted yet";
  const date = new Date(isoString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return `Yesterday at ${date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function LeadCenterPage() {
  const qc = useQueryClient();
  const { push } = useToast();
  const { me } = useAuth();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [tempFilter, setTempFilter] = useState("all");
  const [propertyFilter, setPropertyFilter] = useState("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Partial<Lead> | null>(null);

  // Quick Remark Modal state
  const [remarkModalOpen, setRemarkModalOpen] = useState(false);
  const [remarkLead, setRemarkLead] = useState<Lead | null>(null);
  const [remarkText, setRemarkText] = useState("");
  const [remarkTemp, setRemarkTemp] = useState<"hot" | "warm" | "cold">("warm");
  const [remarkStatus, setRemarkStatus] = useState("contacted");

  // Fetch properties (for dropdown selection)
  const { data: properties } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
  });

  const isManager = me?.role === "property_manager";
  const managerPropertyId = me?.property_id;
  const currentUserName = me?.full_name || me?.email || "Owner";

  // Fetch leads
  const { data: leads, isLoading } = useQuery({
    queryKey: ["leads", search, statusFilter, tempFilter, propertyFilter, managerPropertyId],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search) params.append("search", search);
      if (statusFilter !== "all") params.append("status", statusFilter);
      if (tempFilter !== "all") params.append("temperature", tempFilter);

      const propId = isManager ? managerPropertyId : propertyFilter !== "all" ? propertyFilter : null;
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
      const payload = {
        ...leadForm,
        email: leadForm.email && leadForm.email.trim() ? leadForm.email.trim() : null,
      };
      return api<Lead>(url, { method, body: payload });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      push(editingLead?.id ? "Lead updated successfully!" : "Lead added successfully!");
      setModalOpen(false);
      setEditingLead(null);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Quick Remark update mutation
  const updateRemarkMutation = useMutation({
    mutationFn: async ({
      id,
      remarks,
      temperature,
      status,
    }: {
      id: string;
      remarks: string;
      temperature: "hot" | "warm" | "cold";
      status: string;
    }) => {
      return api<Lead>(`/leads/${id}`, {
        method: "PATCH",
        body: {
          remarks,
          temperature,
          status,
          last_contacted_at: new Date().toISOString(),
          last_contacted_by_name: currentUserName,
        },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      push("Remark & conversation summary updated!");
      setRemarkModalOpen(false);
      setRemarkLead(null);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Quick Temperature switch mutation
  const setTemperatureMutation = useMutation({
    mutationFn: async ({ id, temperature }: { id: string; temperature: "hot" | "warm" | "cold" }) => {
      return api<Lead>(`/leads/${id}`, {
        method: "PATCH",
        body: { temperature },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      push("Lead temperature updated!");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Log Call & Trigger Mobile Dial
  const handleCallLead = async (l: Lead) => {
    try {
      // Record contact timestamp and caller name
      await api(`/leads/${l.id}`, {
        method: "PATCH",
        body: {
          last_contacted_at: new Date().toISOString(),
          last_contacted_by_name: currentUserName,
          status: l.status === "new" ? "contacted" : l.status,
        },
      });
      qc.invalidateQueries({ queryKey: ["leads"] });
    } catch {
      // Best-effort tracking
    }
    // Redirect mobile browser to phone dialer
    window.location.href = `tel:${l.phone}`;
  };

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
    { key: "all", label: "All Statuses" },
    { key: "new", label: "New" },
    { key: "contacted", label: "Contacted" },
    { key: "visit_scheduled", label: "Visit Scheduled" },
    { key: "onboarded", label: "Onboarded" },
    { key: "lost", label: "Lost" },
  ];

  const tempChips = [
    { key: "all", label: "All Temperatures" },
    { key: "hot", label: "🔥 Hot" },
    { key: "warm", label: "⚡ Warm" },
    { key: "cold", label: "❄️ Cold" },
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
      temperature: "warm",
      notes: "",
      remarks: "",
    });
    setModalOpen(true);
  };

  const handleOpenEdit = (l: Lead) => {
    setEditingLead(l);
    setModalOpen(true);
  };

  const handleOpenRemarkModal = (l: Lead) => {
    setRemarkLead(l);
    setRemarkText(l.remarks || "");
    setRemarkTemp(l.temperature || "warm");
    setRemarkStatus(l.status || "contacted");
    setRemarkModalOpen(true);
  };

  const handleDelete = (id: string) => {
    if (confirm("Are you sure you want to delete this lead?")) {
      deleteLeadMutation.mutate(id);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink">Lead Center</h1>
          <p className="text-sm text-ink-2">Track inquiries, conversation remarks, and onboard prospective residents.</p>
        </div>
        <div>
          <Button onClick={handleOpenAdd} className="gap-1.5 shadow-sm">
            <Plus className="w-3.5 h-3.5" />
            <span>Add Lead</span>
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center w-full md:max-w-xl">
            <div className="relative w-full sm:max-w-xs">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name or phone..."
                className="w-full rounded-lg border border-line bg-surface pl-9 pr-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent min-h-[40px]"
              />
              <Search className="w-4 h-4 text-ink-3 absolute left-3 top-3 pointer-events-none" />
            </div>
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
          <FilterChips chips={tempChips} active={tempFilter} onChange={setTempFilter} />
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
                <tr className="border-b border-line text-xs">
                  <th className="px-4 py-3">Lead &amp; Contact</th>
                  <th className="px-4 py-3">Property &amp; Source</th>
                  <th className="px-4 py-3">Interest / Temp</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Remarks / Summary</th>
                  <th className="px-4 py-3">Last Contacted</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-surface">
                {leads.map((l) => {
                  const tempObj = TEMPERATURES.find((t) => t.value === l.temperature) || TEMPERATURES[1];
                  const TempIcon = tempObj.icon;

                  return (
                    <tr key={l.id} className="hover:bg-bg/40">
                      {/* Lead & Contact */}
                      <td className="px-4 py-3">
                        <div className="font-bold text-ink">{l.full_name}</div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-ink-2 font-mono text-xs">{l.phone}</span>

                          {/* Mobile-Only Phone Call Button */}
                          <button
                            type="button"
                            onClick={() => handleCallLead(l)}
                            className="flex md:hidden items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-2xs cursor-pointer"
                            title="Call Lead directly"
                          >
                            <PhoneCall className="w-3 h-3" />
                            <span>Call</span>
                          </button>
                        </div>
                        {l.email && <div className="text-[11px] text-ink-3 font-mono mt-0.5">{l.email}</div>}
                      </td>

                      {/* Property & Source */}
                      <td className="px-4 py-3 text-xs">
                        <div className="font-medium text-ink">{l.property_name}</div>
                        <div className="text-[11px] text-ink-3 mt-0.5">{getSourceLabel(l.source)}</div>
                      </td>

                      {/* Temperature with 1-click Quick Switcher */}
                      <td className="px-4 py-3">
                        <div className="inline-flex items-center rounded-lg border border-line p-0.5 bg-bg/60">
                          {TEMPERATURES.map((t) => {
                            const isCurrent = l.temperature === t.value;
                            const Icon = t.icon;
                            return (
                              <button
                                key={t.value}
                                type="button"
                                onClick={() =>
                                  setTemperatureMutation.mutate({
                                    id: l.id,
                                    temperature: t.value as "hot" | "warm" | "cold",
                                  })
                                }
                                className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 cursor-pointer transition ${
                                  isCurrent
                                    ? t.color + " shadow-2xs font-extrabold"
                                    : "text-ink-3 hover:text-ink hover:bg-surface"
                                }`}
                                title={`Set lead temperature to ${t.label}`}
                              >
                                <Icon className="w-3 h-3" />
                                <span>{t.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3">
                        <StatusPill status={l.status} tone={getStatusTone(l.status)} />
                      </td>

                      {/* Remarks / Conversation Summary */}
                      <td className="px-4 py-3 text-xs max-w-xs">
                        <div className="flex items-start justify-between gap-1 group">
                          <p
                            className="text-ink-2 text-xs line-clamp-2 italic cursor-pointer hover:text-ink"
                            onClick={() => handleOpenRemarkModal(l)}
                            title="Click to view or edit remarks"
                          >
                            {l.remarks ? `“${l.remarks}”` : <span className="text-ink-3 not-italic">No remarks logged yet</span>}
                          </p>
                          <button
                            type="button"
                            onClick={() => handleOpenRemarkModal(l)}
                            className="p-1 text-ink-3 hover:text-accent hover:bg-accent-soft/40 rounded opacity-60 group-hover:opacity-100 transition cursor-pointer shrink-0"
                            title="Add or update conversation remark"
                          >
                            <MessageSquare className="w-3 h-3" />
                          </button>
                        </div>
                      </td>

                      {/* Last Contacted Info */}
                      <td className="px-4 py-3 text-xs">
                        {l.last_contacted_at ? (
                          <div>
                            <div className="font-semibold text-ink flex items-center gap-1 text-[11px]">
                              <Clock className="w-3 h-3 text-emerald-600 shrink-0" />
                              <span>{formatContactedTime(l.last_contacted_at)}</span>
                            </div>
                            {l.last_contacted_by_name && (
                              <div className="text-[10px] text-ink-3 flex items-center gap-1 mt-0.5">
                                <User className="w-2.5 h-2.5 shrink-0" />
                                <span>by {l.last_contacted_by_name}</span>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-ink-3 italic">Not contacted</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        {/* Mobile Call button in actions column */}
                        <button
                          type="button"
                          onClick={() => handleCallLead(l)}
                          className="inline-flex md:hidden items-center gap-1 px-2.5 py-1 text-xs rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold min-h-0 cursor-pointer shadow-2xs"
                          title="Call Lead"
                        >
                          <PhoneCall className="w-3 h-3" />
                          <span>Call</span>
                        </button>

                        {l.status !== "onboarded" && (
                          <Link href={`/tenants/onboard?lead_id=${l.id}`}>
                            <Button variant="success" className="px-2.5 py-1 text-xs min-h-0">
                              Onboard
                            </Button>
                          </Link>
                        )}
                        <Button
                          variant="secondary"
                          className="px-2 py-1 text-xs min-h-0"
                          onClick={() => handleOpenEdit(l)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="danger"
                          className="px-2 py-1 text-xs min-h-0"
                          onClick={() => handleDelete(l.id)}
                        >
                          Delete
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Quick Remark & Conversation Modal */}
      <Modal
        open={remarkModalOpen}
        onClose={() => {
          setRemarkModalOpen(false);
          setRemarkLead(null);
        }}
        title={`Log Conversation with ${remarkLead?.full_name || "Lead"}`}
      >
        {remarkLead && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateRemarkMutation.mutate({
                id: remarkLead.id,
                remarks: remarkText,
                temperature: remarkTemp,
                status: remarkStatus,
              });
            }}
            className="space-y-4 text-xs"
          >
            <div className="p-3 bg-bg/50 rounded-xl border border-line flex items-center justify-between">
              <div>
                <div className="font-bold text-ink text-sm">{remarkLead.full_name}</div>
                <div className="text-ink-2 font-mono text-xs">{remarkLead.phone}</div>
              </div>
              {/* Call button inside modal for mobile */}
              <button
                type="button"
                onClick={() => handleCallLead(remarkLead)}
                className="flex md:hidden items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs cursor-pointer"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                <span>Call Now</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Lead Temperature / Interest">
                <Select
                  value={remarkTemp}
                  onChange={(e) => setRemarkTemp(e.target.value as "hot" | "warm" | "cold")}
                >
                  <option value="hot">🔥 Hot (High intent / ready to book)</option>
                  <option value="warm">⚡ Warm (Interested / evaluating)</option>
                  <option value="cold">❄️ Cold (Low interest / postponed)</option>
                </Select>
              </Field>

              <Field label="Lead Status">
                <Select value={remarkStatus} onChange={(e) => setRemarkStatus(e.target.value)}>
                  {STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <Field label="Conversation Summary / Remarks" hint="Short notes about requirements, visit time, or discussion">
              <textarea
                value={remarkText}
                onChange={(e) => setRemarkText(e.target.value)}
                rows={4}
                required
                placeholder="e.g. Discussed 2-bed AC room, budget ₹9,000, likes 2nd floor, visiting Saturday 3 PM..."
                className="w-full rounded-lg border border-line bg-surface p-2.5 text-xs text-ink outline-none focus:border-accent"
              />
            </Field>

            <div className="flex justify-end gap-2 pt-2 border-t border-line">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setRemarkModalOpen(false);
                  setRemarkLead(null);
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                className="font-bold"
                loading={updateRemarkMutation.isPending}
              >
                Save Conversation Record
              </Button>
            </div>
          </form>
        )}
      </Modal>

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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Lead Temperature">
                <Select
                  value={editingLead.temperature ?? "warm"}
                  onChange={(e) =>
                    setEditingLead({
                      ...editingLead,
                      temperature: e.target.value as "hot" | "warm" | "cold",
                    })
                  }
                >
                  <option value="hot">🔥 Hot (High intent)</option>
                  <option value="warm">⚡ Warm (Interested)</option>
                  <option value="cold">❄️ Cold (Low interest)</option>
                </Select>
              </Field>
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
            </div>

            <Field label="Conversation Remarks / Discussion Summary">
              <textarea
                value={editingLead.remarks ?? ""}
                onChange={(e) => setEditingLead({ ...editingLead, remarks: e.target.value || null })}
                rows={3}
                placeholder="e.g. Budget ₹9k, looking for 2-bed AC room, visiting this Sunday..."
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
