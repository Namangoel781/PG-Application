"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { VisitorPassItem, Property } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Field";
import { EmptyState, FilterChips, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/Toast";
import { formatMoney } from "@/lib/format";
import { openWhatsApp } from "@/lib/whatsapp";
import { WhatsAppIcon } from "@/components/ui/Icons";

export default function VisitorsDeskPage() {
  const { me } = useAuth();
  const qc = useQueryClient();
  const { push } = useToast();
  const isManager = me?.role === "property_manager";

  const [statusFilter, setStatusFilter] = useState("all");
  const [propertyId, setPropertyId] = useState("");

  const { data: properties } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
    enabled: !isManager,
  });

  const { data: passes, isLoading } = useQuery({
    queryKey: ["visitors", propertyId, statusFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (propertyId) params.append("property_id", propertyId);
      if (statusFilter !== "all") params.append("status_filter", statusFilter);
      return api<VisitorPassItem[]>(`/visitors?${params.toString()}`);
    },
  });

  const actionMutation = useMutation({
    mutationFn: (payload: { pass_id: string; action: "approve" | "reject" | "check_in" | "check_out" }) =>
      api("/visitors", {
        method: "POST",
        body: payload,
      }),
    onSuccess: (_, variables) => {
      qc.invalidateQueries({ queryKey: ["visitors"] });
      const map: Record<string, string> = {
        approve: "Visitor pass approved!",
        reject: "Visitor pass rejected.",
        check_in: "Visitor marked as Checked-In.",
        check_out: "Visitor marked as Checked-Out.",
      };
      push(map[variables.action] || "Updated!");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const selectedProp = properties?.find((p) => p.id === propertyId);
  const isVisitorsEnabled = selectedProp ? selectedProp.has_visitors !== false : true;

  const enableVisitorsMutation = useMutation({
    mutationFn: () =>
      api(`/properties/${propertyId}`, {
        method: "PATCH",
        body: { has_visitors: true },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["properties"] });
      qc.invalidateQueries({ queryKey: ["visitors"] });
      push("Visitor Passes & Gate Desk enabled for this property!");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const chips = [
    { key: "all", label: "All Passes" },
    { key: "pending", label: "Pending Approvals" },
    { key: "approved", label: "Approved (Incoming)" },
    { key: "checked_in", label: "Currently Inside" },
    { key: "checked_out", label: "Completed" },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink flex items-center gap-2">
            <span>👥</span> Visitor &amp; Gate Pass Desk
          </h1>
          <p className="text-sm text-ink-2">
            Approve guest entries, track overnight stays, and ensure building security.
          </p>
        </div>

        {!isManager && properties && properties.length > 1 && (
          <div className="w-56">
            <Select
              value={propertyId}
              onChange={(e) => setPropertyId(e.target.value)}
            >
              <option value="">All Properties</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {/* Feature Disabled Notification Banner */}
      {propertyId && !isVisitorsEnabled && (
        <Card className="p-4 bg-amber-50/80 border-amber-200 text-amber-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="text-xl">⚠️</span>
            <div>
              <div className="text-sm font-bold">
                Visitor Passes &amp; Gate Desk are disabled for {selectedProp?.name ?? "this property"}
              </div>
              <p className="text-xs text-amber-800 mt-0.5">
                Residents in this property cannot request visitor passes from their portal. You can enable this module at any time.
              </p>
            </div>
          </div>
          {!isManager && (
            <Button
              variant="primary"
              size="sm"
              className="shrink-0 bg-amber-700 hover:bg-amber-800 text-white"
              onClick={() => enableVisitorsMutation.mutate()}
              loading={enableVisitorsMutation.isPending}
            >
              👥 Enable Visitors for this PG
            </Button>
          )}
        </Card>
      )}

      {/* Filter Chips */}
      <FilterChips chips={chips} active={statusFilter} onChange={setStatusFilter} />

      {/* List */}
      {isLoading ? (
        <Card className="space-y-4 p-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      ) : !passes || passes.length === 0 ? (
        <EmptyState
          icon="👥"
          title="No visitor requests found"
          hint="Residents can submit guest entry and overnight pass requests directly from their portal."
        />
      ) : (
        <Card className="overflow-hidden border border-line">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-bg font-semibold text-ink-2">
                <tr className="border-b border-line">
                  <th className="px-4 py-3">Visitor &amp; Relation</th>
                  <th className="px-4 py-3">Host Resident</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Expected Timings</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Gate Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-surface">
                {passes.map((p) => {
                  const isOvernight = p.visit_type === "overnight_stay";

                  return (
                    <tr key={p.id} className="hover:bg-bg/40">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-ink">{p.visitor_name}</div>
                        <div className="text-xs text-ink-3">
                          {p.phone} · <span className="capitalize">{p.relation}</span>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-medium text-ink">{p.tenant_name}</div>
                        <div className="text-xs text-ink-3">
                          {p.property_name} · Room {p.room_number ?? "—"}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        {isOvernight ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2 py-0.5 text-xs font-bold text-purple-800">
                            🌙 Overnight ({formatMoney(p.overnight_charge_paise)})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-800">
                            ☀️ Day Visit
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-xs text-ink-2">
                        <div>
                          Arr: {new Date(p.expected_arrival).toLocaleString("en-IN", {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                        {p.expected_departure && (
                          <div className="text-ink-3">
                            Dep: {new Date(p.expected_departure).toLocaleString("en-IN", {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 text-center">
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
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            className="bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 px-2 gap-1"
                            onClick={() => {
                              const msg = `🎟️ *Visitor Gate Pass - ${p.property_name}*\nHi ${p.visitor_name}, your visitor pass requested by ${p.tenant_name} (Rm ${p.room_number}) is ${p.status.toUpperCase()}.\nExpected Arrival: ${new Date(p.expected_arrival).toLocaleString("en-IN")}. Please show this message at the security gate upon arrival.`;
                              openWhatsApp(p.phone, msg);
                            }}
                            title="Send Gate Pass via WhatsApp"
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-600" />
                            <span>WhatsApp</span>
                          </Button>

                          {p.status === "pending" && (
                            <>
                              <Button
                                size="sm"
                                variant="destructive"
                                loading={actionMutation.isPending}
                                onClick={() =>
                                  actionMutation.mutate({ pass_id: p.id, action: "reject" })
                                }
                              >
                                Reject
                              </Button>
                              <Button
                                size="sm"
                                loading={actionMutation.isPending}
                                onClick={() =>
                                  actionMutation.mutate({ pass_id: p.id, action: "approve" })
                                }
                              >
                                Approve
                              </Button>
                            </>
                          )}

                          {p.status === "approved" && (
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={actionMutation.isPending}
                              onClick={() =>
                                actionMutation.mutate({ pass_id: p.id, action: "check_in" })
                              }
                            >
                              ✓ Check In
                            </Button>
                          )}

                          {p.status === "checked_in" && (
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={actionMutation.isPending}
                              onClick={() =>
                                actionMutation.mutate({ pass_id: p.id, action: "check_out" })
                              }
                            >
                              Check Out →
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
