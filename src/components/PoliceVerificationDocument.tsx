"use client";

import { useRef } from "react";
import { Button } from "@/components/ui/Button";

interface PoliceVerificationData {
  tenant: {
    id: string;
    full_name: string;
    phone: string;
    photo_url?: string | null;
    govt_id?: string | null;
    permanent_address?: string | null;
    workplace?: string | null;
    parent_name: string;
    parent_phone: string;
    emergency_name: string;
    emergency_phone: string;
    documents?: any[];
    join_date: string;
  };
  stay_details: {
    property_name: string;
    property_address: string;
    room_number: string;
    bed_label: string;
  };
  landlord: {
    org_name: string;
    legal_name: string;
    pan: string;
    gstin: string;
    owner_phone: string;
    owner_address: string;
  };
  generated_at: string;
}

export function PoliceVerificationDocument({
  data,
  onClose,
}: {
  data: PoliceVerificationData;
  onClose?: () => void;
}) {
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      {/* Top action bar (hidden during print) */}
      <div className="flex justify-between items-center bg-bg/50 p-3 rounded-lg border border-line print:hidden">
        <div className="text-xs text-ink-2">
          Official Government Police Tenant Information Form
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button onClick={handlePrint} className="gap-1.5">
            <span>🖨️</span> Print / Save PDF
          </Button>
        </div>
      </div>

      {/* Printable Sheet */}
      <div
        ref={printRef}
        className="mx-auto max-w-3xl rounded-lg border border-line bg-white p-8 text-neutral-900 shadow-sm print:m-0 print:max-w-none print:border-none print:p-4"
        style={{ fontFamily: "'Times New Roman', serif" }}
      >
        {/* Header */}
        <div className="text-center border-b-2 border-black pb-4 mb-6">
          <div className="text-xs font-bold uppercase tracking-widest text-neutral-600">
            Form for Verification of Tenants / Paying Guests
          </div>
          <h1 className="text-xl font-bold uppercase tracking-tight mt-1 text-black">
            TENANT INFORMATION &amp; POLICE VERIFICATION REPORT
          </h1>
          <p className="text-[11px] text-neutral-600 italic mt-0.5">
            (In compliance with Local State Police &amp; City Municipal Directives)
          </p>
        </div>

        {/* Top Details & Photo Box */}
        <div className="flex justify-between items-start mb-6">
          <div className="text-xs space-y-1.5 flex-1 pr-4">
            <div>
              <strong>Police Station:</strong> ________________________________
            </div>
            <div>
              <strong>Date of Submission:</strong> {new Date(data.generated_at).toLocaleDateString("en-IN")}
            </div>
            <div>
              <strong>PG / Premises:</strong> {data.stay_details.property_name}
            </div>
          </div>

          {/* Photo Box */}
          <div className="h-32 w-28 border-2 border-dashed border-neutral-400 flex flex-col items-center justify-center text-center p-2 bg-neutral-50 shrink-0">
            {data.tenant.photo_url ? (
              <img
                src={data.tenant.photo_url}
                alt="Resident"
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-[10px] text-neutral-500 font-sans">
                Affix Passport Size Photo Here
              </span>
            )}
          </div>
        </div>

        {/* Section 1: Tenant Information */}
        <div className="mb-6">
          <h2 className="text-xs font-bold uppercase bg-neutral-100 p-1.5 border border-black mb-3">
            1. Particulars of Tenant / Resident
          </h2>

          <table className="w-full text-xs border-collapse">
            <tbody>
              <tr className="border-b border-neutral-300">
                <td className="py-1.5 w-1/3 font-semibold">Full Name of Resident:</td>
                <td className="py-1.5 font-bold uppercase">{data.tenant.full_name}</td>
              </tr>
              <tr className="border-b border-neutral-300">
                <td className="py-1.5 font-semibold">Govt ID / Aadhaar / Passport:</td>
                <td className="py-1.5 font-mono font-semibold">{data.tenant.govt_id || "____________________"}</td>
              </tr>
              <tr className="border-b border-neutral-300">
                <td className="py-1.5 font-semibold">Permanent Home Address:</td>
                <td className="py-1.5 leading-relaxed">{data.tenant.permanent_address || "__________________________________________________"}</td>
              </tr>
              <tr className="border-b border-neutral-300">
                <td className="py-1.5 font-semibold">Occupation / Workplace / College:</td>
                <td className="py-1.5">{data.tenant.workplace || "___________________________________"}</td>
              </tr>
              <tr className="border-b border-neutral-300">
                <td className="py-1.5 font-semibold">Father&apos;s / Guardian&apos;s Name:</td>
                <td className="py-1.5">{data.tenant.parent_name}</td>
              </tr>
              <tr className="border-b border-neutral-300">
                <td className="py-1.5 font-semibold">Mobile Number:</td>
                <td className="py-1.5">{data.tenant.phone}</td>
              </tr>
              <tr className="border-b border-neutral-300">
                <td className="py-1.5 font-semibold">Parent / Guardian Contact:</td>
                <td className="py-1.5">{data.tenant.parent_phone}</td>
              </tr>
              <tr className="border-b border-neutral-300">
                <td className="py-1.5 font-semibold">Emergency Contact Person:</td>
                <td className="py-1.5">{data.tenant.emergency_name} ({data.tenant.emergency_phone})</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Section 2: Accommodation Details */}
        <div className="mb-6">
          <h2 className="text-xs font-bold uppercase bg-neutral-100 p-1.5 border border-black mb-3">
            2. Accommodation &amp; PG Details
          </h2>

          <table className="w-full text-xs border-collapse">
            <tbody>
              <tr className="border-b border-neutral-300">
                <td className="py-1.5 w-1/3 font-semibold">Premises Address:</td>
                <td className="py-1.5">{data.stay_details.property_address}</td>
              </tr>
              <tr className="border-b border-neutral-300">
                <td className="py-1.5 font-semibold">Room &amp; Bed Allotment:</td>
                <td className="py-1.5">
                  Room No: <strong>{data.stay_details.room_number}</strong> · Bed Label: <strong>{data.stay_details.bed_label}</strong>
                </td>
              </tr>
              <tr className="border-b border-neutral-300">
                <td className="py-1.5 font-semibold">Date of Admission / Move-In:</td>
                <td className="py-1.5 font-semibold">{data.tenant.join_date}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Section 3: Landlord / Owner Details */}
        <div className="mb-6">
          <h2 className="text-xs font-bold uppercase bg-neutral-100 p-1.5 border border-black mb-3">
            3. Landlord / Property Owner Particulars
          </h2>

          <table className="w-full text-xs border-collapse">
            <tbody>
              <tr className="border-b border-neutral-300">
                <td className="py-1.5 w-1/3 font-semibold">Landlord / Org Legal Name:</td>
                <td className="py-1.5">{data.landlord.legal_name}</td>
              </tr>
              <tr className="border-b border-neutral-300">
                <td className="py-1.5 font-semibold">Landlord Contact No:</td>
                <td className="py-1.5">{data.landlord.owner_phone}</td>
              </tr>
              <tr className="border-b border-neutral-300">
                <td className="py-1.5 font-semibold">Landlord Address:</td>
                <td className="py-1.5">{data.landlord.owner_address}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Declaration */}
        <div className="text-[11px] leading-relaxed border-t border-neutral-400 pt-3 mb-10 text-justify">
          <strong>Declaration:</strong> I hereby declare that the particulars furnished above are true and correct to the best of my knowledge and belief. If any information is found false or misleading at any stage, appropriate action may be taken as per law.
        </div>

        {/* Signatures */}
        <div className="grid grid-cols-2 gap-8 text-xs pt-6">
          <div className="border-t border-black pt-2 text-center">
            <strong>Signature of Resident / Tenant</strong>
          </div>

          <div className="border-t border-black pt-2 text-center">
            <strong>Signature &amp; Seal of Landlord / Manager</strong>
          </div>
        </div>

        {/* Police Station Receipt Counterfoil */}
        <div className="mt-12 border-t-2 border-dashed border-neutral-400 pt-4 text-[10px] text-neutral-600">
          <div className="font-bold uppercase tracking-wider mb-1 text-black">
            For Police Station Use Only (Acknowledgment Receipt)
          </div>
          <div className="flex justify-between mt-3">
            <div>Received verification form for <strong>{data.tenant.full_name}</strong></div>
            <div>Date: ______________ · Signature / Stamp: ___________________</div>
          </div>
        </div>
      </div>
    </div>
  );
}
