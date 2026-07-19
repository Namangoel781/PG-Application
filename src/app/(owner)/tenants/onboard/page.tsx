"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Property, PropertyGrid, Bed } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Field, TextInput, Select } from "@/components/ui/Field";
import { Skeleton } from "@/components/ui/Misc";
import { useToast } from "@/components/ui/Toast";
import { formatMoney } from "@/lib/format";

interface KYCFile {
  label: string;
  file: File | null;
  url: string | null;
  uploading: boolean;
}

export default function OnboardTenantPage() {
  const router = useRouter();
  const { push } = useToast();
  const [step, setStep] = useState(1);

  // Form State
  // Step 1: Basic Details
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [parentName, setParentName] = useState("");
  const [parentPhone, setParentPhone] = useState("");

  // Step 2: Bed & Money
  const [selectedPropertyId, setSelectedPropertyId] = useState("");
  const [selectedBedId, setSelectedBedId] = useState("");
  const [rent, setRent] = useState(""); // in Rupees
  const [deposit, setDeposit] = useState(""); // in Rupees
  const [joinDate, setJoinDate] = useState(new Date().toISOString().split("T")[0]);
  const [prorataMode, setProrataMode] = useState("actual_days");

  // Step 3: KYC Documents
  const [docs, setDocs] = useState<KYCFile[]>([
    { label: "Aadhaar Card / ID Proof", file: null, url: null, uploading: false },
    { label: "Rent Agreement", file: null, url: null, uploading: false },
  ]);

  // Step 4: Finished/Magic Link
  const [createdMagicLink, setCreatedMagicLink] = useState("");

  // Queries
  const { data: properties, isLoading: loadingProps } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
  });

  const { data: propertyGrid, isLoading: loadingGrid } = useQuery({
    queryKey: ["property-grid", selectedPropertyId],
    queryFn: () => api<PropertyGrid>(`/properties/${selectedPropertyId}`),
    enabled: !!selectedPropertyId,
  });

  // Get vacant beds list
  const vacantBeds: { bed: Bed; roomNumber: string; defaultRate: number }[] = [];
  if (propertyGrid?.rooms) {
    propertyGrid.rooms.forEach((room) => {
      room.beds.forEach((bed) => {
        if (bed.status === "vacant") {
          vacantBeds.push({ bed, roomNumber: room.number, defaultRate: room.default_rate_paise });
        }
      });
    });
  }

  // Handle Bed selection change - auto fill default rate
  const handleBedChange = (bedId: string) => {
    setSelectedBedId(bedId);
    const selected = vacantBeds.find((x) => x.bed.id === bedId);
    if (selected) {
      setRent((selected.defaultRate / 100).toString());
      setDeposit(((selected.defaultRate * 2) / 100).toString()); // double rent as default deposit
    }
  };

  // Upload File handler
  const handleFileUpload = async (index: number, uploadFile: File) => {
    const updatedDocs = [...docs];
    updatedDocs[index].file = uploadFile;
    updatedDocs[index].uploading = true;
    setDocs(updatedDocs);

    try {
      const formData = new FormData();
      formData.append("file", uploadFile);

      const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000/api/v1";
      const token = localStorage.getItem("pg_access");

      const response = await fetch(`${API_BASE}/uploads`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });

      if (!response.ok) throw new Error("Upload failed");
      const data = await response.json();

      const successDocs = [...docs];
      successDocs[index].url = data.url;
      successDocs[index].uploading = false;
      setDocs(successDocs);
      push(`Document "${uploadFile.name}" uploaded successfully`);
    } catch (err) {
      const failDocs = [...docs];
      failDocs[index].uploading = false;
      setDocs(failDocs);
      push("File upload failed", "error");
    }
  };

  // Onboard Submit Mutation
  const onboardMutation = useMutation({
    mutationFn: async () => {
      // 1. Create Tenant
      const tenantBody = {
        full_name: fullName,
        phone: phone,
        emergency_contact_name: emergencyName || null,
        emergency_contact_phone: emergencyPhone || null,
        parent_contact_name: parentName || null,
        parent_contact_phone: parentPhone || null,
      };

      const tenant = await api<{ id: string }>("/tenants", {
        method: "POST",
        body: tenantBody,
      });

      // 2. Upload Document references to Tenant
      const uploadedDocs = docs
        .filter((d) => d.url)
        .map((d) => ({
          label: d.label,
          url: d.url!,
          uploaded_by: "staff",
          uploaded_at: new Date().toISOString(),
        }));

      if (uploadedDocs.length > 0) {
        await api(`/tenants/${tenant.id}`, {
          method: "PATCH",
          body: { documents: uploadedDocs },
        });
      }

      // 3. Create Booking
      const bookingBody = {
        tenant_id: tenant.id,
        bed_id: selectedBedId,
        agreed_rent_paise: Math.round(parseFloat(rent) * 100),
        deposit_paise: Math.round(parseFloat(deposit) * 100),
        join_date: joinDate,
        prorata_mode: prorataMode,
      };

      const booking = await api<{ magic_token: string }>("/tenants/bookings", {
        method: "POST",
        body: bookingBody,
      });

      return booking;
    },
    onSuccess: (data) => {
      const portalUrl = `${window.location.origin}/portal/${data.magic_token}`;
      setCreatedMagicLink(portalUrl);
      setStep(4);
      push("Resident onboarding completed successfully!");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-ink">Onboard New Resident</h1>
        <p className="text-sm text-ink-2">Step {step} of 4 — {step === 1 ? "Basic Details" : step === 2 ? "Bed & Money" : step === 3 ? "KYC Documents" : "Review & Welcome"}</p>
      </div>

      {/* Progress Bar */}
      <div className="h-1 w-full bg-line rounded overflow-hidden">
        <div
          className="h-full bg-accent transition-all duration-300"
          style={{ width: `${(step / 4) * 100}%` }}
        />
      </div>

      {step === 1 && (
        <Card className="p-6 space-y-4">
          <h2 className="text-base font-bold text-ink mb-2">Personal &amp; Contact Details</h2>
          <Field label="Full Name">
            <TextInput
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Arjun Malhotra"
              required
            />
          </Field>
          <Field label="Phone Number">
            <TextInput
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 9876543210"
              required
            />
          </Field>

          <h3 className="text-sm font-bold text-ink mt-6 pt-4 border-t border-line">Emergency &amp; Guardian Contacts</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Emergency Contact Name">
              <TextInput
                value={emergencyName}
                onChange={(e) => setEmergencyName(e.target.value)}
                placeholder="Name"
              />
            </Field>
            <Field label="Emergency Phone">
              <TextInput
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
                placeholder="Phone"
              />
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Guardian Name">
              <TextInput
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
                placeholder="Guardian Name"
              />
            </Field>
            <Field label="Guardian Phone">
              <TextInput
                value={parentPhone}
                onChange={(e) => setParentPhone(e.target.value)}
                placeholder="Phone"
              />
            </Field>
          </div>

          <div className="flex justify-end pt-4">
            <Button
              onClick={() => {
                if (!fullName || !phone) {
                  push("Please fill name and phone number", "info");
                  return;
                }
                setStep(2);
              }}
            >
              Next: Select Bed →
            </Button>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card className="p-6 space-y-4">
          <h2 className="text-base font-bold text-ink mb-2">Room &amp; Financial Terms</h2>
          
          <Field label="Select Property">
            {loadingProps ? (
              <Skeleton className="h-10" />
            ) : (
              <Select
                value={selectedPropertyId}
                onChange={(e) => {
                  setSelectedPropertyId(e.target.value);
                  setSelectedBedId("");
                }}
              >
                <option value="">-- Choose Property --</option>
                {properties?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          {selectedPropertyId && (
            <Field label="Assign Bed">
              {loadingGrid ? (
                <Skeleton className="h-10" />
              ) : vacantBeds.length === 0 ? (
                <p className="text-xs text-crit-text">No vacant beds available in this property.</p>
              ) : (
                <Select
                  value={selectedBedId}
                  onChange={(e) => handleBedChange(e.target.value)}
                >
                  <option value="">-- Select Vacant Bed --</option>
                  {vacantBeds.map(({ bed, roomNumber }) => (
                    <option key={bed.id} value={bed.id}>
                      Room {roomNumber} — Bed {bed.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Monthly Rent (₹)">
              <TextInput
                type="number"
                value={rent}
                onChange={(e) => setRent(e.target.value)}
                placeholder="e.g. 8000"
                required
              />
            </Field>
            <Field label="Security Deposit (₹)">
              <TextInput
                type="number"
                value={deposit}
                onChange={(e) => setDeposit(e.target.value)}
                placeholder="e.g. 16000"
                required
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Move-In / Join Date">
              <TextInput
                type="date"
                value={joinDate}
                onChange={(e) => setJoinDate(e.target.value)}
                required
              />
            </Field>
            <Field label="Prorata Billing Mode">
              <Select value={prorataMode} onChange={(e) => setProrataMode(e.target.value)}>
                <option value="actual_days">Actual Days in Month</option>
                <option value="thirty_day">Fixed 30-Day Division</option>
              </Select>
            </Field>
          </div>

          <div className="flex justify-between pt-4">
            <Button variant="secondary" onClick={() => setStep(1)}>
              ← Back
            </Button>
            <Button
              onClick={() => {
                if (!selectedBedId || !rent || !deposit || !joinDate) {
                  push("Please fill all fields", "info");
                  return;
                }
                setStep(3);
              }}
            >
              Next: KYC Documents →
            </Button>
          </div>
        </Card>
      )}

      {step === 3 && (
        <Card className="p-6 space-y-4">
          <h2 className="text-base font-bold text-ink mb-2">Upload KYC &amp; Verification Documents</h2>
          
          <div className="space-y-4">
            {docs.map((doc, idx) => (
              <div key={idx} className="p-4 border border-line rounded-lg space-y-2 bg-bg/20">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-ink">{doc.label}</span>
                  {doc.url && <span className="text-xs text-good-text">✓ Uploaded</span>}
                </div>
                <input
                  type="file"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(idx, f);
                  }}
                  disabled={doc.uploading}
                  className="w-full text-xs text-ink-2 file:mr-4 file:py-1 file:px-2 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-neutral-bg file:text-ink hover:file:bg-neutral-bg/80"
                />
                {doc.uploading && <div className="text-xs text-ink-3">Uploading...</div>}
              </div>
            ))}
          </div>

          <div className="flex justify-between pt-4">
            <Button variant="secondary" onClick={() => setStep(2)}>
              ← Back
            </Button>
            <Button
              loading={onboardMutation.isPending}
              onClick={() => onboardMutation.mutate()}
            >
              Submit &amp; Onboard Resident →
            </Button>
          </div>
        </Card>
      )}

      {step === 4 && (
        <Card className="p-6 space-y-6 text-center">
          <div className="text-5xl">🎉</div>
          <div>
            <h2 className="text-lg font-bold text-ink">Onboarding Complete!</h2>
            <p className="text-sm text-ink-2 mt-1">
              Resident <strong>{fullName}</strong> has been booked and assigned to your bed.
            </p>
          </div>

          <div className="p-4 border border-dashed border-good-text/40 bg-good-bg/10 rounded-lg text-left space-y-3">
            <div className="text-xs font-bold text-good-text uppercase tracking-wider">Resident Portal Magic Link</div>
            <p className="text-xs text-ink-2">
              Share this unique, passwordless link with the resident so they can pay rent, submit receipts, and view notices.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={createdMagicLink}
                className="flex-1 bg-surface border border-line text-xs rounded-lg px-3 py-2 outline-none font-mono text-ink"
              />
              <Button
                variant="secondary"
                onClick={() => {
                  navigator.clipboard.writeText(createdMagicLink);
                  push("Link copied to clipboard!");
                }}
              >
                Copy
              </Button>
            </div>
          </div>

          <div className="flex justify-center pt-4">
            <Button onClick={() => router.push("/tenants")}>Go to Directory</Button>
          </div>
        </Card>
      )}
    </div>
  );
}
