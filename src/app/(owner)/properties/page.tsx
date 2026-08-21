"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Property } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Checkbox, Field, Select, TextInput } from "@/components/ui/Field";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth";
import { Building2, Plus, Utensils, UserCheck, ArrowRight, MapPin } from "lucide-react";

export default function PropertiesPage() {
  const { me } = useAuth();
  const qc = useQueryClient();
  const { push } = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [propertyType, setPropertyType] = useState<"boys" | "girls" | "co-living">("co-living");
  const [hasMeals, setHasMeals] = useState(true);
  const [hasVisitors, setHasVisitors] = useState(true);

  const { data, isLoading } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
  });

  const create = useMutation({
    mutationFn: () =>
      api<Property>("/properties", {
        method: "POST",
        body: {
          name,
          address: address || null,
          property_type: propertyType,
          has_meals: hasMeals,
          has_visitors: hasVisitors,
        },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["properties"] });
      push(`Property "${name}" created`);
      setOpen(false);
      setName("");
      setAddress("");
      setPropertyType("co-living");
      setHasMeals(true);
      setHasVisitors(true);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const canManage = me?.role === "org_owner" || me?.role === "property_manager";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink tracking-tight">Properties &amp; Units</h1>
          <p className="text-sm text-ink-2">Manage PG buildings, room layouts, and enabled services.</p>
        </div>
        {canManage && (
          <Button onClick={() => setOpen(true)} className="gap-1.5 shadow-sm">
            <Plus className="w-3.5 h-3.5" />
            <span>Add Property</span>
          </Button>
        )}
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
          hint="Add your first PG property, configure its services (Mess, Visitors), then add rooms."
          action={canManage ? <Button onClick={() => setOpen(true)}>+ Add property</Button> : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((p) => (
            <Link key={p.id} href={`/properties/${p.id}`} className="group">
              <Card className="p-5 transition-all duration-200 hover:border-accent/60 flex flex-col justify-between h-full hover:shadow-md">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="h-9 w-9 rounded-xl bg-indigo-50 text-accent-deep flex items-center justify-center shrink-0">
                        <Building2 className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-base font-bold text-ink leading-tight group-hover:text-accent transition">
                          {p.name}
                        </div>
                        <span className="text-[10px] font-mono text-ink-3">ID: {p.id.slice(0, 8)}</span>
                      </div>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full capitalize shrink-0 border ${
                      p.property_type === "boys"
                        ? "bg-blue-50 text-blue-700 border-blue-200"
                        : p.property_type === "girls"
                        ? "bg-pink-50 text-pink-700 border-pink-200"
                        : "bg-purple-50 text-purple-700 border-purple-200"
                    }`}>
                      {p.property_type === "co-living" ? "Co-living" : p.property_type}
                    </span>
                  </div>

                  <div className="mt-2.5 text-xs text-ink-2 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-ink-3 shrink-0" />
                    <span className="truncate">{p.address ?? "No address specified"}</span>
                  </div>

                  {/* Active Features Badges */}
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {p.has_meals !== false ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 px-2 py-0.5 rounded-full">
                        <Utensils className="w-3 h-3" /> Mess Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-neutral-100 text-ink-3 border border-neutral-200 px-2 py-0.5 rounded-full">
                        No Mess
                      </span>
                    )}

                    {p.has_visitors !== false ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/80 px-2 py-0.5 rounded-full">
                        <UserCheck className="w-3 h-3" /> Visitors Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-neutral-100 text-ink-3 border border-neutral-200 px-2 py-0.5 rounded-full">
                        No Visitors
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-line text-xs font-semibold text-accent-deep flex items-center justify-between">
                  <span className="flex items-center gap-1 group-hover:gap-1.5 transition-all">
                    <span>Manage rooms &amp; beds</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-[10px] text-ink-3">Configure</span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Add Property">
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

          <div className="pt-2 border-t border-line space-y-3">
            <label className="text-xs font-bold text-ink block uppercase tracking-wider">
              Enable Features &amp; Services for this PG
            </label>
            <div className="space-y-2 bg-bg/50 p-3 rounded-lg border border-line">
              <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={hasMeals}
                  onChange={(e) => setHasMeals(e.target.checked)}
                  className="rounded border-line text-accent focus:ring-accent"
                />
                <span>🍽️ <strong>Meal &amp; Mess Management</strong> (Daily menu schedule, meal headcounts &amp; opt-outs)</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={hasVisitors}
                  onChange={(e) => setHasVisitors(e.target.checked)}
                  className="rounded border-line text-accent focus:ring-accent"
                />
                <span>👥 <strong>Visitor Passes &amp; Gate Desk</strong> (Visitor logging, approval flow &amp; overnight stay surcharge)</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={create.isPending}>Create Property</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
