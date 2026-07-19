"use client";

import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { EmptyState, Skeleton } from "@/components/ui/Misc";

interface PortalAnnouncement {
  id: string;
  message: string;
  created_at: string;
}

export default function PortalAnnouncementsPage() {
  const params = useParams();
  const token = params.token as string;

  const { data: announcements, isLoading } = useQuery({
    queryKey: ["portal-announcements", token],
    queryFn: () => api<PortalAnnouncement[]>(`/portal/${token}/announcements`),
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-ink">Announcements</h1>
        <p className="text-sm text-ink-2">Notices from your PG management.</p>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : !announcements || announcements.length === 0 ? (
        <EmptyState icon="📣" title="No announcements" hint="Notices from your manager will show up here." />
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => (
            <Card key={a.id} className="p-4">
              <p className="whitespace-pre-wrap text-sm text-ink">{a.message}</p>
              <div className="mt-2 text-xs text-ink-3">{new Date(a.created_at).toLocaleString()}</div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
