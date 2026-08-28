"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, Select, TextInput } from "@/components/ui/Field";
import { Skeleton, EmptyState } from "@/components/ui/Misc";
import { useToast } from "@/components/ui/Toast";
import type { NotificationLogItem, Property } from "@/lib/types";
import { openWhatsApp } from "@/lib/whatsapp";
import { WhatsAppIcon } from "@/components/ui/Icons";
import {
  Zap,
  FileText,
  Clock,
  CheckCircle2,
  Sparkles,
  Shield,
  Ticket,
  Wrench,
  Calculator,
  Utensils,
  Radio,
  Trash2,
  Plus,
  Send,
  Smartphone,
  MessageSquare,
  ExternalLink,
  Search,
  CheckCheck,
} from "lucide-react";

const MATRIX_TRIGGER_CONFIGS: Array<{
  key: string;
  templateKey: string;
  title: string;
  desc: string;
  icon: React.ReactNode;
  tags: string[];
}> = [
  {
    key: "auto_invoice_created",
    templateKey: "rent_invoice",
    title: "Invoice Generation Notification",
    desc: "Automatically notify resident with rent amount, due date & instant UPI payment link.",
    icon: <FileText className="w-5 h-5 text-indigo-600" />,
    tags: ["{{name}}", "{{month}}", "{{amount}}", "{{due_date}}", "{{link}}", "{{org}}"],
  },
  {
    key: "auto_rent_reminder",
    templateKey: "rent_reminder",
    title: "Rent Due & Overdue Radar",
    desc: "Send polite reminder 2 days before due date and urgency nudge on overdue invoices.",
    icon: <Clock className="w-5 h-5 text-amber-600" />,
    tags: ["{{name}}", "{{month}}", "{{amount}}", "{{room}}", "{{due_date}}", "{{link}}", "{{org}}"],
  },
  {
    key: "auto_payment_receipt",
    templateKey: "receipt",
    title: "Instant Payment Receipt",
    desc: "Send instant confirmation and official GST tax receipt PDF when payment is verified.",
    icon: <CheckCircle2 className="w-5 h-5 text-emerald-600" />,
    tags: ["{{name}}", "{{amount}}", "{{month}}", "{{link}}", "{{org}}"],
  },
  {
    key: "auto_onboarding_welcome",
    templateKey: "welcome",
    title: "Resident Onboarding & Magic Link",
    desc: "Send welcome greeting with room assignment and passwordless Magic Portal access link.",
    icon: <Sparkles className="w-5 h-5 text-violet-600" />,
    tags: ["{{name}}", "{{room}}", "{{bed}}", "{{link}}", "{{org}}"],
  },
  {
    key: "auto_agreement_sent",
    templateKey: "agreement",
    title: "Rental Agreement Delivery",
    desc: "Send digital link for tenant to view, verify terms, and sign agreement digitally.",
    icon: <Shield className="w-5 h-5 text-blue-600" />,
    tags: ["{{name}}", "{{link}}", "{{org}}"],
  },
  {
    key: "auto_visitor_approved",
    templateKey: "gate_pass",
    title: "Visitor Gate Pass Approval",
    desc: "Send approved guest gate pass security PIN code and arrival instructions to visitor.",
    icon: <Ticket className="w-5 h-5 text-teal-600" />,
    tags: ["{{guest_name}}", "{{tenant_name}}", "{{pass_code}}", "{{date}}", "{{org}}"],
  },
  {
    key: "auto_complaint_status",
    templateKey: "complaint",
    title: "Maintenance Ticket Updates",
    desc: "Notify resident in real-time when a maintenance issue is marked in progress or resolved.",
    icon: <Wrench className="w-5 h-5 text-orange-600" />,
    tags: ["{{name}}", "{{ticket_id}}", "{{status}}", "{{link}}", "{{org}}"],
  },
  {
    key: "auto_moveout_settlement",
    templateKey: "settlement",
    title: "Move-Out Settlement & Refund",
    desc: "Send final deposit settlement statement, deduction summary, and refund receipt.",
    icon: <Calculator className="w-5 h-5 text-purple-600" />,
    tags: ["{{name}}", "{{amount}}", "{{link}}", "{{org}}"],
  },
  {
    key: "auto_meal_broadcast",
    templateKey: "meal_menu",
    title: "Daily Mess / Food Menu Broadcast",
    desc: "Daily morning broadcast of breakfast, lunch, and dinner specials with opt-out link.",
    icon: <Utensils className="w-5 h-5 text-rose-600" />,
    tags: ["{{name}}", "{{breakfast}}", "{{lunch}}", "{{dinner}}", "{{link}}", "{{org}}"],
  },
];

export default function WhatsAppHubPage() {
  const qc = useQueryClient();
  const { push } = useToast();

  const [activeTab, setActiveTab] = useState<"matrix" | "templates" | "broadcast" | "logs">("matrix");

  // Filter state for logs
  const [logFilterEvent, setLogFilterEvent] = useState("all");
  const [logSearch, setLogSearch] = useState("");

  // Template editor state
  const [selectedTemplateKey, setSelectedTemplateKey] = useState<string>("rent_invoice");
  const [templateText, setTemplateText] = useState<string>("");
  const [newTemplateOpen, setNewTemplateOpen] = useState(false);
  const [newTemplateKey, setNewTemplateKey] = useState("");
  const [newTemplateContent, setNewTemplateContent] = useState("");

  // Test modal state
  const [testModalOpen, setTestModalOpen] = useState(false);
  const [testPhone, setTestPhone] = useState("");
  const [testName, setTestName] = useState("Resident");

  // Broadcast state
  const [broadcastProperty, setBroadcastProperty] = useState("all");
  const [broadcastEvent, setBroadcastEvent] = useState("announcement");
  const [broadcastMessage, setBroadcastMessage] = useState("");

  // Queries
  const { data: matrixData, isLoading: loadingMatrix } = useQuery({
    queryKey: ["whatsapp-matrix"],
    queryFn: async () => {
      const data = await api<{
        notification_matrix: Record<string, boolean>;
        wa_templates: Record<string, string>;
      }>("/whatsapp/matrix");
      if (data.wa_templates && data.wa_templates[selectedTemplateKey]) {
        setTemplateText(data.wa_templates[selectedTemplateKey]);
      }
      return data;
    },
  });

  const { data: properties } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
  });

  const { data: logs, isLoading: loadingLogs, refetch: refetchLogs } = useQuery<NotificationLogItem[]>({
    queryKey: ["whatsapp-logs", logFilterEvent, logSearch],
    queryFn: () => {
      const p = new URLSearchParams();
      if (logFilterEvent !== "all") p.append("event_type", logFilterEvent);
      if (logSearch) p.append("search", logSearch);
      return api<NotificationLogItem[]>(`/whatsapp/logs?${p.toString()}`);
    },
  });

  // Mutations
  const updateMatrixMutation = useMutation({
    mutationFn: (body: any) =>
      api("/whatsapp/matrix", {
        method: "PATCH",
        body,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["whatsapp-matrix"] });
      push("Automation Matrix updated successfully!");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const saveTemplateMutation = useMutation({
    mutationFn: () => {
      const currentTemplates = matrixData?.wa_templates || {};
      return api("/whatsapp/matrix", {
        method: "PATCH",
        body: {
          wa_templates: {
            ...currentTemplates,
            [selectedTemplateKey]: templateText,
          },
        },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["whatsapp-matrix"] });
      push("Template saved successfully!");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const createTemplateMutation = useMutation({
    mutationFn: () => {
      const sanitizedKey = newTemplateKey.trim().toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "");
      if (!sanitizedKey) throw new Error("Template identifier is required");
      const currentTemplates = matrixData?.wa_templates || {};
      return api("/whatsapp/matrix", {
        method: "PATCH",
        body: {
          wa_templates: {
            ...currentTemplates,
            [sanitizedKey]: newTemplateContent,
          },
        },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["whatsapp-matrix"] });
      push("New custom template created!");
      const sanitizedKey = newTemplateKey.trim().toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "");
      setSelectedTemplateKey(sanitizedKey);
      setTemplateText(newTemplateContent);
      setNewTemplateOpen(false);
      setNewTemplateKey("");
      setNewTemplateContent("");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const deleteTemplateMutation = useMutation({
    mutationFn: (key: string) => {
      const currentTemplates = { ...(matrixData?.wa_templates || {}) };
      delete currentTemplates[key];
      return api("/whatsapp/matrix", {
        method: "PATCH",
        body: {
          wa_templates: currentTemplates,
        },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["whatsapp-matrix"] });
      push("Custom template removed!");
      setSelectedTemplateKey("rent_invoice");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const sendTestMutation = useMutation({
    mutationFn: (body: any) =>
      api<{ success: boolean; wa_link: string; message: string }>("/whatsapp/send", {
        method: "POST",
        body,
      }),
    onSuccess: (data) => {
      refetchLogs();
      push("Test notification recorded!");
      setTestModalOpen(false);
      if (data.wa_link) {
        window.open(data.wa_link, "_blank");
      }
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const broadcastMutation = useMutation({
    mutationFn: () =>
      api<{ success: boolean; total_recipients: number; broadcast_items: any[] }>(
        "/whatsapp/broadcast",
        {
          method: "POST",
          body: {
            property_id: broadcastProperty,
            event_type: broadcastEvent,
            custom_message: broadcastMessage || undefined,
          },
        }
      ),
    onSuccess: (res) => {
      refetchLogs();
      push(`Broadcast prepared for ${res.total_recipients} residents!`);
      setBroadcastMessage("");
      setActiveTab("logs");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const handleToggleMatrix = (key: string, currentValue: boolean) => {
    const current = matrixData?.notification_matrix || {};
    updateMatrixMutation.mutate({
      notification_matrix: {
        ...current,
        [key]: !currentValue,
      },
    });
  };

  const handleSelectTemplate = (key: string) => {
    setSelectedTemplateKey(key);
    if (matrixData?.wa_templates && matrixData.wa_templates[key]) {
      setTemplateText(matrixData.wa_templates[key]);
    }
  };

  const handleInsertTag = (tag: string) => {
    setTemplateText((prev) => `${prev} ${tag}`);
  };

  // Preview computation with sample dummy data
  const sampleData: Record<string, string> = {
    name: "Aman Sharma",
    guest_name: "Rahul Verma",
    tenant_name: "Aman Sharma",
    org: "Stanza Living Co-Living",
    month: "August 2026",
    amount: "₹8,500",
    due_date: "05-Aug-2026",
    room: "204",
    bed: "A",
    pass_code: "GP-9482",
    date: "21-Aug-2026",
    ticket_id: "TICK-402",
    category: "Wi-Fi & Internet",
    status: "Resolved",
    note: "Router restarted and high-speed port reconfigured.",
    breakfast: "Aloo Paratha & Chai",
    lunch: "Paneer Butter Masala & Roti",
    dinner: "Dal Makhani & Jeera Rice",
    link: "https://pgapp.io/portal/demo-token-123",
    message: "Water tank maintenance scheduled tomorrow between 10 AM to 1 PM.",
  };

  const computePreview = (text: string) => {
    let res = text;
    for (const [k, v] of Object.entries(sampleData)) {
      res = res.replace(new RegExp(`{{\\s*${k}\\s*}}`, "g"), v);
    }
    return res;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-ink">WhatsApp Messages</h1>
            <span className="text-[10px] font-bold bg-good-bg text-good-text px-2 py-0.5 rounded-full">
              ● Ready to Send
            </span>
          </div>
          <p className="text-sm text-ink-2">
            Send rent reminders, payment receipts, group announcements, and welcome messages on WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() => setTestModalOpen(true)}
            className="text-xs gap-1.5"
          >
            <span>📱</span> Test WhatsApp Message
          </Button>
        </div>
      </div>

      {/* Stats Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="p-4 border border-line">
          <span className="caps-label text-[10px] text-ink-3">Messages Sent</span>
          <div className="text-2xl font-extrabold font-mono text-ink mt-1">
            {logs?.length ?? "—"}
          </div>
          <div className="text-[10px] text-good-text mt-0.5">✓ Ready</div>
        </Card>
        <Card className="p-4 border border-line">
          <span className="caps-label text-[10px] text-ink-3">Automatic Alerts</span>
          <div className="text-2xl font-extrabold font-mono text-accent-deep mt-1">
            {matrixData
              ? Object.values(matrixData.notification_matrix || {}).filter(Boolean).length
              : 8} / 9
          </div>
          <div className="text-[10px] text-ink-3 mt-0.5">Active Rules</div>
        </Card>
        <Card className="p-4 border border-line">
          <span className="caps-label text-[10px] text-ink-3">Message Templates</span>
          <div className="text-2xl font-extrabold font-mono text-ink mt-1">11 Templates</div>
          <div className="text-[10px] text-ink-3 mt-0.5">Ready to use</div>
        </Card>
        <Card className="p-4 border border-line">
          <span className="caps-label text-[10px] text-ink-3">Sending Method</span>
          <div className="text-sm font-bold text-good-text mt-2 flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-good-text animate-pulse"></span>
            WhatsApp Direct
          </div>
          <div className="text-[10px] text-ink-3 mt-0.5">Mobile &amp; PC</div>
        </Card>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-line gap-2 overflow-x-auto no-scrollbar flex-nowrap">
        <button
          onClick={() => setActiveTab("matrix")}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
            activeTab === "matrix"
              ? "border-accent text-accent-deep"
              : "border-transparent text-ink-2 hover:text-ink"
          }`}
        >
          <Zap className="w-3.5 h-3.5 text-amber-500" />
          <span>Automatic Alerts</span>
        </button>
        <button
          onClick={() => setActiveTab("templates")}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
            activeTab === "templates"
              ? "border-accent text-accent-deep"
              : "border-transparent text-ink-2 hover:text-ink"
          }`}
        >
          <FileText className="w-3.5 h-3.5 text-indigo-500" />
          <span>Message Templates</span>
        </button>
        <button
          onClick={() => setActiveTab("broadcast")}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
            activeTab === "broadcast"
              ? "border-accent text-accent-deep"
              : "border-transparent text-ink-2 hover:text-ink"
          }`}
        >
          <Radio className="w-3.5 h-3.5 text-emerald-600" />
          <span>Send Group Message</span>
        </button>
        <button
          onClick={() => setActiveTab("logs")}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
            activeTab === "logs"
              ? "border-accent text-accent-deep"
              : "border-transparent text-ink-2 hover:text-ink"
          }`}
        >
          <Clock className="w-3.5 h-3.5 text-slate-500" />
          <span>Message History ({logs?.length ?? 0})</span>
        </button>
      </div>

      {/* Tab 1: Automation Matrix */}
      {activeTab === "matrix" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-ink">Automated Notification Matrix</h2>
              <p className="text-xs text-ink-3">
                Enable or disable automated WhatsApp messages triggered by system lifecycle events.
              </p>
            </div>
          </div>

          {loadingMatrix ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {MATRIX_TRIGGER_CONFIGS.map((cfg) => {
                const isEnabled = matrixData?.notification_matrix?.[cfg.key] ?? true;
                return (
                  <Card
                    key={cfg.key}
                    className={`p-4 border transition flex flex-col justify-between space-y-3 ${
                      isEnabled ? "border-accent/40 bg-surface shadow-sm" : "border-line bg-bg/40 opacity-70"
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="text-2xl p-1.5 bg-bg rounded-lg border border-line">{cfg.icon}</span>
                          <div>
                            <h3 className="text-sm font-bold text-ink leading-tight">{cfg.title}</h3>
                            <span className="text-[10px] font-mono text-ink-3">
                              Template: {cfg.templateKey}
                            </span>
                          </div>
                        </div>

                        {/* Toggle switch */}
                        <button
                          type="button"
                          onClick={() => handleToggleMatrix(cfg.key, isEnabled)}
                          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                            isEnabled ? "bg-emerald-600" : "bg-neutral-300"
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                              isEnabled ? "translate-x-4" : "translate-x-0"
                            }`}
                          />
                        </button>
                      </div>

                      <p className="text-xs text-ink-2 leading-relaxed">{cfg.desc}</p>
                    </div>

                    <div className="pt-2 border-t border-line flex items-center justify-between text-[11px]">
                      <div className="flex flex-wrap gap-1">
                        {cfg.tags.slice(0, 3).map((tag) => (
                          <span key={tag} className="bg-bg px-1.5 py-0.5 rounded border border-line text-ink-3 text-[9px] font-mono">
                            {tag}
                          </span>
                        ))}
                        {cfg.tags.length > 3 && (
                          <span className="text-ink-3 text-[9px]">+{cfg.tags.length - 3}</span>
                        )}
                      </div>
                      <button
                        onClick={() => {
                          handleSelectTemplate(cfg.templateKey);
                          setActiveTab("templates");
                        }}
                        className="text-accent-deep hover:underline font-semibold"
                      >
                        Edit →
                      </button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Template Studio & Live Simulator */}
      {activeTab === "templates" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Template Editor */}
          <div className="lg:col-span-7 space-y-4">
            <Card className="p-5 space-y-4 border border-line">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-3">
                <div>
                  <h2 className="text-base font-bold text-ink">Template Customizer &amp; Library</h2>
                  <p className="text-xs text-ink-3">
                    Edit existing templates or create brand new customized notification templates.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    value={selectedTemplateKey}
                    onChange={(e) => handleSelectTemplate(e.target.value)}
                    className="text-xs font-semibold max-w-[200px]"
                  >
                    <optgroup label="⚡ Standard System Triggers">
                      {MATRIX_TRIGGER_CONFIGS.map((c) => (
                        <option key={c.templateKey} value={c.templateKey}>
                          {c.icon} {c.title}
                        </option>
                      ))}
                      <option value="announcement">📣 General Announcement</option>
                    </optgroup>

                    {/* Custom User Templates */}
                    {Object.keys(matrixData?.wa_templates || {}).filter(
                      (k) =>
                        ![
                          "welcome",
                          "rent_invoice",
                          "rent_reminder",
                          "overdue_nudge",
                          "receipt",
                          "agreement",
                          "gate_pass",
                          "settlement",
                          "meal_menu",
                          "announcement",
                        ].includes(k)
                    ).length > 0 && (
                      <optgroup label="🎨 Your Custom Templates">
                        {Object.keys(matrixData?.wa_templates || {})
                          .filter(
                            (k) =>
                              ![
                                "welcome",
                                "rent_invoice",
                                "rent_reminder",
                                "overdue_nudge",
                                "receipt",
                                "agreement",
                                "gate_pass",
                                "settlement",
                                "meal_menu",
                                "announcement",
                              ].includes(k)
                          )
                          .map((k) => (
                            <option key={k} value={k}>
                              💬 {k.replace(/_/g, " ").toUpperCase()}
                            </option>
                          ))}
                      </optgroup>
                    )}
                  </Select>

                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setNewTemplateKey("");
                      setNewTemplateContent("Hi {{name}}, ");
                      setNewTemplateOpen(true);
                    }}
                    className="text-xs whitespace-nowrap gap-1"
                  >
                    <span>+</span> New Template
                  </Button>
                </div>
              </div>

              {/* Tag Chips */}
              <div className="space-y-1.5">
                <span className="caps-label text-[10px] text-ink-3">Click to Insert Dynamic Tag</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "{{name}}",
                    "{{org}}",
                    "{{month}}",
                    "{{amount}}",
                    "{{room}}",
                    "{{bed}}",
                    "{{due_date}}",
                    "{{link}}",
                    "{{guest_name}}",
                    "{{tenant_name}}",
                    "{{pass_code}}",
                    "{{date}}",
                    "{{ticket_id}}",
                    "{{status}}",
                    "{{breakfast}}",
                    "{{lunch}}",
                    "{{dinner}}",
                  ].map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleInsertTag(tag)}
                      className="px-2 py-0.5 rounded bg-bg hover:bg-accent-soft hover:text-accent-deep border border-line text-[11px] font-mono text-ink-2 transition"
                    >
                      + {tag}
                    </button>
                  ))}
                </div>
              </div>

              {/* Textarea */}
              <Field label="WhatsApp Message Format" hint="Supports standard WhatsApp markdown (*bold*, _italic_, ~strike~)">
                <textarea
                  rows={6}
                  value={templateText}
                  onChange={(e) => setTemplateText(e.target.value)}
                  className="w-full rounded-lg border border-line bg-surface p-3 text-xs text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent font-sans leading-relaxed"
                  placeholder="Enter message template..."
                />
              </Field>

              <div className="flex items-center justify-between pt-2 border-t border-line">
                <div>
                  {![
                    "welcome",
                    "rent_invoice",
                    "rent_reminder",
                    "overdue_nudge",
                    "receipt",
                    "agreement",
                    "gate_pass",
                    "settlement",
                    "meal_menu",
                    "announcement",
                  ].includes(selectedTemplateKey) && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => deleteTemplateMutation.mutate(selectedTemplateKey)}
                      loading={deleteTemplateMutation.isPending}
                    >
                      Delete Template
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const original = (matrixData?.wa_templates as Record<string, string>)?.[selectedTemplateKey];
                      if (original) setTemplateText(original);
                    }}
                  >
                    Reset
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => saveTemplateMutation.mutate()}
                    loading={saveTemplateMutation.isPending}
                  >
                    Save Template Changes
                  </Button>
                </div>
              </div>
            </Card>
          </div>

          {/* Right Column: Live Phone Mockup Simulator */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="w-full max-w-[340px] rounded-[36px] border-4 border-neutral-800 bg-neutral-900 p-3 shadow-xl">
              {/* Phone Speaker & Notch */}
              <div className="mx-auto mb-2 h-3.5 w-24 rounded-full bg-neutral-800 flex items-center justify-center">
                <div className="h-1.5 w-8 rounded-full bg-neutral-700"></div>
              </div>

              {/* WhatsApp App Screen */}
              <div className="h-[460px] rounded-[24px] bg-[#EFEAE2] flex flex-col overflow-hidden border border-neutral-700/20">
                {/* WhatsApp Chat Header */}
                <div className="bg-[#075E54] text-white px-3 py-2.5 flex items-center gap-2.5 shadow">
                  <div className="h-8 w-8 rounded-full bg-white/20 flex items-center justify-center text-xs font-bold">
                    PG
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold truncate">Stanza Living Co-Living</div>
                    <div className="text-[9px] text-white/80 flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-300"></span> Verified Business
                    </div>
                  </div>
                </div>

                {/* Chat Bubble Area */}
                <div className="flex-1 p-3 overflow-y-auto space-y-3 flex flex-col justify-end">
                  <div className="mx-auto bg-[#FFF3C4] text-[#665200] text-[9px] px-2 py-0.5 rounded shadow-sm">
                    🔒 Messages are end-to-end encrypted.
                  </div>

                  {/* Simulated Message Bubble */}
                  <div className="max-w-[88%] bg-white text-neutral-900 p-2.5 rounded-lg rounded-tl-none shadow-sm text-xs space-y-1.5 self-start border border-neutral-200">
                    <div className="whitespace-pre-wrap leading-relaxed text-[11px]">
                      {computePreview(templateText || "Select a template to preview...")}
                    </div>
                    <div className="text-[9px] text-neutral-400 text-right flex items-center justify-end gap-1">
                      <span>11:30 AM</span>
                      <span className="text-blue-500 font-bold">✓✓</span>
                    </div>
                  </div>
                </div>

                {/* WhatsApp Chat Input Bar */}
                <div className="bg-[#F0F0F0] px-2.5 py-1.5 flex items-center gap-2 border-t border-neutral-300">
                  <div className="h-7 flex-1 rounded-full bg-white px-3 text-[11px] text-neutral-400 flex items-center">
                    Type a message...
                  </div>
                  <div className="h-7 w-7 rounded-full bg-[#075E54] text-white flex items-center justify-center text-xs">
                    ➤
                  </div>
                </div>
              </div>
            </div>
            <span className="text-[11px] text-ink-3 mt-2">Live WhatsApp Chat Rendering Simulator</span>
          </div>
        </div>
      )}

      {/* Tab 3: Broadcast Center */}
      {activeTab === "broadcast" && (
        <div className="max-w-2xl mx-auto space-y-6">
          <Card className="p-6 space-y-5 border border-line">
            <div className="border-b border-line pb-3">
              <h2 className="text-base font-bold text-ink">Broadcast Notice to Residents</h2>
              <p className="text-xs text-ink-3">
                Send a personalized WhatsApp alert or announcement directly to residents of your properties.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Target Property">
                <Select
                  value={broadcastProperty}
                  onChange={(e) => setBroadcastProperty(e.target.value)}
                >
                  <option value="all">🏢 All Properties in Portfolio</option>
                  {properties?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Load Message from Template">
                <Select
                  value=""
                  onChange={(e) => {
                    if (e.target.value && matrixData?.wa_templates?.[e.target.value]) {
                      setBroadcastMessage(matrixData.wa_templates[e.target.value]);
                      setBroadcastEvent(e.target.value);
                    }
                  }}
                >
                  <option value="">-- Choose Template to Auto-Fill --</option>
                  <optgroup label="⚡ System Triggers">
                    {MATRIX_TRIGGER_CONFIGS.map((c) => (
                      <option key={c.templateKey} value={c.templateKey}>
                        {c.icon} {c.title}
                      </option>
                    ))}
                    <option value="announcement">📣 General Announcement</option>
                  </optgroup>
                  {Object.keys(matrixData?.wa_templates || {}).filter(
                    (k) =>
                      ![
                        "welcome",
                        "rent_invoice",
                        "rent_reminder",
                        "overdue_nudge",
                        "receipt",
                        "agreement",
                        "gate_pass",
                        "settlement",
                        "meal_menu",
                        "announcement",
                      ].includes(k)
                  ).length > 0 && (
                    <optgroup label="🎨 Your Custom Templates">
                      {Object.keys(matrixData?.wa_templates || {})
                        .filter(
                          (k) =>
                            ![
                              "welcome",
                              "rent_invoice",
                              "rent_reminder",
                              "overdue_nudge",
                              "receipt",
                              "agreement",
                              "gate_pass",
                              "settlement",
                              "meal_menu",
                              "announcement",
                            ].includes(k)
                        )
                        .map((k) => (
                          <option key={k} value={k}>
                            💬 {k.replace(/_/g, " ").toUpperCase()}
                          </option>
                        ))}
                    </optgroup>
                  )}
                </Select>
              </Field>
            </div>

            <Field
              label="Broadcast Message Text"
              hint="Variables like {{name}}, {{room}}, and {{org}} are automatically personalized for each resident."
            >
              <textarea
                rows={5}
                value={broadcastMessage}
                onChange={(e) => setBroadcastMessage(e.target.value)}
                className="w-full rounded-lg border border-line bg-surface p-3 text-xs text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent font-sans leading-relaxed"
                placeholder="e.g. Hi {{name}}, please note that high-speed Wi-Fi router upgrades will be performed today between 2 PM and 4 PM..."
                required
              />
            </Field>

            <div className="p-3 bg-accent-soft/30 border border-accent/20 rounded-lg text-xs text-ink-2 space-y-1">
              <span className="font-bold text-accent-deep">ℹ️ Instant Outbox Recording:</span>
              <p className="text-[11px] leading-relaxed">
                Submitting this broadcast queues personalized WhatsApp messages in the outbox ledger with pre-formatted 1-click links for instant dispatch.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-line">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setBroadcastMessage("")}
              >
                Clear
              </Button>
              <Button
                onClick={() => broadcastMutation.mutate()}
                loading={broadcastMutation.isPending}
                disabled={!broadcastMessage.trim()}
                className="gap-1.5"
              >
                <span>📢</span> Launch Broadcast to Residents
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Tab 4: Outbox Logs */}
      {activeTab === "logs" && (
        <Card className="p-5 space-y-4 border border-line">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-3">
            <div>
              <h2 className="text-base font-bold text-ink">Notification Outbox Ledger</h2>
              <p className="text-xs text-ink-3">
                Complete history of all automated and manual WhatsApp notifications triggered across the system.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Select
                value={logFilterEvent}
                onChange={(e) => setLogFilterEvent(e.target.value)}
                className="text-xs"
              >
                <option value="all">All Events</option>
                <option value="rent_invoice">Invoice Created</option>
                <option value="rent_reminder">Rent Reminder</option>
                <option value="receipt">Payment Receipt</option>
                <option value="welcome">Welcome Onboarding</option>
                <option value="agreement">Agreement Share</option>
                <option value="gate_pass">Gate Pass</option>
                <option value="complaint">Complaint Update</option>
                <option value="meal_menu">Mess Menu</option>
                <option value="announcement">Announcement</option>
              </Select>

              <TextInput
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search recipient or text..."
                className="text-xs"
              />
            </div>
          </div>

          {loadingLogs ? (
            <Skeleton className="h-40 w-full" />
          ) : !logs || logs.length === 0 ? (
            <EmptyState
              title="No notification records found"
              hint="Automated messages and manual WhatsApp dispatches will appear here."
              icon="📭"
            />
          ) : (
            <div className="divide-y divide-line">
              {logs.map((log) => (
                <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-ink">{log.recipient_name}</span>
                      <span className="text-[10px] font-mono text-ink-3">{log.recipient_phone}</span>
                      <span className="text-[10px] font-bold bg-accent-soft text-accent-deep px-2 py-0.5 rounded-full">
                        {log.event_type}
                      </span>
                      <span className="text-[10px] font-bold bg-good-bg text-good-text px-2 py-0.5 rounded-full">
                        ✓ {log.status}
                      </span>
                    </div>
                    <p className="text-ink-2 truncate max-w-2xl">{log.message}</p>
                    <span className="text-[10px] text-ink-3">
                      {new Date(log.created_at).toLocaleString("en-IN")}
                    </span>
                  </div>

                  <div className="shrink-0 flex items-center gap-2">
                    {log.wa_link ? (
                      <a
                        href={log.wa_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs shadow-sm transition"
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5" />
                        <span>Open WhatsApp</span>
                      </a>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openWhatsApp(log.recipient_phone, log.message)}
                        className="text-xs"
                      >
                        Resend
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Create Custom Template Modal */}
      <Modal
        open={newTemplateOpen}
        onClose={() => setNewTemplateOpen(false)}
        title="Create New Custom WhatsApp Template"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createTemplateMutation.mutate();
          }}
          className="space-y-4 text-xs"
        >
          <p className="text-ink-2">
            Add a new custom notification template (e.g. *Late Fee Warning*, *Festival Greeting*, *Wi-Fi Password Change*).
          </p>

          <Field label="Template Title / Identifier" hint="Will be formatted as lowercase snake_case">
            <TextInput
              value={newTemplateKey}
              onChange={(e) => setNewTemplateKey(e.target.value)}
              placeholder="e.g. electricity_reading_update or festival_greeting"
              required
            />
          </Field>

          <Field label="Template Message Body" hint="Use tags like {{name}}, {{room}}, {{amount}}, {{org}}, {{link}}">
            <textarea
              rows={5}
              value={newTemplateContent}
              onChange={(e) => setNewTemplateContent(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface p-3 text-xs text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent font-sans leading-relaxed"
              placeholder="e.g. 🌟 Festival Greetings from {{org}}! Dear {{name}}..."
              required
            />
          </Field>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setNewTemplateOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              loading={createTemplateMutation.isPending}
              disabled={!newTemplateKey.trim() || !newTemplateContent.trim()}
            >
              Create Template
            </Button>
          </div>
        </form>
      </Modal>

      {/* Test Dispatch Modal */}
      <Modal
        open={testModalOpen}
        onClose={() => setTestModalOpen(false)}
        title="Test WhatsApp Notification"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendTestMutation.mutate({
              recipient_name: testName,
              recipient_phone: testPhone,
              event_type: selectedTemplateKey,
              variables: {
                link: `${window.location.origin}/portal/test-demo`,
                amount: "₹8,500",
                month: "August 2026",
                room: "204",
                bed: "A",
              },
            });
          }}
          className="space-y-4 text-xs"
        >
          <p className="text-ink-2">
            Send a sample WhatsApp message to your own phone number to test formatting and instant link opening.
          </p>

          <Field label="Recipient Name">
            <TextInput
              value={testName}
              onChange={(e) => setTestName(e.target.value)}
              placeholder="e.g. John Doe"
              required
            />
          </Field>

          <Field label="Mobile Number (10-digit Indian Number)">
            <TextInput
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              placeholder="e.g. 9876543210"
              required
            />
          </Field>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setTestModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={sendTestMutation.isPending} className="gap-1">
              <span>🚀</span> Dispatch Test Message
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
