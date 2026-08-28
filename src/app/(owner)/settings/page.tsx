"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Property, Settings, Staff, BankAccount, Role } from "@/lib/types";
import { formatMoney, paiseToRupees, rupeesToPaise } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, Select, TextInput } from "@/components/ui/Field";
import { Skeleton } from "@/components/ui/Misc";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth";

export default function SettingsPage() {
  const qc = useQueryClient();
  const { push } = useToast();
  const { data, isLoading } = useQuery({ queryKey: ["settings"], queryFn: () => api<Settings>("/settings") });
  const [form, setForm] = useState<Partial<Settings>>({});

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<BankAccount | null>(null);
  const [bankForm, setBankForm] = useState<Partial<BankAccount>>({});

  const bd = form.business_details ?? {};
  const setBd = (k: string, v: any) =>
    setForm({ ...form, business_details: { ...bd, [k]: v } });

  useEffect(() => {
    if (data) {
      let migratedBd = { ...data.business_details };
      if (!migratedBd.bank_accounts || migratedBd.bank_accounts.length === 0) {
        if (migratedBd.bank_name || migratedBd.account_number || migratedBd.ifsc) {
          migratedBd.bank_accounts = [
            {
              id: "legacy-primary-account",
              bank_name: migratedBd.bank_name || "",
              account_holder: migratedBd.account_holder || "",
              account_number: migratedBd.account_number || "",
              ifsc: migratedBd.ifsc || "",
              branch: migratedBd.branch || "",
              is_primary: true,
            }
          ];
        } else {
          migratedBd.bank_accounts = [];
        }
      }
      setForm({
        ...data,
        business_details: migratedBd
      });
    }
  }, [data]);

  useEffect(() => {
    if (modalOpen) {
      if (editingAccount) {
        setBankForm(editingAccount);
      } else {
        const currentAccounts = bd.bank_accounts ?? [];
        setBankForm({
          bank_name: "",
          account_holder: "",
          account_number: "",
          ifsc: "",
          branch: "",
          is_primary: currentAccounts.length === 0,
        });
      }
    }
  }, [modalOpen, editingAccount]);

  const saveAccount = (accountData: Omit<BankAccount, "id"> & { id?: string }) => {
    const currentAccounts = bd.bank_accounts ?? [];
    let updatedAccounts: BankAccount[] = [];

    const isPrimary = accountData.is_primary || currentAccounts.length === 0;

    if (accountData.id) {
      // Edit existing
      updatedAccounts = currentAccounts.map((acc) => {
        if (acc.id === accountData.id) {
          return {
            ...acc,
            ...accountData,
            is_primary: isPrimary,
          };
        }
        return {
          ...acc,
          is_primary: isPrimary ? false : acc.is_primary,
        };
      });
    } else {
      // Add new
      const newAcc: BankAccount = {
        id: `acc-${Date.now()}`,
        bank_name: accountData.bank_name,
        account_holder: accountData.account_holder,
        account_number: accountData.account_number,
        ifsc: accountData.ifsc,
        branch: accountData.branch || "",
        is_primary: isPrimary,
      };

      updatedAccounts = [
        ...currentAccounts.map((acc) => ({
          ...acc,
          is_primary: isPrimary ? false : acc.is_primary,
        })),
        newAcc,
      ];
    }

    // Ensure at least one account is primary if list is not empty
    if (updatedAccounts.length > 0 && !updatedAccounts.some((acc) => acc.is_primary)) {
      updatedAccounts[0].is_primary = true;
    }

    setBd("bank_accounts", updatedAccounts);
    setModalOpen(false);
    setEditingAccount(null);
  };

  const deleteAccount = (id: string) => {
    const currentAccounts = bd.bank_accounts ?? [];
    let updatedAccounts = currentAccounts.filter((acc) => acc.id !== id);

    // If we deleted the primary account, mark another one as primary
    if (updatedAccounts.length > 0 && !updatedAccounts.some((acc) => acc.is_primary)) {
      updatedAccounts[0].is_primary = true;
    }

    setBd("bank_accounts", updatedAccounts);
  };

  const handleSaveBusinessDetails = () => {
    const currentBd = { ...(form.business_details ?? {}) };
    const accounts = currentBd.bank_accounts ?? [];
    const primaryAcc = accounts.find((a) => a.is_primary) ?? accounts[0];

    if (primaryAcc) {
      currentBd.bank_name = primaryAcc.bank_name;
      currentBd.account_holder = primaryAcc.account_holder;
      currentBd.account_number = primaryAcc.account_number;
      currentBd.ifsc = primaryAcc.ifsc;
      currentBd.branch = primaryAcc.branch || "";
    } else {
      currentBd.bank_name = "";
      currentBd.account_holder = "";
      currentBd.account_number = "";
      currentBd.ifsc = "";
      currentBd.branch = "";
    }

    save.mutate({ name: form.name, business_details: currentBd });
  };

  const save = useMutation({
    mutationFn: (patch: Partial<Settings>) => api<Settings>("/settings", { method: "PATCH", body: patch }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["settings"] });
      push("Settings saved successfully!");
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  if (isLoading || !data) return <Skeleton className="h-96" />;

  return (
    <div className="max-w-3xl space-y-6">
      {/* Main Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-line/80">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-accent-soft text-accent-deep border border-accent/30 shadow-2xs flex items-center justify-center shrink-0">
            <span className="text-xl">⚙️</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-extrabold tracking-tight text-ink">Settings &amp; Configuration</h1>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-accent-soft text-accent-deep border border-accent/30 shadow-2xs">
                Admin Control
              </span>
            </div>
            <p className="text-xs font-medium text-ink-2 mt-0.5">
              Manage your organisation profile, taxation, payment collections, and team access permissions.
            </p>
          </div>
        </div>
      </div>

      {/* Payments */}
      <Card className="p-5 space-y-4">
        <div className="border-b border-line/60 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 text-sm border border-emerald-200/80 shadow-2xs font-bold">💳</span>
            <div>
              <h2 className="text-sm font-extrabold text-ink tracking-tight">Payment Collections &amp; Gateway</h2>
              <p className="text-xs font-medium text-ink-2 mt-0.5">
                Configure direct UPI handle and dynamic payment QR for resident collections.
              </p>
            </div>
          </div>
        </div>
        <Field label="Owner UPI VPA" hint="Shown on resident pay screen (e.g. yourname@okhdfcbank)">
          <TextInput
            value={form.upi_vpa ?? ""}
            onChange={(e) => setForm({ ...form, upi_vpa: e.target.value })}
            placeholder="e.g. sunrisehospitality@icici"
          />
        </Field>
        <div className="pt-1">
          <Button onClick={() => save.mutate({ upi_vpa: form.upi_vpa })} loading={save.isPending}>
            Save UPI Settings
          </Button>
        </div>
      </Card>

      {/* Invoice rules */}
      <Card className="p-5 space-y-4">
        <div className="border-b border-line/60 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-700 text-sm border border-blue-200/80 shadow-2xs font-bold">🧾</span>
            <div>
              <h2 className="text-sm font-extrabold text-ink tracking-tight">Automated Invoicing Rules</h2>
              <p className="text-xs font-medium text-ink-2 mt-0.5">
                Set billing generation cycles, default payment due windows, and pro-rata calculation method.
              </p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Invoice Generation Day" hint="Day of month to generate bills (1–28)">
            <TextInput
              type="number"
              min={1}
              max={28}
              value={form.invoice_generation_day ?? 1}
              onChange={(e) => setForm({ ...form, invoice_generation_day: Number(e.target.value) })}
            />
          </Field>
          <Field label="Payment Due Day" hint="Last day before late reminders">
            <TextInput
              type="number"
              min={1}
              max={28}
              value={form.invoice_due_day ?? 5}
              onChange={(e) => setForm({ ...form, invoice_due_day: Number(e.target.value) })}
            />
          </Field>
          <Field label="Pro-rata Calculation">
            <Select
              value={form.prorata_mode ?? "actual_days"}
              onChange={(e) => setForm({ ...form, prorata_mode: e.target.value })}
            >
              <option value="actual_days">Actual days in month (28/30/31)</option>
              <option value="thirty_day">Standard 30-day month</option>
            </Select>
          </Field>
        </div>
        <div className="pt-1">
          <Button
            onClick={() =>
              save.mutate({
                invoice_generation_day: form.invoice_generation_day,
                invoice_due_day: form.invoice_due_day,
                prorata_mode: form.prorata_mode,
              })
            }
            loading={save.isPending}
          >
            Save Invoicing Rules
          </Button>
        </div>
      </Card>

      {/* GST & Taxation */}
      <Card className="p-5 space-y-4">
        <div className="border-b border-line/60 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-purple-50 text-purple-700 text-sm border border-purple-200/80 shadow-2xs font-bold">🏛️</span>
            <div>
              <h2 className="text-sm font-extrabold text-ink tracking-tight">GST &amp; Tax Compliance</h2>
              <p className="text-xs font-medium text-ink-2 mt-0.5">
                Configure GST rates and GSTIN to print on tenant tax invoices.
              </p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="GST Rate (%)" hint="e.g. 12 or 18">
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
              <option value="exclusive">Exclusive (Added to base rent)</option>
              <option value="inclusive">Inclusive (Included within rent)</option>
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
        <div className="pt-1">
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
      <Card className="p-5 space-y-4">
        <div className="border-b border-line/60 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-700 text-sm border border-amber-200/80 shadow-2xs font-bold">🏢</span>
            <div>
              <h2 className="text-sm font-extrabold text-ink tracking-tight">Business &amp; Legal Details</h2>
              <p className="text-xs font-medium text-ink-2 mt-0.5">
                Organisation brand name, registered company details, and bank accounts for invoices &amp; records.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Organisation / Brand Name" hint="Display name in resident portals & receipts">
            <TextInput
              value={form.name ?? ""}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Sunrise Stays"
            />
          </Field>
          <Field label="Registered / Legal Name" hint="Official company entity name">
            <TextInput
              value={bd.legal_name ?? ""}
              onChange={(e) => setBd("legal_name", e.target.value)}
              placeholder="e.g. Sunrise Hospitality Pvt Ltd"
            />
          </Field>
          <Field label="CIN" hint="Corporate Identification Number">
            <TextInput
              value={bd.cin ?? ""}
              onChange={(e) => setBd("cin", e.target.value)}
              placeholder="e.g. U55101DL2020PTC123456"
            />
          </Field>
          <Field label="PAN (Company / Owner PAN)">
            <TextInput
              value={bd.pan ?? ""}
              onChange={(e) => setBd("pan", e.target.value)}
              placeholder="e.g. AAAAA1111A"
            />
          </Field>
        </div>

        <div className="border-t border-line/80 pt-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-indigo-50 text-indigo-700 text-xs border border-indigo-200/80 font-bold shadow-2xs">🏦</span>
            <div>
              <h3 className="text-xs font-extrabold text-ink uppercase tracking-wider">Bank Accounts</h3>
              <p className="text-[11px] font-medium text-ink-2">Accounts printed on invoices for direct IMPS/NEFT transfers.</p>
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            className="text-xs py-1 px-3 min-h-0 font-bold bg-surface-hover hover:bg-bg border-line"
            onClick={() => {
              setEditingAccount(null);
              setModalOpen(true);
            }}
          >
            + Add Bank Account
          </Button>
        </div>

        {/* List of bank accounts */}
        {!bd.bank_accounts || bd.bank_accounts.length === 0 ? (
          <div className="text-center py-6 border border-dashed border-line rounded-xl text-ink-2 font-medium text-xs bg-bg/40">
            No bank accounts added yet. Click &ldquo;+ Add Bank Account&rdquo; to configure your receiving account.
          </div>
        ) : (
          <div className="space-y-3">
            {bd.bank_accounts.map((acc: BankAccount) => (
              <div
                key={acc.id}
                className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${acc.is_primary ? "border-accent bg-accent-soft/20 shadow-2xs" : "border-line bg-surface"
                  }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-ink">{acc.bank_name}</span>
                    {acc.is_primary && (
                      <span className="text-[10px] font-bold text-accent-deep bg-accent-soft px-2 py-0.5 rounded-full border border-accent/20">
                        Primary Account
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-ink font-mono">
                    <div><span className="text-ink-2 font-sans font-medium">Holder:</span> {acc.account_holder}</div>
                    <div><span className="text-ink-2 font-sans font-medium">A/C:</span> {acc.account_number}</div>
                    <div><span className="text-ink-2 font-sans font-medium">IFSC:</span> {acc.ifsc}</div>
                    {acc.branch && <div><span className="text-ink-2 font-sans font-medium">Branch:</span> {acc.branch}</div>}
                  </div>
                </div>
                <div className="flex items-center gap-2 self-end sm:self-center">
                  <Button
                    type="button"
                    variant="secondary"
                    className="px-2.5 py-1 text-xs min-h-0 font-bold"
                    onClick={() => {
                      setEditingAccount(acc);
                      setModalOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    className="px-2.5 py-1 text-xs min-h-0 font-bold"
                    onClick={() => deleteAccount(acc.id)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-4">
          <Field label="Other Legal Notes / Details" hint="Any additional license numbers, registered address, etc.">
            <textarea
              value={bd.notes ?? ""}
              onChange={(e) => setBd("notes", e.target.value)}
              rows={3}
              placeholder="e.g. FSSAI license, trade license number, registered corporate address…"
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </Field>
        </div>

        <div className="pt-1">
          <Button onClick={handleSaveBusinessDetails} loading={save.isPending}>
            Save Business &amp; Legal Details
          </Button>
        </div>
      </Card>

      {/* Rent agreement defaults */}
      <Card className="p-5 space-y-4">
        <div className="border-b border-line/60 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-700 text-sm border border-rose-200/80 shadow-2xs font-bold">📄</span>
            <div>
              <h2 className="text-sm font-extrabold text-ink tracking-tight">Default Tenancy &amp; Agreement Terms</h2>
              <p className="text-xs font-medium text-ink-2 mt-0.5">
                Default policy terms and legal jurisdiction auto-filled into digital rent agreements.
              </p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Owner Govt ID" hint="Aadhaar / PAN shown on agreements">
            <TextInput value={bd.owner_govt_id ?? ""} onChange={(e) => setBd("owner_govt_id", e.target.value)} placeholder="e.g. AAAAA1111A" />
          </Field>
          <Field label="Owner Phone Number">
            <TextInput value={bd.owner_phone ?? ""} onChange={(e) => setBd("owner_phone", e.target.value)} placeholder="e.g. 9810011111" />
          </Field>
          <Field label="Owner Address">
            <TextInput value={bd.owner_address ?? ""} onChange={(e) => setBd("owner_address", e.target.value)} placeholder="Owner's residential address" />
          </Field>
          <Field label="Legal Jurisdiction City" hint="Courts for dispute resolution">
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
          <Field label="Electricity Billing">
            <Select value={bd.electricity_mode ?? "separate"} onChange={(e) => setBd("electricity_mode", e.target.value)}>
              <option value="included">Included in rent</option>
              <option value="separate">Billed separately</option>
              <option value="submeter">Sub-meter</option>
            </Select>
          </Field>
        </div>

        <div className="mt-4">
          <Field label="Default House Rules (Annexure A)" hint="One rule per line">
            <textarea
              value={bd.house_rules ?? ""}
              onChange={(e) => setBd("house_rules", e.target.value)}
              rows={4}
              placeholder={"Gate closes at 11 pm\nNo smoking or alcohol on premises\nGuests allowed in common area until 8 pm"}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </Field>
        </div>

        <div className="pt-1">
          <Button onClick={() => save.mutate({ business_details: form.business_details ?? {} })} loading={save.isPending}>
            Save Agreement Defaults
          </Button>
        </div>
      </Card>

      <StaffSection />

      {/* Add/Edit Bank Account Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingAccount(null);
        }}
        title={editingAccount ? "Edit Bank Account" : "Add Bank Account"}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveAccount({
              id: bankForm.id,
              bank_name: bankForm.bank_name || "",
              account_holder: bankForm.account_holder || "",
              account_number: bankForm.account_number || "",
              ifsc: bankForm.ifsc || "",
              branch: bankForm.branch || "",
              is_primary: bankForm.is_primary || false,
            });
          }}
          className="space-y-4"
        >
          <Field label="Bank Name">
            <TextInput
              value={bankForm.bank_name ?? ""}
              onChange={(e) => setBankForm({ ...bankForm, bank_name: e.target.value })}
              placeholder="e.g. HDFC Bank"
              required
            />
          </Field>
          <Field label="Account Holder Name">
            <TextInput
              value={bankForm.account_holder ?? ""}
              onChange={(e) => setBankForm({ ...bankForm, account_holder: e.target.value })}
              placeholder="e.g. Rajesh Kumar"
              required
            />
          </Field>
          <Field label="Account Number">
            <TextInput
              value={bankForm.account_number ?? ""}
              onChange={(e) => setBankForm({ ...bankForm, account_number: e.target.value })}
              placeholder="e.g. 50100XXXXXXXX"
              required
            />
          </Field>
          <Field label="IFSC Code">
            <TextInput
              value={bankForm.ifsc ?? ""}
              onChange={(e) => setBankForm({ ...bankForm, ifsc: e.target.value })}
              placeholder="e.g. HDFC0001234"
              required
            />
          </Field>
          <Field label="Branch (Optional)">
            <TextInput
              value={bankForm.branch ?? ""}
              onChange={(e) => setBankForm({ ...bankForm, branch: e.target.value })}
              placeholder="e.g. Sector 62, Noida"
            />
          </Field>
          <div className="flex items-center gap-2 pt-2">
            <input
              type="checkbox"
              id="is_primary"
              checked={bankForm.is_primary ?? false}
              disabled={editingAccount?.is_primary || (bd.bank_accounts ?? []).length === 0}
              onChange={(e) => setBankForm({ ...bankForm, is_primary: e.target.checked })}
              className="rounded border-line bg-surface text-accent focus:ring-accent"
            />
            <label htmlFor="is_primary" className="text-xs text-ink-2 select-none cursor-pointer">
              Set as primary bank account
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-line">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setModalOpen(false);
                setEditingAccount(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit">
              {editingAccount ? "Save Changes" : "Add Account"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function StaffSection() {
  const qc = useQueryClient();
  const { push } = useToast();
  const { me } = useAuth();

  const [open, setOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<Staff | null>(null);
  const [successDelivery, setSuccessDelivery] = useState<{
    name: string;
    email: string;
    phone?: string | null;
    wa_link?: string | null;
    email_sent?: boolean;
    roleTitle: string;
  } | null>(null);

  const { data: staff } = useQuery({ queryKey: ["staff"], queryFn: () => api<Staff[]>("/settings/staff") });
  const { data: properties } = useQuery({ queryKey: ["properties"], queryFn: () => api<Property[]>("/properties") });

  const [f, setF] = useState({
    email: "",
    password: "",
    full_name: "",
    phone: "",
    discountRupees: 1000,
    propertyId: "",
    roleType: "property_manager" as "property_manager" | "co_owner" | "org_owner",
  });

  const [editF, setEditF] = useState({
    id: "",
    full_name: "",
    phone: "",
    roleType: "property_manager" as "property_manager" | "co_owner" | "org_owner",
    propertyId: "",
    discountRupees: 1000,
    password: "",
  });

  const getResolvedRole = (roleType: "property_manager" | "co_owner" | "org_owner"): { role: Role; role_title: string } => {
    if (roleType === "co_owner") return { role: "org_owner", role_title: "Co-Owner" };
    if (roleType === "org_owner") return { role: "org_owner", role_title: "Owner" };
    return { role: "property_manager", role_title: "Property Manager" };
  };

  const invite = useMutation({
    mutationFn: () => {
      const { role, role_title } = getResolvedRole(f.roleType);
      return api<Staff>("/settings/staff", {
        method: "POST",
        body: {
          email: f.email,
          password: f.password,
          full_name: f.full_name,
          phone: f.phone || null,
          role,
          role_title,
          property_id: role === "org_owner" ? null : f.propertyId,
          discount_limit_paise: role === "org_owner" ? 0 : rupeesToPaise(f.discountRupees),
        },
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["staff"] });
      const { role_title } = getResolvedRole(f.roleType);
      push(`Invited ${f.full_name} as ${role_title}! Credentials dispatched.`);
      setSuccessDelivery({
        name: f.full_name,
        email: f.email,
        phone: f.phone,
        wa_link: res.wa_link,
        email_sent: res.email_sent,
        roleTitle: role_title,
      });
      setOpen(false);
      setF({ email: "", password: "", full_name: "", phone: "", discountRupees: 1000, propertyId: "", roleType: "property_manager" });
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const updateStaff = useMutation({
    mutationFn: () => {
      const { role, role_title } = getResolvedRole(editF.roleType);
      return api<Staff>(`/settings/staff/${editF.id}`, {
        method: "PATCH",
        body: {
          full_name: editF.full_name,
          phone: editF.phone || null,
          role,
          property_id: role === "org_owner" ? null : editF.propertyId,
          discount_limit_paise: role === "org_owner" ? 0 : rupeesToPaise(editF.discountRupees),
          password: editF.password || undefined,
        },
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["staff"] });
      push(`Updated details for ${editF.full_name}`);
      if (editF.password && res.wa_link) {
        setSuccessDelivery({
          name: editF.full_name,
          email: editingStaff?.email || "",
          phone: editF.phone,
          wa_link: res.wa_link,
          email_sent: res.email_sent,
          roleTitle: getResolvedRole(editF.roleType).role_title,
        });
      }
      setEditOpen(false);
      setEditingStaff(null);
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const deleteStaff = useMutation({
    mutationFn: (id: string) =>
      api(`/settings/staff/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staff"] });
      push("Staff member deleted successfully");
      setEditOpen(false);
      setEditingStaff(null);
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const handleOpenEdit = (s: Staff) => {
    setEditingStaff(s);
    setEditF({
      id: s.id,
      full_name: s.full_name,
      phone: s.phone || "",
      roleType: s.role === "org_owner" ? "org_owner" : "property_manager",
      propertyId: s.property_id || "",
      discountRupees: paiseToRupees(s.discount_limit_paise),
      password: "",
    });
    setEditOpen(true);
  };

  const propName = (id: string | null) => properties?.find((p) => p.id === id)?.name ?? "—";

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-line/80 pb-3.5 gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 text-base border border-indigo-200/80 shadow-2xs font-bold shrink-0">👥</span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-extrabold text-ink tracking-tight">Team &amp; Staff</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200 shadow-2xs">
                {staff?.length || 0} Members
              </span>
            </div>
            <p className="text-xs font-medium text-ink-2 mt-0.5">
              Manage owners, co-owners, and managers who can access this app.
            </p>
          </div>
        </div>
        <Button variant="secondary" onClick={() => setOpen(true)} className="font-bold text-xs bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100 shrink-0">
          + Add Team Member
        </Button>
      </div>

      {/* Success Notification Banner for recent credential dispatch */}
      {successDelivery && (
        <div className="p-4 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
          <div className="text-xs space-y-0.5">
            <div className="font-bold text-emerald-900 flex items-center gap-1.5">
              <span>✅ Login details sent to {successDelivery.name} ({successDelivery.roleTitle})</span>
            </div>
            <div className="text-emerald-800">
              Email sent to <span className="font-mono font-semibold">{successDelivery.email}</span>
              {successDelivery.phone && (
                <span> and WhatsApp sent to <span className="font-mono font-semibold">{successDelivery.phone}</span></span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {successDelivery.wa_link && (
              <a
                href={successDelivery.wa_link}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg shadow-2xs transition"
              >
                <span>💬 Open WhatsApp</span>
              </a>
            )}
            <button
              onClick={() => setSuccessDelivery(null)}
              className="text-xs text-emerald-700 hover:text-emerald-900 font-bold px-2 py-1"
            >
              ✕ Close
            </button>
          </div>
        </div>
      )}

      {!staff || staff.length === 0 ? (
        <p className="text-sm text-ink-2 font-medium py-4 text-center">No team members added yet.</p>
      ) : (
        <div className="divide-y divide-line">
          {staff.map((s) => (
            <div key={s.id} className="flex items-center justify-between py-3 text-sm">
              <div>
                <div className="flex items-center font-bold text-ink text-sm">
                  {s.full_name}
                  {s.role === "org_owner" && (
                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200 ml-2 shadow-2xs">
                      Owner / Co-Owner
                    </span>
                  )}
                  {s.role === "property_manager" && (
                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 ml-2 shadow-2xs">
                      Manager
                    </span>
                  )}
                  {s.id === me?.id && (
                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-bg text-ink-2 ml-2 border border-line">
                      You
                    </span>
                  )}
                </div>
                <div className="text-xs font-mono text-ink-2 mt-0.5 flex items-center gap-3">
                  <span>{s.email}</span>
                  {s.phone && <span className="text-ink-3">📱 {s.phone}</span>}
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right text-xs">
                  {s.role === "org_owner" ? (
                    <div className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      Full Access
                    </div>
                  ) : (
                    <>
                      <div className="font-bold text-ink">{propName(s.property_id)}</div>
                      <div className="text-ink-2 text-[11px] font-medium">Discount Limit: {formatMoney(s.discount_limit_paise)}</div>
                    </>
                  )}
                </div>
                {s.id !== me?.id && (
                  <Button
                    variant="secondary"
                    className="px-2.5 py-1 text-xs min-h-0 font-bold"
                    onClick={() => handleOpenEdit(s)}
                  >
                    Edit Access
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Invite Member Modal */}
      <Modal open={open} onClose={() => setOpen(false)} title="Add Team Member">
        <form onSubmit={(e) => { e.preventDefault(); invite.mutate(); }} className="space-y-4">
          <Field label="Role & Access">
            <Select value={f.roleType} onChange={(e) => setF({ ...f, roleType: e.target.value as any })}>
              <option value="property_manager">Property Manager (Manages one PG building)</option>
              <option value="co_owner">Co-Owner (Full access to all PGs &amp; money)</option>
              <option value="org_owner">Owner (Full Admin Access)</option>
            </Select>
          </Field>
          <Field label="Full Name"><TextInput value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} placeholder="e.g. Rahul Sharma" required /></Field>
          <Field label="Email Address" hint="Login info will be sent to this email"><TextInput type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="e.g. rahul@pg.com" required /></Field>
          <Field label="Phone Number (WhatsApp)" hint="Login info will also be sent to this WhatsApp number"><TextInput value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="e.g. 9876543210" /></Field>
          <Field label="Password" hint="Temporary password for initial login"><TextInput value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} placeholder="Create a password" required /></Field>
          
          {f.roleType === "property_manager" && (
            <>
              <Field label="Max Discount Allowed (₹)" hint="Maximum discount this manager can offer to tenants">
                <TextInput type="number" value={f.discountRupees} onChange={(e) => setF({ ...f, discountRupees: Number(e.target.value) })} />
              </Field>
              <Field label="Assigned PG Building" hint="Manager can only manage this PG">
                <Select value={f.propertyId} onChange={(e) => setF({ ...f, propertyId: e.target.value })} required>
                  <option value="" disabled>Choose assigned PG…</option>
                  {properties?.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </Select>
                {(!properties || properties.length === 0) && <span className="text-xs text-ink-3">Add a PG first.</span>}
              </Field>
            </>
          )}

          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-900 space-y-1">
            <span className="font-bold flex items-center gap-1">📨 Instant Delivery:</span>
            <span>Login details and password will be sent automatically to the member&apos;s <strong>Email</strong> and <strong>WhatsApp</strong> right after saving.</span>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={invite.isPending}>Save &amp; Send Login Info</Button>
          </div>
        </form>
      </Modal>

      {/* Edit / Manage Access Modal */}
      <Modal open={editOpen} onClose={() => { setEditOpen(false); setEditingStaff(null); }} title="Edit Team Member">
        {editingStaff && (
          <form onSubmit={(e) => { e.preventDefault(); updateStaff.mutate(); }} className="space-y-4">
            <div className="bg-bg p-3 rounded-xl border border-line text-xs space-y-1">
              <div><span className="font-bold text-ink">Login Email:</span> <span className="font-mono text-ink-2">{editingStaff.email}</span></div>
              <div><span className="font-bold text-ink">Account Status:</span> <span className="font-bold text-emerald-700">{editingStaff.is_active ? "Active" : "Disabled"}</span></div>
            </div>

            <Field label="Role & Access">
              <Select value={editF.roleType} onChange={(e) => setEditF({ ...editF, roleType: e.target.value as any })}>
                <option value="property_manager">Property Manager (Manages one PG building)</option>
                <option value="co_owner">Co-Owner (Full access to all PGs &amp; money)</option>
                <option value="org_owner">Owner (Full Admin Access)</option>
              </Select>
            </Field>

            <Field label="Full Name"><TextInput value={editF.full_name} onChange={(e) => setEditF({ ...editF, full_name: e.target.value })} required /></Field>
            <Field label="Phone Number (WhatsApp)"><TextInput value={editF.phone} onChange={(e) => setEditF({ ...editF, phone: e.target.value })} /></Field>
            <Field label="Change Password (Optional)" hint="Leave blank to keep the same password">
              <TextInput value={editF.password} onChange={(e) => setEditF({ ...editF, password: e.target.value })} placeholder="Enter new password to change..." />
            </Field>

            {editF.roleType === "property_manager" && (
              <>
                <Field label="Max Discount Allowed (₹)" hint="Max discount this manager can offer">
                  <TextInput type="number" value={editF.discountRupees} onChange={(e) => setEditF({ ...editF, discountRupees: Number(e.target.value) })} />
                </Field>
                <Field label="Assigned PG Building">
                  <Select value={editF.propertyId} onChange={(e) => setEditF({ ...editF, propertyId: e.target.value })} required>
                    <option value="" disabled>Choose assigned PG…</option>
                    {properties?.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </Select>
                </Field>
              </>
            )}

            <div className="flex items-center justify-between pt-4 border-t border-line">
              <Button type="button" variant="danger" loading={deleteStaff.isPending} onClick={() => {
                if (confirm(`Are you sure you want to remove ${editingStaff.full_name}?`)) {
                  deleteStaff.mutate(editingStaff.id);
                }
              }}>
                Remove Member
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" onClick={() => { setEditOpen(false); setEditingStaff(null); }}>Cancel</Button>
                <Button type="submit" loading={updateStaff.isPending}>Save Changes</Button>
              </div>
            </div>
          </form>
        )}
      </Modal>
    </Card>
  );
}

