"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { VisitorPassItem } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, Select, TextInput } from "@/components/ui/Field";
import { EmptyState, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/Toast";
import { formatMoney } from "@/lib/format";

export default function PortalVisitorsPage() {
  const params = useParams();
  const token = params.token as string;
  const qc = useQueryClient();
  const { push } = useToast();

  interface VisitorInput {
    visitor_name: string;
    phone: string;
    relation: string;
  }

  const [requestOpen, setRequestOpen] = useState(false);
  const [visitors, setVisitors] = useState<VisitorInput[]>([
    { visitor_name: "", phone: "", relation: "friend" },
  ]);
  const [visitType, setVisitType] = useState<"day_visit" | "overnight_stay">("day_visit");
  const [expectedArrival, setExpectedArrival] = useState(() => {
    const d = new Date();
    d.setHours(d.getHours() + 1, 0, 0, 0);
    return d.toISOString().slice(0, 16);
  });
  const [expectedDeparture, setExpectedDeparture] = useState(() => {
    const d = new Date();
    d.setHours(d.getHours() + 4, 0, 0, 0);
    return d.toISOString().slice(0, 16);
  });
  const [notes, setNotes] = useState("");

  const { data: profile } = useQuery<{ has_visitors?: boolean }>({
    queryKey: ["portal-me", token],
    queryFn: () => api(`/portal/${token}/me`),
  });

  const { data: passes, isLoading } = useQuery({
    queryKey: ["portal-visitors", token],
    queryFn: () => api<VisitorPassItem[]>(`/portal/${token}/visitors`),
    enabled: profile?.has_visitors !== false,
  });

  const createPassMutation = useMutation({
    mutationFn: (body: any) =>
      api(`/portal/${token}/visitors`, {
        method: "POST",
        body,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["portal-visitors", token] });
      push("Visitor passes requested! Management will review shortly.");
      setRequestOpen(false);
      setVisitors([{ visitor_name: "", phone: "", relation: "friend" }]);
      setNotes("");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const handleAddVisitorRow = () => {
    setVisitors((prev) => [...prev, { visitor_name: "", phone: "", relation: "friend" }]);
  };

  const handleRemoveVisitorRow = (idx: number) => {
    if (visitors.length <= 1) return;
    setVisitors((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleVisitorChange = (idx: number, field: keyof VisitorInput, value: string) => {
    setVisitors((prev) => {
      const copy = [...prev];
      copy[idx] = { ...copy[idx], [field]: value };
      return copy;
    });
  };

  if (profile && profile.has_visitors === false) {
    return (
      <Card className="p-8 text-center space-y-3 border border-line">
        <div className="text-4xl">👥</div>
        <h2 className="text-lg font-bold text-ink">Visitor Desk Not Active</h2>
        <p className="text-xs text-ink-2 max-w-md mx-auto">
          Visitor passes and guest desk registration are not enabled for this PG accommodation. Please contact your property manager for any guest entry policies.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink flex items-center gap-2">
            <span>👥</span> Visitor &amp; Guest Passes
          </h1>
          <p className="text-xs text-ink-2">
            Request entry authorization or overnight stays for friends, family, and guests.
          </p>
        </div>

        <Button onClick={() => setRequestOpen(true)}>+ Request Gate Pass</Button>
      </div>

      {/* Passes List */}
      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : !passes || passes.length === 0 ? (
        <EmptyState
          icon="👥"
          title="No guest passes requested"
          hint="Expecting visitors? Request a pass in advance so building security can let them in smoothly."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {passes.map((p) => {
            const isOvernight = p.visit_type === "overnight_stay";

            return (
              <Card
                key={p.id}
                className="p-5 border border-line flex flex-col justify-between space-y-4 hover:border-accent/40 transition"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-bold text-ink">{p.visitor_name}</h2>
                      <div className="text-xs text-ink-3">
                        {p.phone} · <span className="capitalize font-medium">{p.relation}</span>
                      </div>
                    </div>

                    <StatusPill
                      label={p.status.replace("_", " ")}
                      tone={
                        p.status === "checked_in"
                          ? "good"
                          : p.status === "approved"
                          ? "good"
                          : p.status === "pending"
                          ? "warn"
                          : p.status === "rejected"
                          ? "critical"
                          : "neutral"
                      }
                    />
                  </div>

                  <div className="mt-3 p-3 rounded-lg bg-bg/30 border border-line/60 space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-ink-3">Visit Type:</span>
                      <span className="font-semibold text-ink">
                        {isOvernight ? `🌙 Overnight Stay (${formatMoney(p.overnight_charge_paise)})` : "☀️ Day Visit"}
                      </span>
                    </div>

                    <div className="flex justify-between">
                      <span className="text-ink-3">Expected Arrival:</span>
                      <span className="font-semibold text-ink">
                        {new Date(p.expected_arrival).toLocaleString("en-IN", {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>

                    {p.actual_check_in && (
                      <div className="flex justify-between text-emerald-700">
                        <span className="font-medium">Checked In:</span>
                        <span className="font-semibold">
                          {new Date(p.actual_check_in).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                    )}
                  </div>

                  {p.notes && (
                    <div className="mt-2 text-xs text-ink-2 italic">
                      &quot;{p.notes}&quot;
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-line/60 text-[11px] text-ink-3 flex items-center justify-between">
                  <span>Pass ID: #{p.id.slice(0, 8)}</span>
                  <span>
                    Requested on {new Date(p.created_at).toLocaleDateString("en-IN", { month: "short", day: "numeric" })}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Request Modal */}
      <Modal
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        title="Request Visitor Gate Pass"
        wide
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createPassMutation.mutate({
              visitors,
              visit_type: visitType,
              expected_arrival: expectedArrival,
              expected_departure: expectedDeparture,
              notes,
            });
          }}
          className="space-y-4"
        >
          {/* Visitors Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-line pb-1.5">
              <span className="text-xs font-bold text-ink uppercase tracking-wider">
                Visitors ({visitors.length})
              </span>
              <button
                type="button"
                onClick={handleAddVisitorRow}
                className="text-xs font-bold text-accent hover:text-accent-deep flex items-center gap-1 cursor-pointer"
              >
                + Add Another Visitor
              </button>
            </div>

            {visitors.map((v, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-xl border border-line bg-bg/40 space-y-2.5 relative"
              >
                <div className="flex items-center justify-between text-xs font-bold text-ink-2">
                  <span>Visitor #{idx + 1}</span>
                  {visitors.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveVisitorRow(idx)}
                      className="text-crit-text hover:underline text-[11px] font-semibold cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div>
                    <label className="text-[11px] font-semibold text-ink-3">Full Name *</label>
                    <TextInput
                      value={v.visitor_name}
                      onChange={(e) => handleVisitorChange(idx, "visitor_name", e.target.value)}
                      placeholder="e.g. Rahul Sharma"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-ink-3">Phone Number *</label>
                    <TextInput
                      type="tel"
                      value={v.phone}
                      onChange={(e) => handleVisitorChange(idx, "phone", e.target.value)}
                      placeholder="10-digit mobile"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-ink-3">Relationship</label>
                    <Select
                      value={v.relation}
                      onChange={(e) => handleVisitorChange(idx, "relation", e.target.value)}
                    >
                      <option value="friend">Friend</option>
                      <option value="parent">Parent</option>
                      <option value="sibling">Sibling</option>
                      <option value="colleague">Colleague</option>
                      <option value="relative">Relative</option>
                      <option value="other">Other</option>
                    </Select>
                  </div>
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={handleAddVisitorRow}
              className="w-full py-2 border-2 border-dashed border-line hover:border-accent hover:text-accent rounded-xl text-xs font-bold text-ink-2 transition cursor-pointer"
            >
              + Add Another Visitor to this Pass
            </button>
          </div>

          <Field label="Visit Type">
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setVisitType("day_visit")}
                className={`p-3 rounded-lg border text-left transition ${
                  visitType === "day_visit"
                    ? "border-accent bg-accent-soft text-accent-deep font-bold"
                    : "border-line bg-surface text-ink hover:bg-bg"
                }`}
              >
                <div className="text-sm">☀️ Day Visit</div>
                <div className="text-[11px] opacity-75 mt-0.5">Free of charge</div>
              </button>

              <button
                type="button"
                onClick={() => setVisitType("overnight_stay")}
                className={`p-3 rounded-lg border text-left transition ${
                  visitType === "overnight_stay"
                    ? "border-purple-600 bg-purple-50 text-purple-900 font-bold"
                    : "border-line bg-surface text-ink hover:bg-bg"
                }`}
              >
                <div className="text-sm">🌙 Overnight Stay</div>
                <div className="text-[11px] opacity-75 mt-0.5">₹500 / night</div>
              </button>
            </div>
          </Field>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Expected Arrival">
              <TextInput
                type="datetime-local"
                value={expectedArrival}
                onChange={(e) => setExpectedArrival(e.target.value)}
                required
              />
            </Field>

            <Field label="Expected Departure">
              <TextInput
                type="datetime-local"
                value={expectedDeparture}
                onChange={(e) => setExpectedDeparture(e.target.value)}
                required
              />
            </Field>
          </div>

          <Field label="Special Purpose / Notes (Optional)">
            <TextInput
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Visiting from out of town for college interview"
            />
          </Field>

          <div className="flex justify-end gap-2 pt-3 border-t border-line">
            <Button type="button" variant="secondary" onClick={() => setRequestOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createPassMutation.isPending}>
              Submit Request ({visitors.length} {visitors.length === 1 ? "Visitor" : "Visitors"})
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
