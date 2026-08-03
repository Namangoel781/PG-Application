"use client";

import { use } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Misc";
import { AgreementDocument, type AgreementObj } from "@/components/AgreementDocument";

export default function AgreementViewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, isLoading } = useQuery({
    queryKey: ["agreement", id],
    queryFn: () => api<AgreementObj>(`/agreements/${id}`),
  });

  if (isLoading) return <Skeleton className="h-96" />;
  if (!data) return <div className="text-sm text-crit-text">Agreement not found.</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between print:hidden">
        <Link href="/agreements" className="text-sm font-semibold text-ink-2 hover:text-ink">
          ← All agreements
        </Link>
        <Button variant="secondary" onClick={() => window.print()}>
          🖨 Print / Save PDF
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border border-line shadow-sm">
        <AgreementDocument agreement={data} />
      </div>
    </div>
  );
}
