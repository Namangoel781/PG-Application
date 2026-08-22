"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, TextInput } from "@/components/ui/Field";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/Toast";
import { formatMoney } from "@/lib/format";
import { PaymentGatewayModal } from "@/components/portal/PaymentGatewayModal";
import { ReceiptModal } from "@/components/portal/ReceiptModal";
import { CashHandshakeModal } from "@/components/portal/CashHandshakeModal";

interface TenantProfile {
  tenant_id: string;
  full_name: string;
  phone: string;
  photo_url?: string | null;
  govt_id?: string | null;
  permanent_address?: string | null;
  workplace?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  parent_contact_name?: string | null;
  parent_contact_phone?: string | null;
  documents?: Array<{ label: string; url: string; uploaded_by?: string; uploaded_at?: string }>;
  property_name: string | null;
  room_number: string | null;
  bed_label: string | null;
  agreed_rent_paise: number;
  deposit_paise: number;
  join_date: string;
  status: string;
}

interface InvoiceItem {
  id: string;
  number: string;
  period_month: string;
  amount_paise: number;
  due_date: string;
  status: string;
  line_items: Array<{ label: string; amount_paise: number; note?: string }>;
}

interface PaymentItem {
  id: string;
  invoice_id: string;
  amount_paise: number;
  mode: string;
  status: string;
  utr: string | null;
  paid_on: string;
}

export default function TenantDashboardPage() {
  const params = useParams();
  const qc = useQueryClient();
  const { push } = useToast();
  const token = params.token as string;

  // Modals state
  const [gatewayOpen, setGatewayOpen] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const [cashHandshakeOpen, setCashHandshakeOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [kycModalOpen, setKycModalOpen] = useState(false);
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceItem | null>(null);
  const [activeReceiptPaymentId, setActiveReceiptPaymentId] = useState<string | null>(null);
  const [utr, setUtr] = useState("");

  // Photo upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Document upload state
  const [docLabel, setDocLabel] = useState("Aadhaar / Govt ID Proof");
  const [docFile, setDocFile] = useState<File | null>(null);

  // KYC Edit states
  const [kycGovtId, setKycGovtId] = useState("");
  const [kycPermAddress, setKycPermAddress] = useState("");
  const [kycWorkplace, setKycWorkplace] = useState("");
  const [kycParentName, setKycParentName] = useState("");
  const [kycParentPhone, setKycParentPhone] = useState("");
  const [kycEmergencyName, setKycEmergencyName] = useState("");
  const [kycEmergencyPhone, setKycEmergencyPhone] = useState("");

  // Queries
  const { data: profile } = useQuery<TenantProfile>({
    queryKey: ["portal-me", token],
    queryFn: async () => {
      const data = await api<TenantProfile>(`/portal/${token}/me`);
      setKycGovtId(data.govt_id || "");
      setKycPermAddress(data.permanent_address || "");
      setKycWorkplace(data.workplace || "");
      setKycParentName(data.parent_contact_name || "");
      setKycParentPhone(data.parent_contact_phone || "");
      setKycEmergencyName(data.emergency_contact_name || "");
      setKycEmergencyPhone(data.emergency_contact_phone || "");
      return data;
    },
  });

  const { data: invoices, isLoading: loadingInvoices } = useQuery<InvoiceItem[]>({
    queryKey: ["portal-invoices", token],
    queryFn: () => api<InvoiceItem[]>(`/portal/${token}/invoices`),
  });

  const { data: payments } = useQuery<PaymentItem[]>({
    queryKey: ["portal-payments", token],
    queryFn: () => api<PaymentItem[]>(`/portal/${token}/payments`),
  });

  // Submit offline payment claim mutation
  const claimMutation = useMutation({
    mutationFn: () =>
      api(`/portal/${token}/pay`, {
        method: "POST",
        body: {
          invoice_id: selectedInvoice?.id,
          utr: utr || null,
        },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["portal-invoices", token] });
      qc.invalidateQueries({ queryKey: ["portal-payments", token] });
      push("Payment claim submitted successfully! Awaiting manager verification.");
      setClaimOpen(false);
      setUtr("");
      setSelectedInvoice(null);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Upload photo mutation
  const uploadPhotoMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/v1/portal/${token}/uploads`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error("File upload failed");
      const { url } = await res.json();

      return api(`/portal/${token}/me`, {
        method: "PATCH",
        body: { photo_url: url },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["portal-me", token] });
      push("Police verification photo uploaded successfully!");
      setPhotoModalOpen(false);
      setSelectedFile(null);
      setPreviewUrl(null);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Save KYC profile details mutation
  const saveKycMutation = useMutation({
    mutationFn: (body: any) =>
      api(`/portal/${token}/me`, {
        method: "PATCH",
        body,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["portal-me", token] });
      push("KYC & verification details updated successfully!");
      setKycModalOpen(false);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Upload KYC Document mutation
  const uploadDocMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/v1/portal/${token}/uploads`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error("Document upload failed");
      const { url } = await res.json();

      const existingDocs = profile?.documents || [];
      const updatedDocs = [
        ...existingDocs,
        {
          label: docLabel,
          url,
          uploaded_by: "tenant",
          uploaded_at: new Date().toISOString(),
        },
      ];

      return api(`/portal/${token}/me`, {
        method: "PATCH",
        body: { documents: updatedDocs },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["portal-me", token] });
      push("KYC document uploaded successfully!");
      setDocModalOpen(false);
      setDocFile(null);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Due & Paid invoices
  const dueInvoices = invoices?.filter((inv) => inv.status !== "paid") ?? [];
  const paidInvoices = invoices?.filter((inv) => inv.status === "paid") ?? [];

  const handleOpenReceiptForInvoice = (invoiceId: string) => {
    const p = payments?.find((x) => x.invoice_id === invoiceId && x.status === "verified");
    if (p) {
      setActiveReceiptPaymentId(p.id);
      setReceiptOpen(true);
    } else if (payments && payments.length > 0) {
      const latest = payments.find((x) => x.status === "verified") ?? payments[0];
      setActiveReceiptPaymentId(latest.id);
      setReceiptOpen(true);
    } else {
      push("No verified payment receipt found for this invoice yet.", "info");
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setPreviewUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const isKycComplete = Boolean(
    profile?.photo_url &&
    profile?.govt_id &&
    profile?.permanent_address &&
    profile?.parent_contact_name &&
    profile?.emergency_contact_name
  );

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-accent to-accent-deep text-white p-6 rounded-xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider bg-white/20 px-2.5 py-0.5 rounded-full">
            Resident Portal
          </span>
          <h1 className="text-xl font-extrabold mt-1">Welcome back, {profile?.full_name}!</h1>
          <p className="text-xs opacity-90 mt-1">
            {profile?.property_name ?? "PG Residency"} • Room {profile?.room_number ?? "—"} (Bed {profile?.bed_label ?? "—"})
          </p>
        </div>
        <div className="bg-white/10 backdrop-blur-sm px-4 py-3 rounded-lg text-xs border border-white/15">
          <div className="text-white/80">Monthly Agreed Rent</div>
          <div className="text-lg font-extrabold font-mono mt-0.5">
            {profile ? formatMoney(profile.agreed_rent_paise) : "—"}
          </div>
        </div>
      </div>

      {/* Police Verification Photo & KYC Status Card */}
      <Card className="p-5 border border-line bg-surface space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-3">
          <div className="flex items-center gap-3">
            <div className="relative">
              {profile?.photo_url ? (
                <img
                  src={profile.photo_url}
                  alt={profile.full_name}
                  className="h-14 w-14 rounded-full object-cover border-2 border-accent"
                />
              ) : (
                <div className="h-14 w-14 rounded-full bg-accent-soft text-accent-deep font-extrabold flex items-center justify-center text-lg border border-line">
                  {profile?.full_name?.charAt(0) ?? "👤"}
                </div>
              )}
              <button
                onClick={() => setPhotoModalOpen(true)}
                className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full bg-accent text-white flex items-center justify-center text-xs shadow hover:scale-105 transition"
                title="Upload verification photo"
              >
                📷
              </button>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-ink">Police Verification &amp; Digital KYC</h2>
                {isKycComplete ? (
                  <span className="text-[10px] font-bold bg-good-bg text-good-text px-2 py-0.5 rounded-full">
                    ✓ KYC Complete
                  </span>
                ) : (
                  <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                    ⚠️ Details Pending
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-3 mt-0.5">
                {isKycComplete
                  ? "All required details and photograph are recorded for government police verification."
                  : "Complete your optional or missing KYC details (Govt ID, hometown address, guardian info)."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPhotoModalOpen(true)}
              className="gap-1 text-xs"
            >
              <span>📸</span> {profile?.photo_url ? "Change Photo" : "Upload Photo"}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setKycModalOpen(true)}
              className="gap-1 text-xs"
            >
              <span>✏️</span> Edit KYC Details
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setDocModalOpen(true)}
              className="gap-1 text-xs"
            >
              <span>📄</span> + Add ID Proof
            </Button>
          </div>
        </div>

        {/* KYC Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div className="p-2.5 rounded-lg bg-bg/40 border border-line">
            <span className="caps-label text-[10px] text-ink-3">Govt ID / Aadhaar</span>
            <p className="font-semibold text-ink mt-0.5 truncate">
              {profile?.govt_id || <span className="text-amber-700 italic font-normal">Not provided</span>}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-bg/40 border border-line">
            <span className="caps-label text-[10px] text-ink-3">Permanent Address</span>
            <p className="font-semibold text-ink mt-0.5 truncate">
              {profile?.permanent_address || <span className="text-amber-700 italic font-normal">Not provided</span>}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-bg/40 border border-line">
            <span className="caps-label text-[10px] text-ink-3">Workplace / College</span>
            <p className="font-semibold text-ink mt-0.5 truncate">
              {profile?.workplace || <span className="text-ink-3 italic font-normal">Optional</span>}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-bg/40 border border-line">
            <span className="caps-label text-[10px] text-ink-3">KYC Documents</span>
            <p className="font-semibold text-ink mt-0.5">
              {profile?.documents && profile.documents.length > 0 ? (
                <span className="text-good-text font-bold">✓ {profile.documents.length} Uploaded</span>
              ) : (
                <span className="text-amber-700 italic font-normal">None attached</span>
              )}
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Main Column */}
        <div className="md:col-span-2 space-y-6">
          {/* Outstanding Invoices Card */}
          <Card className="p-5 space-y-4 border border-line">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h2 className="text-base font-bold text-ink">Rent &amp; Utility Dues</h2>
                <p className="text-xs text-ink-3">Pay securely online with instant settlement or submit a manual claim.</p>
              </div>
              <span className="text-xs font-mono font-bold bg-accent-soft text-accent-deep px-2.5 py-1 rounded-full">
                {dueInvoices.length} Pending
              </span>
            </div>

            {loadingInvoices ? (
              <Skeleton className="h-24 w-full" />
            ) : dueInvoices.length === 0 ? (
              <EmptyState title="All settled up!" icon="✨" hint="You have no outstanding invoices. Thank you for paying on time!" />
            ) : (
              <div className="divide-y divide-line">
                {dueInvoices.map((inv) => (
                  <div key={inv.id} className="py-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-ink">{inv.number}</span>
                          <span className="text-xs font-mono bg-bg px-2 py-0.5 rounded border border-line text-ink-2">
                            {inv.period_month}
                          </span>
                        </div>
                        <div className="text-xs text-ink-2 mt-1">Due on {new Date(inv.due_date).toLocaleDateString()}</div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 justify-between sm:justify-end">
                        <div className="text-base font-extrabold font-mono text-ink text-left sm:text-right">
                          {formatMoney(inv.amount_paise)}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="primary"
                            className="text-xs px-3 py-1.5 shadow-sm bg-accent hover:bg-accent-deep"
                            onClick={() => {
                              setSelectedInvoice(inv);
                              setGatewayOpen(true);
                            }}
                          >
                            ⚡ Pay Online
                          </Button>
                          <Button
                            variant="secondary"
                            className="text-xs px-2.5 py-1.5 bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 font-semibold"
                            onClick={() => {
                              setSelectedInvoice(inv);
                              setCashHandshakeOpen(true);
                            }}
                          >
                            <span>💵</span> Pay via Cash
                          </Button>
                          <Button
                            variant="secondary"
                            className="text-xs px-2.5 py-1.5"
                            onClick={() => {
                              setSelectedInvoice(inv);
                              setClaimOpen(true);
                            }}
                          >
                            Claim Transfer
                          </Button>
                        </div>
                      </div>
                    </div>

                    {/* Bill breakdown */}
                    {inv.line_items?.length > 0 && (
                      <div className="space-y-1.5 rounded-xl bg-bg/60 p-3 border border-line">
                        <div className="caps-label mb-1 text-[10px] text-ink-3">Line item details</div>
                        {inv.line_items.map((li, i) => (
                          <div key={i} className="flex items-start justify-between gap-3 text-xs">
                            <div>
                              <span className="text-ink font-medium">{li.label}</span>
                              {li.note && <span className="block text-[10px] text-ink-3">{li.note}</span>}
                            </div>
                            <span className="shrink-0 font-mono text-ink-2 font-semibold">
                              {formatMoney(li.amount_paise)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Settled Invoices with Receipts */}
          {paidInvoices.length > 0 && (
            <Card className="p-5 space-y-4 border border-line">
              <h2 className="text-base font-bold text-ink border-b border-line pb-2">Settled Invoices &amp; Receipts</h2>
              <div className="divide-y divide-line">
                {paidInvoices.map((inv) => (
                  <div key={inv.id} className="py-3 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-ink">{inv.number}</span>
                        <span className="text-[10px] font-mono text-ink-3">({inv.period_month})</span>
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-good-bg/15 text-good-text">
                          ✓ Paid
                        </span>
                      </div>
                      <div className="text-xs font-mono font-bold text-ink mt-0.5">
                        {formatMoney(inv.amount_paise)}
                      </div>
                    </div>

                    <Button
                      variant="secondary"
                      className="text-xs py-1 px-3"
                      onClick={() => handleOpenReceiptForInvoice(inv.id)}
                    >
                      🧾 View Receipt
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* Info Sidebar Column */}
        <div className="space-y-6">
          <Card className="p-5 space-y-4 border border-line">
            <h2 className="text-base font-bold text-ink border-b border-line pb-2">Tenancy Overview</h2>
            <div className="space-y-3.5 text-xs">
              <div>
                <span className="caps-label text-[10px] text-ink-3">Resident Name</span>
                <p className="font-bold text-ink mt-0.5">{profile?.full_name}</p>
                <p className="text-ink-3 text-[10px]">{profile?.phone}</p>
              </div>
              <div>
                <span className="caps-label text-[10px] text-ink-3">Joined Date</span>
                <p className="font-semibold text-ink mt-0.5">
                  {profile?.join_date ? new Date(profile.join_date).toLocaleDateString("en-IN") : "—"}
                </p>
              </div>
              <div>
                <span className="caps-label text-[10px] text-ink-3">Security Deposit</span>
                <p className="font-extrabold font-mono text-ink mt-0.5">
                  {profile ? formatMoney(profile.deposit_paise) : "—"}
                </p>
              </div>
              <div>
                <span className="caps-label text-[10px] text-ink-3">Account Status</span>
                <div className="mt-1">
                  <StatusPill status={profile?.status ?? "active"} />
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-4 bg-accent-soft/20 border border-accent/20 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-accent-deep">
              <span>🛡️</span> Instant Auto-Settlement
            </div>
            <p className="text-[11px] text-ink-2 leading-relaxed">
              When you pay via our Online Gateway (UPI / Card / NetBanking), your invoice is marked as paid instantly and an official GST tax receipt is generated automatically.
            </p>
          </Card>
        </div>
      </div>

      {/* 1. Payment Gateway Modal */}
      <PaymentGatewayModal
        open={gatewayOpen}
        onClose={() => setGatewayOpen(false)}
        token={token}
        invoice={selectedInvoice}
        orgName={profile?.property_name ?? "PG Residency"}
        onSuccess={(paymentId) => {
          setActiveReceiptPaymentId(paymentId);
          setReceiptOpen(true);
        }}
      />

      {/* 2. Official Receipt Modal */}
      <ReceiptModal
        open={receiptOpen}
        onClose={() => {
          setReceiptOpen(false);
          setActiveReceiptPaymentId(null);
        }}
        token={token}
        paymentId={activeReceiptPaymentId}
      />

      {/* 3. Offline / Manual Claim Modal */}
      <Modal
        open={claimOpen}
        onClose={() => setClaimOpen(false)}
        title={`Claim Direct Transfer for ${selectedInvoice?.number}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            claimMutation.mutate();
          }}
          className="space-y-4 text-xs"
        >
          <div className="p-3 bg-bg rounded-lg border border-line space-y-1">
            <div className="text-ink font-semibold">Direct Bank / UPI Transfer Claim</div>
            <p className="text-ink-3 text-[11px]">
              If you have already paid <strong>{selectedInvoice ? formatMoney(selectedInvoice.amount_paise) : ""}</strong> directly to the PG owner&apos;s bank account or QR code, enter the reference UTR number below.
            </p>
          </div>

          <Field label="Transaction ID / UTR / Reference Number" hint="Found on your GPay/PhonePe/Bank debit SMS">
            <TextInput
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              placeholder="e.g. 423987102938"
              required
            />
          </Field>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setClaimOpen(false);
                setUtr("");
                setSelectedInvoice(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" loading={claimMutation.isPending}>
              Submit Claim for Verification
            </Button>
          </div>
        </form>
      </Modal>

      {/* Police Verification Photo Upload Modal */}
      <Modal
        open={photoModalOpen}
        onClose={() => {
          setPhotoModalOpen(false);
          setSelectedFile(null);
          setPreviewUrl(null);
        }}
        title="Upload Police Verification Photo"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (selectedFile) {
              uploadPhotoMutation.mutate(selectedFile);
            }
          }}
          className="space-y-4 text-xs"
        >
          <p className="text-ink-2">
            Please upload a clear, front-facing passport photograph or selfie. This photograph will be attached to your official <strong>State Police Tenant Verification Report</strong>.
          </p>

          <div className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-line rounded-xl bg-bg/40 space-y-3">
            {previewUrl || profile?.photo_url ? (
              <img
                src={previewUrl || profile?.photo_url!}
                alt="Verification Preview"
                className="h-32 w-28 object-cover rounded-lg border-2 border-accent shadow-sm"
              />
            ) : (
              <div className="h-32 w-28 rounded-lg bg-surface border border-line flex flex-col items-center justify-center text-ink-3">
                <span className="text-3xl">📷</span>
                <span className="text-[10px] mt-1">No photo yet</span>
              </div>
            )}

            <label className="cursor-pointer">
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-line text-ink font-semibold hover:bg-bg transition text-xs shadow-sm">
                <span>📁</span> Select Photo from Device / Camera
              </span>
            </label>
            {selectedFile && (
              <span className="text-[11px] text-ink-2 font-medium">
                {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
              </span>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setPhotoModalOpen(false);
                setSelectedFile(null);
                setPreviewUrl(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!selectedFile}
              loading={uploadPhotoMutation.isPending}
            >
              Upload &amp; Save Photo
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit KYC Details Modal */}
      <Modal
        open={kycModalOpen}
        onClose={() => setKycModalOpen(false)}
        title="Edit KYC &amp; Verification Details"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveKycMutation.mutate({
              govt_id: kycGovtId || null,
              permanent_address: kycPermAddress || null,
              workplace: kycWorkplace || null,
              parent_contact_name: kycParentName || null,
              parent_contact_phone: kycParentPhone || null,
              emergency_contact_name: kycEmergencyName || null,
              emergency_contact_phone: kycEmergencyPhone || null,
            });
          }}
          className="space-y-4 text-xs"
        >
          <p className="text-ink-2">
            You can add or update your identification, hometown, and emergency contact details for PG records and police verification.
          </p>

          <Field label="Government ID Number (Aadhaar / Passport / PAN / Voter ID)" hint="e.g. 12-digit Aadhaar number">
            <TextInput
              value={kycGovtId}
              onChange={(e) => setKycGovtId(e.target.value)}
              placeholder="e.g. 4839 2019 4820"
            />
          </Field>

          <Field label="Permanent Hometown Address" hint="Full address with city, state, and pincode">
            <TextInput
              value={kycPermAddress}
              onChange={(e) => setKycPermAddress(e.target.value)}
              placeholder="e.g. H.No 42, Green Park, Jaipur, Rajasthan - 302016"
            />
          </Field>

          <Field label="Workplace / College / Employer" hint="Where you work or study">
            <TextInput
              value={kycWorkplace}
              onChange={(e) => setKycWorkplace(e.target.value)}
              placeholder="e.g. Google India / IIT Delhi"
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-line">
            <Field label="Father's / Guardian's Name">
              <TextInput
                value={kycParentName}
                onChange={(e) => setKycParentName(e.target.value)}
                placeholder="Guardian Full Name"
              />
            </Field>

            <Field label="Father's / Guardian's Phone">
              <TextInput
                value={kycParentPhone}
                onChange={(e) => setKycParentPhone(e.target.value)}
                placeholder="Guardian Mobile Number"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-line">
            <Field label="Emergency Contact Person">
              <TextInput
                value={kycEmergencyName}
                onChange={(e) => setKycEmergencyName(e.target.value)}
                placeholder="Friend / Relative Name"
              />
            </Field>

            <Field label="Emergency Contact Phone">
              <TextInput
                value={kycEmergencyPhone}
                onChange={(e) => setKycEmergencyPhone(e.target.value)}
                placeholder="Emergency Phone Number"
              />
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setKycModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={saveKycMutation.isPending}>
              Save KYC Details
            </Button>
          </div>
        </form>
      </Modal>

      {/* Upload KYC Document / ID Proof Modal */}
      <Modal
        open={docModalOpen}
        onClose={() => {
          setDocModalOpen(false);
          setDocFile(null);
        }}
        title="Upload KYC Document / ID Proof"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (docFile) {
              uploadDocMutation.mutate(docFile);
            }
          }}
          className="space-y-4 text-xs"
        >
          <Field label="Document Type / Label">
            <TextInput
              value={docLabel}
              onChange={(e) => setDocLabel(e.target.value)}
              placeholder="e.g. Aadhaar Card Front & Back / College ID"
              required
            />
          </Field>

          <div className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-line rounded-xl bg-bg/40 space-y-3">
            <label className="cursor-pointer">
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                className="hidden"
                required
              />
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-line text-ink font-semibold hover:bg-bg transition text-xs shadow-sm">
                <span>📁</span> Select Document (Image / PDF)
              </span>
            </label>
            {docFile && (
              <span className="text-[11px] text-ink-2 font-medium">
                {docFile.name} ({(docFile.size / 1024).toFixed(1)} KB)
              </span>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setDocModalOpen(false);
                setDocFile(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!docFile}
              loading={uploadDocMutation.isPending}
            >
              Upload Document
            </Button>
          </div>
        </form>
      </Modal>

      {/* Cash Handshake Dynamic QR Modal */}
      <CashHandshakeModal
        open={cashHandshakeOpen}
        onClose={() => setCashHandshakeOpen(false)}
        token={token}
        invoice={selectedInvoice}
        onPaymentSuccess={() => {
          qc.invalidateQueries({ queryKey: ["portal-invoices", token] });
        }}
      />
    </div>
  );
}
