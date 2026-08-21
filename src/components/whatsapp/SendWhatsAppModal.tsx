"use client";

import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Field, Select, TextInput } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { openWhatsApp } from "@/lib/whatsapp";
import { formatMoney } from "@/lib/format";
import { WhatsAppIcon } from "@/components/ui/Icons";
import { User, Copy, Send, Sparkles, Building, Phone } from "lucide-react";

export interface SendWhatsAppTarget {
  name: string;
  phone: string;
  property_name?: string | null;
  room_number?: string | null;
  bed_label?: string | null;
  agreed_rent_paise?: number | null;
  magic_token?: string | null;
  invoice_number?: string | null;
  invoice_amount_paise?: number | null;
  period_month?: string | null;
  due_date?: string | null;
}

interface Props {
  open: boolean;
  onClose: () => void;
  target: SendWhatsAppTarget | null;
  defaultEventType?: string;
}

export function SendWhatsAppModal({ open, onClose, target, defaultEventType = "rent_reminder" }: Props) {
  const { push } = useToast();
  const qc = useQueryClient();

  const [selectedKey, setSelectedKey] = useState<string>(defaultEventType);
  const [messageText, setMessageText] = useState<string>("");

  // Fetch templates & org settings
  const { data: matrixData } = useQuery({
    queryKey: ["whatsapp-matrix"],
    queryFn: () =>
      api<{
        notification_matrix: Record<string, boolean>;
        wa_templates: Record<string, string>;
      }>("/whatsapp/matrix"),
  });

  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: () => api<any>("/settings"),
  });

  // Dynamic variables map for the target resident
  const buildVariables = (t: SendWhatsAppTarget | null): Record<string, string> => {
    if (!t) return {};
    const d = new Date();
    const currentMonth = d.toLocaleString("en-IN", { month: "long", year: "numeric" });
    const portalBase = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";

    return {
      name: t.name || "Resident",
      org: t.property_name || settings?.name || "PG Co-Living",
      room: t.room_number || "—",
      bed: t.bed_label || "—",
      month: t.period_month || currentMonth,
      amount: t.invoice_amount_paise
        ? formatMoney(t.invoice_amount_paise)
        : t.agreed_rent_paise
        ? formatMoney(t.agreed_rent_paise)
        : "—",
      due_date: t.due_date ? new Date(t.due_date).toLocaleDateString("en-IN") : "05-" + currentMonth,
      link: t.magic_token ? `${portalBase}/portal/${t.magic_token}` : `${portalBase}/portal`,
      date: new Date().toLocaleDateString("en-IN"),
    };
  };

  const interpolate = (tpl: string, vars: Record<string, string>) => {
    let res = tpl;
    for (const [k, v] of Object.entries(vars)) {
      res = res.replace(new RegExp(`{{\\s*${k}\\s*}}`, "g"), v);
    }
    // Clean remaining unreplaced tags
    res = res.replace(/{{\s*[\w.]+\s*}}/g, "");
    return res;
  };

  // Re-compute message when selected template or target changes
  useEffect(() => {
    if (!open || !target) return;
    const templates = matrixData?.wa_templates || {};

    if (selectedKey === "custom") {
      if (!messageText) {
        setMessageText(`Hi ${target.name}, `);
      }
    } else if (templates[selectedKey]) {
      const vars = buildVariables(target);
      setMessageText(interpolate(templates[selectedKey], vars));
    }
  }, [open, selectedKey, target, matrixData]);

  // Mutation to record in outbox
  const sendMutation = useMutation({
    mutationFn: (body: any) =>
      api<{ success: boolean; wa_link: string; message: string }>("/whatsapp/send", {
        method: "POST",
        body,
      }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["whatsapp-logs"] });
      push("Message logged in WhatsApp Outbox!");
      onClose();
      if (data.wa_link) {
        window.open(data.wa_link, "_blank");
      } else if (target?.phone) {
        openWhatsApp(target.phone, messageText);
      }
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const handleSend = () => {
    if (!target) return;
    sendMutation.mutate({
      recipient_name: target.name,
      recipient_phone: target.phone,
      event_type: selectedKey === "custom" ? "custom" : selectedKey,
      custom_message: messageText,
      metadata: {
        property: target.property_name,
        room: target.room_number,
        invoice_number: target.invoice_number,
      },
    });
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(messageText);
    push("Message copied to clipboard!");
  };

  const handleInsertTag = (tag: string) => {
    const vars = buildVariables(target);
    const resolved = vars[tag.replace(/[{}]/g, "").trim()] || tag;
    setMessageText((prev) => `${prev} ${resolved}`);
  };

  const allTemplates = matrixData?.wa_templates || {};

  return (
    <Modal open={open} onClose={onClose} title="Send WhatsApp Message">
      {target && (
        <div className="space-y-4 text-xs">
          {/* Recipient Profile Ribbon */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-line">
            <div>
              <div className="font-bold text-ink text-sm flex items-center gap-1.5">
                <User className="w-4 h-4 text-accent" /> {target.name}
              </div>
              <div className="text-[11px] text-ink-3 font-mono mt-0.5 flex items-center gap-2">
                <span className="flex items-center gap-1"><Phone className="w-3 h-3 text-ink-3" /> {target.phone}</span>
                <span>·</span>
                <span className="flex items-center gap-1"><Building className="w-3 h-3 text-ink-3" /> {target.property_name || "PG"} {target.room_number ? `(Room ${target.room_number})` : ""}</span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">
              <WhatsAppIcon className="w-3 h-3 text-emerald-600" /> WhatsApp Ready
            </span>
          </div>

          {/* Template Selection Dropdown */}
          <Field label="Choose Message Template" hint="Select a saved template or choose custom message">
            <Select
              value={selectedKey}
              onChange={(e) => setSelectedKey(e.target.value)}
              className="font-semibold text-xs"
            >
              <optgroup label="⚡ Standard Co-Living Templates">
                <option value="welcome">🌟 Resident Onboarding &amp; Magic Link</option>
                <option value="rent_invoice">🧾 Monthly Rent Invoice</option>
                <option value="rent_reminder">⏰ Friendly Rent Due Reminder</option>
                <option value="overdue_nudge">⚠️ Urgent Overdue Rent Nudge</option>
                <option value="receipt">✅ Payment Receipt Confirmation</option>
                <option value="agreement">📄 Rental Agreement Share</option>
                <option value="gate_pass">🎟️ Visitor Gate Pass</option>
                <option value="settlement">🧮 Move-Out Settlement Refund</option>
                <option value="meal_menu">🍽️ Daily Food Menu Alert</option>
                <option value="announcement">📣 General Notice / Announcement</option>
              </optgroup>

              {/* Custom Created Templates */}
              {Object.keys(allTemplates).filter(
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
                  {Object.keys(allTemplates)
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

              <optgroup label="✍️ Free Form">
                <option value="custom">✍️ Write Custom Message (No Template)</option>
              </optgroup>
            </Select>
          </Field>

          {/* Dynamic Quick Tag Chips */}
          <div className="space-y-1">
            <span className="caps-label text-[10px] text-ink-3">Quick-Insert Resident Data</span>
            <div className="flex flex-wrap gap-1">
              {["{{name}}", "{{room}}", "{{amount}}", "{{month}}", "{{due_date}}", "{{link}}"].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleInsertTag(tag)}
                  className="px-2 py-0.5 bg-bg hover:bg-accent-soft hover:text-accent-deep border border-line rounded text-[10px] font-mono text-ink-2 transition"
                >
                  + {tag}
                </button>
              ))}
            </div>
          </div>

          {/* Editable Message Box */}
          <Field
            label="Message Preview &amp; Editor"
            hint="You can edit this message directly before sending. Formatted for WhatsApp."
          >
            <textarea
              rows={6}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface p-3 text-xs text-ink focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent font-sans leading-relaxed"
              placeholder="Type WhatsApp message..."
              required
            />
          </Field>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-line">
            <Button type="button" variant="secondary" size="sm" onClick={handleCopy} className="gap-1.5">
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Text</span>
            </Button>

            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="whatsapp"
                size="sm"
                className="font-bold gap-1.5 shadow-sm"
                loading={sendMutation.isPending}
                disabled={!messageText.trim()}
                onClick={handleSend}
              >
                <WhatsAppIcon className="w-4 h-4 text-white" />
                <span>Send on WhatsApp</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
