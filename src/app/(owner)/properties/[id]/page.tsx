"use client";

import { use, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Bed, PropertyGrid, Room } from "@/lib/types";
import { formatDateShort, formatMoney, paiseToRupees, rupeesToPaise } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal, SidePanel } from "@/components/ui/Modal";
import { Checkbox, Field, Select, TextInput } from "@/components/ui/Field";
import { BedTile, EmptyState, Skeleton } from "@/components/ui/Misc";
import { StatusPill } from "@/components/ui/StatusPill";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth";

const LEGEND: { status: Bed["status"] | "short_term"; label: string; dotCls?: string }[] = [
  { status: "occupied", label: "Occupied (Monthly)", dotCls: "bg-indigo-600" },
  { status: "short_term", label: "Short Stay (Daily)", dotCls: "bg-purple-600" },
  { status: "vacant", label: "Vacant", dotCls: "bg-emerald-500" },
  { status: "notice", label: "On Notice", dotCls: "bg-amber-500" },
  { status: "blocked", label: "Blocked", dotCls: "bg-slate-400" },
];

// Order floors Ground → 1st → 2nd → 3rd … using the number in the floor name.
function floorRank(name: string): number {
  const n = name.trim().toLowerCase();
  if (n.startsWith("ground") || n === "g") return 0;
  const m = n.match(/\d+/);
  return m ? parseInt(m[0], 10) : 900;
}

export default function BedGridPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { me } = useAuth();
  const qc = useQueryClient();
  const { push } = useToast();
  const [selectedBed, setSelectedBed] = useState<{ bed: Bed; room: Room } | null>(null);
  const [editRoom, setEditRoom] = useState<Room | null>(null);
  const [isBulkDeleteMode, setIsBulkDeleteMode] = useState(false);
  const [selectedRoomIds, setSelectedRoomIds] = useState<Set<string>>(new Set());

  // Property Settings & Feature Toggles State
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [propName, setPropName] = useState("");
  const [propAddress, setPropAddress] = useState("");
  const [propType, setPropType] = useState<"boys" | "girls" | "co-living">("co-living");
  const [propHasMeals, setPropHasMeals] = useState(true);
  const [propHasVisitors, setPropHasVisitors] = useState(true);

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sharingFilter, setSharingFilter] = useState("all");
  const [filterAc, setFilterAc] = useState(false);
  const [filterBalcony, setFilterBalcony] = useState(false);
  const [filterBath, setFilterBath] = useState(false);

  // Accordion state for floor grids
  const [collapsedFloors, setCollapsedFloors] = useState<Set<string>>(new Set());

  const toggleFloor = (floor: string) => {
    setCollapsedFloors((prev) => {
      const next = new Set(prev);
      if (next.has(floor)) {
        next.delete(floor);
      } else {
        next.add(floor);
      }
      return next;
    });
  };

  const canManage = me?.role === "org_owner";

  const toggleRoomSelection = (roomId: string) => {
    setSelectedRoomIds((prev) => {
      const next = new Set(prev);
      if (next.has(roomId)) {
        next.delete(roomId);
      } else {
        next.add(roomId);
      }
      return next;
    });
  };

  const bulkDeleteMut = useMutation({
    mutationFn: () =>
      api(`/properties/${id}/rooms/batch-delete`, {
        method: "POST",
        body: { room_ids: Array.from(selectedRoomIds) },
      }),
    onSuccess: () => {
      push("Selected rooms deleted");
      setIsBulkDeleteMode(false);
      setSelectedRoomIds(new Set());
      qc.invalidateQueries({ queryKey: ["grid", id] });
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const updatePropMut = useMutation({
    mutationFn: () =>
      api(`/properties/${id}`, {
        method: "PATCH",
        body: {
          name: propName,
          address: propAddress || null,
          property_type: propType,
          has_meals: propHasMeals,
          has_visitors: propHasVisitors,
        },
      }),
    onSuccess: () => {
      push("Property settings and features updated");
      setSettingsOpen(false);
      qc.invalidateQueries({ queryKey: ["grid", id] });
      qc.invalidateQueries({ queryKey: ["properties"] });
    },
    onError: (e: Error) => push(e.message, "error"),
  });

  const openSettings = () => {
    if (data) {
      setPropName(data.name);
      setPropAddress(data.address || "");
      setPropType(data.property_type);
      setPropHasMeals(data.has_meals !== false);
      setPropHasVisitors(data.has_visitors !== false);
      setSettingsOpen(true);
    }
  };

  const { data, isLoading } = useQuery({
    queryKey: ["grid", id],
    queryFn: () => api<PropertyGrid>(`/properties/${id}`),
  });

  // Client-side filtering logic
  const filteredRooms = useMemo(() => {
    if (!data) return [];
    return data.rooms.filter((room) => {
      // 1. Search Query Filter (Room Number)
      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase();
        if (!room.number.toLowerCase().includes(query)) {
          return false;
        }
      }

      // 2. Status Filter
      if (statusFilter !== "all") {
        const hasMatchingBed = room.beds.some((b) => b.status === statusFilter);
        if (!hasMatchingBed) return false;
      }

      // 3. Sharing / Capacity Filter
      if (sharingFilter !== "all") {
        if (sharingFilter === "4+") {
          if (room.beds.length < 4) return false;
        } else {
          const cap = parseInt(sharingFilter, 10);
          if (room.beds.length !== cap) return false;
        }
      }

      // 4. Amenities Filters
      if (filterAc && !room.has_ac) return false;
      if (filterBalcony && !room.has_balcony) return false;
      if (filterBath && !room.has_attached_bath) return false;

      return true;
    });
  }, [data, searchQuery, statusFilter, sharingFilter, filterAc, filterBalcony, filterBath]);

  const floors = useMemo(() => {
    const map = new Map<string, Room[]>();
    for (const r of filteredRooms) {
      if (!map.has(r.floor)) map.set(r.floor, []);
      map.get(r.floor)!.push(r);
    }
    const roomNum = (r: Room) => parseInt(r.number.replace(/\D/g, ""), 10) || 0;
    // Ground first, then 1st, 2nd, 3rd … (by the number embedded in the floor name).
    return [...map.entries()]
      .sort((a, b) => floorRank(a[0]) - floorRank(b[0]))
      .map(([floor, rooms]) => [floor, [...rooms].sort((x, y) => roomNum(x) - roomNum(y))] as [string, Room[]]);
  }, [filteredRooms]);

  const isAllCollapsed = useMemo(() => {
    if (floors.length === 0) return false;
    return floors.every(([floor]) => collapsedFloors.has(floor));
  }, [floors, collapsedFloors]);

  const toggleAllFloors = () => {
    if (isAllCollapsed) {
      setCollapsedFloors(new Set());
    } else {
      setCollapsedFloors(new Set(floors.map(([floor]) => floor)));
    }
  };

  if (isLoading) return <Skeleton className="h-96" />;
  if (!data) return <div className="text-sm text-crit-text">Property not found.</div>;

  const c = data.counts;

  const stats = [
    { key: "total", label: "Total Beds", count: c.total, colorClass: "border-line bg-surface hover:border-accent/40", activeClass: "border-accent bg-accent-soft/30 ring-2 ring-accent/30", filterVal: "all", dotColor: "bg-accent" },
    { key: "occupied", label: "Occupied Beds", count: c.occupied, colorClass: "border-line bg-surface hover:border-indigo-300", activeClass: "border-indigo-500 bg-blue-50/30 ring-2 ring-indigo-400/30", filterVal: "occupied", dotColor: "bg-indigo-600" },
    { key: "vacant", label: "Vacant Beds", count: c.vacant, colorClass: "border-line bg-surface hover:border-emerald-300", activeClass: "border-emerald-500 bg-emerald-50/30 ring-2 ring-emerald-400/30", filterVal: "vacant", dotColor: "bg-emerald-500" },
    { key: "notice", label: "On Notice Beds", count: c.notice, colorClass: "border-line bg-surface hover:border-amber-300", activeClass: "border-amber-500 bg-amber-50/30 ring-2 ring-amber-400/30", filterVal: "notice", dotColor: "bg-amber-500" },
    { key: "blocked", label: "Blocked Beds", count: c.blocked, colorClass: "border-line bg-surface hover:border-slate-400", activeClass: "border-slate-500 bg-slate-100/40 ring-2 ring-slate-400/30", filterVal: "blocked", dotColor: "bg-slate-400" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-ink">{data.name}</h1>
            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded capitalize shrink-0 border ${
              data.property_type === "boys"
                ? "bg-blue-50 text-blue-700 border-blue-200"
                : data.property_type === "girls"
                ? "bg-pink-50 text-pink-700 border-pink-200"
                : "bg-purple-50 text-purple-700 border-purple-200"
            }`}>
              {data.property_type === "co-living" ? "Co-living" : data.property_type}
            </span>
          </div>
          <p className="text-sm text-ink-2 mt-0.5">{data.address ?? "No address"}</p>

          <div className="mt-2 flex items-center gap-2">
            {data.has_meals !== false ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 px-2 py-0.5 rounded">
                🍽️ Mess Service Active
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-neutral-100 text-ink-3 border border-neutral-200 px-2 py-0.5 rounded">
                Mess Disabled
              </span>
            )}

            {data.has_visitors !== false ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/80 px-2 py-0.5 rounded">
                👥 Visitor Passes Active
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-neutral-100 text-ink-3 border border-neutral-200 px-2 py-0.5 rounded">
                Visitor Passes Disabled
              </span>
            )}
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              onClick={openSettings}
              className="gap-1.5"
            >
              ⚙️ Settings &amp; Features
            </Button>
            {data.rooms.length > 0 && (
              <Button
                variant={isBulkDeleteMode ? "primary" : "secondary"}
                onClick={() => {
                  setIsBulkDeleteMode(!isBulkDeleteMode);
                  setSelectedRoomIds(new Set());
                }}
              >
                {isBulkDeleteMode ? "Exit Selection Mode" : "Bulk Delete Rooms"}
              </Button>
            )}
            <Link href={`/properties/${id}/rooms/setup`}>
              <Button>+ Bulk-add rooms</Button>
            </Link>
          </div>
        )}
      </div>

      {/* Interactive Stat Cards Legend */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
        {stats.map((s) => {
          const isActive = statusFilter === s.filterVal;
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => setStatusFilter(isActive ? "all" : s.filterVal)}
              className={`flex flex-col p-4 rounded-xl border text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${
                isActive ? s.activeClass : s.colorClass
              }`}
            >
              <span className="text-xs font-bold text-ink-2 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${s.dotColor} shrink-0`} />
                {s.label}
              </span>
              <span className="text-2xl font-black text-ink tabular">{s.count}</span>
            </button>
          );
        })}
      </div>

      {data.rooms.length === 0 ? (
        <EmptyState
          icon="🛏️"
          title="No rooms yet"
          hint="Bulk-add a range of rooms (e.g. 101–110, 3 beds each) — under a minute."
          action={
            canManage ? (
              <Link href={`/properties/${id}/rooms/setup`}>
                <Button>+ Bulk-add rooms</Button>
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Advanced Filters Panel */}
          <Card className="p-4 bg-surface border border-line space-y-4 shadow-sm">
            <div className="flex flex-wrap items-end gap-4 justify-between">
              <div className="flex flex-wrap items-end gap-4 flex-1">
                <div className="flex flex-col gap-1.5 flex-1 min-w-[200px]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Search Rooms</span>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                      <svg className="h-4 w-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                      </svg>
                    </span>
                    <input
                      type="text"
                      placeholder="Search room number..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9 pr-4 py-2 w-full rounded-lg border border-line bg-surface text-sm text-ink outline-none focus:ring-2 focus:ring-accent/25 focus:border-accent min-h-[40px] transition-all"
                    />
                  </div>
                </div>
                
                <div className="flex flex-col gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Sharing / Capacity</span>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { key: "all", label: "All" },
                      { key: "1", label: "Single" },
                      { key: "2", label: "Double" },
                      { key: "3", label: "Triple" },
                      { key: "4+", label: "4+" },
                    ].map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setSharingFilter(opt.key)}
                        className={`h-10 px-3 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                          sharingFilter === opt.key
                            ? "border-accent bg-accent-soft text-accent-deep font-bold"
                            : "border-line bg-surface text-ink-2 hover:bg-slate-50"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Amenities</span>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { key: "ac", label: "AC", emoji: "❄️", state: filterAc, toggle: () => setFilterAc(!filterAc) },
                      { key: "balcony", label: "Balcony", emoji: "🌅", state: filterBalcony, toggle: () => setFilterBalcony(!filterBalcony) },
                      { key: "bath", label: "Attached Bath", emoji: "🛁", state: filterBath, toggle: () => setFilterBath(!filterBath) },
                    ].map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={opt.toggle}
                        className={`inline-flex items-center gap-1 h-10 px-3 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                          opt.state
                            ? "border-accent bg-accent-soft text-accent-deep font-bold"
                            : "border-line bg-surface text-ink-2 hover:bg-slate-50"
                        }`}
                      >
                        <span>{opt.emoji}</span>
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {(searchQuery !== "" || statusFilter !== "all" || sharingFilter !== "all" || filterAc || filterBalcony || filterBath) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("all");
                    setSharingFilter("all");
                    setFilterAc(false);
                    setFilterBalcony(false);
                    setFilterBath(false);
                  }}
                  className="text-xs font-bold text-accent hover:text-accent-deep underline h-10 flex items-center cursor-pointer"
                >
                  Clear all filters
                </button>
              )}
            </div>
          </Card>

          {floors.length === 0 ? (
            <EmptyState
              icon="🔍"
              title="No matching rooms found"
              hint="Try adjusting your filter settings or search query."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchQuery("");
                    setStatusFilter("all");
                    setSharingFilter("all");
                    setFilterAc(false);
                    setFilterBalcony(false);
                    setFilterBath(false);
                  }}
                >
                  Reset Filters
                </Button>
              }
            />
          ) : (
            <>
              <div className="flex justify-end mt-4">
                <button
                  type="button"
                  onClick={toggleAllFloors}
                  className="text-xs font-bold text-accent hover:text-accent-deep transition duration-150 cursor-pointer flex items-center gap-1.5 bg-surface border border-line px-3 py-2 rounded-lg shadow-sm hover:shadow"
                >
                  {isAllCollapsed ? (
                    <>
                      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 13l5 5 5-5M7 7l5 5 5-5" />
                      </svg>
                      Expand All
                    </>
                  ) : (
                    <>
                      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 11l5-5 5 5M7 17l5-5 5 5" />
                      </svg>
                      Collapse All
                    </>
                  )}
                </button>
              </div>

              {floors.map(([floor, rooms]) => {
                const isCollapsed = collapsedFloors.has(floor);
                const fbeds = rooms.flatMap((r) => r.beds);
                const occ = fbeds.filter((b) => b.status === "occupied").length;
                const roomIdsOnFloor = rooms.map((r) => r.id);
                const allSelectedOnFloor = roomIdsOnFloor.every((id) => selectedRoomIds.has(id));
                const occRate = fbeds.length > 0 ? Math.round((occ / fbeds.length) * 100) : 0;

                return (
                  <div key={floor} className="space-y-3">
                    <div className="flex flex-col gap-1.5 mb-2 mt-4 first:mt-1 border-b border-line pb-2">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div
                          className="flex items-center gap-2.5 cursor-pointer select-none group/floor"
                          onClick={() => toggleFloor(floor)}
                        >
                          <svg
                            className={`h-4 w-4 text-slate-400 transition-transform duration-200 group-hover/floor:text-slate-600 ${
                              isCollapsed ? "-rotate-90" : ""
                            }`}
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                          <h2 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider bg-slate-100 px-2 py-0.5 rounded group-hover/floor:bg-slate-200 transition-colors">
                            {floor}
                          </h2>
                          <span className="text-[11px] font-semibold text-slate-500 group-hover/floor:text-slate-700 transition-colors">
                            {rooms.length} rooms · {occ}/{fbeds.length} beds filled
                          </span>
                        </div>
                        
                        <div className="flex items-center gap-4">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-slate-600">{occRate}% filled</span>
                            <div className="w-16 bg-slate-200 h-1.5 rounded-full overflow-hidden">
                              <div className="bg-accent h-full rounded-full transition-all duration-300" style={{ width: `${occRate}%` }} />
                            </div>
                          </div>

                          {isBulkDeleteMode && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedRoomIds((prev) => {
                                  const next = new Set(prev);
                                  if (allSelectedOnFloor) {
                                    roomIdsOnFloor.forEach((id) => next.delete(id));
                                  } else {
                                    roomIdsOnFloor.forEach((id) => next.add(id));
                                  }
                                  return next;
                                });
                              }}
                              className="text-[11px] font-semibold text-accent hover:text-accent-deep transition cursor-pointer"
                            >
                              {allSelectedOnFloor ? "Deselect floor" : "Select floor"}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {!isCollapsed && (
                      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                    {rooms.map((room) => {
                      const vacantCount = room.beds.filter((b) => b.status === "vacant").length;
                      const occupiedCount = room.beds.filter((b) => b.status === "occupied").length;
                      const noticeCount = room.beds.filter((b) => b.status === "notice").length;
                      const blockedCount = room.beds.filter((b) => b.status === "blocked").length;

                      let roomStatusPill = null;
                      if (vacantCount > 0) {
                        roomStatusPill = (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-250">
                            {vacantCount} Vacant
                          </span>
                        );
                      } else if (noticeCount > 0) {
                        roomStatusPill = (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-250">
                            {noticeCount} Notice
                          </span>
                        );
                      } else if (blockedCount === room.beds.length) {
                        roomStatusPill = (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">
                            Blocked
                          </span>
                        );
                      } else {
                        roomStatusPill = (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-250">
                            Full
                          </span>
                        );
                      }

                      const roomAttrs = [
                        room.has_ac && { label: "AC", emoji: "❄️", className: "bg-sky-50 text-sky-700 border-sky-100" },
                        room.has_balcony && { label: "Balcony", emoji: "🌅", className: "bg-amber-50/50 text-amber-700 border-amber-100/50" },
                        room.has_attached_bath && { label: "Bath", emoji: "🛁", className: "bg-indigo-50/50 text-indigo-700 border-indigo-100/50" },
                      ].filter(Boolean) as { label: string; emoji: string; className: string }[];

                      const isSelected = selectedRoomIds.has(room.id);

                      return (
                        <Card
                          key={room.id}
                          onClick={
                            isBulkDeleteMode
                              ? () => toggleRoomSelection(room.id)
                              : undefined
                          }
                          className={`group p-3.5 transition-all duration-200 rounded-xl border ${
                            isBulkDeleteMode
                              ? isSelected
                                ? "border-crit-text/60 bg-crit-bg/5 ring-1 ring-crit-text/40 shadow-sm cursor-pointer"
                                : "hover:border-ink-3 cursor-pointer"
                              : "border-line bg-surface hover:shadow-md hover:border-accent/30 hover:-translate-y-0.5 cursor-pointer"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex min-w-0 items-center gap-1.5">
                              {isBulkDeleteMode && (
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  readOnly
                                  className="h-4 w-4 rounded border-line text-crit-text accent-crit-text focus:ring-crit-text/45 cursor-pointer shrink-0"
                                />
                              )}
                              <span className="text-sm font-bold text-ink">{room.number}</span>
                              {!isBulkDeleteMode && canManage && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditRoom(room);
                                  }}
                                  className="inline-flex items-center justify-center h-6 w-6 rounded bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-500 opacity-0 group-hover:opacity-100 transition duration-150 cursor-pointer"
                                  title="Edit room &amp; beds"
                                >
                                  ⚙
                                </button>
                              )}
                            </div>
                            {roomStatusPill}
                          </div>

                          <div className="mt-1 flex items-center justify-between">
                            <span className="text-[10px] text-ink-3 uppercase font-semibold">Rent</span>
                            <span className="tabular text-xs font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100">
                              {formatMoney(room.default_rate_paise)}
                            </span>
                          </div>

                          <div className="mt-3 flex flex-wrap gap-1">
                            {room.beds.map((bed) => (
                              <BedTile
                                key={bed.id}
                                bed={bed}
                                onClick={
                                  isBulkDeleteMode
                                    ? (e) => {
                                        e.stopPropagation();
                                        toggleRoomSelection(room.id);
                                      }
                                    : (e) => {
                                        e.stopPropagation();
                                        setSelectedBed({ bed, room });
                                      }
                                }
                              />
                            ))}
                          </div>

                          {room.beds.some((b) => (b.status === "occupied" || b.status === "notice") && b.tenant_name) && (
                            <div className="mt-2.5 text-[11px] leading-relaxed text-ink-2 bg-slate-50 border border-slate-100 rounded-lg p-2">
                              <span className="font-bold text-slate-500">Occupants: </span>
                              <span className="font-semibold text-slate-700">
                                {room.beds
                                  .filter((b) => (b.status === "occupied" || b.status === "notice") && b.tenant_name)
                                  .map((b) => `${b.tenant_name} (${b.label.split("-").pop()})`)
                                  .join(", ")}
                              </span>
                            </div>
                          )}
                          
                          {roomAttrs.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-1">
                              {roomAttrs.map((attr) => (
                                <span key={attr.label} className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium border ${attr.className}`}>
                                  <span>{attr.emoji}</span>
                                  <span>{attr.label}</span>
                                </span>
                              ))}
                            </div>
                          )}
                        </Card>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        }
      </>
    )}
  </>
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

      {isBulkDeleteMode && (
        <div className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-4 rounded-xl border border-line bg-surface px-6 py-4 shadow-xl animate-slide-in">
          <div className="text-sm font-semibold text-ink-2">
            <span className="tabular text-crit-text font-bold">{selectedRoomIds.size}</span> rooms selected
          </div>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setIsBulkDeleteMode(false);
                setSelectedRoomIds(new Set());
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={selectedRoomIds.size === 0}
              onClick={() => {
                if (
                  confirm(
                    `Are you sure you want to delete the selected ${selectedRoomIds.size} rooms and all their vacant/blocked beds?\n\nThis action cannot be undone.`
                  )
                ) {
                  bulkDeleteMut.mutate();
                }
              }}
              loading={bulkDeleteMut.isPending}
            >
              Delete Selected
            </Button>
          </div>
        </div>
      )}

      {/* Property Settings & Feature Toggles Modal */}
      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Property Settings &amp; Feature Controls"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updatePropMut.mutate();
          }}
          className="space-y-4"
        >
          <Field label="Property Name">
            <TextInput
              value={propName}
              onChange={(e) => setPropName(e.target.value)}
              placeholder="Sunrise PG — Sector 62"
              required
            />
          </Field>
          <Field label="Address">
            <TextInput
              value={propAddress}
              onChange={(e) => setPropAddress(e.target.value)}
              placeholder="A-12, Sector 62, Noida"
            />
          </Field>
          <Field label="Property Type">
            <Select
              value={propType}
              onChange={(e) => setPropType(e.target.value as any)}
            >
              <option value="co-living">Co-living</option>
              <option value="boys">Boys</option>
              <option value="girls">Girls</option>
            </Select>
          </Field>

          <div className="pt-3 border-t border-line space-y-3">
            <div>
              <span className="text-xs font-bold text-ink uppercase tracking-wider block">
                Feature &amp; Service Modules
              </span>
              <p className="text-[11px] text-ink-3 mt-0.5">
                Enable or disable operational modules for this PG property. Disabled modules will be hidden from residents in their portal.
              </p>
            </div>

            <div className="space-y-2.5 bg-bg/60 p-3.5 rounded-xl border border-line">
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={propHasMeals}
                  onChange={(e) => setPropHasMeals(e.target.checked)}
                  className="mt-1 rounded border-line text-accent focus:ring-accent"
                />
                <div>
                  <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                    <span>🍽️</span> Meal &amp; Mess Management
                  </span>
                  <p className="text-[11px] text-ink-3">
                    Daily food schedule, live kitchen plate counts, and resident meal opt-outs.
                  </p>
                </div>
              </label>

              <div className="border-t border-line/60 pt-2" />

              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={propHasVisitors}
                  onChange={(e) => setPropHasVisitors(e.target.checked)}
                  className="mt-1 rounded border-line text-accent focus:ring-accent"
                />
                <div>
                  <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                    <span>👥</span> Visitor Passes &amp; Gate Desk
                  </span>
                  <p className="text-[11px] text-ink-3">
                    Visitor digital passes, check-in/out gate logging, and overnight guest surcharge.
                  </p>
                </div>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setSettingsOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={updatePropMut.isPending}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>
    </div>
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

  const isShortTerm = bed.stay_type === "short_term";
  const todayStr = new Date().toISOString().split("T")[0];
  const isNoticeOverdue =
    bed.status === "notice" && Boolean(bed.notice_date && bed.notice_date <= todayStr);

  const setStatus = useMutation({
    mutationFn: (payload: { status: string; blocked_reason?: string }) =>
      api(`/beds/${bed.id}/status`, { method: "PATCH", body: payload }),
    onSuccess: onChanged,
    onError: (e: Error) => push(e.message, "error"),
  });

  const setRateMut = useMutation({
    mutationFn: () =>
      api(`/rooms/${room.id}/rate`, {
        method: "PATCH",
        body: { default_rate_paise: rupeesToPaise(Number(rate)) },
      }),
    onSuccess: onChanged,
    onError: (e: Error) => push(e.message, "error"),
  });

  return (
    <SidePanel open onClose={onClose} title={`Bed ${bed.label}`}>
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <StatusPill status={bed.status} />
            <span className="text-sm font-bold text-ink-2">
              Room {room.number} ({room.floor})
            </span>
          </div>
          <span className="text-xs font-mono font-bold text-ink">
            {isShortTerm
              ? `${formatMoney(bed.daily_rate_paise || bed.rent_paise || 0)}/day`
              : `${formatMoney(bed.rent_paise || room.default_rate_paise)}/mo`}
          </span>
        </div>

        {/* 1. OCCUPIED / NOTICE BED STATE WITH RESIDENT DETAILS */}
        {(bed.status === "occupied" || bed.status === "notice") && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl border border-line bg-surface space-y-3.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="caps-label text-[10px] text-ink-3">Current Resident</span>
                <div className="flex items-center gap-1.5">
                  {isShortTerm && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-purple-100 text-purple-900 border-purple-300">
                      ⚡ Short Stay
                    </span>
                  )}
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      isNoticeOverdue
                        ? "bg-red-100 text-red-900 border-red-300 font-extrabold"
                        : bed.status === "notice"
                        ? "bg-amber-100 text-amber-900 border-amber-300"
                        : "bg-emerald-100 text-emerald-900 border-emerald-300"
                    }`}
                  >
                    {isNoticeOverdue
                      ? "⚠️ Notice Ended"
                      : bed.status === "notice"
                      ? "⚠️ On Notice"
                      : "✓ Active Resident"}
                  </span>
                </div>
              </div>

              {/* Resident Profile Header */}
              <div className="flex items-center gap-3">
                <div
                  className={`w-11 h-11 rounded-full font-black text-base flex items-center justify-center shrink-0 ${
                    isShortTerm
                      ? "bg-purple-100 text-purple-700"
                      : "bg-accent-soft text-accent-deep"
                  }`}
                >
                  {(bed.tenant_name || "R").charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-ink text-sm truncate">
                    {bed.tenant_name || "Resident"}
                  </div>
                  {bed.tenant_phone && (
                    <div className="text-xs text-ink-2 font-mono mt-0.5">
                      {bed.tenant_phone}
                    </div>
                  )}
                  {bed.tenant_email && (
                    <div className="text-[11px] text-ink-3 truncate">
                      {bed.tenant_email}
                    </div>
                  )}
                </div>
              </div>

              {/* Key Details Grid */}
              <div className="grid grid-cols-2 gap-2.5 bg-bg p-3 rounded-xl text-xs border border-line">
                <div>
                  <span className="text-[10px] text-ink-3 font-semibold uppercase block">
                    {isShortTerm ? "Daily Rate" : "Resident Rent"}
                  </span>
                  <span className="font-bold font-mono text-ink text-sm">
                    {isShortTerm
                      ? `${formatMoney(bed.daily_rate_paise || bed.rent_paise || 0)}/day`
                      : `${formatMoney(bed.rent_paise || room.default_rate_paise)}/mo`}
                  </span>
                  {!isShortTerm && bed.rent_paise && bed.rent_paise !== room.default_rate_paise && (
                    <span className="text-[10px] text-ink-3 block mt-0.5">
                      (Room base: {formatMoney(room.default_rate_paise)}/mo)
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-[10px] text-ink-3 font-semibold uppercase block">
                    Stay Type
                  </span>
                  <span
                    className={`font-semibold text-xs ${
                      isShortTerm ? "text-purple-700 font-bold" : "text-ink"
                    }`}
                  >
                    {isShortTerm
                      ? `Short-Term (${bed.total_days || 1} Day${(bed.total_days || 1) > 1 ? "s" : ""})`
                      : "Monthly Co-Living"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-ink-3 font-semibold uppercase block">
                    Check-in Date
                  </span>
                  <span className="font-mono text-ink text-xs font-semibold">
                    {formatDateShort(bed.check_in_date)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-ink-3 font-semibold uppercase block">
                    {bed.status === "notice" ? "Notice End Date" : "Check-out Date"}
                  </span>
                  <span
                    className={`font-mono text-xs font-semibold ${
                      isNoticeOverdue ? "text-red-700 font-bold" : "text-ink"
                    }`}
                  >
                    {formatDateShort(bed.check_out_date || bed.notice_date) || "Ongoing"}
                  </span>
                </div>
              </div>

              {/* Notice Elapsed Banner */}
              {isNoticeOverdue && (
                <div className="p-3 rounded-xl bg-red-50/90 border border-red-200 text-xs text-red-900 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <span>⚠️ Notice period ended on {formatDateShort(bed.notice_date)}</span>
                  </p>
                  <p className="text-[11px] text-red-800 leading-relaxed">
                    This bed is currently retained under Notice until checkout is finalized. Click below to complete Move-Out settlement &amp; free the bed.
                  </p>
                </div>
              )}

              {/* Open Resident Profile Action Button */}
              <div className="pt-1">
                <Link
                  href={bed.tenant_id ? `/tenants/${bed.tenant_id}` : "/tenants"}
                  className="block"
                >
                  <Button variant="primary" size="sm" className="w-full text-xs font-bold justify-center shadow-xs">
                    {isNoticeOverdue ? "Complete Move-Out in Resident Profile →" : "View Resident Profile →"}
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* 2. VACANT / EMPTY BED STATE */}
        {bed.status === "vacant" && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl border border-emerald-300/40 bg-emerald-50/20 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  Vacant Bed · Ready for Move-In
                </span>
                <span className="text-xs font-mono font-bold text-ink">
                  {formatMoney(room.default_rate_paise)} / mo
                </span>
              </div>
              <p className="text-xs text-ink-2">
                This bed is unoccupied. You can allocate a new resident or assign an incoming booking directly.
              </p>
              <Link href="/tenants" className="block pt-1">
                <Button variant="primary" size="sm" className="w-full text-xs font-bold justify-center">
                  + Allocate Resident to Bed {bed.label}
                </Button>
              </Link>
            </div>

            {canManage && (
              <div className="space-y-3 pt-2 border-t border-line">
                <h4 className="text-xs font-bold text-ink uppercase tracking-wider">Bed Settings</h4>
                <Field label="Edit Room Default Rate (₹/month)">
                  <TextInput type="number" value={rate} onChange={(e) => setRate(Number(e.target.value))} />
                </Field>
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full text-xs font-bold"
                  onClick={() => setRateMut.mutate()}
                  loading={setRateMut.isPending}
                >
                  Save Default Rate
                </Button>

                <div className="pt-3 border-t border-line space-y-2">
                  <Field label="Block Bed for Maintenance (Reason)">
                    <TextInput
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="e.g. AC repair, deep cleaning, or painting"
                    />
                  </Field>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full text-xs font-bold border-amber-400 text-amber-800 hover:bg-amber-50"
                    onClick={() => setStatus.mutate({ status: "blocked", blocked_reason: reason })}
                    loading={setStatus.isPending}
                  >
                    🚫 Block Bed for Maintenance
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3. BLOCKED BED STATE */}
        {bed.status === "blocked" && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl border border-amber-300 bg-amber-50/40 space-y-2">
              <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                🚫 Bed Blocked / Offline
              </span>
              <p className="text-xs text-ink-2">
                Reason: <strong>{bed.blocked_reason || "Maintenance / Reserved"}</strong>
              </p>
            </div>
            {canManage && (
              <Button
                variant="primary"
                size="sm"
                className="w-full text-xs font-bold justify-center"
                onClick={() => setStatus.mutate({ status: "vacant" })}
                loading={setStatus.isPending}
              >
                ✓ Unblock &amp; Make Bed Vacant
              </Button>
            )}
          </div>
        )}
      </div>
    </SidePanel>
  );
}

// Automatic next bed label generator
function getNextBedLabel(roomNumber: string, existingBeds: Bed[]): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const existingLabels = new Set(existingBeds.map((b) => b.label.trim().toUpperCase()));

  for (let i = 0; i < letters.length; i++) {
    const candidate = `${roomNumber}-${letters[i]}`.toUpperCase();
    if (!existingLabels.has(candidate)) {
      return `${roomNumber}-${letters[i]}`;
    }
  }

  return `${roomNumber}-${existingBeds.length + 1}`;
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

  // Auto-calculated next bed label
  const [newBedLabel, setNewBedLabel] = useState(() => getNextBedLabel(room.number, room.beds));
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
      const nextBeds = [
        ...room.beds,
        { id: "temp", label: newBedLabel, status: "vacant" as const, blocked_reason: null },
      ];
      setNewBedLabel(getNextBedLabel(number, nextBeds));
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
              <TextInput
                value={number}
                onChange={(e) => {
                  const val = e.target.value;
                  setNumber(val);
                  setNewBedLabel(getNextBedLabel(val, room.beds));
                }}
                required
              />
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
        </div>

        {/* Beds Inventory */}
        <div className="space-y-4 pt-4 border-t border-line">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-ink">Beds Inventory ({room.beds.length} beds)</h3>
            <span className="text-xs text-ink-3">Automatic label sequencing enabled</span>
          </div>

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
                      {b.tenant_name && (
                        <span className="text-xs text-accent-deep font-semibold">({b.tenant_name})</span>
                      )}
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

          {/* Add Bed Sub-form with Auto-populated Bed Name */}
          <div className="flex items-end gap-2 bg-accent-soft/20 p-3 rounded-lg border border-accent/15">
            <div className="flex-1">
              <Field label="Add New Bed (Auto-Named)" hint="Automatically computed next sequence letter">
                <TextInput
                  value={newBedLabel}
                  onChange={(e) => setNewBedLabel(e.target.value)}
                  placeholder={`e.g. ${number}-C`}
                  className="h-9 py-1 text-xs font-bold"
                />
              </Field>
            </div>
            <Button
              className="px-4 h-9 text-xs font-bold shadow-xs"
              onClick={() => {
                const labelToAdd = newBedLabel || getNextBedLabel(number, room.beds);
                addBedMut.mutate(labelToAdd);
              }}
              loading={addBedMut.isPending}
            >
              + Add Bed ({newBedLabel || getNextBedLabel(number, room.beds)})
            </Button>
          </div>
        </div>

        {/* Modal Actions Footer: Delete Room (Left) & Save Room Changes (Right) */}
        <div className="flex items-center justify-between pt-4 border-t border-line">
          <Button
            variant="secondary"
            className="border-crit-text text-crit-text hover:bg-crit-bg/20 text-xs"
            onClick={() => {
              if (confirm(`Are you sure you want to delete Room ${room.number} and all its beds?`)) {
                deleteRoomMut.mutate();
              }
            }}
            loading={deleteRoomMut.isPending}
          >
            🗑 Delete Room
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="secondary" className="text-xs" onClick={onClose}>
              Cancel
            </Button>
            <Button className="text-xs" onClick={() => updateRoomMut.mutate()} loading={updateRoomMut.isPending}>
              Save Room Changes
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
