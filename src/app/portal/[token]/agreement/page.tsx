"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Field, TextInput } from "@/components/ui/Field";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { useToast } from "@/components/ui/Toast";
import { AgreementDocument, type AgreementObj } from "@/components/AgreementDocument";

export default function PortalAgreementPage() {
  const { token } = useParams<{ token: string }>();
  const qc = useQueryClient();
  const { push } = useToast();
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["portal-agreement", token],
    queryFn: () => api<AgreementObj | null>(`/portal/${token}/agreement`),
  });

  const sign = useMutation({
    mutationFn: () => api(`/portal/${token}/agreement/sign`, { method: "POST", body: { signer_name: name } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["portal-agreement", token] });
      push("Agreement signed ✓");
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  if (isLoading) return <Skeleton className="h-96" />;
  if (!data) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-ink">Rent Agreement</h1>
        <EmptyState icon="📄" title="No agreement yet" hint="Your PG manager hasn't shared a rent agreement with you yet." />
      </div>
    );
  }

  const signed = data.status === "signed";
  const tenantName = String(data.data.tenant_name ?? "");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-ink">Rent Agreement</h1>
        {signed && (
          <Button variant="secondary" onClick={() => window.print()}>🖨 Save PDF</Button>
        )}
      </div>

      {!signed && (
        <Card className="space-y-4 border border-accent/25 bg-accent-soft/10 p-5 print:hidden">
          <div>
            <div className="font-bold text-ink">Please review and e-sign your agreement</div>
            <p className="mt-1 text-sm text-ink-2">Read the full agreement below, then confirm to sign.</p>
          </div>
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-4 w-4" />
            <span>I have read and agree to the terms of this rent agreement.</span>
          </label>
          <Field label="Type your full name to sign">
            <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder={tenantName} />
          </Field>
          <Button loading={sign.isPending} disabled={!agreed || !name.trim()} onClick={() => sign.mutate()}>
            I agree &amp; e-sign
          </Button>
        </Card>
      )}

      <div className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        <AgreementDocument agreement={data} />
      </div>
    </div>
  );
}
