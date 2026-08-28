"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, setTokens } from "@/lib/api";
import type { OrgSummary } from "@/lib/types";
import { useAuth } from "@/lib/auth";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Checkbox, Field, TextInput } from "@/components/ui/Field";
import { Banner, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/Toast";

export default function AdminPage() {
  const { me, loading, logout, refresh } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const { push } = useToast();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", owner_full_name: "", owner_email: "", owner_phone: "", owner_password: "", is_demo: false });

  useEffect(() => {
    if (loading) return;
    if (!me) router.replace("/login");
    else if (me.role !== "super_admin") router.replace("/dashboard");
  }, [me, loading, router]);

  const { data: orgs, isLoading } = useQuery({
    queryKey: ["orgs"],
    queryFn: () => api<OrgSummary[]>("/admin/orgs"),
    enabled: me?.role === "super_admin",
  });

  const create = useMutation({
    mutationFn: () => api<OrgSummary>("/admin/orgs", { method: "POST", body: f }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["orgs"] });
      push(`Organisation "${f.name}" created! Credentials dispatched to ${f.owner_email}.`);
      setOpen(false);
      setF({ name: "", owner_full_name: "", owner_email: "", owner_phone: "", owner_password: "", is_demo: false });
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const impersonate = useMutation({
    mutationFn: (org_id: string) => api<{ access_token: string; refresh_token: string }>("/admin/impersonate", { method: "POST", body: { org_id } }),
    onSuccess: async (tok) => {
      setTokens(tok.access_token, tok.refresh_token);
      await refresh();
      router.push("/dashboard");
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  if (loading || !me || me.role !== "super_admin") {
    return <div className="flex min-h-screen items-center justify-center text-sm text-ink-3">Loading…</div>;
  }

  return (
    <div className="mx-auto max-w-4xl p-6">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink">Organisations</h1>
          <p className="text-sm text-ink-2">Super-admin · {me.full_name}</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setOpen(true)}>+ New organisation</Button>
          <Button variant="secondary" onClick={logout}>Sign out</Button>
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-64" />
      ) : (
        <Card>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left">
                <th className="caps-label px-4 py-2.5">Organisation</th>
                <th className="caps-label px-4 py-2.5">Type</th>
                <th className="caps-label px-4 py-2.5 text-right">Support</th>
              </tr>
            </thead>
            <tbody>
              {orgs?.map((o) => (
                <tr key={o.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-semibold text-ink">{o.name}</td>
                  <td className="px-4 py-3">
                    {o.is_demo ? <StatusPill status="demo data" tone="warn" /> : <span className="text-ink-2">Client</span>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button variant="ghost" onClick={() => impersonate.mutate(o.id)} loading={impersonate.isPending}>
                      Impersonate →
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Banner tone="info">
        <span className="no-print">Impersonation opens the owner view for support and is recorded in the audit log.</span>
      </Banner>

      <Modal open={open} onClose={() => setOpen(false)} title="New organisation">
        <form onSubmit={(e) => { e.preventDefault(); create.mutate(); }} className="space-y-4">
          <Field label="Organisation name"><TextInput value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
          <Field label="Owner name"><TextInput value={f.owner_full_name} onChange={(e) => setF({ ...f, owner_full_name: e.target.value })} required /></Field>
          <Field label="Owner email" hint="Credentials will be sent to this email"><TextInput type="email" value={f.owner_email} onChange={(e) => setF({ ...f, owner_email: e.target.value })} required /></Field>
          <Field label="Owner phone (WhatsApp)" hint="Credentials will also be sent via WhatsApp"><TextInput value={f.owner_phone} onChange={(e) => setF({ ...f, owner_phone: e.target.value })} placeholder="e.g. 9876543210" /></Field>
          <Field label="Owner password"><TextInput value={f.owner_password} onChange={(e) => setF({ ...f, owner_password: e.target.value })} required /></Field>
          <Checkbox label="Seed as demo organisation" checked={f.is_demo} onChange={(e) => setF({ ...f, is_demo: e.target.checked })} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={create.isPending}>Create &amp; Dispatch Credentials</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
