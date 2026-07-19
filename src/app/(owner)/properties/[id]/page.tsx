"use client";

import { use, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Bed, PropertyGrid, Room } from "@/lib/types";
import { formatMoney, paiseToRupees, rupeesToPaise } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal, SidePanel } from "@/components/ui/Modal";
import { Checkbox, Field, TextInput } from "@/components/ui/Field";
import { BedTile, EmptyState, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth";

const LEGEND: { status: Bed["status"]; label: string }[] = [
  { status: "occupied", label: "Occupied" },
  { status: "vacant", label: "Vacant" },
  { status: "notice", label: "On notice" },
  { status: "blocked", label: "Blocked" },
];

export default function BedGridPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { me } = useAuth();
  const qc = useQueryClient();
  const { push } = useToast();
  const [bulkOpen, setBulkOpen] = useState(false);
  const [selectedBed, setSelectedBed] = useState<{ bed: Bed; room: Room } | null>(null);
  const [editRoom, setEditRoom] = useState<Room | null>(null);

  const canManage = me?.role === "org_owner";

  const { data, isLoading } = useQuery({
    queryKey: ["grid", id],
    queryFn: () => api<PropertyGrid>(`/properties/${id}`),
  });

  const floors = useMemo(() => {
    if (!data) return [];
    const map = new Map<string, Room[]>();
    for (const r of data.rooms) {
      if (!map.has(r.floor)) map.set(r.floor, []);
      map.get(r.floor)!.push(r);
    }
    return [...map.entries()];
  }, [data]);

  if (isLoading) return <Skeleton className="h-96" />;
  if (!data) return <div className="text-sm text-crit-text">Property not found.</div>;

  const c = data.counts;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{data.name}</h1>
          <p className="text-sm text-ink-2">{data.address ?? "No address"}</p>
        </div>
        {canManage && <Button onClick={() => setBulkOpen(true)}>+ Bulk-add rooms</Button>}
      </div>

      {/* Legend with live counts — reads on a projector / in grayscale (spec §7). */}
      <Card className="flex flex-wrap items-center gap-4 p-3">
        {LEGEND.map((l) => (
          <div key={l.status} className="flex items-center gap-2">
            <BedTile bed={{ id: "", label: "•", status: l.status, blocked_reason: null }} />
            <span className="text-sm font-semibold text-ink-2">
              {l.label} <span className="tabular text-ink">{c[l.status]}</span>
            </span>
          </div>
        ))}
        <span className="ml-auto text-sm font-semibold text-ink-2">
          Total <span className="tabular text-ink">{c.total}</span>
        </span>
      </Card>

      {data.rooms.length === 0 ? (
        <EmptyState
          icon="🛏️"
          title="No rooms yet"
          hint="Bulk-add a range of rooms (e.g. 101–110, 3 beds each) — under a minute."
          action={canManage ? <Button onClick={() => setBulkOpen(true)}>+ Bulk-add rooms</Button> : undefined}
        />
      ) : (
        floors.map(([floor, rooms]) => (
          <div key={floor}>
            <div className="caps-label mb-2">{floor}</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {rooms.map((room) => (
                <Card key={room.id} className="p-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-ink">Room {room.number}</span>
                      {canManage && (
                        <button
                          onClick={() => setEditRoom(room)}
                          className="text-xs text-accent hover:underline transition hover:scale-110"
                          title="Edit Room Details &amp; Beds"
                        >
                          ⚙️
                        </button>
                      )}
                    </div>
                    <span className="text-xs text-ink-3">{formatMoney(room.default_rate_paise)}</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-1 text-[10px] font-semibold text-ink-3">
                    {room.has_ac && <span>AC</span>}
                    {room.has_balcony && <span>· Balcony</span>}
                    {room.has_attached_bath && <span>· Attached bath</span>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {room.beds.map((bed) => (
                      <BedTile key={bed.id} bed={bed} onClick={() => setSelectedBed({ bed, room })} />
                    ))}
                  </div>
                </Card>
              ))}
            </div>
          </div>
        ))
      )}

      {bulkOpen && (
        <BulkAddModal
          propertyId={id}
          onClose={() => setBulkOpen(false)}
          onDone={() => {
            qc.invalidateQueries({ queryKey: ["grid", id] });
            setBulkOpen(false);
          }}
        />
      )}

      {selectedBed && (
        <BedPanel
          propertyId={id}
          bed={selectedBed.bed}
          room={selectedBed.room}
          canManage={!!canManage}
          onClose={() => setSelectedBed(null)}
          onChanged={() => {
            qc.invalidateQueries({ queryKey: ["grid", id] });
            setSelectedBed(null);
            push("Bed updated");
          }}
        />
      )}

      {editRoom && (
        <EditRoomModal
          propertyId={id}
          room={editRoom}
          onClose={() => setEditRoom(null)}
          onDone={() => {
            qc.invalidateQueries({ queryKey: ["grid", id] });
            setEditRoom(null);
          }}
        />
      )}
    </div>
  );
}

// ---------- Bulk add rooms ----------
function BulkAddModal({
  propertyId,
  onClose,
  onDone,
}: {
  propertyId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { push } = useToast();
  const [form, setForm] = useState({
    floor: "1st Floor",
    start_number: 101,
    end_number: 110,
    beds_per_room: 3,
    has_ac: false,
    has_balcony: false,
    has_attached_bath: false,
    rate: 8500,
  });

  const body = () => ({
    floor: form.floor,
    start_number: Number(form.start_number),
    end_number: Number(form.end_number),
    beds_per_room: Number(form.beds_per_room),
    has_ac: form.has_ac,
    has_balcony: form.has_balcony,
    has_attached_bath: form.has_attached_bath,
    default_rate_paise: rupeesToPaise(Number(form.rate)),
  });

  const preview = useQuery({
    queryKey: ["bulk-preview", propertyId, form],
    queryFn: () =>
      api<{ total_rooms: number; total_beds: number; rooms: { number: string; bed_labels: string[] }[] }>(
        `/properties/${propertyId}/rooms/bulk/preview`,
        { method: "POST", body: body() }
      ),
    retry: false,
  });

  const commit = useMutation({
    mutationFn: () => api(`/properties/${propertyId}/rooms/bulk`, { method: "POST", body: body() }),
    onSuccess: () => {
      push(`Created ${preview.data?.total_rooms ?? ""} rooms`);
      onDone();
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  return (
    <Modal open onClose={onClose} title="Bulk-add rooms" wide>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Floor">
          <TextInput value={form.floor} onChange={(e) => setForm({ ...form, floor: e.target.value })} />
        </Field>
        <Field label="Default rate (₹/month)">
          <TextInput type="number" value={form.rate} onChange={(e) => setForm({ ...form, rate: Number(e.target.value) })} />
        </Field>
        <Field label="From room #">
          <TextInput type="number" value={form.start_number} onChange={(e) => setForm({ ...form, start_number: Number(e.target.value) })} />
        </Field>
        <Field label="To room #">
          <TextInput type="number" value={form.end_number} onChange={(e) => setForm({ ...form, end_number: Number(e.target.value) })} />
        </Field>
        <Field label="Beds per room">
          <TextInput type="number" value={form.beds_per_room} onChange={(e) => setForm({ ...form, beds_per_room: Number(e.target.value) })} />
        </Field>
        <div className="flex items-end gap-4">
          <Checkbox label="AC" checked={form.has_ac} onChange={(e) => setForm({ ...form, has_ac: e.target.checked })} />
          <Checkbox label="Balcony" checked={form.has_balcony} onChange={(e) => setForm({ ...form, has_balcony: e.target.checked })} />
          <Checkbox label="Attached bath" checked={form.has_attached_bath} onChange={(e) => setForm({ ...form, has_attached_bath: e.target.checked })} />
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-line bg-bg p-3">
        {preview.isError ? (
          <p className="text-sm font-semibold text-crit-text">
            {(preview.error as Error).message}
          </p>
        ) : preview.data ? (
          <p className="text-sm text-ink">
            Will create <b className="tabular">{preview.data.total_rooms}</b> rooms and{" "}
            <b className="tabular">{preview.data.total_beds}</b> beds. First room{" "}
            <b>{preview.data.rooms[0]?.number}</b> → beds{" "}
            {preview.data.rooms[0]?.bed_labels.join(", ")}.
          </p>
        ) : (
          <p className="text-sm text-ink-3">Preview…</p>
        )}
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={() => commit.mutate()} loading={commit.isPending} disabled={!preview.data || preview.isError}>
          Create {preview.data?.total_rooms ?? ""} rooms
        </Button>
      </div>
    </Modal>
  );
}

// ---------- Bed side panel ----------
function BedPanel({
  bed,
  room,
  canManage,
  onClose,
  onChanged,
}: {
  propertyId: string;
  bed: Bed;
  room: Room;
  canManage: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { push } = useToast();
  const [reason, setReason] = useState("");
  const [rate, setRate] = useState(paiseToRupees(room.default_rate_paise));

  const setStatus = useMutation({
    mutationFn: (payload: { status: string; blocked_reason?: string }) =>
      api(`/beds/${bed.id}/status`, { method: "PATCH", body: payload }),
    onSuccess: onChanged,
    onError: (e: Error) => push(e.message, "error"),
  });

  const setRateMut = useMutation({
    mutationFn: () => api(`/rooms/${room.id}/rate`, { method: "PATCH", body: { default_rate_paise: rupeesToPaise(Number(rate)) } }),
    onSuccess: onChanged,
    onError: (e: Error) => push(e.message, "error"),
  });

  return (
    <SidePanel open onClose={onClose} title={`Bed ${bed.label}`}>
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <StatusPill status={bed.status} />
          <span className="text-sm text-ink-2">Room {room.number}</span>
        </div>

        {bed.status === "occupied" && (
          <div className="rounded-lg border border-line bg-bg p-3 text-sm text-ink-2">
            Tenant summary, rent, dues and reminders appear here once the tenants milestone
            lands. This bed is currently occupied.
          </div>
        )}

        {bed.status === "vacant" && (
          <>
            <div className="rounded-lg border border-line bg-bg p-3 text-sm">
              <div className="caps-label">Default rate</div>
              <div className="tabular text-base font-bold text-ink">{formatMoney(room.default_rate_paise)}</div>
            </div>
            <Button className="w-full" disabled title="Available in the tenants milestone">
              Add tenant here (soon)
            </Button>
            {canManage && (
              <>
                <Field label="Edit default rate (₹/month)">
                  <TextInput type="number" value={rate} onChange={(e) => setRate(Number(e.target.value))} />
                </Field>
                <Button variant="secondary" className="w-full" onClick={() => setRateMut.mutate()} loading={setRateMut.isPending}>
                  Save rate
                </Button>
                <Field label="Block this bed (reason)">
                  <TextInput value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Under repair" />
                </Field>
                <Button variant="secondary" className="w-full" onClick={() => setStatus.mutate({ status: "blocked", blocked_reason: reason })} loading={setStatus.isPending}>
                  Block bed
                </Button>
              </>
            )}
          </>
        )}

        {bed.status === "notice" && (
          <div className="rounded-lg border border-line bg-warn-bg p-3 text-sm text-warn-text">
            This bed is on notice — a future vacancy. Refill workflows land with the move-out milestone.
          </div>
        )}

        {bed.status === "blocked" && (
          <>
            <div className="rounded-lg border border-line bg-bg p-3 text-sm text-ink-2">
              Reason: {bed.blocked_reason || "—"}
            </div>
            {canManage && (
              <Button variant="secondary" className="w-full" onClick={() => setStatus.mutate({ status: "vacant" })} loading={setStatus.isPending}>
                Unblock bed
              </Button>
            )}
          </>
        )}
      </div>
    </SidePanel>
  );
}


function EditRoomModal({
  propertyId,
  room,
  onClose,
  onDone,
}: {
  propertyId: string;
  room: Room;
  onClose: () => void;
  onDone: () => void;
}) {
  const { push } = useToast();
  const [number, setNumber] = useState(room.number);
  const [floor, setFloor] = useState(room.floor);
  const [rate, setRate] = useState(paiseToRupees(room.default_rate_paise));
  const [hasAc, setHasAc] = useState(room.has_ac);
  const [hasBalcony, setHasBalcony] = useState(room.has_balcony);
  const [hasAttachedBath, setHasAttachedBath] = useState(room.has_attached_bath);

  const [newBedLabel, setNewBedLabel] = useState("");
  const [renamingBedId, setRenamingBedId] = useState<string | null>(null);
  const [renameLabel, setRenameLabel] = useState("");

  const updateRoomMut = useMutation({
    mutationFn: () =>
      api(`/rooms/${room.id}`, {
        method: "PATCH",
        body: {
          number,
          floor,
          has_ac: hasAc,
          has_balcony: hasBalcony,
          has_attached_bath: hasAttachedBath,
          default_rate_paise: rupeesToPaise(Number(rate)),
        },
      }),
    onSuccess: () => {
      push("Room details updated");
      onDone();
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const deleteRoomMut = useMutation({
    mutationFn: () => api(`/rooms/${room.id}`, { method: "DELETE" }),
    onSuccess: () => {
      push("Room deleted");
      onDone();
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const addBedMut = useMutation({
    mutationFn: (label: string) =>
      api(`/rooms/${room.id}/beds`, {
        method: "POST",
        body: { label },
      }),
    onSuccess: () => {
      push("Bed added");
      setNewBedLabel("");
      onDone();
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const deleteBedMut = useMutation({
    mutationFn: (bedId: string) => api(`/beds/${bedId}`, { method: "DELETE" }),
    onSuccess: () => {
      push("Bed deleted");
      onDone();
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const renameBedMut = useMutation({
    mutationFn: ({ bedId, label }: { bedId: string; label: string }) =>
      api(`/beds/${bedId}`, {
        method: "PATCH",
        body: { label },
      }),
    onSuccess: () => {
      push("Bed renamed");
      setRenamingBedId(null);
      onDone();
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  return (
    <Modal open onClose={onClose} title={`Configure Room ${room.number}`} wide>
      <div className="space-y-6">
        {/* Room Properties */}
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-ink border-b border-line pb-1">Room Properties</h3>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Room Number">
              <TextInput value={number} onChange={(e) => setNumber(e.target.value)} required />
            </Field>
            <Field label="Floor">
              <TextInput value={floor} onChange={(e) => setFloor(e.target.value)} required />
            </Field>
            <Field label="Default rate (₹/month)">
              <TextInput type="number" value={rate} onChange={(e) => setRate(Number(e.target.value))} required />
            </Field>
            <div className="flex items-end gap-3 pb-1">
              <Checkbox label="AC" checked={hasAc} onChange={(e) => setHasAc(e.target.checked)} />
              <Checkbox label="Balcony" checked={hasBalcony} onChange={(e) => setHasBalcony(e.target.checked)} />
              <Checkbox label="Attached bath" checked={hasAttachedBath} onChange={(e) => setHasAttachedBath(e.target.checked)} />
            </div>
          </div>
          <div className="flex justify-between">
            <Button
              variant="secondary"
              className="border-crit-text text-crit-text hover:bg-crit-bg/20"
              onClick={() => {
                if (confirm(`Are you sure you want to delete Room ${room.number} and all its beds?`)) {
                  deleteRoomMut.mutate();
                }
              }}
              loading={deleteRoomMut.isPending}
            >
              Delete Room
            </Button>
            <Button onClick={() => updateRoomMut.mutate()} loading={updateRoomMut.isPending}>
              Save Room Changes
            </Button>
          </div>
        </div>

        {/* Beds Inventory */}
        <div className="space-y-4 pt-4 border-t border-line">
          <h3 className="text-sm font-bold text-ink">Beds Inventory ({room.beds.length} beds)</h3>

          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {room.beds.map((b) => (
              <div key={b.id} className="flex items-center justify-between bg-bg/20 p-2 rounded-lg border border-line gap-2">
                {renamingBedId === b.id ? (
                  <div className="flex items-center gap-2 flex-1">
                    <TextInput value={renameLabel} onChange={(e) => setRenameLabel(e.target.value)} className="h-8 text-xs py-1" />
                    <Button
                      variant="primary"
                      className="px-2 py-1 text-xs h-8"
                      onClick={() => renameBedMut.mutate({ bedId: b.id, label: renameLabel })}
                      loading={renameBedMut.isPending}
                    >
                      Save
                    </Button>
                    <Button variant="secondary" className="px-2 py-1 text-xs h-8" onClick={() => setRenamingBedId(null)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between flex-1 gap-4">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-ink">{b.label}</span>
                      <span className="text-[10px] text-ink-3 uppercase bg-surface border border-line rounded px-1">{b.status}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        className="px-2 py-1 text-xs"
                        onClick={() => {
                          setRenamingBedId(b.id);
                          setRenameLabel(b.label);
                        }}
                      >
                        Rename
                      </Button>
                      <Button
                        variant="secondary"
                        className="px-2 py-1 text-xs border-crit-text/40 text-crit-text hover:bg-crit-bg/20"
                        disabled={b.status === "occupied" || b.status === "notice"}
                        onClick={() => deleteBedMut.mutate(b.id)}
                        loading={deleteBedMut.isPending}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Add Bed Sub-form */}
          <div className="flex items-end gap-2 bg-accent-soft/20 p-3 rounded-lg border border-accent/15">
            <div className="flex-1">
              <Field label="Add New Bed Label">
                <TextInput
                  value={newBedLabel}
                  onChange={(e) => setNewBedLabel(e.target.value)}
                  placeholder="e.g. 503-C"
                  className="h-9 py-1 text-xs"
                />
              </Field>
            </div>
            <Button
              className="px-3 h-9 text-xs"
              onClick={() => {
                if (!newBedLabel) return;
                addBedMut.mutate(newBedLabel);
              }}
              loading={addBedMut.isPending}
            >
              + Add Bed
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
