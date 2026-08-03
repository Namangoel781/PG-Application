"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Property, Settings, Staff } from "@/lib/types";
import { formatMoney, paiseToRupees, rupeesToPaise } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, Select, TextInput } from "@/components/ui/Field";
import { Skeleton } from "@/components/ui/Misc";
import { useToast } from "@/components/ui/Toast";

export default function SettingsPage() {
  const qc = useQueryClient();
  const { push } = useToast();
  const { data, isLoading } = useQuery({ queryKey: ["settings"], queryFn: () => api<Settings>("/settings") });
  const [form, setForm] = useState<Partial<Settings>>({});

  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  const save = useMutation({
    mutationFn: (patch: Partial<Settings>) => api<Settings>("/settings", { method: "PATCH", body: patch }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["settings"] });
      push("Settings saved");
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const bd = form.business_details ?? {};
  const setBd = (k: string, v: string) =>
    setForm({ ...form, business_details: { ...bd, [k]: v } });

  if (isLoading || !data) return <Skeleton className="h-96" />;

  return (
    <div className="max-w-2xl space-y-5">
      <h1 className="text-xl font-bold text-ink">Settings</h1>

      {/* Payments */}
      <Card className="p-5">
        <div className="caps-label mb-3">Payments</div>
        <Field label="Owner UPI VPA" hint="Shown on the tenant pay screen. Format: name@bank">
          <TextInput
            value={form.upi_vpa ?? ""}
            onChange={(e) => setForm({ ...form, upi_vpa: e.target.value })}
            placeholder="sunrisepg@okhdfcbank"
          />
        </Field>
        <div className="mt-3">
          <Button onClick={() => save.mutate({ upi_vpa: form.upi_vpa })} loading={save.isPending}>
            Save payments
          </Button>
        </div>
      </Card>

      {/* Invoice rules */}
      <Card className="p-5">
        <div className="caps-label mb-3">Invoice rules</div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Generation day">
            <TextInput type="number" min={1} max={28} value={form.invoice_generation_day ?? 28}
              onChange={(e) => setForm({ ...form, invoice_generation_day: Number(e.target.value) })} />
          </Field>
          <Field label="Due day">
            <TextInput type="number" min={1} max={28} value={form.invoice_due_day ?? 5}
              onChange={(e) => setForm({ ...form, invoice_due_day: Number(e.target.value) })} />
          </Field>
          <Field label="Pro-rata mode">
            <Select value={form.prorata_mode ?? "actual_days"}
              onChange={(e) => setForm({ ...form, prorata_mode: e.target.value })}>
              <option value="actual_days">Actual days</option>
              <option value="thirty_day">30-day month</option>
            </Select>
          </Field>
        </div>
        <div className="mt-3">
          <Button
            onClick={() => save.mutate({
              invoice_generation_day: form.invoice_generation_day,
              invoice_due_day: form.invoice_due_day,
              prorata_mode: form.prorata_mode,
            })}
            loading={save.isPending}
          >
            Save invoice rules
          </Button>
        </div>
      </Card>

      {/* GST & Taxation */}
      <Card className="p-5">
        <div className="caps-label mb-3">GST &amp; Taxation</div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="GST Rate (%)" hint="e.g. 18 for 18%">
            <TextInput
              type="number"
              step="any"
              value={form.gst_rate !== undefined ? form.gst_rate * 100 : ""}
              onChange={(e) => setForm({ ...form, gst_rate: Number(e.target.value) / 100 })}
              placeholder="e.g. 18"
            />
          </Field>
          <Field label="GST Type">
            <Select
              value={form.gst_type ?? "exclusive"}
              onChange={(e) => setForm({ ...form, gst_type: e.target.value })}
            >
              <option value="exclusive">Exclusive (Added to rent)</option>
              <option value="inclusive">Inclusive (Deducted from rent)</option>
            </Select>
          </Field>
          <Field label="GSTIN (Tax ID)">
            <TextInput
              value={form.gstin ?? ""}
              onChange={(e) => setForm({ ...form, gstin: e.target.value })}
              placeholder="e.g. 07AAAAA1111A1Z1"
            />
          </Field>
        </div>
        <div className="mt-3">
          <Button
            onClick={() =>
              save.mutate({
                gst_rate: form.gst_rate,
                gst_type: form.gst_type,
                gstin: form.gstin,
              })
            }
            loading={save.isPending}
          >
            Save GST Settings
          </Button>
        </div>
      </Card>

      {/* Business & legal details */}
      <Card className="p-5">
        <div className="caps-label mb-1">Business &amp; legal details</div>
        <p className="mb-3 text-xs text-ink-3">
          Company registration and bank details for invoices &amp; records. GST is configured above.
        </p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Registered / legal name">
            <TextInput value={bd.legal_name ?? ""} onChange={(e) => setBd("legal_name", e.target.value)} placeholder="e.g. Sunrise Hospitality Pvt Ltd" />
          </Field>
          <Field label="CIN" hint="Corporate Identification Number">
            <TextInput value={bd.cin ?? ""} onChange={(e) => setBd("cin", e.target.value)} placeholder="e.g. U55101DL2020PTC123456" />
          </Field>
          <Field label="PAN">
            <TextInput value={bd.pan ?? ""} onChange={(e) => setBd("pan", e.target.value)} placeholder="e.g. AAAAA1111A" />
          </Field>
        </div>

        <div className="caps-label mb-3 mt-5 border-t border-line pt-4">Bank account</div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Bank name">
            <TextInput value={bd.bank_name ?? ""} onChange={(e) => setBd("bank_name", e.target.value)} placeholder="e.g. HDFC Bank" />
          </Field>
          <Field label="Account holder name">
            <TextInput value={bd.account_holder ?? ""} onChange={(e) => setBd("account_holder", e.target.value)} placeholder="Account holder" />
          </Field>
          <Field label="Account number">
            <TextInput value={bd.account_number ?? ""} onChange={(e) => setBd("account_number", e.target.value)} placeholder="e.g. 50100XXXXXXXX" />
          </Field>
          <Field label="IFSC">
            <TextInput value={bd.ifsc ?? ""} onChange={(e) => setBd("ifsc", e.target.value)} placeholder="e.g. HDFC0001234" />
          </Field>
          <Field label="Branch">
            <TextInput value={bd.branch ?? ""} onChange={(e) => setBd("branch", e.target.value)} placeholder="e.g. Sector 62, Noida" />
          </Field>
        </div>

        <div className="mt-4">
          <Field label="Other details" hint="Any additional legal / registration notes">
            <textarea
              value={bd.notes ?? ""}
              onChange={(e) => setBd("notes", e.target.value)}
              rows={3}
              placeholder="e.g. FSSAI license, trade license number, registered address…"
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </Field>
        </div>

        <div className="mt-3">
          <Button onClick={() => save.mutate({ business_details: form.business_details ?? {} })} loading={save.isPending}>
            Save business details
          </Button>
        </div>
      </Card>

      {/* Rent agreement defaults */}
      <Card className="p-5">
        <div className="caps-label mb-1">Rent agreement</div>
        <p className="mb-3 text-xs text-ink-3">
          Owner details &amp; default terms auto-filled into every tenant&apos;s rent agreement.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Owner Govt ID" hint="Aadhaar / PAN shown on the agreement">
            <TextInput value={bd.owner_govt_id ?? ""} onChange={(e) => setBd("owner_govt_id", e.target.value)} placeholder="e.g. AAAAA1111A" />
          </Field>
          <Field label="Owner phone">
            <TextInput value={bd.owner_phone ?? ""} onChange={(e) => setBd("owner_phone", e.target.value)} placeholder="e.g. 9810011111" />
          </Field>
          <Field label="Owner address">
            <TextInput value={bd.owner_address ?? ""} onChange={(e) => setBd("owner_address", e.target.value)} placeholder="Owner's residential address" />
          </Field>
          <Field label="Jurisdiction city" hint="Courts for disputes">
            <TextInput value={bd.jurisdiction_city ?? ""} onChange={(e) => setBd("jurisdiction_city", e.target.value)} placeholder="e.g. Noida" />
          </Field>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-4">
          <Field label="Lock-in (months)">
            <TextInput type="number" value={bd.lock_in_months ?? "3"} onChange={(e) => setBd("lock_in_months", e.target.value)} />
          </Field>
          <Field label="Notice (days)">
            <TextInput type="number" value={bd.notice_days ?? "30"} onChange={(e) => setBd("notice_days", e.target.value)} />
          </Field>
          <Field label="Deposit refund (days)">
            <TextInput type="number" value={bd.deposit_refund_days ?? "30"} onChange={(e) => setBd("deposit_refund_days", e.target.value)} />
          </Field>
          <Field label="Electricity">
            <Select value={bd.electricity_mode ?? "separate"} onChange={(e) => setBd("electricity_mode", e.target.value)}>
              <option value="included">Included in rent</option>
              <option value="separate">Billed separately</option>
              <option value="submeter">Sub-meter</option>
            </Select>
          </Field>
        </div>

        <div className="mt-4">
          <Field label="House rules (Annexure A)" hint="One rule per line">
            <textarea
              value={bd.house_rules ?? ""}
              onChange={(e) => setBd("house_rules", e.target.value)}
              rows={4}
              placeholder={"Gate closes at 11 pm\nNo smoking or alcohol\nGuests only in the common area until 8 pm"}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </Field>
        </div>

        <div className="mt-3">
          <Button onClick={() => save.mutate({ business_details: form.business_details ?? {} })} loading={save.isPending}>
            Save agreement defaults
          </Button>
        </div>
      </Card>

      {/* Branding */}
      <Card className="p-5">
        <div className="caps-label mb-3">Branding</div>
        <Field label="Organisation name">
          <TextInput value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <div className="mt-3">
          <Field label="Accent colour">
            <input
              type="color"
              value={form.accent_color ?? "#2a5fc4"}
              onChange={(e) => setForm({ ...form, accent_color: e.target.value })}
              className="h-10 w-20 rounded border border-line"
            />
          </Field>
        </div>
        <div className="mt-3">
          <Button onClick={() => save.mutate({ name: form.name, accent_color: form.accent_color })} loading={save.isPending}>
            Save branding
          </Button>
        </div>
      </Card>

      <StaffSection />
    </div>
  );
}

function StaffSection() {
  const qc = useQueryClient();
  const { push } = useToast();
  const [open, setOpen] = useState(false);

  const { data: staff } = useQuery({ queryKey: ["staff"], queryFn: () => api<Staff[]>("/settings/staff") });
  const { data: properties } = useQuery({ queryKey: ["properties"], queryFn: () => api<Property[]>("/properties") });

  const [f, setF] = useState({ email: "", password: "", full_name: "", phone: "", discountRupees: 1000, propertyId: "" });

  const invite = useMutation({
    mutationFn: () =>
      api<Staff>("/settings/staff", {
        method: "POST",
        body: {
          email: f.email,
          password: f.password,
          full_name: f.full_name,
          phone: f.phone || null,
          property_id: f.propertyId,
          discount_limit_paise: rupeesToPaise(f.discountRupees),
        },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staff"] });
      push(`Invited ${f.full_name}`);
      setOpen(false);
      setF({ email: "", password: "", full_name: "", phone: "", discountRupees: 1000, propertyId: "" });
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const propName = (id: string | null) => properties?.find((p) => p.id === id)?.name ?? "—";

  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <span className="caps-label">Staff (managers)</span>
        <Button variant="secondary" onClick={() => setOpen(true)}>+ Invite manager</Button>
      </div>
      {!staff || staff.length === 0 ? (
        <p className="text-sm text-ink-3">No managers yet.</p>
      ) : (
        <div className="divide-y divide-line">
          {staff.map((s) => (
            <div key={s.id} className="flex items-center justify-between py-2 text-sm">
              <div>
                <div className="font-semibold text-ink">{s.full_name}</div>
                <div className="text-xs text-ink-2">{s.email}</div>
              </div>
              <div className="text-right text-xs text-ink-2">
                <div>{propName(s.property_id)}</div>
                <div className="tabular">Discount ≤ {formatMoney(s.discount_limit_paise)}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Invite manager">
        <form onSubmit={(e) => { e.preventDefault(); invite.mutate(); }} className="space-y-4">
          <Field label="Full name"><TextInput value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} required /></Field>
          <Field label="Email"><TextInput type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
          <Field label="Phone (WhatsApp)"><TextInput value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Temporary password"><TextInput value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></Field>
          <Field label="Discount limit (₹)" hint="Max discount vs default rate this manager may apply">
            <TextInput type="number" value={f.discountRupees} onChange={(e) => setF({ ...f, discountRupees: Number(e.target.value) })} />
          </Field>
          <Field label="Assigned property" hint="A manager is bound to exactly one property">
            <Select value={f.propertyId} onChange={(e) => setF({ ...f, propertyId: e.target.value })} required>
              <option value="" disabled>Select a property…</option>
              {properties?.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Select>
            {(!properties || properties.length === 0) && <span className="text-xs text-ink-3">Add a property first.</span>}
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={invite.isPending}>Invite</Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
