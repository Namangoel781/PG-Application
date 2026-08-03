"use client";

/**
 * Renders a rent (Leave & License) agreement from an agreement snapshot. Presentational
 * and print-friendly — used by the owner view, the tenant portal, and print/PDF.
 */

export interface AgreementData {
  [k: string]: unknown;
}

export interface AgreementObj {
  status: string;
  data: AgreementData;
  signed_at?: string | null;
  signer_name?: string | null;
  signature_ref?: string | null;
}

const money = (paise: unknown) =>
  "₹" + (Number(paise ?? 0) / 100).toLocaleString("en-IN");
const dateFmt = (iso: unknown) => {
  if (!iso) return "____";
  const d = new Date(String(iso));
  return isNaN(d.getTime())
    ? String(iso)
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
};
const s = (v: unknown, fallback = "____") => {
  const t = String(v ?? "").trim();
  return t || fallback;
};

export function AgreementDocument({ agreement }: { agreement: AgreementObj }) {
  const d = agreement.data;
  const rules = Array.isArray(d.house_rules) ? (d.house_rules as string[]) : [];
  const special = String(d.special_terms ?? "").trim();
  const signed = agreement.status === "signed";

  const clauses: { title: string; body: string }[] = [
    { title: "Grant and description", body: `The Owner grants the Tenant permission to occupy bed ${s(d.bed_label)} in unit ${s(d.unit_no)}, on a ${s(d.sharing_type)} basis, within the Said Premises. This is a licence to occupy a specified bed only. It does not grant exclusive possession of the unit or of the Said Premises.` },
    { title: "Term", body: `The licence commences on ${dateFmt(d.start_date)} and remains valid for a limited period of 11 months, expiring on ${dateFmt(d.end_date)}, on which date the Tenant shall vacate and hand over peaceful possession of the allotted space without hindrance.` },
    { title: "Rent", body: `The Tenant shall pay the Owner ${money(d.monthly_rent_paise)} per month, in advance, on or before the ${s(d.rent_due_day)} day of each month. Rent for a part month at the start or end of the term shall be charged on a pro-rata basis.` },
    { title: "Mode of payment and receipts", body: "Rent shall be paid through the payment options provided in the Owner's property-management application, or by direct online transfer to the Owner's account. Payment receipts shall be issued digitally through the application, and such digital receipts shall be valid proof of payment." },
    { title: "Security deposit", body: `The Tenant shall pay ${money(d.security_deposit_paise)} as an interest-free security deposit. It shall be refunded within ${s(d.deposit_refund_days)} days of vacating, after deducting unpaid rent, unpaid utility charges, the cost of repairing any damage beyond normal wear and tear, and any other amount lawfully due.` },
    { title: "Lock-in period", body: `A minimum lock-in period of ${s(d.lock_in_months)} months applies from ${dateFmt(d.start_date)}. If the Tenant vacates before the lock-in period ends, the Owner may forfeit from the security deposit an amount equal to the rent for the unexpired part of the lock-in period.` },
    { title: "Notice and termination", body: `After the lock-in period, either party may end this agreement by giving ${s(d.notice_period_days)} days' written notice. If the Tenant fails to pay rent for any month, the Owner may terminate this agreement without serving the said notice.` },
    { title: "Utilities and maintenance", body: `${s(d.electricity_clause, "")} All utility charges relating to the period before ${dateFmt(d.start_date)} are the Owner's responsibility; those relating to the term of this agreement are payable as stated in this clause.` },
    { title: "Use of premises", body: "The Tenant shall use the allotted space only for their own lawful residential purpose, and shall not carry on any business, commercial or unlawful activity on the Said Premises." },
    { title: "No subletting or transfer", body: "The Tenant shall not sublet, assign, share or part with the allotted bed or any portion of the Said Premises to any other person under any circumstances." },
    { title: "Keys and damage", body: "One set of keys has been handed to the Tenant. If a key is lost, the cost of replacing the lock and keys shall be borne by the Tenant, or deducted from the security deposit." },
    { title: "Care of premises", body: "The Tenant shall keep the allotted space and shared areas clean and in good condition. Any damage caused by the Tenant or their visitors shall be repaired at the Tenant's cost." },
    { title: "Inspection", body: "The Owner or their authorised staff may inspect the Said Premises at any reasonable time, with prior intimation to the Tenant." },
    { title: "Identity and verification", body: "The Tenant confirms that the identity documents and personal details provided are true, and agrees to cooperate with police verification and any other verification required by law or by the Owner." },
    { title: "House rules", body: "The Tenant agrees to follow the house rules set out in Annexure A, which forms part of this agreement. Repeated breach of the house rules may be treated as a breach of this agreement." },
    { title: "No ownership rights", body: "The Tenant has no ownership, tenancy or transferable right of any kind in the Said Premises, and shall not encumber the property in any way. The Owner shall not be liable for any act of the Tenant." },
    { title: "Personal belongings", body: "The Owner is not responsible for the loss, theft or damage of the Tenant's personal belongings. The Tenant is advised to secure their own valuables." },
    { title: "Renewal", body: `If both parties wish to continue beyond ${dateFmt(d.end_date)}, a fresh agreement shall be executed for a further period of 11 months on mutually agreed rent and terms.` },
    ...(special ? [{ title: "Special terms", body: special }] : []),
    { title: "Governing law", body: `This agreement shall be governed by the laws of India, and any dispute shall be subject to the jurisdiction of the courts at ${s(d.jurisdiction_city, "the local courts")}.` },
  ];

  return (
    <div className="agreement-doc mx-auto max-w-[820px] bg-white px-8 py-10 text-[13.5px] leading-relaxed text-[#1a2330] sm:px-12">
      <h1 className="text-center text-lg font-bold tracking-wide">LEAVE AND LICENSE AGREEMENT</h1>
      {signed ? (
        <div className="mx-auto mt-2 w-fit rounded-full bg-green-100 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wide text-green-700">
          ✓ Signed by {s(agreement.signer_name)} · {dateFmt(agreement.signed_at)}
        </div>
      ) : (
        <div className="mx-auto mt-2 w-fit rounded-full bg-amber-100 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-700">
          Awaiting tenant e-signature
        </div>
      )}

      {/* Summary */}
      <table className="mt-6 w-full border-collapse text-[13px]">
        <tbody>
          {[
            ["Property", s(d.property_full_address)],
            ["Unit / Bed", `${s(d.unit_no)} — ${s(d.bed_label)}, ${s(d.sharing_type)}`],
            ["Agreement period", `11 months, ${dateFmt(d.start_date)} to ${dateFmt(d.end_date)}`],
            ["Monthly rent", `${money(d.monthly_rent_paise)}, on or before the ${s(d.rent_due_day)} of each month`],
            ["Security deposit", `${money(d.security_deposit_paise)} (one time, interest free)`],
            ["Lock-in period", `${s(d.lock_in_months)} months`],
            ["Notice period", `${s(d.notice_period_days)} days`],
          ].map(([k, v]) => (
            <tr key={k} className="border border-[#d7dde6]">
              <td className="w-40 border-r border-[#d7dde6] bg-[#f6f8fb] px-3 py-1.5 font-semibold">{k}</td>
              <td className="px-3 py-1.5">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-6">This Leave and License Agreement is executed on {dateFmt(d.generated_date)} between:</p>
      <p className="mt-3">
        <b>{s(d.owner_legal_name)}</b>, Govt ID {s(d.owner_govt_id)}, resident of {s(d.owner_address)} — hereinafter called the <b>Owner</b>, which expression includes their legal heirs, successors, representatives and assigns;
      </p>
      <p className="mt-2 text-center font-semibold">AND</p>
      <p className="mt-2">
        <b>{s(d.tenant_name)}</b>, Govt ID {s(d.tenant_govt_id)}, resident of {s(d.tenant_permanent_address)} — hereinafter called the <b>Tenant</b>, which expression includes their legal heirs, successors, representatives and assigns.
      </p>
      <p className="mt-3">
        The Owner is in lawful possession of the premises at {s(d.property_full_address)} (the "Said Premises"). The Tenant has approached the Owner to occupy a portion of the Said Premises on a paying-guest basis, and the Owner has agreed on the following terms:
      </p>

      <ol className="mt-4 space-y-3">
        {clauses.map((c, i) => (
          <li key={i}>
            <b>{i + 1}. {c.title}.</b> {c.body}
          </li>
        ))}
      </ol>

      {/* Annexure */}
      <h2 className="mt-8 text-center text-sm font-bold uppercase tracking-wide">Annexure A — House rules</h2>
      {rules.length ? (
        <ol className="mt-3 list-decimal space-y-1 pl-6">
          {rules.map((r, i) => <li key={i}>{r}</li>)}
        </ol>
      ) : (
        <p className="mt-2 text-[#5a6675]">No specific house rules configured.</p>
      )}

      {/* Signatures */}
      <div className="mt-10 flex flex-wrap justify-between gap-8">
        <div>
          <div className="h-10" />
          <div className="border-t border-[#1a2330] pt-1 text-sm font-semibold">{s(d.owner_legal_name)}</div>
          <div className="text-[11px] text-[#5a6675]">Owner</div>
        </div>
        <div>
          <div className="flex h-10 items-end">
            {signed && <span className="font-[cursive] text-lg text-[#1a2330]">{s(agreement.signer_name)}</span>}
          </div>
          <div className="border-t border-[#1a2330] pt-1 text-sm font-semibold">{s(d.tenant_name)}</div>
          <div className="text-[11px] text-[#5a6675]">Tenant</div>
        </div>
      </div>

      {signed && (
        <p className="mt-6 text-[11px] italic text-[#5a6675]">
          Signed electronically on {dateFmt(agreement.signed_at)}. Signature reference: {s(agreement.signature_ref)}. Signed from IP {s(d.signer_ip, "—")}.
        </p>
      )}

      <p className="mt-6 border-t border-[#e3e8ef] pt-3 text-[10px] text-[#8b96a5]">
        This template is provided as a convenience and is not legal advice. The Owner is responsible for the terms offered. Template {s(d.template_version)}.
      </p>
    </div>
  );
}
