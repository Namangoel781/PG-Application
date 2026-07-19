"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, Select } from "@/components/ui/Field";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/Toast";

interface PortalComplaint {
  id: string;
  category: string;
  description: string;
  photos: string[];
  status: string;
  resolution_note: string | null;
  timeline: Array<{ status: string; note: string; at: string }>;
  created_at: string;
}

const CATEGORIES = ["Plumbing", "Electrical", "Cleaning", "Internet", "Appliance", "Other"];

export default function PortalComplaintsPage() {
  const params = useParams();
  const token = params.token as string;
  const qc = useQueryClient();
  const { push } = useToast();

  const [raiseOpen, setRaiseOpen] = useState(false);
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);

  const { data: complaints, isLoading } = useQuery({
    queryKey: ["portal-complaints", token],
    queryFn: () => api<PortalComplaint[]>(`/portal/${token}/complaints`),
  });

  const raiseMutation = useMutation({
    mutationFn: async () => {
      // Upload each photo via the portal upload endpoint, collect URLs.
      const photos: string[] = [];
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        const resp = await fetch(`/api/v1/portal/${token}/uploads`, { method: "POST", body: fd });
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({ detail: "Upload failed" }));
          throw new Error(err.detail ?? "Photo upload failed");
        }
        photos.push((await resp.json()).url);
      }
      return api(`/portal/${token}/complaints`, {
        method: "POST",
        body: { category, description, photos },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["portal-complaints", token] });
      push("Complaint submitted. Your PG manager has been notified.");
      setRaiseOpen(false);
      setDescription("");
      setFiles([]);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink">My Complaints</h1>
          <p className="text-sm text-ink-2">Report an issue with your room or the property.</p>
        </div>
        <Button onClick={() => setRaiseOpen(true)}>+ Raise a Complaint</Button>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : !complaints || complaints.length === 0 ? (
        <EmptyState
          icon="🛠️"
          title="No complaints raised"
          hint="Something not working? Raise a complaint and your manager will look into it."
        />
      ) : (
        <div className="space-y-3">
          {complaints.map((c) => (
            <Card key={c.id} className="p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="font-semibold text-ink">{c.category}</div>
                  <p className="mt-1 text-sm text-ink-2">{c.description}</p>
                </div>
                <StatusPill status={c.status} />
              </div>

              {c.photos?.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {c.photos.map((url, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <a key={i} href={url} target="_blank" rel="noreferrer">
                      <img
                        src={url}
                        alt={`attachment ${i + 1}`}
                        className="h-16 w-16 rounded-lg border border-line object-cover"
                      />
                    </a>
                  ))}
                </div>
              )}

              {c.resolution_note && (
                <div className="mt-3 rounded-lg bg-good-bg/15 px-3 py-2 text-xs text-good-text">
                  <span className="font-semibold">Manager&apos;s resolution:</span> {c.resolution_note}
                </div>
              )}
              <div className="mt-3 text-xs text-ink-3">
                Raised {new Date(c.created_at).toLocaleDateString()}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={raiseOpen} onClose={() => setRaiseOpen(false)} title="Raise a Complaint">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (description.trim()) raiseMutation.mutate();
          }}
          className="space-y-4"
        >
          <Field label="What's the issue about?">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Describe the problem">
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              rows={4}
              placeholder="e.g. The bathroom tap has been leaking since yesterday."
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
          </Field>
          <Field label="Photos (optional)">
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              className="w-full text-sm text-ink-2 file:mr-4 file:rounded-lg file:border-0 file:bg-accent-soft file:px-4 file:py-2 file:text-sm file:font-semibold file:text-accent-deep hover:file:bg-accent-soft/80"
            />
            {files.length > 0 && (
              <p className="mt-1 text-xs text-ink-3">
                {files.length} photo{files.length === 1 ? "" : "s"} selected
              </p>
            )}
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRaiseOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={raiseMutation.isPending} disabled={!description.trim()}>
              Submit Complaint
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
