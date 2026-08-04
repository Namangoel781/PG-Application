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
import { formatMoney } from "@/lib/format";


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
  const [cashOpen, setCashOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<any | null>(null);

  // Transfer modal states
  const [transferOpen, setTransferOpen] = useState(false);
  const [selectedPropertyId, setSelectedPropertyId] = useState("");
  const [selectedBedId, setSelectedBedId] = useState("");
  const [newRent, setNewRent] = useState("");

  // Form states for edit
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [parentName, setParentName] = useState("");
  const [parentPhone, setParentPhone] = useState("");

  // Form states for notice & checkout
  const [noticeDate, setNoticeDate] = useState(new Date().toISOString().split("T")[0]);
  const [deductions, setDeductions] = useState("0");
  const [deductionReason, setDeductionReason] = useState("");

  // Fetch tenant profile details
  const { data: tenant, isLoading: loadingTenant } = useQuery({
    queryKey: ["tenant-detail", tenantId],
    queryFn: async () => {
      const data = await api<Tenant>(`/tenants/${tenantId}`);
      // Init form state
      setFullName(data.full_name);
      setPhone(data.phone);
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

  // Checkout Settlement mutation
  const checkoutMutation = useMutation({
    mutationFn: () => {
      if (!dirItem?.tenancy_id) throw new Error("No active tenancy found");
      const amtPaise = Math.round(parseFloat(deductions) * 100);
      const params = new URLSearchParams();
      params.append("deductions_paise", amtPaise.toString());
      if (deductionReason) params.append("deduction_reason", deductionReason);

      return api(`/tenants/bookings/${dirItem.tenancy_id}/checkout?${params.toString()}`, {
        method: "POST",
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tenants"] });
      push("Checkout settled and bed is now vacant.");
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
      api(`/payments/cash`, {
        method: "POST",
        body: {
          invoice_id: invoiceId,
          amount_paise: invoices?.find((x) => x.id === invoiceId)?.amount_paise,
        },
      }),
    onSuccess: () => {
      refetchInvoices();
      refetchPayments();
      qc.invalidateQueries({ queryKey: ["tenants"] });
      push("Cash payment recorded & invoice marked paid.");
      setCashOpen(false);
    },
    onError: (err: Error) => push(err.message, "error"),
  });


  if (loadingTenant || loadingDirectory) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-12 w-1/3" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (!tenant) {
    return <EmptyState title="Resident not found" icon="❓" hint="The resident ID is invalid or belongs to another organization." />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-ink">{tenant.full_name}</h1>
            {dirItem && <StatusPill status={dirItem.status} />}
          </div>
          <p className="text-sm text-ink-2">Resident profile and active PG booking details.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setEditOpen(true)}>
            Edit Profile
          </Button>
          {dirItem?.status === "active" && (
            <Button variant="secondary" className="border-warn-text text-warn-text hover:bg-warn-bg/20" onClick={() => setNoticeOpen(true)}>
              Serve Notice
            </Button>
          )}
          {(dirItem?.status === "active" || dirItem?.status === "notice") && (
            <Button variant="secondary" onClick={() => setTransferOpen(true)}>
              Transfer Room
            </Button>
          )}
          {(dirItem?.status === "active" || dirItem?.status === "notice") && (
            <Button variant="primary" onClick={() => setCheckoutOpen(true)}>
              Checkout Settlement
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left Col: Personal & Emergency Details */}
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-5 space-y-4">
            <h2 className="text-base font-bold text-ink border-b border-line pb-2">Contact Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <span className="caps-label">Phone</span>
                <p className="text-sm font-semibold text-ink mt-0.5">{tenant.phone}</p>
              </div>
              <div>
                <span className="caps-label">Joined On</span>
                <p className="text-sm font-semibold text-ink mt-0.5">
                  {tenant.created_at ? new Date(tenant.created_at).toLocaleDateString("en-IN") : "—"}
                </p>
              </div>
            </div>

            <h3 className="text-sm font-bold text-ink pt-4 border-t border-line">Emergency contacts</h3>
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
            <h2 className="text-base font-bold text-ink border-b border-line pb-2">KYC Documents</h2>
            {tenant.documents && tenant.documents.length > 0 ? (
              <div className="divide-y divide-line">
                {tenant.documents.map((doc, idx) => (
                  <div key={idx} className="flex items-center justify-between py-3">
                    <div>
                      <div className="text-sm font-semibold text-ink">{doc.label}</div>
                      <div className="text-xs text-ink-3">Uploaded on {doc.uploaded_at ? new Date(doc.uploaded_at).toLocaleDateString() : "—"}</div>
                    </div>
                    <a href={`http://localhost:8000${doc.url}`} target="_blank" rel="noopener noreferrer">
                      <Button variant="secondary" className="text-xs">
                        View Document
                      </Button>
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-3">No documents uploaded for this resident.</p>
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
                                  : p.status === "rejected"
                                    ? "bg-crit-bg text-crit-text"
                                    : "bg-ink/10 text-ink-2"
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

        {/* Right Col: Tenancy / Bed details */}
        <div className="space-y-6">
          <Card className="p-5 space-y-4 border border-accent/20 bg-accent-soft/10">
            <h2 className="text-base font-bold text-accent-deep border-b border-accent/20 pb-2">Active Booking</h2>
            {dirItem && dirItem.status !== "moved_out" ? (
              <div className="space-y-4">
                <div>
                  <span className="caps-label text-accent-deep">Property</span>
                  <div className="text-base font-bold text-ink mt-0.5">{dirItem.property_name}</div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="caps-label text-accent-deep">Room / Bed</span>
                    <div className="text-sm font-bold text-ink mt-0.5">
                      Room {dirItem.room_number} — Bed {dirItem.bed_label}
                    </div>
                  </div>
                  <div>
                    <span className="caps-label text-accent-deep">Rent Rate</span>
                    <div className="text-sm font-bold text-ink mt-0.5">
                      {dirItem.agreed_rent_paise ? formatMoney(dirItem.agreed_rent_paise) : "—"} / mo
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 border-t border-accent/10 pt-3">
                  <div>
                    <span className="caps-label text-accent-deep">Security Deposit</span>
                    <div className="text-sm font-mono font-bold text-ink mt-0.5">
                      {dirItem.deposit_paise ? formatMoney(dirItem.deposit_paise) : "—"}
                    </div>
                  </div>
                  <div>
                    <span className="caps-label text-accent-deep">Status</span>
                    <div className="mt-0.5">
                      <StatusPill status={dirItem.status} />
                    </div>
                  </div>
                </div>

                {dirItem.magic_token && (
                  <div className="border-t border-accent/10 pt-3 space-y-2">
                    <span className="caps-label text-accent-deep block">Tenant Portal Link</span>
                    <input
                      type="text"
                      readOnly
                      value={`${window.location.origin}/portal/${dirItem.magic_token}`}
                      className="w-full bg-surface border border-line text-xs rounded-lg px-2 py-1 outline-none font-mono text-ink-2"
                    />
                    <Button
                      variant="secondary"
                      className="w-full text-xs"
                      onClick={() => {
                        navigator.clipboard.writeText(`${window.location.origin}/portal/${dirItem.magic_token}`);
                        push("Portal link copied to clipboard!");
                      }}
                    >
                      Copy Link
                    </Button>
                    <Button
                      variant="primary"
                      className="w-full text-xs bg-accent text-white mt-1"
                      onClick={() => generateInvoiceMutation.mutate()}
                      loading={generateInvoiceMutation.isPending}
                    >
                      📄 Generate Rent Invoice (Mock)
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-6">
                <p className="text-sm text-ink-2 mb-3">No active PG booking found for this resident.</p>
                <Link href="/tenants/onboard">
                  <Button className="w-full">Book a Bed</Button>
                </Link>
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Edit Profile Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Resident Profile">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateMutation.mutate({
              full_name: fullName,
              phone: phone,
              emergency_contact_name: emergencyName || null,
              emergency_contact_phone: emergencyPhone || null,
              parent_contact_name: parentName || null,
              parent_contact_phone: parentPhone || null,
            });
          }}
          className="space-y-4"
        >
          <Field label="Full Name">
            <TextInput value={fullName} onChange={(e) => setFullName(e.target.value)} required />
          </Field>
          <Field label="Phone">
            <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} required />
          </Field>
          <Field label="Emergency Contact Name">
            <TextInput value={emergencyName} onChange={(e) => setEmergencyName(e.target.value)} />
          </Field>
          <Field label="Emergency Contact Phone">
            <TextInput value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} />
          </Field>
          <Field label="Parent/Guardian Name">
            <TextInput value={parentName} onChange={(e) => setParentName(e.target.value)} />
          </Field>
          <Field label="Parent/Guardian Phone">
            <TextInput value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} />
          </Field>

          <div className="flex justify-end gap-2 pt-4">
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
      <Modal open={noticeOpen} onClose={() => setNoticeOpen(false)} title="Serve Notice to Vacate">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            serveNoticeMutation.mutate();
          }}
          className="space-y-4"
        >
          <p className="text-sm text-ink-2">
            Are you sure you want to serve notice to vacate? This will set the resident status to <strong>notice</strong> and release the bed on checkout.
          </p>
          <Field label="Notice Date">
            <TextInput type="date" value={noticeDate} onChange={(e) => setNoticeDate(e.target.value)} required />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setNoticeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={serveNoticeMutation.isPending} className="bg-warn-text text-white">
              Confirm Notice
            </Button>
          </div>
        </form>
      </Modal>

      {/* Checkout & Settlement Modal */}
      <Modal open={checkoutOpen} onClose={() => setCheckoutOpen(false)} title="Move Out Checkout Settlement">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            checkoutMutation.mutate();
          }}
          className="space-y-4"
        >
          <p className="text-sm text-ink-2">
            Settle the security deposit and move the resident out. This will release the bed, mark the tenancy as archived, and revoke the portal magic link.
          </p>

          <div className="p-4 border border-line rounded-lg bg-bg/20 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-ink-2">Deposit Collected:</span>
              <span className="font-mono text-ink font-bold">
                {dirItem?.deposit_paise ? formatMoney(dirItem.deposit_paise) : "₹0.00"}
              </span>
            </div>
            <div className="flex justify-between text-sm border-t border-line pt-2">
              <span className="text-ink-2">Est. Refund:</span>
              <span className="font-mono text-good-text font-bold">
                {dirItem?.deposit_paise
                  ? formatMoney(Math.max(0, dirItem.deposit_paise - Math.round(parseFloat(deductions || "0") * 100)))
                  : "₹0.00"}
              </span>
            </div>
          </div>

          <Field label="Deductions / Penalties (₹)">
            <TextInput
              type="number"
              value={deductions}
              onChange={(e) => setDeductions(e.target.value)}
              placeholder="e.g. 1500 (Room repairs/painting)"
            />
          </Field>

          <Field label="Deduction Reason">
            <TextInput
              value={deductionReason}
              onChange={(e) => setDeductionReason(e.target.value)}
              placeholder="e.g. Broken fan / painting charges"
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCheckoutOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={checkoutMutation.isPending} className="bg-crit-text text-white">
              Settle &amp; Checkout
            </Button>
          </div>
        </form>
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
              <Field label="Select Vacant Bed">
                {loadingGrid ? (
                  <div className="text-xs text-ink-3">Loading rooms...</div>
                ) : (
                  <Select value={selectedBedId} onChange={(e) => onBedChange(e.target.value)} required>
                    <option value="">-- Choose Bed --</option>
                    {[...vacantByFloor.entries()].map(([floor, list]) => (
                      <optgroup key={floor} label={floor}>
                        {list.map((b) => (
                          <option key={b.bedId} value={b.bedId}>
                            {b.label} ({formatMoney(b.rate)}/mo)
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </Select>
                )}
              </Field>

              <Field label="Agreed Monthly Rent (₹)">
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
    </div>
  );
}
