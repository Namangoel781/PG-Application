"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { PropertyGrid, Room } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Checkbox, Field, TextInput } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { Plus, Check, Trash2, Pencil, SlidersHorizontal, Layers } from "lucide-react";

// ---------------- Types & Helpers ----------------
interface RoomType {
  id: string;
  name: string;
  beds: number;
  rent: number; // ₹ per bed / month
  has_ac: boolean;
  has_balcony: boolean;
  has_attached_bath: boolean;
  color: string;
}

interface FloorRoomSlot {
  number: string;
  typeId: string | null;
  isExisting?: boolean;
}

interface Floor {
  name: string;
  short: string;
  count: number;
  rooms: FloorRoomSlot[];
  isExisting?: boolean;
}

const TYPE_COLORS = ["#3B5BDB", "#E8590C", "#0CA678", "#7048E8", "#1098AD", "#D9480F", "#2B8A3E", "#A61E4D"];

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

// Floor ranking comparator: Ground -> 1st Floor -> 2nd Floor -> 3rd Floor ...
function floorRank(name: string): number {
  const n = name.trim().toLowerCase();
  if (n.startsWith("basement") || n === "b") return -1;
  if (n.startsWith("ground") || n === "g" || n === "0") return 0;
  const m = n.match(/\d+/);
  return m ? parseInt(m[0], 10) : 900;
}

// Ground floor: plain 1, 2, 3… · Upper floors: 101, 201, 301…
const defaultRoomNo = (fi: number, i: number) => (fi === 0 ? String(i + 1) : String(fi * 100 + i + 1));
const defaultFloorName = (fi: number) => (fi === 0 ? "Ground" : `${ordinal(fi)} Floor`);
const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
const typeMeta = (t: RoomType) =>
  `${t.beds} bed${t.beds > 1 ? "s" : ""} · ${t.has_ac ? "AC" : "Non-AC"}${t.has_balcony ? " · Balcony" : ""}${t.has_attached_bath ? " · Attached bath" : " · Common bath"}`;

const STORAGE_KEY = (propertyId: string) => `pg_room_palette_templates_${propertyId}`;

/**
 * Derives palette templates dynamically from saved storage or existing property room profiles
 */
function getDynamicTypes(propertyId: string, existingRooms?: Room[]): RoomType[] {
  // 1. Check if user previously saved/customized templates for this property
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(STORAGE_KEY(propertyId));
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
  }

  // 2. Derive templates dynamically from existing property rooms
  if (existingRooms && existingRooms.length > 0) {
    const templatesMap = new Map<string, RoomType>();
    let colorIndex = 0;

    existingRooms.forEach((r) => {
      const rentRupees = Math.round((r.default_rate_paise || 0) / 100);
      const key = `${r.capacity}_${r.has_ac}_${r.has_balcony}_${r.has_attached_bath}`;
      if (!templatesMap.has(key)) {
        const prefix =
          r.capacity === 1
            ? "Single"
            : r.capacity === 2
            ? "Double sharing"
            : r.capacity === 3
            ? "Triple sharing"
            : `${r.capacity}-Bed`;
        const name = `${prefix} ${r.has_ac ? "AC" : "Non-AC"}`;
        templatesMap.set(key, {
          id: `dyn-t-${templatesMap.size + 1}-${r.capacity}b`,
          name,
          beds: r.capacity,
          rent: rentRupees,
          has_ac: r.has_ac,
          has_balcony: r.has_balcony,
          has_attached_bath: r.has_attached_bath,
          color: TYPE_COLORS[colorIndex % TYPE_COLORS.length],
        });
        colorIndex++;
      }
    });

    if (templatesMap.size > 0) {
      return Array.from(templatesMap.values());
    }
  }

  // 3. Fallback clean dynamic templates
  return [
    {
      id: "t1",
      name: "Double sharing AC",
      beds: 2,
      rent: 0,
      has_ac: true,
      has_balcony: false,
      has_attached_bath: true,
      color: TYPE_COLORS[0],
    },
    {
      id: "t2",
      name: "Single AC",
      beds: 1,
      rent: 0,
      has_ac: true,
      has_balcony: false,
      has_attached_bath: true,
      color: TYPE_COLORS[1],
    },
  ];
}

/**
 * Strictly maps rooms to the active palette types
 */
function matchRoomToPalette(r: Room, typeList: RoomType[]): RoomType {
  const standardMatch = typeList.find((t) => t.beds === r.capacity && t.has_ac === r.has_ac);
  if (standardMatch) return standardMatch;

  const capMatch = typeList.find((t) => t.beds === r.capacity);
  if (capMatch) return capMatch;

  return typeList[0];
}

export default function RoomSetupWizard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { push } = useToast();

  const [step, setStep] = useState(1);
  const [floors, setFloors] = useState<Floor[]>([]);
  const [activeFloor, setActiveFloor] = useState(0);
  const [types, setTypes] = useState<RoomType[]>(() => getDynamicTypes(id));
  const [activeType, setActiveType] = useState(() => types[0]?.id || "t1");
  const [addOpen, setAddOpen] = useState(false);
  const [editingType, setEditingType] = useState<RoomType | null>(null);
  const [addFloorModalOpen, setAddFloorModalOpen] = useState(false);
  const history = useRef<string[]>([]);
  const painting = useRef(false);
  const isLoaded = useRef(false);

  // Persistence helper for room palette templates
  const updateAndPersistTypes = (
    nextOrUpdater: RoomType[] | ((prev: RoomType[]) => RoomType[])
  ) => {
    setTypes((prev) => {
      const next = typeof nextOrUpdater === "function" ? nextOrUpdater(prev) : nextOrUpdater;
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(STORAGE_KEY(id), JSON.stringify(next));
        } catch {
          // ignore
        }
      }
      return next;
    });
  };

  // Fetch property details and all existing rooms
  const { data: propData } = useQuery({
    queryKey: ["grid", id],
    queryFn: () => api<PropertyGrid>(`/properties/${id}`),
  });

  // Initialize and populate floors dynamically
  useEffect(() => {
    if (propData && !isLoaded.current) {
      isLoaded.current = true;

      const dynamicPaletteTypes = getDynamicTypes(id, propData.rooms);
      const roomsByFloor = new Map<string, Room[]>();

      if (propData.rooms && propData.rooms.length > 0) {
        for (const r of propData.rooms) {
          const fl = r.floor || "Ground";
          const list = roomsByFloor.get(fl) || [];
          list.push(r);
          roomsByFloor.set(fl, list);
        }
      }

      // If no rooms exist yet, initialize default floors (Ground, 1st Floor, 2nd Floor, 3rd Floor)
      if (roomsByFloor.size === 0) {
        const initialFloors: Floor[] = Array.from({ length: 4 }, (_, i) => ({
          name: defaultFloorName(i),
          short: i === 0 ? "G" : String(i),
          count: 12,
          rooms: Array.from({ length: 12 }, (_, j) => ({
            number: defaultRoomNo(i, j),
            typeId: null,
            isExisting: false,
          })),
          isExisting: false,
        }));
        setTypes(dynamicPaletteTypes);
        if (dynamicPaletteTypes[0]) setActiveType(dynamicPaletteTypes[0].id);
        setFloors(initialFloors);
        setActiveFloor(0);
        return;
      }

      // Sort existing floor names in proper building rank: Ground (0) -> 1st (1) -> 2nd (2) -> 3rd (3) -> 4th (4)
      const sortedFloorNames = Array.from(roomsByFloor.keys()).sort(
        (a, b) => floorRank(a) - floorRank(b)
      );

      const builtFloors: Floor[] = [];

      sortedFloorNames.forEach((floorName) => {
        const floorRooms = roomsByFloor.get(floorName) || [];
        const floorIdx = floorRank(floorName);
        const count = Math.max(floorRooms.length, 12);
        const slots: FloorRoomSlot[] = [];

        for (let i = 0; i < count; i++) {
          if (i < floorRooms.length) {
            const r = floorRooms[i];
            const matchedType = matchRoomToPalette(r, dynamicPaletteTypes);
            slots.push({
              number: r.number,
              typeId: matchedType.id,
              isExisting: true,
            });
          } else {
            slots.push({
              number: defaultRoomNo(floorIdx >= 0 ? floorIdx : 0, i),
              typeId: null,
              isExisting: false,
            });
          }
        }

        builtFloors.push({
          name: floorName,
          short: floorName.toLowerCase().startsWith("ground") ? "G" : String(floorIdx),
          count,
          rooms: slots,
          isExisting: true,
        });
      });

      setTypes(dynamicPaletteTypes);
      if (dynamicPaletteTypes[0]) setActiveType(dynamicPaletteTypes[0].id);
      setFloors(builtFloors);
      setActiveFloor(0);
    }
  }, [propData, id]);

  const type = (tid: string | null) => types.find((t) => t.id === tid);

  // ----- Missing Floor Detection for 1-Click Restoration -----
  const existingRanks = useMemo(() => new Set(floors.map((fl) => floorRank(fl.name))), [floors]);
  const missingStandardFloors = useMemo(() => {
    return [
      { rank: 0, name: "Ground", short: "G" },
      { rank: 1, name: "1st Floor", short: "1" },
      { rank: 2, name: "2nd Floor", short: "2" },
      { rank: 3, name: "3rd Floor", short: "3" },
      { rank: 4, name: "4th Floor", short: "4" },
      { rank: 5, name: "5th Floor", short: "5" },
      { rank: 6, name: "6th Floor", short: "6" },
    ].filter((mf) => !existingRanks.has(mf.rank));
  }, [existingRanks]);

  // ----- Derived Calculations -----
  const floorBeds = (f: Floor) => f.rooms.reduce((s, r) => s + (r.typeId ? type(r.typeId)?.beds || 0 : 0), 0);
  const floorTagged = (f: Floor) => f.rooms.filter((r) => Boolean(r.typeId)).length;
  const totalRoomsConfigured = useMemo(
    () => floors.reduce((s, f) => s + floorTagged(f), 0),
    [floors, types]
  );
  const totalBedsConfigured = useMemo(
    () => floors.reduce((s, f) => s + floorBeds(f), 0),
    [floors, types]
  );
  const totalRent = useMemo(
    () =>
      floors.reduce(
        (s, f) =>
          s +
          f.rooms.reduce((a, r) => {
            const t = type(r.typeId);
            return a + (t ? t.beds * t.rent : 0);
          }, 0),
        0
      ),
    [floors, types]
  );

  // ----- History / Undo -----
  const snapshot = () => {
    history.current.push(JSON.stringify(floors));
    if (history.current.length > 30) history.current.shift();
  };
  const undo = () => {
    const prev = history.current.pop();
    if (prev) setFloors(JSON.parse(prev));
  };

  useEffect(() => {
    const up = () => (painting.current = false);
    window.addEventListener("pointerup", up);
    return () => window.removeEventListener("pointerup", up);
  }, []);

  // ----- Paint Action on Room Slot -----
  const paint = (i: number) => {
    setFloors((fs) => {
      const next = fs.map((fl, fi) =>
        fi === activeFloor
          ? {
            ...fl,
            rooms: fl.rooms.map((slot, si) => (si === i ? { ...slot, typeId: activeType } : slot)),
          }
          : fl
      );
      return next;
    });
  };

  // ----- Room Count Adjustment -----
  const setRoomCount = (n: number) => {
    n = Math.max(1, Math.min(40, n));
    snapshot();
    setFloors((fs) =>
      fs.map((fl, fi) => {
        if (fi !== activeFloor) return fl;
        const currentSlots = [...fl.rooms];
        const flIdx = floorRank(fl.name);
        const nextSlots: FloorRoomSlot[] = Array.from({ length: n }, (_, i) => {
          if (currentSlots[i]) return currentSlots[i];
          return {
            number: defaultRoomNo(flIdx >= 0 ? flIdx : fi, i),
            typeId: null,
            isExisting: false,
          };
        });
        return { ...fl, count: n, rooms: nextSlots };
      })
    );
  };

  // ----- Add / Restore Any Floor (Ground, 2nd, Upper, or Custom) -----
  const createOrRestoreFloor = (floorNameInput: string, roomCount: number = 12, customPrefix?: string) => {
    const name = floorNameInput.trim();
    if (!name) return;

    const rank = floorRank(name);
    const flShort = rank === 0 ? "G" : rank > 0 && rank < 900 ? String(rank) : name.slice(0, 2);

    const newFl: Floor = {
      name,
      short: flShort,
      count: roomCount,
      rooms: Array.from({ length: roomCount }, (_, i) => ({
        number: customPrefix ? `${customPrefix}${i + 1}` : defaultRoomNo(rank >= 0 && rank < 900 ? rank : 0, i),
        typeId: null,
        isExisting: false,
      })),
      isExisting: false,
    };

    // Add and sort floors cleanly by building order
    const nextFloors = [...floors, newFl].sort((a, b) => floorRank(a.name) - floorRank(b.name));
    setFloors(nextFloors);
    const newIdx = nextFloors.findIndex((fl) => fl.name === name);
    setActiveFloor(newIdx > -1 ? newIdx : nextFloors.length - 1);
    setAddFloorModalOpen(false);
    push(`Added ${name}. Ready to paint and configure!`);
  };

  // ----- Delete Floor (for newly added floors) -----
  const removeFloor = (indexToRemove: number) => {
    if (floors.length <= 1) return;
    setFloors((prev) => prev.filter((_, i) => i !== indexToRemove));
    setActiveFloor((prev) => (prev >= indexToRemove ? Math.max(0, prev - 1) : prev));
    push("Floor removed");
  };

  // ----- Update Palette Type Settings -----
  const handleUpdateTypeSettings = (updated: RoomType) => {
    updateAndPersistTypes((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    setEditingType(null);
    push(`Updated default settings for "${updated.name}"`);
  };

  // ----- Prepare Payload and Save -----
  const roomsPayload = useMemo(() => {
    const out: Array<Record<string, unknown>> = [];
    floors.forEach((f) => {
      f.rooms.forEach((slot) => {
        if (!slot.typeId) return;
        const t = type(slot.typeId);
        if (!t) return;
        out.push({
          number: slot.number,
          floor: f.name,
          capacity: t.beds,
          has_ac: t.has_ac,
          has_balcony: t.has_balcony,
          has_attached_bath: t.has_attached_bath,
          default_rate_paise: t.rent * 100,
        });
      });
    });
    return out;
  }, [floors, types]);

  const saveMutation = useMutation({
    mutationFn: () =>
      api<{ created: number; updated: number; skipped: number }>(`/properties/${id}/rooms/batch`, {
        method: "POST",
        body: { rooms: roomsPayload },
      }),
    onSuccess: (data) => {
      push(
        `Successfully saved! Created ${data.created || 0} new rooms, updated ${data.updated || 0} rooms.`
      );
      router.push(`/properties/${id}`);
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const f = floors[activeFloor] || floors[0];

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-10">
      {/* Top Header */}
      <div className="flex items-center justify-between">
        <Link href={`/properties/${id}`} className="text-sm font-semibold text-ink-2 hover:text-ink">
          ← Back to Property Grid
        </Link>
        <div className="flex items-center gap-2 text-xs font-semibold text-ink-3">
          <span>{step === 1 ? "Step 1: Configure & Edit Rooms" : "Step 2: Review & Apply Changes"}</span>
          <span className={`block h-1 w-6 rounded ${step >= 1 ? "bg-accent" : "bg-line"}`} />
          <span className={`block h-1 w-6 rounded ${step >= 2 ? "bg-accent" : "bg-line"}`} />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-xs">
        {/* ================= STEP 1: CONFIGURE & EDIT FLOORS/ROOMS ================= */}
        {step === 1 && f && (
          <div className="p-6 space-y-6">
            {/* Header Title */}
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-bold text-ink flex items-center gap-2">
                  <span>{f.name}</span>
                  {f.isExisting ? (
                    <span className="text-[11px] font-bold bg-emerald-100 text-emerald-950 px-2.5 py-0.5 rounded-full border border-emerald-300">
                      ✓ Existing Floor ({floorTagged(f)} Rooms Mapped)
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold bg-purple-100 text-purple-950 px-2.5 py-0.5 rounded-full border border-purple-300">
                      ✨ New Floor to Add
                    </span>
                  )}
                </h1>
                <p className="mt-0.5 text-sm text-ink-2">
                  Configure default room types below, then tap room plates to assign them to this floor.
                </p>
              </div>

              {!f.isExisting && floors.length > 1 && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => removeFloor(activeFloor)}
                  className="text-xs text-red-600 border-red-200 hover:bg-red-50 gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove Floor</span>
                </Button>
              )}
            </div>

            {/* Floor Navigation Tabs with 1-Click Missing Floor Restore & Add Floor */}
            <div className="flex gap-2 overflow-x-auto pb-1 items-center">
              {floors.map((fl, i) => {
                const tagged = floorTagged(fl);
                const isCurrent = i === activeFloor;
                return (
                  <button
                    key={i}
                    onClick={() => setActiveFloor(i)}
                    className={`flex min-w-[120px] flex-col items-start rounded-xl border px-3.5 py-2.5 text-left text-sm font-semibold transition cursor-pointer ${isCurrent
                        ? "border-ink bg-ink text-white shadow-xs"
                        : fl.isExisting
                          ? "border-line bg-surface text-ink hover:bg-bg"
                          : tagged > 0
                            ? "border-purple-400 bg-purple-50/50 text-purple-900"
                            : "border-dashed border-line text-ink-2 hover:bg-bg"
                      }`}
                  >
                    <span className="truncate font-bold">{fl.name}</span>
                    <span
                      className={`text-[11px] font-medium mt-0.5 ${isCurrent
                          ? "text-white/80"
                          : fl.isExisting
                            ? "text-emerald-700 font-bold"
                            : tagged > 0
                              ? "text-purple-700 font-bold"
                              : "text-ink-3"
                        }`}
                    >
                      {tagged > 0 ? `${tagged}/${fl.count} set` : `0/${fl.count} empty`}
                    </span>
                  </button>
                );
              })}

              {/* 1-Click Restore Chips for Missing Floors (e.g. Ground or 2nd Floor) */}
              {missingStandardFloors.slice(0, 2).map((mf) => (
                <button
                  key={mf.name}
                  type="button"
                  onClick={() => createOrRestoreFloor(mf.name, 12)}
                  className="flex min-w-[120px] h-[58px] flex-col justify-center items-start rounded-xl border border-dashed border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100 px-3.5 py-2 text-left transition shrink-0 cursor-pointer shadow-2xs"
                  title={`Add back ${mf.name} to building`}
                >
                  <span className="text-xs font-bold text-emerald-900 flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5 text-emerald-700" />
                    <span>{mf.name}</span>
                  </span>
                  <span className="text-[10px] text-emerald-700 mt-0.5">Click to add back</span>
                </button>
              ))}

              {/* Main + Add Floor Tab Button */}
              <button
                type="button"
                onClick={() => setAddFloorModalOpen(true)}
                className="flex min-w-[130px] h-[58px] items-center justify-center gap-1.5 rounded-xl border border-dashed border-accent/50 bg-accent-soft/30 hover:bg-accent-soft/60 px-3.5 py-2 text-xs font-bold text-accent-deep hover:border-accent transition shrink-0 cursor-pointer shadow-2xs"
                title="Add a new floor or select from standard floors"
              >
                <Plus className="w-4 h-4" />
                <span>Add Floor</span>
              </button>
            </div>

            {/* Room Count Adjuster */}
            <div className="flex items-center gap-4 bg-bg/50 p-3.5 rounded-xl border border-line">
              <div className="flex-1">
                <span className="text-xs font-bold text-ink block">Total Room Slots on {f.name}</span>
                <span className="text-[11px] text-ink-3">Adjust the number of room slots to expand or reduce floor capacity</span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setRoomCount(f.count - 1)}
                  className="grid h-9 w-9 place-items-center rounded-lg border border-line text-lg font-bold text-ink hover:bg-bg cursor-pointer bg-surface"
                >
                  −
                </button>
                <span className="w-10 text-center text-xl font-bold tabular-nums text-ink">{f.count}</span>
                <button
                  onClick={() => setRoomCount(f.count + 1)}
                  className="grid h-9 w-9 place-items-center rounded-lg border border-line text-lg font-bold text-ink hover:bg-bg cursor-pointer bg-surface"
                >
                  +
                </button>
              </div>
            </div>

            {/* Room Type Palette with Settings Configurator */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="caps-label text-xs">Room Type Palette (Select a type, or click ✏️ to customize default rates &amp; bath)</span>
                <span className="text-[11px] text-ink-3 hidden sm:inline">Configured rates apply when painting rooms</span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {types.map((t) => {
                  const isSelected = activeType === t.id;
                  return (
                    <div
                      key={t.id}
                      onClick={() => setActiveType(t.id)}
                      style={
                        isSelected
                          ? {
                              borderColor: t.color,
                              boxShadow: `0 0 0 2.5px ${t.color}22`,
                              backgroundColor: `${t.color}08`,
                            }
                          : undefined
                      }
                      className={`group relative flex items-center gap-2.5 rounded-xl border-[1.5px] px-3 py-2 text-left transition cursor-pointer shadow-2xs hover:shadow-xs ${
                        isSelected
                          ? "bg-surface"
                          : "border-line bg-surface hover:border-ink-3 hover:bg-bg/50"
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-md shadow-2xs"
                        style={{ background: t.color }}
                      />
                      <div className="pr-12">
                        <div className="text-xs font-bold text-ink flex items-center gap-1 leading-tight">
                          <span>{t.name}</span>
                          {isSelected && <Check className="w-3.5 h-3.5 text-ink shrink-0" />}
                        </div>
                        <div className="text-[11px] text-ink-3 font-mono mt-0.5 leading-none">
                          {typeMeta(t)} · <b className="text-ink">{inr(t.rent)}</b>/bed
                        </div>
                      </div>

                      {/* Top-Right Action Buttons: Edit Settings & Delete */}
                      <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 opacity-70 group-hover:opacity-100 transition">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingType(t);
                          }}
                          className="p-1 text-ink-3 hover:text-accent-deep hover:bg-accent-soft/50 rounded-md transition cursor-pointer"
                          title={`Edit default price, bath & amenities for "${t.name}"`}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>

                        {types.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const remaining = types.filter((item) => item.id !== t.id);
                              const fallbackTypeId = remaining[0].id;
                              updateAndPersistTypes(remaining);
                              if (activeType === t.id) {
                                setActiveType(fallbackTypeId);
                              }
                              setFloors((prevFloors) =>
                                prevFloors.map((fl) => ({
                                  ...fl,
                                  rooms: fl.rooms.map((slot) =>
                                    slot.typeId === t.id ? { ...slot, typeId: fallbackTypeId } : slot
                                  ),
                                }))
                              );
                              push(`Removed "${t.name}" from palette and updated assigned rooms`);
                            }}
                            className="p-1 text-ink-3 hover:text-red-600 hover:bg-red-50 rounded-md transition cursor-pointer"
                            title={`Remove "${t.name}" from palette`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Compact + New Custom Type Button */}
                <button
                  type="button"
                  onClick={() => setAddOpen((v) => !v)}
                  className="h-[44px] rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 hover:border-indigo-400 px-3.5 py-1.5 text-xs font-bold text-indigo-700 flex items-center gap-1.5 cursor-pointer transition shadow-2xs shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 text-indigo-700" />
                  <span>New Custom Type</span>
                </button>
              </div>

              {addOpen && (
                <AddTypeForm
                  colorFor={(i) => TYPE_COLORS[i % TYPE_COLORS.length]}
                  index={types.length}
                  onAdd={(t) => {
                    updateAndPersistTypes((ts) => [...ts, t]);
                    setActiveType(t.id);
                    setAddOpen(false);
                    push(`Added "${t.name}" to palette`);
                  }}
                  onCancel={() => setAddOpen(false)}
                />
              )}
            </div>

            {/* Room Plate Grid */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="caps-label text-xs">Room Plates on {f.name}</span>
                <span className="text-[11px] text-ink-3">Click on any room to assign selected type</span>
              </div>

              <div className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))" }}>
                {f.rooms.map((slot, i) => {
                  const t = type(slot.typeId);
                  return (
                    <button
                      key={i}
                      onPointerDown={() => {
                        snapshot();
                        painting.current = true;
                        paint(i);
                      }}
                      onPointerEnter={() => {
                        if (painting.current) paint(i);
                      }}
                      style={t ? { borderColor: `${t.color}90`, background: `${t.color}15` } : undefined}
                      className={`flex select-none flex-col items-center gap-1 rounded-xl border-[1.5px] p-2.5 transition cursor-pointer shadow-2xs hover:scale-102 ${t ? "" : "border-dashed border-line bg-surface hover:bg-bg"
                        }`}
                    >
                      <div className="flex items-center gap-1">
                        <span className={`text-base font-bold tabular-nums ${t ? "text-ink" : "text-ink-3"}`}>
                          {slot.number}
                        </span>
                        {slot.isExisting && (
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="Existing room" />
                        )}
                      </div>
                      <span
                        className="min-h-[14px] text-center text-[10px] font-bold leading-tight line-clamp-1"
                        style={t ? { color: t.color } : { color: "var(--ink-3, #8B96A5)" }}
                      >
                        {t ? t.name.replace(" sharing", "") : "Tap to set"}
                      </span>
                      {t && (
                        <span className="text-[9px] font-mono text-ink-3">
                          {t.beds}B · {inr(t.rent)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Bulk Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
              <GhostBtn
                onClick={() => {
                  snapshot();
                  setFloors((fs) =>
                    fs.map((fl, fi) =>
                      fi === activeFloor
                        ? {
                          ...fl,
                          rooms: fl.rooms.map((slot) => ({ ...slot, typeId: slot.typeId ?? activeType })),
                        }
                        : fl
                    )
                  );
                }}
              >
                Fill empty slots with {type(activeType)?.name}
              </GhostBtn>

              <GhostBtn
                onClick={() => {
                  snapshot();
                  setFloors((fs) =>
                    fs.map((fl, fi) =>
                      fi === activeFloor
                        ? {
                          ...fl,
                          rooms: fl.rooms.map((slot) => ({ ...slot, typeId: activeType })),
                        }
                        : fl
                    )
                  );
                }}
              >
                Set ALL rooms on this floor to {type(activeType)?.name}
              </GhostBtn>

              <GhostBtn
                onClick={() => {
                  snapshot();
                  setFloors((fs) =>
                    fs.map((fl, i) =>
                      i === activeFloor
                        ? fl
                        : {
                          ...fl,
                          count: f.count,
                          rooms: Array.from({ length: f.count }, (_, j) => ({
                            number: defaultRoomNo(floorRank(fl.name) >= 0 ? floorRank(fl.name) : i, j),
                            typeId: f.rooms[j]?.typeId ?? null,
                            isExisting: false,
                          })),
                        }
                    )
                  );
                  push("Copied room layout to all other floors.");
                }}
              >
                Copy layout to other floors
              </GhostBtn>

              <GhostBtn
                onClick={() => {
                  snapshot();
                  setFloors((fs) =>
                    fs.map((fl, fi) =>
                      fi === activeFloor
                        ? {
                          ...fl,
                          rooms: fl.rooms.map((slot) => ({ ...slot, typeId: null })),
                        }
                        : fl
                    )
                  );
                }}
              >
                Clear floor
              </GhostBtn>

              <GhostBtn onClick={undo} disabled={history.current.length === 0}>
                Undo Change
              </GhostBtn>
            </div>
          </div>
        )}

        {/* ================= STEP 2: REVIEW & SAVE ================= */}
        {step === 2 && (
          <div className="p-6 space-y-6">
            <div>
              <h1 className="text-xl font-bold text-ink">Review &amp; Apply Changes</h1>
              <p className="mt-0.5 text-sm text-ink-2">
                Review the room layout across all floors before applying updates to this property.
              </p>
            </div>

            <div className="overflow-hidden rounded-xl border border-line shadow-2xs">
              <div className="flex justify-between bg-bg px-4 py-3 text-[11px] font-bold uppercase tracking-wide text-ink-3">
                <span>Floor</span>
                <span>Configured Rooms · Beds</span>
              </div>
              {floors.map((fl, i) => {
                const tagged = floorTagged(fl);
                const beds = floorBeds(fl);
                return (
                  <div key={i} className="flex justify-between border-t border-line px-4 py-3.5 text-sm items-center bg-surface">
                    <span className="text-ink font-semibold flex items-center gap-2">
                      <span>{fl.name}</span>
                      {fl.isExisting ? (
                        <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded">
                          Existing Floor
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-purple-800 bg-purple-100 px-2 py-0.5 rounded">
                          ✨ New Floor
                        </span>
                      )}
                    </span>
                    <span className="text-ink font-mono">
                      {tagged > 0 ? (
                        <>
                          <b className="tabular-nums text-ink">{tagged}</b> rooms ·{" "}
                          <b className="tabular-nums text-ink">{beds}</b> beds
                        </>
                      ) : (
                        <span className="text-ink-3 italic text-xs">No rooms assigned</span>
                      )}
                    </span>
                  </div>
                );
              })}
              <div className="flex justify-between border-t border-line bg-bg px-4 py-3.5 text-sm font-bold">
                <span>Total Building Capacity</span>
                <span className="text-ink font-mono text-base">
                  <b className="tabular-nums">{totalRoomsConfigured}</b> rooms ·{" "}
                  <b className="tabular-nums">{totalBedsConfigured}</b> beds
                </span>
              </div>
            </div>

            {totalRent > 0 && (
              <div className="p-4 rounded-xl border border-line bg-bg/50 flex items-center justify-between">
                <div>
                  <div className="caps-label mb-0.5 text-xs">Estimated Monthly Potential When Full</div>
                  <div className="text-xs text-ink-3">Calculated at catalog rates for all beds</div>
                </div>
                <div className="text-2xl font-bold tabular-nums text-ink font-mono">
                  {inr(totalRent)}
                  <span className="ml-1 text-xs font-normal text-ink-3">/ mo</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-bg/60 px-6 py-4">
          <div className="text-sm text-ink-2">
            <b className="tabular-nums text-ink font-bold">{totalRoomsConfigured}</b> total rooms configured across{" "}
            <b className="tabular-nums text-ink font-bold">{floors.length}</b> floors
          </div>

          <div className="flex gap-2">
            {step === 2 && (
              <Button variant="secondary" onClick={() => setStep(1)}>
                ← Back to Edit
              </Button>
            )}

            {step === 1 && (
              <Button
                onClick={() => setStep(2)}
                disabled={totalRoomsConfigured === 0}
                className="font-bold shadow-xs px-5"
              >
                Review &amp; Save ({totalRoomsConfigured} Rooms) →
              </Button>
            )}

            {step === 2 && (
              <Button
                onClick={() => saveMutation.mutate()}
                loading={saveMutation.isPending}
                disabled={totalRoomsConfigured === 0}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs px-6"
              >
                Save &amp; Apply All Changes
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* ================= ADD FLOOR MODAL ================= */}
      {addFloorModalOpen && (
        <AddFloorModal
          open={addFloorModalOpen}
          onClose={() => setAddFloorModalOpen(false)}
          existingFloors={floors.map((fl) => fl.name)}
          onSelectFloor={(name, count, prefix) => createOrRestoreFloor(name, count, prefix)}
        />
      )}

      {/* ================= EDIT ROOM TYPE SETTINGS MODAL ================= */}
      {editingType && (
        <EditTypeModal
          open={Boolean(editingType)}
          typeData={editingType}
          onClose={() => setEditingType(null)}
          onSave={handleUpdateTypeSettings}
        />
      )}
    </div>
  );
}

function AddFloorModal({
  open,
  onClose,
  existingFloors,
  onSelectFloor,
}: {
  open: boolean;
  onClose: () => void;
  existingFloors: string[];
  onSelectFloor: (name: string, count: number, customPrefix?: string) => void;
}) {
  const existingSet = new Set(existingFloors.map((f) => f.trim().toLowerCase()));

  const standardSuggestions = [
    { name: "Ground", desc: "Rooms 1, 2, 3… (or G01…)", prefix: "" },
    { name: "1st Floor", desc: "Rooms 101, 102, 103…", prefix: "10" },
    { name: "2nd Floor", desc: "Rooms 201, 202, 203…", prefix: "20" },
    { name: "3rd Floor", desc: "Rooms 301, 302, 303…", prefix: "30" },
    { name: "4th Floor", desc: "Rooms 401, 402, 403…", prefix: "40" },
    { name: "5th Floor", desc: "Rooms 501, 502, 503…", prefix: "50" },
    { name: "6th Floor", desc: "Rooms 601, 602, 603…", prefix: "60" },
    { name: "Basement", desc: "Rooms B01, B02…", prefix: "B0" },
    { name: "Terrace Floor", desc: "Rooms T01, T02…", prefix: "T0" },
  ];

  return (
    <Modal open={open} onClose={onClose} title="Add Floor to Building">
      <div className="space-y-4">
        <div>
          <span className="caps-label block mb-2 text-xs">Standard Floors to Add or Restore</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {standardSuggestions.map((s) => {
              const alreadyHas = existingSet.has(s.name.toLowerCase());
              return (
                <button
                  key={s.name}
                  type="button"
                  disabled={alreadyHas}
                  onClick={() => onSelectFloor(s.name, 12, s.prefix || undefined)}
                  className={`p-3 rounded-xl border text-left transition flex items-center justify-between ${alreadyHas
                      ? "border-line bg-bg/50 opacity-50 cursor-not-allowed"
                      : "border-line bg-surface hover:border-accent hover:bg-accent-soft/20 cursor-pointer shadow-2xs"
                    }`}
                >
                  <div>
                    <span className="font-bold text-sm text-ink block">{s.name}</span>
                    <span className="text-[11px] text-ink-3">{s.desc}</span>
                  </div>
                  {alreadyHas ? (
                    <span className="text-[10px] font-bold text-ink-3 bg-bg px-2 py-0.5 rounded">Added</span>
                  ) : (
                    <span className="text-xs font-bold text-accent-deep bg-accent-soft/40 px-2 py-1 rounded-lg">
                      + Add
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function EditTypeModal({
  open,
  typeData,
  onClose,
  onSave,
}: {
  open: boolean;
  typeData: RoomType;
  onClose: () => void;
  onSave: (t: RoomType) => void;
}) {
  const [name, setName] = useState(typeData.name);
  const [beds, setBeds] = useState(typeData.beds);
  const [rent, setRent] = useState(typeData.rent);
  const [hasAc, setHasAc] = useState(typeData.has_ac);
  const [hasBalcony, setHasBalcony] = useState(typeData.has_balcony);
  const [hasBath, setHasBath] = useState(typeData.has_attached_bath);

  return (
    <Modal open={open} onClose={onClose} title={`Edit Default Settings: ${typeData.name}`}>
      <div className="space-y-4">
        <p className="text-xs text-ink-2">
          Configure the default settings for this room type. All rooms assigned to this type will automatically use these default rates &amp; amenities.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Field label="Type Label">
            <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Double sharing AC" />
          </Field>
          <Field label="Default Monthly Rent (₹/bed)">
            <TextInput type="number" min={0} value={rent} onChange={(e) => setRent(Number(e.target.value))} />
          </Field>
          <Field label="Bed Capacity">
            <TextInput type="number" min={1} max={20} value={beds} onChange={(e) => setBeds(Number(e.target.value))} />
          </Field>
          <div className="flex flex-col justify-end gap-2 pb-1 bg-bg/50 p-2.5 rounded-xl border border-line">
            <Checkbox label="AC Room" checked={hasAc} onChange={(e) => setHasAc(e.target.checked)} />
            <Checkbox label="Attached Bathroom" checked={hasBath} onChange={(e) => setHasBath(e.target.checked)} />
            <Checkbox label="Balcony" checked={hasBalcony} onChange={(e) => setHasBalcony(e.target.checked)} />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-line">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={!name.trim() || beds < 1}
            onClick={() =>
              onSave({
                ...typeData,
                name: name.trim(),
                beds,
                rent,
                has_ac: hasAc,
                has_balcony: hasBalcony,
                has_attached_bath: hasBath,
              })
            }
          >
            Save Default Settings
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function GhostBtn({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="rounded-lg border border-line bg-surface px-3 py-2 text-[12px] font-semibold text-ink-2 hover:bg-bg disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer shadow-2xs transition"
    >
      {children}
    </button>
  );
}

function AddTypeForm({
  index,
  colorFor,
  onAdd,
  onCancel,
}: {
  index: number;
  colorFor: (i: number) => string;
  onAdd: (t: RoomType) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [beds, setBeds] = useState(2);
  const [rent, setRent] = useState(8500);
  const [hasAc, setHasAc] = useState(true);
  const [hasBalcony, setHasBalcony] = useState(false);
  const [hasBath, setHasBath] = useState(true);

  return (
    <div className="mt-3 rounded-xl border border-line bg-bg/50 p-4 space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Type Name">
          <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Triple sharing AC" />
        </Field>
        <Field label="Beds Capacity">
          <TextInput type="number" min={1} max={20} value={beds} onChange={(e) => setBeds(Number(e.target.value))} />
        </Field>
        <Field label="Monthly Rate (₹/bed)">
          <TextInput type="number" min={0} value={rent} onChange={(e) => setRent(Number(e.target.value))} />
        </Field>
        <div className="flex flex-col justify-end gap-1.5 pb-1">
          <Checkbox label="AC" checked={hasAc} onChange={(e) => setHasAc(e.target.checked)} />
          <Checkbox label="Attached bath" checked={hasBath} onChange={(e) => setHasBath(e.target.checked)} />
          <Checkbox label="Balcony" checked={hasBalcony} onChange={(e) => setHasBalcony(e.target.checked)} />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={!name.trim() || beds < 1}
          onClick={() =>
            onAdd({
              id: `custom-t-${Date.now()}-${name.trim().toLowerCase().replace(/\s+/g, "-")}`,
              name: name.trim(),
              beds,
              rent,
              has_ac: hasAc,
              has_balcony: hasBalcony,
              has_attached_bath: hasBath,
              color: colorFor(index),
            })
          }
        >
          Add to Palette
        </Button>
      </div>
    </div>
  );
}
