"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Property } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, Select } from "@/components/ui/Field";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { useToast } from "@/components/ui/Toast";
import { Radio, Plus, Send, Users, Clock, Building } from "lucide-react";

interface Announcement {
  id: string;
  message: string;
  property_id: string | null;
  property_name: string;
  audience_count: number;
  sent_count: number;
  created_at: string;
}

export default function AnnouncementsPage() {
  const qc = useQueryClient();
  const { push } = useToast();
  const [composeOpen, setComposeOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [propertyId, setPropertyId] = useState("");

  const { data: announcements, isLoading } = useQuery({
    queryKey: ["announcements"],
    queryFn: () => api<Announcement[]>("/announcements"),
  });

  const { data: properties } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
  });

  const sendMutation = useMutation({
    mutationFn: () =>
      api<Announcement>("/announcements", {
        method: "POST",
        body: { message, property_id: propertyId || null },
      }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["announcements"] });
      push(`Broadcast sent to ${data.sent_count} resident${data.sent_count === 1 ? "" : "s"}.`);
      setComposeOpen(false);
      setMessage("");
      setPropertyId("");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink tracking-tight">Announcements &amp; Broadcasts</h1>
          <p className="text-sm text-ink-2">Broadcast notices to residents across a property or the whole org.</p>
        </div>
        <Button onClick={() => setComposeOpen(true)} className="gap-1.5 shadow-sm">
          <Plus className="w-3.5 h-3.5" />
          <span>New Announcement</span>
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : !announcements || announcements.length === 0 ? (
        <EmptyState icon="📣" title="No announcements yet" hint="Send your first notice to residents." />
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => (
            <Card key={a.id} className="p-4">
              <div className="flex items-start justify-between gap-4">
                <p className="whitespace-pre-wrap text-sm text-ink">{a.message}</p>
                <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold uppercase text-accent-deep">
                  {a.property_name}
                </span>
              </div>
              <div className="mt-3 flex items-center gap-4 text-xs text-ink-3">
                <span>{new Date(a.created_at).toLocaleString()}</span>
                <span>
                  Sent to <span className="font-semibold text-ink-2">{a.sent_count}</span> of {a.audience_count}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={composeOpen} onClose={() => setComposeOpen(false)} title="New Announcement">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (message.trim()) sendMutation.mutate();
          }}
          className="space-y-4"
        >
          <Field label="Audience">
            <Select value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
              <option value="">All properties (entire org)</option>
              {properties?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Message">
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
              rows={4}
              placeholder="e.g. Water supply maintenance on Sunday 9am–12pm."
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setComposeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={sendMutation.isPending} disabled={!message.trim()}>
              Send Broadcast
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
