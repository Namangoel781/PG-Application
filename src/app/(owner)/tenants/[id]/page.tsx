"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Tenant, TenantDirectoryItem, Property, PropertyGrid } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, TextInput, Select } from "@/components/ui/Field";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/Toast";
import { formatMoney, formatDateShort } from "@/lib/format";
import { PoliceVerificationDocument } from "@/components/PoliceVerificationDocument";
import { openWhatsApp } from "@/lib/whatsapp";
import { SendWhatsAppModal } from "@/components/whatsapp/SendWhatsAppModal";
import { WhatsAppIcon } from "@/components/ui/Icons";
import { BedPickerMatrix, type SelectedBedDetails } from "@/components/tenants/BedPickerMatrix";
import {
  ShieldCheck,
  Edit3,
  AlertTriangle,
  ArrowRightLeft,
  Calculator,
  User,
  Phone,
  Building,
  Upload,
} from "lucide-react";

export default function TenantProfilePage() {
  const params = useParams();
  const router = useRouter();
  const qc = useQueryClient();
  const { push } = useToast();
  const tenantId = params.id as string;

  // Modals
  const [editOpen, setEditOpen] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [policeOpen, setPoliceOpen] = useState(false);
  const [cashOpen, setCashOpen] = useState(false);
  const [extendOpen, setExtendOpen] = useState(false);
  const [extendDays, setExtendDays] = useState("3");
  const [extendDailyRate, setExtendDailyRate] = useState("");
  const [extendNotes, setExtendNotes] = useState("");
  const [selectedInvoice, setSelectedInvoice] = useState<any | null>(null);

  // Settlement wizard states
  const [settlementStep, setSettlementStep] = useState<1 | 2>(1);
  const [unbilledElec, setUnbilledElec] = useState("0");
  const [deductionCategory, setDeductionCategory] = useState("Painting & Deep Cleaning");
  const [deductionAmount, setDeductionAmount] = useState("");
  const [deductionReason, setDeductionReason] = useState("");
  const [deductionList, setDeductionList] = useState<
    Array<{ category: string; amount_paise: number; reason: string }>
  >([]);
  const [refundMode, setRefundMode] = useState<"upi" | "bank" | "cash">("upi");
  const [refundUtr, setRefundUtr] = useState("");
  const [refundAccount, setRefundAccount] = useState("");
  const [inspectionNotes, setInspectionNotes] = useState("");

  // Transfer modal states
  const [transferOpen, setTransferOpen] = useState(false);
  const [selectedPropertyId, setSelectedPropertyId] = useState("");
  const [selectedBedId, setSelectedBedId] = useState("");
  const [newRent, setNewRent] = useState("");

  // Form states for edit
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [govtId, setGovtId] = useState("");
  const [permAddress, setPermAddress] = useState("");
  const [workplace, setWorkplace] = useState("");
  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [parentName, setParentName] = useState("");
  const [parentPhone, setParentPhone] = useState("");

  // Form states for document upload
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docLabel, setDocLabel] = useState("Aadhaar / ID Proof");
  const [docFile, setDocFile] = useState<File | null>(null);

  // Form states for notice
  const [noticeDate, setNoticeDate] = useState(new Date().toISOString().split("T")[0]);

  // WhatsApp composer modal state
  const [waModalOpen, setWaModalOpen] = useState(false);

  // Fetch tenant profile details
  const { data: tenant, isLoading: loadingTenant } = useQuery({
    queryKey: ["tenant-detail", tenantId],
    queryFn: async () => {
      const data = await api<Tenant>(`/tenants/${tenantId}`);
      // Init form state
      setFullName(data.full_name);
      setPhone(data.phone);
      setGovtId(data.govt_id ?? "");
      setPermAddress(data.permanent_address ?? "");
      setWorkplace(data.workplace ?? "");
      setEmergencyName(data.emergency_contact_name ?? "");
      setEmergencyPhone(data.emergency_contact_phone ?? "");
      setParentName(data.parent_contact_name ?? "");
      setParentPhone(data.parent_contact_phone ?? "");
      return data;
    },
  });

  // Fetch active directory details (to get current bed/tenancy info)
  const { data: directory, isLoading: loadingDirectory } = useQuery({
    queryKey: ["tenants"],
    queryFn: () => api<TenantDirectoryItem[]>("/tenants"),
  });

  const dirItem = directory?.find((t) => t.id === tenantId);

  // Fetch properties for transfer selection
  const { data: properties } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
    enabled: transferOpen,
  });

  // Fetch selected property room grid
  const { data: propertyGrid, isLoading: loadingGrid } = useQuery({
    queryKey: ["property-grid-transfer", selectedPropertyId],
    queryFn: () => api<PropertyGrid>(`/properties/${selectedPropertyId}`),
    enabled: !!selectedPropertyId && transferOpen,
  });

  // Vacant beds from target property grid
  const vacantByFloor = useMemo(() => {
    const groups = new Map<string, { bedId: string; label: string; rate: number }[]>();
    propertyGrid?.rooms.forEach((room) => {
      room.beds.forEach((bed) => {
        if (bed.status !== "vacant") return;
        const floor = "Rooms";
        if (!groups.has(floor)) groups.set(floor, []);
        groups.get(floor)!.push({
          bedId: bed.id,
          label: `Room ${room.number} · Bed ${bed.label}`,
          rate: room.default_rate_paise,
        });
      });
    });
    return groups;
  }, [propertyGrid]);

  const onBedChange = (bedId: string) => {
    setSelectedBedId(bedId);
    const rate = [...vacantByFloor.values()].flat().find((b) => b.bedId === bedId)?.rate;
    if (rate != null) {
      setNewRent((rate / 100).toString());
    }
  };

  // Transfer Room mutation
  const transferMutation = useMutation({
    mutationFn: () => {
      if (!dirItem?.tenancy_id) throw new Error("No active tenancy found");
      return api(`/tenants/bookings/${dirItem.tenancy_id}/transfer`, {
        method: "POST",
        body: {
          bed_id: selectedBedId,
          agreed_rent_paise: Math.round(parseFloat(newRent) * 100),
        },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenants"] });
      qc.invalidateQueries({ queryKey: ["tenant-detail", tenantId] });
      push("Resident transferred successfully!");
      setTransferOpen(false);
      setSelectedPropertyId("");
      setSelectedBedId("");
      setNewRent("");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Update Tenant details mutation
  const updateMutation = useMutation({
    mutationFn: (body: Partial<Tenant>) =>
      api<Tenant>(`/tenants/${tenantId}`, {
        method: "PATCH",
        body,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenant-detail", tenantId] });
      qc.invalidateQueries({ queryKey: ["tenants"] });
      push("Profile updated successfully!");
      setEditOpen(false);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Extend Stay mutation
  const extendMutation = useMutation({
    mutationFn: () =>
      api(`/tenants/${tenantId}/extend-stay`, {
        method: "POST",
        body: {
          additional_days: parseInt(extendDays, 10),
          daily_rate_paise: extendDailyRate ? Math.round(parseFloat(extendDailyRate) * 100) : undefined,
          notes: extendNotes || undefined,
        },
      }),
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ["tenant-detail", tenantId] });
      qc.invalidateQueries({ queryKey: ["tenants"] });
      qc.invalidateQueries({ queryKey: ["tenant-invoices", tenantId] });
      push(data.message || "Stay extended successfully!");
      setExtendOpen(false);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Serve Notice mutation
  const serveNoticeMutation = useMutation({
    mutationFn: () => {
      if (!dirItem?.tenancy_id) throw new Error("No active tenancy found");
      return api(`/tenants/bookings/${dirItem.tenancy_id}/notice?notice_date=${noticeDate}`, {
        method: "POST",
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenants"] });
      push("Notice period started");
      setNoticeOpen(false);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Staff upload document mutation
  const uploadStaffDocMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const token = localStorage.getItem("pg_access");
      const res = await fetch("/api/v1/uploads", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      if (!res.ok) throw new Error("Upload failed");
      const { url } = await res.json();
      const existingDocs = tenant?.documents || [];
      const updatedDocs = [
        ...existingDocs,
        {
          label: docLabel,
          url,
          uploaded_by: "staff",
          uploaded_at: new Date().toISOString(),
        },
      ];
      return api(`/tenants/${tenantId}`, {
        method: "PATCH",
        body: { documents: updatedDocs },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenant-detail", tenantId] });
      push("Document uploaded and attached to resident!");
      setDocModalOpen(false);
      setDocFile(null);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Police Verification Query
  const { data: policeData, isLoading: loadingPolice } = useQuery({
    queryKey: ["tenant-police-verification", tenantId],
    queryFn: () => api<any>(`/tenants/${tenantId}/police-verification`),
    enabled: policeOpen,
  });

  // Move-Out Settlement Query
  const { data: settlementData, isLoading: loadingSettlement, refetch: refetchSettlement } = useQuery({
    queryKey: ["tenant-settlement", tenantId],
    queryFn: () => api<any>(`/tenants/${tenantId}/settlement`),
    enabled: checkoutOpen || dirItem?.status === "moved_out",
  });

  // Save Settlement Draft Mutation
  const saveSettlementDraftMut = useMutation({
    mutationFn: (body: any) =>
      api(`/tenants/${tenantId}/settlement`, {
        method: "POST",
        body,
      }),
    onSuccess: () => {
      refetchSettlement();
      push("Settlement draft saved!");
      setSettlementStep(2);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Finalize Move-Out Settlement Mutation
  const finalizeSettlementMut = useMutation({
    mutationFn: (body: any) =>
      api(`/tenants/${tenantId}/settlement`, {
        method: "PUT",
        body,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenants"] });
      qc.invalidateQueries({ queryKey: ["tenant-detail", tenantId] });
      push("Move-out settlement finalized! Bed released to vacant.");
      setCheckoutOpen(false);
      router.push("/tenants");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Generate Mock Invoice mutation
  const generateInvoiceMutation = useMutation({
    mutationFn: () => {
      if (!dirItem?.tenancy_id) throw new Error("No active tenancy found");
      return api(`/tenants/bookings/${dirItem.tenancy_id}/invoice`, {
        method: "POST",
      });
    },
    onSuccess: () => {
      push("Mock Rent Invoice generated! Refresh portal page to view.");
      refetchInvoices();
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Fetch invoices for tenancy
  const { data: invoices, refetch: refetchInvoices } = useQuery({
    queryKey: ["tenant-invoices", dirItem?.tenancy_id],
    queryFn: () => {
      if (!dirItem?.tenancy_id) return [];
      return api<any[]>(`/payments/tenancy/${dirItem.tenancy_id}/invoices`);
    },
    enabled: !!dirItem?.tenancy_id,
  });

  // Fetch payments for tenancy
  const { data: payments, refetch: refetchPayments } = useQuery({
    queryKey: ["tenant-payments", dirItem?.tenancy_id],
    queryFn: () => {
      if (!dirItem?.tenancy_id) return [];
      return api<any[]>(`/payments?tenancy_id=${dirItem.tenancy_id}`);
    },
    enabled: !!dirItem?.tenancy_id,
  });

  // Verify Payment Claim
  const verifyPaymentClaimMut = useMutation({
    mutationFn: (paymentId: string) =>
      api(`/payments/${paymentId}/verify`, { method: "POST" }),
    onSuccess: () => {
      refetchPayments();
      refetchInvoices();
      qc.invalidateQueries({ queryKey: ["tenants"] });
      push("Payment claim verified and marked as paid.");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Reject Payment Claim
  const rejectPaymentClaimMut = useMutation({
    mutationFn: (paymentId: string) =>
      api(`/payments/${paymentId}/reject`, { method: "POST" }),
    onSuccess: () => {
      refetchPayments();
      push("Payment claim rejected.");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Record Cash Payment mutation
  const recordCashMutation = useMutation({
    mutationFn: (invoiceId: string) =>
      api("/payments/cash", {
        method: "POST",
        body: { invoice_id: invoiceId },
      }),
    onSuccess: () => {
      refetchInvoices();
      refetchPayments();
      qc.invalidateQueries({ queryKey: ["tenants"] });
      push("Cash payment recorded & invoice settled!");
      setCashOpen(false);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  if (loadingTenant || !tenant) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  // Live settlement calculations
  const totalDeductionsPaise = deductionList.reduce((acc, d) => acc + d.amount_paise, 0);
  const unbilledElecPaise = Math.round(parseFloat(unbilledElec || "0") * 100);
  const pendingRentPaise = settlementData?.pending_rent_paise || 0;
  const depositPaise = settlementData?.deposit_paise || dirItem?.deposit_paise || 0;
  const netRefundPaise = Math.max(0, depositPaise - (pendingRentPaise + unbilledElecPaise + totalDeductionsPaise));

  return (
    <div className="space-y-6">
      {/* Top Back Navigation Link */}
      <div>
        <Link
          href="/tenants"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink transition"
        >
          ← Back to Residents Directory
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          {tenant.photo_url ? (
            <img
              src={tenant.photo_url}
              alt={tenant.full_name}
              className="h-14 w-14 rounded-full object-cover border-2 border-accent shrink-0 shadow-sm"
            />
          ) : (
            <div className="h-14 w-14 rounded-full bg-accent-soft text-accent-deep font-extrabold flex items-center justify-center text-xl shrink-0 border border-line">
              {tenant.full_name.charAt(0)}
            </div>
          )}
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold text-ink">{tenant.full_name}</h1>
              {dirItem && <StatusPill status={dirItem.status} />}
              {tenant.photo_url && (
                <span className="text-[10px] font-bold bg-good-bg text-good-text px-2 py-0.5 rounded-full">
                  ✓ Photo Verified
                </span>
              )}
            </div>
            <p className="text-sm text-ink-2">Resident profile and active PG booking details.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            className="bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 gap-1.5"
            onClick={() => setWaModalOpen(true)}
          >
            <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-600" />
            <span>Send WhatsApp</span>
          </Button>
          {dirItem?.stay_type !== "short_term" && dirItem?.status !== "moved_out" && (
            <Button variant="secondary" onClick={() => setPoliceOpen(true)} className="gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
              <span>Police Verification</span>
            </Button>
          )}
          <Button variant="secondary" onClick={() => setEditOpen(true)} className="gap-1.5">
            <Edit3 className="w-3.5 h-3.5 text-ink-3" />
            <span>Edit Profile</span>
          </Button>
          {dirItem?.status === "active" && (
            <Button
              variant="secondary"
              className="border-warn-text text-warn-text hover:bg-warn-bg/20 gap-1.5"
              onClick={() => setNoticeOpen(true)}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Serve Notice</span>
            </Button>
          )}
          {(dirItem?.status === "active" || dirItem?.status === "notice") && (
            <Button variant="secondary" onClick={() => setTransferOpen(true)} className="gap-1.5">
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Transfer Room</span>
            </Button>
          )}
          {(dirItem?.status === "active" || dirItem?.status === "notice") && (
            <Button variant="primary" onClick={() => setCheckoutOpen(true)} className="gap-1.5">
              <Calculator className="w-3.5 h-3.5" />
              <span>Checkout Settlement</span>
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left Col: Personal & Emergency Details */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-2">
              <h2 className="text-base font-bold text-ink">Personal &amp; KYC Details</h2>
              <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)} className="text-xs gap-1">
                <span>✏️</span> Edit Details
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <span className="caps-label">Phone</span>
                <p className="text-sm font-semibold text-ink mt-0.5">{tenant.phone}</p>
              </div>
              <div>
                <span className="caps-label">Joined On</span>
                <p className="text-sm font-semibold text-ink mt-0.5">
                  {tenant.created_at ? formatDateShort(tenant.created_at) : "—"}
                </p>
              </div>
              <div>
                <span className="caps-label">Govt ID / Aadhaar / Passport</span>
                <p className="text-sm font-semibold text-ink mt-0.5 font-mono">
                  {tenant.govt_id || <span className="text-amber-700 italic font-normal text-xs">Not provided (optional)</span>}
                </p>
              </div>
              <div>
                <span className="caps-label">Workplace / College</span>
                <p className="text-sm font-semibold text-ink mt-0.5">
                  {tenant.workplace || <span className="text-ink-3 italic font-normal text-xs">Not provided</span>}
                </p>
              </div>
              <div className="sm:col-span-2">
                <span className="caps-label">Permanent Hometown Address</span>
                <p className="text-sm font-semibold text-ink mt-0.5 leading-relaxed">
                  {tenant.permanent_address || <span className="text-amber-700 italic font-normal text-xs">Not provided</span>}
                </p>
              </div>
            </div>

            <h3 className="text-sm font-bold text-ink pt-4 border-t border-line">Emergency &amp; Guardian Contacts</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <span className="caps-label">Emergency Contact Name</span>
                <p className="text-sm font-semibold text-ink mt-0.5">{tenant.emergency_contact_name || "—"}</p>
              </div>
              <div>
                <span className="caps-label">Emergency Phone</span>
                <p className="text-sm font-semibold text-ink mt-0.5">{tenant.emergency_contact_phone || "—"}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <span className="caps-label">Guardian / Parent Name</span>
                <p className="text-sm font-semibold text-ink mt-0.5">{tenant.parent_contact_name || "—"}</p>
              </div>
              <div>
                <span className="caps-label">Guardian Phone</span>
                <p className="text-sm font-semibold text-ink mt-0.5">{tenant.parent_contact_phone || "—"}</p>
              </div>
            </div>
          </Card>

          {/* KYC Documents Card */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-2">
              <h2 className="text-base font-bold text-ink">KYC Documents &amp; ID Proofs</h2>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDocModalOpen(true)}
                className="text-xs gap-1"
              >
                <span>📄</span> + Upload Document
              </Button>
            </div>

            {tenant.documents && tenant.documents.length > 0 ? (
              <div className="divide-y divide-line">
                {tenant.documents.map((doc, idx) => (
                  <div key={idx} className="flex items-center justify-between py-3">
                    <div>
                      <div className="text-sm font-semibold text-ink">{doc.label}</div>
                      <div className="text-xs text-ink-3">
                        Uploaded on {doc.uploaded_at ? new Date(doc.uploaded_at).toLocaleDateString() : "—"}{" "}
                        {doc.uploaded_by && `by ${doc.uploaded_by}`}
                      </div>
                    </div>
                    <a href={doc.url} target="_blank" rel="noopener noreferrer">
                      <Button variant="secondary" size="sm" className="text-xs">
                        View Document
                      </Button>
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-4 space-y-2">
                <p className="text-xs text-ink-3">No KYC documents uploaded yet.</p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setDocModalOpen(true)}
                  className="text-xs"
                >
                  Upload First Document
                </Button>
              </div>
            )}
          </Card>

          {/* Billing & Payments History Card */}
          {dirItem && (
            <Card className="p-5 space-y-4">
              <h2 className="text-base font-bold text-ink border-b border-line pb-2">Billing &amp; Payments Ledger</h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Invoices List */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-ink-2 uppercase tracking-wider">Invoices</h3>
                  {!invoices || invoices.length === 0 ? (
                    <p className="text-xs text-ink-3">No invoices generated yet.</p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {invoices.map((inv) => (
                        <div key={inv.id} className="p-3 border border-line rounded-lg flex justify-between items-center text-xs gap-3">
                          <div>
                            <div className="font-bold text-ink">{inv.number}</div>
                            <div className="text-ink-3">{inv.period_month} · Due: {new Date(inv.due_date).toLocaleDateString()}</div>
                          </div>
                          <div className="text-right flex flex-col items-end gap-1 shrink-0">
                            <div className="font-bold font-mono text-ink">{formatMoney(inv.amount_paise)}</div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                inv.status === "paid" ? "bg-good-bg text-good-text" : "bg-warn-bg text-warn-text"
                              }`}>
                                {inv.status}
                              </span>
                              {inv.status === "sent" && (
                                <Button
                                  variant="secondary"
                                  className="px-1.5 py-0.5 text-[9px] h-6 min-h-0 border-good-text/25 text-good-text hover:bg-good-bg/10"
                                  onClick={() => {
                                    setSelectedInvoice(inv);
                                    setCashOpen(true);
                                  }}
                                >
                                  Collect Cash
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Payments List */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-ink-2 uppercase tracking-wider">Payments &amp; Claims</h3>
                  {!payments || payments.length === 0 ? (
                    <p className="text-xs text-ink-3">No payments recorded yet.</p>
                  ) : (
                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {payments.map((p) => (
                        <div key={p.id} className="p-3 border border-line rounded-lg text-xs space-y-2">
                          <div className="flex justify-between items-center">
                            <div>
                              <div className="font-semibold text-ink uppercase">{p.mode} Payment</div>
                              {p.utr && <div className="text-[10px] font-mono text-ink-3">UTR: {p.utr}</div>}
                            </div>
                            <div className="text-right">
                              <div className="font-bold font-mono text-ink">{formatMoney(p.amount_paise)}</div>
                              <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold mt-1 ${
                                p.status === "verified"
                                  ? "bg-good-bg text-good-text"
                                  : p.status === "claimed"
                                  ? "bg-warn-bg text-warn-text"
                                  : "bg-crit-bg text-crit-text"
                              }`}>
                                {p.status}
                              </span>
                            </div>
                          </div>

                          {p.status === "claimed" && (
                            <div className="flex gap-2 pt-1 border-t border-line">
                              <Button
                                variant="secondary"
                                className="w-1/2 py-1 text-[10px] bg-good-bg/10 border-good-text/20 text-good-text hover:bg-good-bg/25"
                                onClick={() => verifyPaymentClaimMut.mutate(p.id)}
                                loading={verifyPaymentClaimMut.isPending}
                              >
                                Verify
                              </Button>
                              <Button
                                variant="secondary"
                                className="w-1/2 py-1 text-[10px] bg-crit-bg/10 border-crit-text/20 text-crit-text hover:bg-crit-bg/25"
                                onClick={() => rejectPaymentClaimMut.mutate(p.id)}
                                loading={rejectPaymentClaimMut.isPending}
                              >
                                Reject
                              </Button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </Card>
          )}
        </div>

        {/* Right Col: Current or Past Tenancy Info */}
        <div className="space-y-6">
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-line pb-2">
              <h2 className="text-base font-bold text-ink">
                {dirItem?.status === "moved_out" ? "Past Booking & Stay Record" : "Active Booking"}
              </h2>
              {dirItem && <StatusPill status={dirItem.status} />}
            </div>

            {dirItem ? (
              <div className="space-y-3 text-xs">
                {dirItem.status === "moved_out" && (
                  <div className="p-3 bg-neutral-100 rounded-xl border border-neutral-200 text-neutral-800 space-y-1">
                    <div className="font-bold text-xs flex items-center justify-between">
                      <span>📜 Stay Completed</span>
                      <span className="text-[10px] font-mono bg-neutral-200 px-2 py-0.5 rounded-full font-bold">
                        Moved Out
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-3">
                      This resident has checked out and their bed has been released to vacant.
                    </p>
                  </div>
                )}

                <div>
                  <span className="caps-label">Property</span>
                  <p className="text-sm font-semibold text-ink mt-0.5">{dirItem.property_name || "—"}</p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="caps-label">
                      {dirItem.status === "moved_out" ? "Previous Room" : "Room"}
                    </span>
                    <p className="text-sm font-semibold text-ink mt-0.5">
                      {dirItem.room_number ? `Room ${dirItem.room_number}` : "—"}
                    </p>
                  </div>
                  <div>
                    <span className="caps-label">
                      {dirItem.status === "moved_out" ? "Previous Bed" : "Bed"}
                    </span>
                    <p className="text-sm font-semibold text-ink mt-0.5">
                      {dirItem.bed_label ? `Bed ${dirItem.bed_label}` : "—"}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="caps-label">Check-In Date</span>
                    <p className="text-sm font-semibold text-ink mt-0.5">
                      {dirItem.check_in_date ? formatDateShort(dirItem.check_in_date) : "—"}
                    </p>
                  </div>
                  <div>
                    <span className="caps-label">
                      {dirItem.status === "moved_out" ? "Move-Out Date" : "Scheduled Checkout"}
                    </span>
                    <p className="text-sm font-semibold text-ink mt-0.5">
                      {dirItem.check_out_date ? formatDateShort(dirItem.check_out_date) : "—"}
                    </p>
                  </div>
                </div>

                {dirItem.stay_type === "short_term" ? (
                  <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-amber-900">
                      <span>⚡ Short-Term Stay</span>
                      <span className="bg-amber-200/80 px-2 py-0.5 rounded-full text-[10px] font-mono">
                        {dirItem.total_days || 1} Days
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-amber-200/60 pt-1.5 text-[11px]">
                      <span className="text-ink-3">Daily Rate:</span>
                      <span className="font-mono font-bold text-ink">
                        {dirItem.daily_rate_paise ? formatMoney(dirItem.daily_rate_paise) : "—"}/day
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-ink-3">Includes Meals:</span>
                      <span className="font-semibold text-emerald-800">
                        {dirItem.includes_meals !== false ? "✓ Yes" : "✕ No"}
                      </span>
                    </div>
                    {dirItem.status === "active" && (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="w-full text-xs bg-amber-100/80 text-amber-900 border-amber-300 font-bold hover:bg-amber-200 mt-1"
                        onClick={() => {
                          setExtendDays("3");
                          setExtendDailyRate(
                            dirItem.daily_rate_paise ? (dirItem.daily_rate_paise / 100).toString() : ""
                          );
                          setExtendOpen(true);
                        }}
                      >
                        + Extend Stay (+Days)
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="border-t border-line pt-2">
                      <span className="caps-label">Monthly Rent</span>
                      <p className="text-base font-bold font-mono text-ink mt-0.5">
                        {dirItem.agreed_rent_paise ? formatMoney(dirItem.agreed_rent_paise) : "—"}
                      </p>
                    </div>
                    <div>
                      <span className="caps-label">Security Deposit</span>
                      <p className="text-sm font-bold font-mono text-ink mt-0.5">
                        {dirItem.deposit_paise ? formatMoney(dirItem.deposit_paise) : "—"}
                      </p>
                    </div>
                  </>
                )}

                {/* Final Settlement Record for moved-out residents */}
                {dirItem.status === "moved_out" && settlementData && settlementData.status === "settled" && (
                  <div className="p-3 bg-emerald-50/60 rounded-xl border border-emerald-200 text-xs space-y-1.5 mt-2">
                    <div className="flex items-center justify-between font-bold text-emerald-900">
                      <span>Deposit Settlement</span>
                      <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded font-mono font-bold">
                        Settled
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-ink-3">Net Refunded:</span>
                      <span className="font-mono font-bold text-emerald-800">
                        {formatMoney(settlementData.net_refund_paise)}
                      </span>
                    </div>
                    {settlementData.refund_mode && (
                      <div className="flex justify-between text-[11px]">
                        <span className="text-ink-3">Refund Mode:</span>
                        <span className="font-semibold text-ink uppercase">{settlementData.refund_mode}</span>
                      </div>
                    )}
                    {settlementData.refund_utr && (
                      <div className="flex justify-between text-[11px]">
                        <span className="text-ink-3">UTR Reference:</span>
                        <span className="font-mono text-ink-2">{settlementData.refund_utr}</span>
                      </div>
                    )}
                    {settlementData.deductions_paise > 0 && (
                      <div className="flex justify-between text-[11px]">
                        <span className="text-ink-3">Total Deductions:</span>
                        <span className="font-mono font-bold text-crit-text">
                          -{formatMoney(settlementData.deductions_paise)}
                        </span>
                      </div>
                    )}
                    {settlementData.inspection_notes && (
                      <div className="text-[11px] text-ink-3 border-t border-emerald-200/60 pt-1">
                        <em>&ldquo;{settlementData.inspection_notes}&rdquo;</em>
                      </div>
                    )}
                  </div>
                )}

                {dirItem.magic_token && dirItem.status !== "moved_out" && (
                  <div className="border-t border-line pt-3 space-y-2">
                    <span className="caps-label">Tenant Portal Link</span>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        readOnly
                        value={`${typeof window !== "undefined" ? window.location.origin : ""}/portal/${dirItem.magic_token}`}
                        className="flex-1 min-w-[160px] text-[10px] p-2 bg-bg border border-line rounded select-all font-mono"
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        className="text-xs whitespace-nowrap"
                        onClick={() => {
                          navigator.clipboard.writeText(`${window.location.origin}/portal/${dirItem.magic_token}`);
                          push("Portal Link copied to clipboard!");
                        }}
                      >
                        Copy
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="text-xs whitespace-nowrap bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 gap-1"
                        onClick={() => {
                          const portalUrl = `${window.location.origin}/portal/${dirItem.magic_token}`;
                          const msg = `🌟 Hi ${tenant.full_name}, welcome to ${dirItem.property_name}! Here is your passwordless Resident Portal link to view your rent dues, food menu & payment receipts:\n${portalUrl}`;
                          openWhatsApp(tenant.phone, msg);
                        }}
                        title="Send portal link via WhatsApp"
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-600" />
                        <span>WhatsApp</span>
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-ink-3">No booking history assigned.</p>
            )}
          </Card>
        </div>
      </div>

      {/* Police Verification Modal */}
      <Modal open={policeOpen} onClose={() => setPoliceOpen(false)} title="Tenant Police Verification Form">
        {loadingPolice || !policeData ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : (
          <PoliceVerificationDocument data={policeData} onClose={() => setPoliceOpen(false)} />
        )}
      </Modal>

      {/* Move Out & Settlement Wizard Modal */}
      <Modal open={checkoutOpen} onClose={() => setCheckoutOpen(false)} title="Move Out &amp; Security Deposit Reconciliation">
        <div className="space-y-5">
          {loadingSettlement ? (
            <div className="space-y-3 p-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-28 w-full" />
            </div>
          ) : settlementStep === 1 ? (
            /* Step 1: Inspection, Dues & Deductions Breakdown */
            <div className="space-y-4">
              {/* Financial Summary Card */}
              <div className="p-4 border border-line rounded-lg bg-bg/25 space-y-2.5 text-xs">
                <div className="flex justify-between items-center text-sm font-semibold">
                  <span className="text-ink-2">Security Deposit Collected:</span>
                  <span className="font-mono text-ink font-bold">{formatMoney(depositPaise)}</span>
                </div>

                <div className="flex justify-between items-center text-crit-text">
                  <span>- Unpaid Rent Dues:</span>
                  <span className="font-mono font-bold">{formatMoney(pendingRentPaise)}</span>
                </div>

                <div className="flex justify-between items-center text-crit-text">
                  <span>- Unbilled Electricity:</span>
                  <span className="font-mono font-bold">{formatMoney(unbilledElecPaise)}</span>
                </div>

                <div className="flex justify-between items-center text-crit-text">
                  <span>- Itemized Damage/Repair Deductions:</span>
                  <span className="font-mono font-bold">{formatMoney(totalDeductionsPaise)}</span>
                </div>

                <div className="border-t border-line pt-2 flex justify-between items-center text-sm">
                  <span className="font-bold text-ink">Estimated Refund to Resident:</span>
                  <span className="font-mono text-base font-extrabold text-emerald-700">
                    {formatMoney(netRefundPaise)}
                  </span>
                </div>
              </div>

              {/* Notice & Move-out dates */}
              <div className="grid grid-cols-2 gap-3">
                <Field label="Notice Date">
                  <TextInput
                    type="date"
                    value={settlementData?.notice_date || noticeDate}
                    readOnly
                  />
                </Field>
                <Field label="Move-Out / Inspection Date">
                  <TextInput
                    type="date"
                    value={noticeDate}
                    onChange={(e) => setNoticeDate(e.target.value)}
                  />
                </Field>
              </div>

              {/* Unbilled Electricity */}
              <Field label="Unbilled Electricity Units (₹)">
                <TextInput
                  type="number"
                  value={unbilledElec}
                  onChange={(e) => setUnbilledElec(e.target.value)}
                  placeholder="0"
                />
              </Field>

              {/* Itemized Deductions Adder */}
              <div className="border border-line rounded-lg p-3 space-y-3 bg-surface">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink-2">
                    Add Deduction / Repair Line Item
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Select
                    value={deductionCategory}
                    onChange={(e) => setDeductionCategory(e.target.value)}
                  >
                    <option value="Painting & Deep Cleaning">Painting &amp; Deep Cleaning</option>
                    <option value="Room Fixtures / Furniture Damage">Furniture / Fan Damage</option>
                    <option value="Key / Lock Replacement">Key &amp; Lock Loss</option>
                    <option value="Notice Shortfall Penalty">Notice Shortfall</option>
                    <option value="Other Deductions">Other</option>
                  </Select>

                  <TextInput
                    type="number"
                    value={deductionAmount}
                    onChange={(e) => setDeductionAmount(e.target.value)}
                    placeholder="Amount (₹)"
                  />

                  <TextInput
                    value={deductionReason}
                    onChange={(e) => setDeductionReason(e.target.value)}
                    placeholder="Reason / Details"
                  />
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!deductionAmount || parseFloat(deductionAmount) <= 0}
                    onClick={() => {
                      setDeductionList([
                        ...deductionList,
                        {
                          category: deductionCategory,
                          amount_paise: Math.round(parseFloat(deductionAmount) * 100),
                          reason: deductionReason || deductionCategory,
                        },
                      ]);
                      setDeductionAmount("");
                      setDeductionReason("");
                    }}
                  >
                    + Add Deduction Item
                  </Button>
                </div>

                {/* Deductions table */}
                {deductionList.length > 0 && (
                  <div className="mt-2 divide-y divide-line border-t border-line text-xs">
                    {deductionList.map((d, idx) => (
                      <div key={idx} className="flex justify-between items-center py-1.5">
                        <div>
                          <span className="font-bold text-ink">{d.category}</span>: {d.reason}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-crit-text">{formatMoney(d.amount_paise)}</span>
                          <button
                            type="button"
                            onClick={() => setDeductionList(deductionList.filter((_, i) => i !== idx))}
                            className="text-crit-text hover:underline text-[10px]"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <Field label="Move-Out Inspection Notes">
                <TextInput
                  value={inspectionNotes}
                  onChange={(e) => setInspectionNotes(e.target.value)}
                  placeholder="e.g. Bed condition checked, 2 keys returned, AC remote working."
                />
              </Field>

              <div className="flex justify-end gap-2 pt-3">
                <Button type="button" variant="secondary" onClick={() => setCheckoutOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  loading={saveSettlementDraftMut.isPending}
                  onClick={() => {
                    saveSettlementDraftMut.mutate({
                      notice_date: settlementData?.notice_date || noticeDate,
                      move_out_date: noticeDate,
                      deductions_paise: totalDeductionsPaise,
                      unbilled_electricity_paise: unbilledElecPaise,
                      deduction_breakdown: deductionList,
                      inspection_notes: inspectionNotes,
                    });
                  }}
                >
                  Proceed to Refund &amp; Finalize →
                </Button>
              </div>
            </div>
          ) : (
            /* Step 2: Record Refund Payout & Release Bed */
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                <div className="text-xs font-bold text-emerald-900 uppercase tracking-wider">
                  Final Settlement Summary
                </div>
                <div className="text-sm font-semibold text-emerald-950">
                  Total Refund Payable to {tenant.full_name}:{" "}
                  <span className="font-mono text-base font-extrabold text-emerald-700">
                    {formatMoney(netRefundPaise)}
                  </span>
                </div>
                <div className="text-[11px] text-emerald-800">
                  (Deposit: {formatMoney(depositPaise)} - Dues: {formatMoney(pendingRentPaise + unbilledElecPaise + totalDeductionsPaise)})
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setRefundMode("upi")}
                  className={`p-3 rounded-lg border text-left text-xs ${
                    refundMode === "upi"
                      ? "border-accent bg-accent-soft text-accent-deep font-bold"
                      : "border-line bg-surface"
                  }`}
                >
                  UPI Refund
                </button>
                <button
                  type="button"
                  onClick={() => setRefundMode("bank")}
                  className={`p-3 rounded-lg border text-left text-xs ${
                    refundMode === "bank"
                      ? "border-accent bg-accent-soft text-accent-deep font-bold"
                      : "border-line bg-surface"
                  }`}
                >
                  Bank NEFT / IMPS
                </button>
                <button
                  type="button"
                  onClick={() => setRefundMode("cash")}
                  className={`p-3 rounded-lg border text-left text-xs ${
                    refundMode === "cash"
                      ? "border-accent bg-accent-soft text-accent-deep font-bold"
                      : "border-line bg-surface"
                  }`}
                >
                  Cash Settlement
                </button>
              </div>

              {refundMode !== "cash" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label={refundMode === "upi" ? "Resident UPI ID" : "Resident Bank Account / IFSC"}>
                    <TextInput
                      value={refundAccount}
                      onChange={(e) => setRefundAccount(e.target.value)}
                      placeholder={refundMode === "upi" ? "tenant@upi" : "A/C: 12345678, IFSC: HDFC0001"}
                    />
                  </Field>

                  <Field label="Transaction UTR / Ref Number">
                    <TextInput
                      value={refundUtr}
                      onChange={(e) => setRefundUtr(e.target.value)}
                      placeholder="e.g. 423985729384"
                    />
                  </Field>
                </div>
              )}

              <p className="text-[11px] text-ink-3">
                Finalizing will archive this tenancy, release Bed {dirItem?.bed_label} back to <strong>Vacant</strong> status, and revoke portal access.
              </p>

              <div className="flex justify-between items-center pt-3 border-t border-line">
                <Button type="button" variant="secondary" onClick={() => setSettlementStep(1)}>
                  ← Back to Calculations
                </Button>

                <Button
                  type="button"
                  className="bg-crit-text text-white hover:bg-rose-700"
                  loading={finalizeSettlementMut.isPending}
                  onClick={() => {
                    finalizeSettlementMut.mutate({
                      refund_mode: refundMode,
                      refund_utr: refundUtr || undefined,
                      refund_account_info: refundAccount || undefined,
                    });
                  }}
                >
                  ✓ Finalize Checkout &amp; Release Bed
                </Button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Collect Cash Modal */}
      <Modal open={cashOpen} onClose={() => setCashOpen(false)} title="Record Cash Payment">
        <div className="space-y-4">
          <p className="text-xs text-ink-2 font-medium">
            Are you sure you want to record cash payment of{" "}
            <span className="font-bold text-ink">{selectedInvoice && formatMoney(selectedInvoice.amount_paise)}</span> for{" "}
            <span className="font-bold text-ink">{tenant.full_name}</span>? This will instantly settle the invoice dues.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCashOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="success"
              onClick={() => selectedInvoice && recordCashMutation.mutate(selectedInvoice.id)}
              loading={recordCashMutation.isPending}
            >
              Confirm Cash Received
            </Button>
          </div>
        </div>
      </Modal>

      {/* Room Transfer Modal */}
      <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title="Transfer Room / Bed">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            transferMutation.mutate();
          }}
          className="space-y-4"
        >
          <p className="text-xs text-ink-2 font-medium">
            Move the resident to a vacant bed. This will free up the current bed and assign them to the new one.
          </p>

          <div className="p-3 border border-line rounded-lg bg-bg/25 text-xs space-y-1">
            <div>
              <span className="text-ink-3">Current Assignment:</span>
            </div>
            <div className="font-bold text-ink">
              {dirItem?.property_name} · Room {dirItem?.room_number} · Bed {dirItem?.bed_label}
            </div>
            <div className="text-emerald-600 font-bold">
              Rent: {dirItem?.agreed_rent_paise ? formatMoney(dirItem.agreed_rent_paise) : "₹0"} / mo
            </div>
          </div>

          <Field label="Select Target Property">
            <Select
              value={selectedPropertyId}
              onChange={(e) => {
                setSelectedPropertyId(e.target.value);
                setSelectedBedId("");
                setNewRent("");
              }}
              required
            >
              <option value="">-- Choose Property --</option>
              {properties?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>

          {selectedPropertyId && (
            <>
              <BedPickerMatrix
                propertyGrid={propertyGrid}
                selectedBedId={selectedBedId}
                onSelectBed={(details) => {
                  setSelectedBedId(details.bedId);
                  if (details.defaultRatePaise > 0) {
                    setNewRent((details.defaultRatePaise / 100).toString());
                  }
                }}
                loading={loadingGrid}
              />

              <Field label="Agreed Monthly Rent (₹)" hint="Auto-filled from chosen room default rate">
                <TextInput
                  type="number"
                  value={newRent}
                  onChange={(e) => setNewRent(e.target.value)}
                  placeholder="e.g. 8500"
                  required
                />
              </Field>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setTransferOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={transferMutation.isPending} disabled={!selectedBedId || !newRent}>
              Confirm Transfer
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Profile & KYC Details Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Resident &amp; KYC Profile">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateMutation.mutate({
              full_name: fullName,
              phone,
              govt_id: govtId || null,
              permanent_address: permAddress || null,
              workplace: workplace || null,
              emergency_contact_name: emergencyName || null,
              emergency_contact_phone: emergencyPhone || null,
              parent_contact_name: parentName || null,
              parent_contact_phone: parentPhone || null,
            });
          }}
          className="space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Full Name">
              <TextInput
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Resident full name"
                required
              />
            </Field>

            <Field label="Phone Number">
              <TextInput
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Mobile number"
                required
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-line">
            <Field label="Govt ID Number (Aadhaar / PAN / Passport)" hint="Official government identity">
              <TextInput
                value={govtId}
                onChange={(e) => setGovtId(e.target.value)}
                placeholder="e.g. 4930 1928 3920"
              />
            </Field>

            <Field label="Workplace / College / Employer">
              <TextInput
                value={workplace}
                onChange={(e) => setWorkplace(e.target.value)}
                placeholder="e.g. TCS / Delhi University"
              />
            </Field>
          </div>

          <Field label="Permanent Hometown Address" hint="Residential address for police verification">
            <TextInput
              value={permAddress}
              onChange={(e) => setPermAddress(e.target.value)}
              placeholder="e.g. Flat 102, Shanti Vihar, Jaipur, Rajasthan"
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-line">
            <Field label="Guardian / Parent Name">
              <TextInput
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
                placeholder="Parent full name"
              />
            </Field>

            <Field label="Guardian Phone">
              <TextInput
                value={parentPhone}
                onChange={(e) => setParentPhone(e.target.value)}
                placeholder="Parent contact number"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-line">
            <Field label="Emergency Contact Name">
              <TextInput
                value={emergencyName}
                onChange={(e) => setEmergencyName(e.target.value)}
                placeholder="Emergency contact person"
              />
            </Field>

            <Field label="Emergency Phone">
              <TextInput
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
                placeholder="Emergency contact phone"
              />
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={updateMutation.isPending}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Serve Notice Modal */}
      <Modal open={noticeOpen} onClose={() => setNoticeOpen(false)} title="Serve Move-Out Notice">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            serveNoticeMutation.mutate();
          }}
          className="space-y-4 text-xs"
        >
          <p className="text-ink-2">
            Record notice of departure for <strong>{tenant.full_name}</strong>. This sets the tenancy status to <strong>Notice</strong> and starts the vacancy transition.
          </p>

          <Field label="Notice Submission Date">
            <TextInput
              type="date"
              value={noticeDate}
              onChange={(e) => setNoticeDate(e.target.value)}
              required
            />
          </Field>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setNoticeOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              className="bg-warn-text text-white hover:brightness-110"
              loading={serveNoticeMutation.isPending}
            >
              Confirm Notice
            </Button>
          </div>
        </form>
      </Modal>

      {/* Staff Upload KYC Document Modal */}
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
              uploadStaffDocMutation.mutate(docFile);
            }
          }}
          className="space-y-4 text-xs"
        >
          <Field label="Document Title / Category">
            <TextInput
              value={docLabel}
              onChange={(e) => setDocLabel(e.target.value)}
              placeholder="e.g. Aadhaar Card / College ID / Police Form Acknowledgment"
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
                <span>📁</span> Choose File (PDF / Image)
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
              loading={uploadStaffDocMutation.isPending}
            >
              Upload Document
            </Button>
          </div>
        </form>
      </Modal>

      {/* Send WhatsApp Modal with Template Selector */}
      <SendWhatsAppModal
        open={waModalOpen}
        onClose={() => setWaModalOpen(false)}
        target={{
          name: tenant.full_name,
          phone: tenant.phone,
          property_name: dirItem?.property_name,
          room_number: dirItem?.room_number,
          bed_label: dirItem?.bed_label,
          agreed_rent_paise: dirItem?.agreed_rent_paise,
          magic_token: dirItem?.magic_token,
        }}
      />

      {/* Extend Stay Modal */}
      <Modal
        open={extendOpen}
        onClose={() => setExtendOpen(false)}
        title="Extend Short-Term Stay"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            extendMutation.mutate();
          }}
          className="space-y-4 text-xs"
        >
          <div className="p-3 bg-amber-50/70 rounded-xl border border-amber-200 space-y-1">
            <div className="font-bold text-ink text-sm flex items-center justify-between">
              <span>{tenant.full_name}</span>
              <span className="text-[11px] font-mono text-amber-800 font-extrabold">
                Rm {dirItem?.room_number || "—"}
              </span>
            </div>
            <div className="text-[11px] text-ink-3">
              Current Scheduled Checkout:{" "}
              <strong className="text-ink">
                {dirItem?.check_out_date
                  ? new Date(dirItem.check_out_date).toLocaleDateString()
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
              onClick={() => setExtendOpen(false)}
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
      </Modal>
    </div>
  );
}
