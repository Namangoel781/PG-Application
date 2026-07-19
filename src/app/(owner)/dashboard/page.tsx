"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Property } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { useAuth } from "@/lib/auth";

export default function DashboardPage() {
  const { me } = useAuth();
  const { data: properties, isLoading } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-ink">Dashboard</h1>
        <p className="text-sm text-ink-2">
          {me?.role === "property_manager" ? "Your assigned property" : "Everything across your PGs"}
        </p>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : !properties || properties.length === 0 ? (
        // New-org onboarding checklist — never a zeroed dashboard (spec §3.1).
        <Card className="p-6">
          <h2 className="text-base font-bold text-ink">Let&apos;s set up your first property</h2>
          <ol className="mt-4 space-y-3">
            <li className="flex items-center gap-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent-deep">1</span>
              <span className="flex-1 text-sm text-ink">Add your property</span>
              <Link href="/properties"><Button variant="secondary">Add property</Button></Link>
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-neutral-bg text-xs font-bold text-neutral-text">2</span>
              <span className="flex-1 text-sm text-ink-2">Bulk-add rooms &amp; beds</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-neutral-bg text-xs font-bold text-neutral-text">3</span>
              <span className="flex-1 text-sm text-ink-2">Invite your manager</span>
            </li>
          </ol>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {properties.map((p) => (
            <Link key={p.id} href={`/properties/${p.id}`}>
              <Card className="p-4 transition hover:border-accent">
                <div className="caps-label">Property</div>
                <div className="mt-1 text-base font-bold text-ink">{p.name}</div>
                <div className="mt-1 text-xs text-ink-2">{p.address ?? "No address"}</div>
                <div className="mt-3 text-xs font-semibold text-accent-deep">View bed grid →</div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <p className="text-xs text-ink-3">
        Collection, occupancy and dues metrics arrive with the billing milestone.
      </p>
    </div>
  );
}
