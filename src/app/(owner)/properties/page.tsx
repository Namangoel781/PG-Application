"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Property } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, Select, TextInput } from "@/components/ui/Field";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth";

export default function PropertiesPage() {
  const { me } = useAuth();
  const qc = useQueryClient();
  const { push } = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [propertyType, setPropertyType] = useState<"boys" | "girls" | "co-living">("co-living");

  const { data, isLoading } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
  });

  const create = useMutation({
    mutationFn: () =>
      api<Property>("/properties", {
        method: "POST",
        body: { name, address: address || null, property_type: propertyType },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["properties"] });
      push(`Property "${name}" created`);
      setOpen(false);
      setName("");
      setAddress("");
      setPropertyType("co-living");
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const canManage = me?.role === "org_owner";

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink">Properties</h1>
          <p className="text-sm text-ink-2">Click a property to open its bed grid</p>
        </div>
        {canManage && <Button onClick={() => setOpen(true)}>+ Add property</Button>}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : !data || data.length === 0 ? (
        <EmptyState
          icon="🏠"
          title="No properties yet"
          hint="Add your first PG property, then bulk-add its rooms and beds in under a minute."
          action={canManage ? <Button onClick={() => setOpen(true)}>+ Add property</Button> : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((p) => (
            <Link key={p.id} href={`/properties/${p.id}`}>
              <Card className="p-4 transition hover:border-accent flex flex-col justify-between h-full hover:shadow-sm">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-base font-bold text-ink leading-tight">{p.name}</div>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded capitalize shrink-0 border ${
                      p.property_type === "boys"
                        ? "bg-blue-50 text-blue-700 border-blue-200"
                        : p.property_type === "girls"
                        ? "bg-pink-50 text-pink-700 border-pink-200"
                        : "bg-purple-50 text-purple-700 border-purple-200"
                    }`}>
                      {p.property_type === "co-living" ? "Co-living" : p.property_type}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-ink-2">{p.address ?? "No address"}</div>
                </div>
                <div className="mt-4 text-xs font-semibold text-accent-deep">Open bed grid →</div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Add property">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
          className="space-y-4"
        >
          <Field label="Property name">
            <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Sunrise PG — Sector 62" required />
          </Field>
          <Field label="Address">
            <TextInput value={address} onChange={(e) => setAddress(e.target.value)} placeholder="A-12, Sector 62, Noida" />
          </Field>
          <Field label="Property Type">
            <Select value={propertyType} onChange={(e) => setPropertyType(e.target.value as any)}>
              <option value="co-living">Co-living</option>
              <option value="boys">Boys</option>
              <option value="girls">Girls</option>
            </Select>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={create.isPending}>Create</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
