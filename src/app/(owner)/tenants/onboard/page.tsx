"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Property, PropertyGrid, Bed } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Field, TextInput, Select } from "@/components/ui/Field";
import { Skeleton } from "@/components/ui/Misc";
import { useToast } from "@/components/ui/Toast";
import { formatMoney } from "@/lib/format";
import { BedPickerMatrix, type SelectedBedDetails } from "@/components/tenants/BedPickerMatrix";

interface KYCFile {
  label: string;
  url: string | null;
  uploading: boolean;
}

export default function OnboardTenantPage() {
  const router = useRouter();
  const { push } = useToast();

  // Stay Type
  const [stayType, setStayType] = useState<"monthly" | "short_term">("monthly");
  const [totalDays, setTotalDays] = useState<number>(3);
  const [dailyRate, setDailyRate] = useState<string>("700");
  const [checkInDate, setCheckInDate] = useState(new Date().toISOString().split("T")[0]);
  const [checkOutDate, setCheckOutDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().split("T")[0];
  });
  const [includesMeals, setIncludesMeals] = useState<boolean>(true);

  // Essentials
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [selectedPropertyId, setSelectedPropertyId] = useState("");
  const [selectedBedId, setSelectedBedId] = useState("");
  const [rent, setRent] = useState("");
  const [deposit, setDeposit] = useState("");
  const [joinDate, setJoinDate] = useState(new Date().toISOString().split("T")[0]);

  // Sync days when checkInDate or checkOutDate changes
  const handleCheckInChange = (val: string) => {
    setCheckInDate(val);
    if (checkOutDate) {
      const start = new Date(val).getTime();
      const end = new Date(checkOutDate).getTime();
      const diff = Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)));
      setTotalDays(diff);
    }
  };

  const handleCheckOutChange = (val: string) => {
    setCheckOutDate(val);
    if (checkInDate) {
      const start = new Date(checkInDate).getTime();
      const end = new Date(val).getTime();
      const diff = Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)));
      setTotalDays(diff);
    }
  };

  const handleDaysChange = (days: number) => {
    const d = Math.max(1, days);
    setTotalDays(d);
    const start = new Date(checkInDate || new Date());
    start.setDate(start.getDate() + d);
    setCheckOutDate(start.toISOString().split("T")[0]);
  };

  // Other Details
  const [showOtherDetails, setShowOtherDetails] = useState(false);
  const [lockInMonths, setLockInMonths] = useState("3");
  const [noticePeriodDays, setNoticePeriodDays] = useState("30");
  const [depositRefundDays, setDepositRefundDays] = useState("30");
  const [electricityType, setElectricityType] = useState("separate");
  const [electricityRate, setElectricityRate] = useState("10");
  const [electricityFixed, setElectricityFixed] = useState("500");

  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [parentName, setParentName] = useState("");
  const [parentPhone, setParentPhone] = useState("");
  const [prorataMode, setProrataMode] = useState("actual_days");
  const [govtId, setGovtId] = useState("");
  const [permAddress, setPermAddress] = useState("");
  const [workplace, setWorkplace] = useState("");
  const [specialTerms, setSpecialTerms] = useState("");
  const [docs, setDocs] = useState<KYCFile[]>([
    { label: "Aadhaar / ID Proof", url: null, uploading: false },
    { label: "Rent Agreement", url: null, uploading: false },
  ]);

  const [magicLink, setMagicLink] = useState("");
  const [leadId, setLeadId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      setLeadId(params.get("lead_id"));
    }
  }, []);

  const { data: leadData } = useQuery({
    queryKey: ["lead", leadId],
    queryFn: () => api<any>(`/leads/${leadId}`),
    enabled: !!leadId,
  });

  useEffect(() => {
    if (leadData) {
      setFullName(leadData.full_name || "");
      setPhone(leadData.phone || "");
      if (leadData.property_id) {
        setSelectedPropertyId(leadData.property_id);
      }
    }
  }, [leadData]);

  const { data: properties } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
  });

  const { data: propertyGrid, isLoading: loadingGrid } = useQuery({
    queryKey: ["property-grid", selectedPropertyId],
    queryFn: () => api<PropertyGrid>(`/properties/${selectedPropertyId}`),
    enabled: !!selectedPropertyId,
  });

  // Vacant beds, grouped by floor for a tidy picker.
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

  const vacantCount = [...vacantByFloor.values()].reduce((s, v) => s + v.length, 0);
  const selectedBedRate = [...vacantByFloor.values()]
    .flat()
    .find((b) => b.bedId === selectedBedId)?.rate;

  const onBedChange = (bedId: string) => {
    setSelectedBedId(bedId);
    const rate = [...vacantByFloor.values()].flat().find((b) => b.bedId === bedId)?.rate;
    if (rate != null) {
      setRent((rate / 100).toString());
      setDeposit(((rate * 2) / 100).toString());
    }
  };

  const handleSelectBed = (details: SelectedBedDetails) => {
    setSelectedBedId(details.bedId);
    if (details.defaultRatePaise > 0) {
      setRent((details.defaultRatePaise / 100).toString());
      setDeposit(((details.defaultRatePaise * 2) / 100).toString());
      if (stayType === "short_term" && (!dailyRate || dailyRate === "700")) {
        const estDaily = Math.max(300, Math.round((details.defaultRatePaise / 30 / 100) * 1.25));
        setDailyRate(estDaily.toString());
      }
    }
  };

  const uploadDoc = async (index: number, file: File) => {
    setDocs((d) => d.map((x, i) => (i === index ? { ...x, uploading: true } : x)));
    try {
      const fd = new FormData();
      fd.append("file", file);
      const token = localStorage.getItem("pg_access");
      const resp = await fetch(`/api/v1/uploads`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      if (!resp.ok) throw new Error("Upload failed");
      const data = await resp.json();
      setDocs((d) => d.map((x, i) => (i === index ? { ...x, url: data.url, uploading: false } : x)));
      push("Document uploaded.");
    } catch {
      setDocs((d) => d.map((x, i) => (i === index ? { ...x, uploading: false } : x)));
      push("Upload failed", "error");
    }
  };

  const onboard = useMutation({
    mutationFn: async () => {
      const tenant = await api<{ id: string }>("/tenants", {
        method: "POST",
        body: {
          full_name: fullName,
          phone,
          govt_id: govtId || null,
          permanent_address: permAddress || null,
          workplace: workplace || null,
          emergency_contact_name: emergencyName || null,
          emergency_contact_phone: emergencyPhone || null,
          parent_contact_name: parentName || null,
          parent_contact_phone: parentPhone || null,
        },
      });

      const uploadedDocs = docs
        .filter((d) => d.url)
        .map((d) => ({ label: d.label, url: d.url!, uploaded_by: "staff", uploaded_at: new Date().toISOString() }));
      if (uploadedDocs.length) {
        await api(`/tenants/${tenant.id}`, { method: "PATCH", body: { documents: uploadedDocs } });
      }

      const isShortTerm = stayType === "short_term";
      const totalAgreedPaise = isShortTerm
        ? Math.round(totalDays * parseFloat(dailyRate || "0") * 100)
        : Math.round(parseFloat(rent || "0") * 100);

      const depositPaise = Math.round(parseFloat(deposit || "0") * 100);

      const booking = await api<{ id: string; magic_token: string }>("/tenants/bookings", {
        method: "POST",
        body: {
          tenant_id: tenant.id,
          bed_id: selectedBedId,
          agreed_rent_paise: totalAgreedPaise,
          deposit_paise: depositPaise,
          join_date: isShortTerm ? checkInDate : joinDate,
          stay_type: stayType,
          daily_rate_paise: isShortTerm ? Math.round(parseFloat(dailyRate || "0") * 100) : 0,
          total_days: isShortTerm ? totalDays : null,
          check_in_date: isShortTerm ? checkInDate : null,
          check_out_date: isShortTerm ? checkOutDate : null,
          includes_meals: isShortTerm ? includesMeals : true,
          prorata_mode: prorataMode,
        },
      });

      // Auto-generate the rent agreement for monthly tenancies (best-effort).
      if (!isShortTerm) {
        await api(`/tenants/bookings/${booking.id}/agreement`, {
          method: "POST",
          body: {
            tenant_govt_id: govtId || undefined,
            tenant_permanent_address: permAddress || undefined,
            lock_in_months: lockInMonths ? parseInt(lockInMonths, 10) : undefined,
            notice_period_days: noticePeriodDays ? parseInt(noticePeriodDays, 10) : undefined,
            deposit_refund_days: depositRefundDays ? parseInt(depositRefundDays, 10) : undefined,
            electricity_type: electricityType,
            electricity_rate_per_unit: electricityType === "submeter" ? parseFloat(electricityRate || "10") : undefined,
            electricity_fixed_amount: electricityType === "fixed" ? parseFloat(electricityFixed || "500") : undefined,
            special_terms: specialTerms || undefined,
          },
        }).catch(() => {});
      }

      setMagicLink(`${window.location.origin}/portal/${booking.magic_token}`);
      push(isShortTerm ? "Guest onboarded for short-term stay!" : "Resident onboarded!");
      return booking;
    },
    onSuccess: () => {
      if (leadId) {
        api(`/leads/${leadId}`, { method: "PATCH", body: { status: "onboarded" } }).catch(() => {});
      }
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const canSubmit = fullName.trim() && phone.trim() && selectedBedId;

  // ---------- success ----------
  if (magicLink) {
    return (
      <div className="mx-auto max-w-lg">
        <Card className="space-y-5 p-6 text-center">
          <div className="text-5xl">🎉</div>
          <div>
            <h1 className="text-lg font-bold text-ink">{fullName} is onboarded!</h1>
            <p className="mt-1 text-sm text-ink-2">
              {stayType === "short_term"
                ? `Short-term stay booked for ${totalDays} Days (${checkInDate} to ${checkOutDate}).`
                : "Booked and assigned to their bed."}
            </p>
          </div>
          <div className="space-y-2 rounded-lg border border-dashed border-good-text/40 bg-good-bg/10 p-4 text-left">
            <div className="caps-label text-good-text">Resident portal link</div>
            <p className="text-xs text-ink-2">Share this passwordless link so they can pay, view Wi-Fi &amp; food menu, and see gate passes.</p>
            <div className="flex gap-2">
              <input readOnly value={magicLink} className="flex-1 rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs text-ink outline-none" />
              <Button variant="secondary" onClick={() => { navigator.clipboard.writeText(magicLink); push("Link copied."); }}>
                Copy
              </Button>
            </div>
          </div>
          <div className="flex justify-center gap-2">
            <Button variant="secondary" onClick={() => window.location.reload()}>Onboard another</Button>
            <Button onClick={() => router.push("/tenants")}>Go to directory</Button>
          </div>
        </Card>
      </div>
    );
  }

  // ---------- form ----------
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-ink">Onboard a resident or guest</h1>
        <p className="text-sm text-ink-2">Select stay duration and choose a vacant bed from the interactive floor matrix.</p>
      </div>

      <Card className="space-y-5 p-6">
        {/* Stay Type Selector */}
        <div className="flex rounded-xl bg-bg p-1 border border-line">
          <button
            type="button"
            onClick={() => {
              setStayType("monthly");
              if (selectedBedRate != null) {
                setRent((selectedBedRate / 100).toString());
                setDeposit(((selectedBedRate * 2) / 100).toString());
              }
            }}
            className={`flex-1 py-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
              stayType === "monthly"
                ? "bg-surface text-accent shadow-xs"
                : "text-ink-3 hover:text-ink"
            }`}
          >
            <span>🏠</span> Monthly Resident
          </button>
          <button
            type="button"
            onClick={() => {
              setStayType("short_term");
              setDeposit("0");
            }}
            className={`flex-1 py-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
              stayType === "short_term"
                ? "bg-surface text-amber-800 shadow-xs"
                : "text-ink-3 hover:text-ink"
            }`}
          >
            <span>⚡</span> Short-Term Guest (1-N Days)
          </button>
        </div>

        {/* Resident Details */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Full name">
            <TextInput value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Arjun Malhotra" autoFocus />
          </Field>
          <Field label="Phone">
            <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="e.g. 9876543210" />
          </Field>
        </div>

        {/* Property Selector */}
        <Field label="Property Location">
          <Select
            value={selectedPropertyId}
            onChange={(e) => {
              setSelectedPropertyId(e.target.value);
              setSelectedBedId("");
            }}
          >
            <option value="">Choose property…</option>
            {properties?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.property_type})
              </option>
            ))}
          </Select>
        </Field>

        {/* Interactive Floor & Bed Matrix */}
        {selectedPropertyId && (
          <BedPickerMatrix
            propertyGrid={propertyGrid}
            selectedBedId={selectedBedId}
            onSelectBed={handleSelectBed}
            loading={loadingGrid}
          />
        )}

        {/* Short-Term Stay Fields */}
        {stayType === "short_term" ? (
          <div className="space-y-4 rounded-2xl bg-amber-50/60 p-4 border border-amber-200">
            <div className="flex items-center justify-between text-xs font-bold text-amber-900">
              <span>⚡ Short-Term Stay Calculator</span>
              <span className="bg-amber-200/80 px-2 py-0.5 rounded-full text-[11px] font-mono">
                {totalDays} {totalDays === 1 ? "Night" : "Nights"}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Check-In Date">
                <TextInput type="date" value={checkInDate} onChange={(e) => handleCheckInChange(e.target.value)} />
              </Field>
              <Field label="Check-Out Date">
                <TextInput type="date" value={checkOutDate} onChange={(e) => handleCheckOutChange(e.target.value)} />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Rate per Night (₹)">
                <TextInput
                  type="number"
                  value={dailyRate}
                  onChange={(e) => setDailyRate(e.target.value)}
                  placeholder="700"
                  className="font-mono font-bold"
                />
              </Field>
              <Field label="Security / Token Deposit (₹)" hint="Refundable upon checkout">
                <TextInput
                  type="number"
                  value={deposit}
                  onChange={(e) => setDeposit(e.target.value)}
                  placeholder="0"
                />
              </Field>
            </div>

            {/* Live Pricing Breakdown */}
            <div className="bg-white p-3 rounded-xl border border-amber-200 flex items-center justify-between text-xs">
              <div className="space-y-0.5">
                <span className="text-ink-3 text-[10px] uppercase font-bold">Total Upfront Invoice</span>
                <div className="text-sm font-extrabold text-ink font-mono">
                  ₹{((totalDays * (parseFloat(dailyRate) || 0)) + (parseFloat(deposit) || 0)).toLocaleString("en-IN")}
                </div>
                <span className="text-[10px] text-ink-3">
                  {totalDays} days × ₹{dailyRate || 0}/day {parseFloat(deposit) > 0 ? `+ ₹${deposit} deposit` : ""}
                </span>
              </div>
              <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={includesMeals}
                  onChange={(e) => setIncludesMeals(e.target.checked)}
                  className="rounded border-line text-accent focus:ring-accent"
                />
                <span>Includes Food / Mess</span>
              </label>
            </div>
          </div>
        ) : (
          /* Monthly Long-Term Fields */
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Monthly rent (₹)" hint={selectedBedRate != null ? `Default ${formatMoney(selectedBedRate)}` : undefined}>
              <TextInput type="number" value={rent} onChange={(e) => setRent(e.target.value)} placeholder="8000" />
            </Field>
            <Field label="Deposit (₹)">
              <TextInput type="number" value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder="16000" />
            </Field>
            <Field label="Join date">
              <TextInput type="date" value={joinDate} onChange={(e) => setJoinDate(e.target.value)} />
            </Field>
          </div>
        )}

        {/* Other Details */}
        <button
          type="button"
          onClick={() => setShowOtherDetails((v) => !v)}
          className="flex w-full items-center justify-between border-t border-line pt-4 text-sm font-semibold text-ink-2 hover:text-ink cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <span>Other Details</span>
            <span className="text-[11px] text-ink-3 font-normal">
              {stayType === "short_term"
                ? "(Emergency contacts & Guest ID verification)"
                : "(Lock-in, Notice, Electricity, Emergency contacts, KYC & Agreement terms)"}
            </span>
          </div>
          <span className="text-ink-3">{showOtherDetails ? "▲" : "▼"}</span>
        </button>

        {showOtherDetails && (
          <div className="space-y-4 pt-1">
            {/* Custom Tenancy & Agreement Overrides — only for monthly residents */}
            {stayType !== "short_term" && (
              <div className="space-y-3 rounded-xl border border-line bg-bg/40 p-3.5">
                <div>
                  <span className="caps-label text-xs">Tenancy Terms &amp; Policies</span>
                  <p className="text-[11px] text-ink-3">
                    These terms supersede default property rules and will be reflected in the rent agreement.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Field label="Lock-in Period (Months)">
                    <TextInput
                      type="number"
                      min={0}
                      max={60}
                      value={lockInMonths}
                      onChange={(e) => setLockInMonths(e.target.value)}
                      placeholder="3"
                    />
                  </Field>
                  <Field label="Notice Period (Days)">
                    <TextInput
                      type="number"
                      min={0}
                      max={365}
                      value={noticePeriodDays}
                      onChange={(e) => setNoticePeriodDays(e.target.value)}
                      placeholder="30"
                    />
                  </Field>
                  <Field label="Deposit Refund Period (Days)">
                    <TextInput
                      type="number"
                      min={0}
                      max={180}
                      value={depositRefundDays}
                      onChange={(e) => setDepositRefundDays(e.target.value)}
                      placeholder="30"
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1 border-t border-line/60">
                  <Field label="Electricity Billing Type">
                    <Select value={electricityType} onChange={(e) => setElectricityType(e.target.value)}>
                      <option value="separate">Billed separately based on actual consumption</option>
                      <option value="included">Included in monthly rent</option>
                      <option value="submeter">Sub-meter reading (₹ per unit)</option>
                      <option value="fixed">Fixed monthly electricity fee</option>
                    </Select>
                  </Field>

                  {electricityType === "submeter" && (
                    <Field label="Electricity Rate (₹ / Unit)">
                      <TextInput
                        type="number"
                        min={0}
                        step="0.5"
                        value={electricityRate}
                        onChange={(e) => setElectricityRate(e.target.value)}
                        placeholder="10"
                      />
                    </Field>
                  )}

                  {electricityType === "fixed" && (
                    <Field label="Fixed Electricity Amount (₹ / Month)">
                      <TextInput
                        type="number"
                        min={0}
                        value={electricityFixed}
                        onChange={(e) => setElectricityFixed(e.target.value)}
                        placeholder="500"
                      />
                    </Field>
                  )}
                </div>
              </div>
            )}

            {/* Emergency & Guardian Contacts */}
            <div className="space-y-3 rounded-xl border border-line bg-bg/40 p-3.5">
              <span className="caps-label text-xs">Emergency &amp; Guardian Contacts</span>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Emergency contact name">
                  <TextInput value={emergencyName} onChange={(e) => setEmergencyName(e.target.value)} placeholder="Name" />
                </Field>
                <Field label="Emergency phone">
                  <TextInput value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} placeholder="Phone" />
                </Field>
                <Field label="Guardian name">
                  <TextInput value={parentName} onChange={(e) => setParentName(e.target.value)} placeholder="Guardian" />
                </Field>
                <Field label="Guardian phone">
                  <TextInput value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} placeholder="Phone" />
                </Field>
              </div>
            </div>

            {/* Identification & Additional Details */}
            <div className="space-y-3 rounded-xl border border-line bg-bg/40 p-3.5">
              <span className="caps-label text-xs">
                {stayType === "short_term" ? "Guest Identification & Details" : "Rent Agreement & Verification Details"}
              </span>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Tenant Govt ID (Aadhaar / Passport / Voter ID)">
                  <TextInput value={govtId} onChange={(e) => setGovtId(e.target.value)} placeholder="e.g. XXXX-XXXX-1234" />
                </Field>
                <Field label="Permanent address">
                  <TextInput value={permAddress} onChange={(e) => setPermAddress(e.target.value)} placeholder="Home town address" />
                </Field>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Workplace / College / Employer">
                  <TextInput value={workplace} onChange={(e) => setWorkplace(e.target.value)} placeholder="e.g. Infosys / MIT University" />
                </Field>
                {stayType !== "short_term" && (
                  <Field label="Prorata billing (first month)">
                    <Select value={prorataMode} onChange={(e) => setProrataMode(e.target.value)}>
                      <option value="actual_days">Actual days in month</option>
                      <option value="thirty_day">Fixed 30-day division</option>
                    </Select>
                  </Field>
                )}
              </div>
              {stayType !== "short_term" && (
                <Field label="Special terms for this tenant" hint="e.g. owner will provide a study desk; one two-wheeler parking">
                  <TextInput value={specialTerms} onChange={(e) => setSpecialTerms(e.target.value)} placeholder="Optional special terms" />
                </Field>
              )}
            </div>

            {/* KYC Uploads */}
            <div className="space-y-2">
              <span className="caps-label text-xs">KYC Documents</span>
              {docs
                .filter((doc) => stayType !== "short_term" || doc.label !== "Rent Agreement")
                .map((doc, idx) => (
                  <div key={idx} className="flex items-center gap-3 rounded-lg border border-line bg-bg/30 px-3 py-2">
                    <span className="flex-1 text-xs font-semibold text-ink">{doc.label}</span>
                    {doc.url ? (
                      <span className="text-xs text-good-text font-semibold">✓ Uploaded</span>
                    ) : doc.uploading ? (
                      <span className="text-xs text-ink-3">Uploading…</span>
                    ) : (
                      <input
                        type="file"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) uploadDoc(idx, f);
                        }}
                        className="max-w-[180px] text-xs text-ink-2 file:mr-2 file:rounded file:border-0 file:bg-neutral-bg file:px-2 file:py-1 file:text-xs file:font-semibold file:text-ink cursor-pointer"
                      />
                    )}
                  </div>
                ))}
            </div>
          </div>
        )}
      </Card>

      <div className="flex items-center justify-between">
        <Button variant="secondary" onClick={() => router.push("/tenants")}>Cancel</Button>
        <Button
          loading={onboard.isPending}
          disabled={!canSubmit}
          onClick={() => {
            if (!canSubmit) { push("Fill name, phone, bed, rent, deposit and join date.", "info"); return; }
            onboard.mutate();
          }}
        >
          Onboard resident
        </Button>
      </div>
    </div>
  );
}
