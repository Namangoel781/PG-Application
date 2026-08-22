"use client";

import { useMemo, useState } from "react";
import type { PropertyGrid, Room, Bed } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { formatMoney } from "@/lib/format";
import {
  Check,
  Wind,
  Bath,
  Sun,
  User,
  Users,
  AlertTriangle,
  Lock,
  Layers,
  Sparkles,
  Search,
} from "lucide-react";

export interface SelectedBedDetails {
  bedId: string;
  roomId: string;
  roomNumber: string;
  bedLabel: string;
  defaultRatePaise: number;
  floor: string;
  hasAc: boolean;
  hasAttachedBath: boolean;
  hasBalcony: boolean;
  capacity: number;
}

interface Props {
  propertyGrid: PropertyGrid | null | undefined;
  selectedBedId: string;
  onSelectBed: (details: SelectedBedDetails) => void;
  loading?: boolean;
}

export function BedPickerMatrix({
  propertyGrid,
  selectedBedId,
  onSelectBed,
  loading = false,
}: Props) {
  const [selectedFloor, setSelectedFloor] = useState<string>("all");
  const [filterAmenity, setFilterAmenity] = useState<"all" | "ac" | "bath" | "balcony">("all");
  const [filterSharing, setFilterSharing] = useState<number | "all">("all");
  const [roomSearch, setRoomSearch] = useState<string>("");

  // Extract unique floors & vacant counts
  const { floors, floorVacantCounts } = useMemo(() => {
    if (!propertyGrid?.rooms) return { floors: [], floorVacantCounts: new Map<string, number>() };

    const floorSet = new Set<string>();
    const counts = new Map<string, number>();

    propertyGrid.rooms.forEach((room) => {
      const fl = room.floor || "Ground";
      floorSet.add(fl);
      const vacantInRoom = room.beds.filter((b) => b.status === "vacant").length;
      counts.set(fl, (counts.get(fl) || 0) + vacantInRoom);
    });

    const sortedFloors = Array.from(floorSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return { floors: sortedFloors, floorVacantCounts: counts };
  }, [propertyGrid]);

  // Filter rooms based on floor, amenities, sharing type, and search
  const filteredRooms = useMemo(() => {
    if (!propertyGrid?.rooms) return [];

    return propertyGrid.rooms.filter((room) => {
      // Floor filter
      if (selectedFloor !== "all" && (room.floor || "Ground") !== selectedFloor) {
        return false;
      }
      // Amenity filter
      if (filterAmenity === "ac" && !room.has_ac) return false;
      if (filterAmenity === "bath" && !room.has_attached_bath) return false;
      if (filterAmenity === "balcony" && !room.has_balcony) return false;
      // Sharing filter
      if (filterSharing !== "all" && room.capacity !== filterSharing) return false;
      // Search
      if (roomSearch.trim() && !room.number.toLowerCase().includes(roomSearch.toLowerCase().trim())) {
        return false;
      }

      return true;
    });
  }, [propertyGrid, selectedFloor, filterAmenity, filterSharing, roomSearch]);

  const totalVacantInProp = propertyGrid?.counts?.vacant ?? 0;

  if (loading) {
    return (
      <div className="space-y-3 p-4 bg-slate-50/50 rounded-2xl border border-line animate-pulse">
        <div className="h-8 bg-slate-200 rounded-xl w-1/3" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="h-32 bg-slate-200 rounded-xl" />
          <div className="h-32 bg-slate-200 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!propertyGrid) {
    return (
      <div className="p-6 text-center text-xs text-ink-3 bg-slate-50 rounded-2xl border border-line">
        Select a property above to view the systematic floor map and room bed availability.
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl bg-bg/40 p-4 border border-line">
      {/* Header with Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 rounded-lg bg-accent/10 text-accent flex items-center justify-center font-bold text-xs">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-ink flex items-center gap-2">
              <span>Interactive Floor &amp; Bed Matrix</span>
              <span className="bg-emerald-100 text-emerald-800 text-[10px] px-2 py-0.5 rounded-full font-bold">
                {totalVacantInProp} Vacant Beds
              </span>
            </h3>
            <p className="text-[11px] text-ink-3">Select an available vacant bed below.</p>
          </div>
        </div>

        {/* Room Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-ink-3 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={roomSearch}
            onChange={(e) => setRoomSearch(e.target.value)}
            placeholder="Search room no..."
            className="pl-8 pr-3 py-1 bg-surface border border-line rounded-lg text-xs text-ink w-full sm:w-36 outline-none focus:border-accent"
          />
        </div>
      </div>

      {/* 1. Floor Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
        <button
          type="button"
          onClick={() => setSelectedFloor("all")}
          className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition flex items-center gap-1.5 ${
            selectedFloor === "all"
              ? "bg-accent text-white shadow-xs"
              : "bg-surface border border-line text-ink-2 hover:text-ink"
          }`}
        >
          <span>All Floors</span>
          <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
            selectedFloor === "all" ? "bg-white/25 text-white" : "bg-bg text-ink-3"
          }`}>
            {totalVacantInProp}
          </span>
        </button>

        {floors.map((fl) => {
          const count = floorVacantCounts.get(fl) || 0;
          return (
            <button
              key={fl}
              type="button"
              onClick={() => setSelectedFloor(fl)}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition flex items-center gap-1.5 ${
                selectedFloor === fl
                  ? "bg-accent text-white shadow-xs"
                  : "bg-surface border border-line text-ink-2 hover:text-ink"
              }`}
            >
              <span>{fl.includes("Floor") ? fl : `${fl} Floor`}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                selectedFloor === fl ? "bg-white/25 text-white" : "bg-bg text-ink-3"
              }`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* 2. Amenity & Sharing Filters */}
      <div className="flex flex-wrap items-center gap-2 text-[11px] pt-1">
        <span className="text-ink-3 font-semibold">Filter:</span>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setFilterAmenity("all")}
            className={`px-2.5 py-1 rounded-lg font-medium transition ${
              filterAmenity === "all" ? "bg-slate-900 text-white" : "bg-surface border border-line text-ink-3 hover:text-ink"
            }`}
          >
            All Types
          </button>
          <button
            type="button"
            onClick={() => setFilterAmenity(filterAmenity === "ac" ? "all" : "ac")}
            className={`px-2.5 py-1 rounded-lg font-medium transition flex items-center gap-1 ${
              filterAmenity === "ac" ? "bg-blue-600 text-white" : "bg-surface border border-line text-ink-3 hover:text-ink"
            }`}
          >
            <Wind className="w-3 h-3 text-cyan-400" />
            <span>AC Only ❄️</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterAmenity(filterAmenity === "bath" ? "all" : "bath")}
            className={`px-2.5 py-1 rounded-lg font-medium transition flex items-center gap-1 ${
              filterAmenity === "bath" ? "bg-indigo-600 text-white" : "bg-surface border border-line text-ink-3 hover:text-ink"
            }`}
          >
            <Bath className="w-3 h-3 text-indigo-200" />
            <span>Attached Bath 🚿</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterAmenity(filterAmenity === "balcony" ? "all" : "balcony")}
            className={`px-2.5 py-1 rounded-lg font-medium transition flex items-center gap-1 ${
              filterAmenity === "balcony" ? "bg-emerald-600 text-white" : "bg-surface border border-line text-ink-3 hover:text-ink"
            }`}
          >
            <Sun className="w-3 h-3 text-emerald-200" />
            <span>Balcony 🌿</span>
          </button>
        </div>

        <div className="h-3 w-px bg-line mx-1 hidden sm:block" />

        {/* Sharing Type Chips */}
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setFilterSharing(filterSharing === 1 ? "all" : 1)}
            className={`px-2 py-1 rounded-lg font-medium transition ${
              filterSharing === 1 ? "bg-purple-600 text-white" : "bg-surface border border-line text-ink-3 hover:text-ink"
            }`}
          >
            Single
          </button>
          <button
            type="button"
            onClick={() => setFilterSharing(filterSharing === 2 ? "all" : 2)}
            className={`px-2 py-1 rounded-lg font-medium transition ${
              filterSharing === 2 ? "bg-purple-600 text-white" : "bg-surface border border-line text-ink-3 hover:text-ink"
            }`}
          >
            2-Sharing
          </button>
          <button
            type="button"
            onClick={() => setFilterSharing(filterSharing === 3 ? "all" : 3)}
            className={`px-2 py-1 rounded-lg font-medium transition ${
              filterSharing === 3 ? "bg-purple-600 text-white" : "bg-surface border border-line text-ink-3 hover:text-ink"
            }`}
          >
            3-Sharing
          </button>
        </div>
      </div>

      {/* 3. Rooms & Bed Matrix Grid */}
      {filteredRooms.length === 0 ? (
        <div className="p-6 text-center text-xs text-ink-3 bg-surface rounded-xl border border-line">
          No rooms found matching the selected floor or filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
          {filteredRooms.map((room) => {
            const vacantBeds = room.beds.filter((b) => b.status === "vacant");
            const hasSelection = room.beds.some((b) => b.id === selectedBedId);

            return (
              <div
                key={room.id}
                className={`p-3 rounded-2xl bg-surface border transition space-y-2.5 ${
                  hasSelection
                    ? "border-accent ring-2 ring-accent/20 shadow-sm bg-accent-soft/10"
                    : "border-line hover:border-slate-300"
                }`}
              >
                {/* Room Top Header */}
                <div className="flex items-start justify-between gap-1">
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-xs text-ink">
                      <span className="font-extrabold text-sm">Room {room.number}</span>
                      <span className="text-[10px] text-ink-3 font-normal">
                        ({room.floor || "Ground"})
                      </span>
                    </div>
                    <div className="text-[10px] text-ink-3 font-medium flex items-center gap-1 mt-0.5">
                      <Users className="w-3 h-3" />
                      <span>
                        {room.capacity === 1
                          ? "Single Room"
                          : `${room.capacity}-Sharing`}
                      </span>
                      <span>·</span>
                      <span className="font-bold text-ink font-mono">
                        {formatMoney(room.default_rate_paise)}/mo
                      </span>
                    </div>
                  </div>

                  {/* Amenity Badges */}
                  <div className="flex flex-wrap gap-1 justify-end">
                    {room.has_ac && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-50 text-cyan-800 border border-cyan-200 font-bold" title="AC Room">
                        ❄️ AC
                      </span>
                    )}
                    {room.has_attached_bath && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold" title="Attached Bathroom">
                        🚿 Bath
                      </span>
                    )}
                    {room.has_balcony && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold" title="Private Balcony">
                        🌿 Balcony
                      </span>
                    )}
                  </div>
                </div>

                {/* Bed Selection Chips */}
                <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-line/60">
                  {room.beds.map((bed) => {
                    const isSelected = bed.id === selectedBedId;
                    const isVacant = bed.status === "vacant";
                    const isOccupied = bed.status === "occupied";
                    const isNotice = bed.status === "notice";
                    const isBlocked = bed.status === "blocked";

                    if (isVacant) {
                      return (
                        <button
                          key={bed.id}
                          type="button"
                          onClick={() =>
                            onSelectBed({
                              bedId: bed.id,
                              roomId: room.id,
                              roomNumber: room.number,
                              bedLabel: bed.label,
                              defaultRatePaise: room.default_rate_paise,
                              floor: room.floor || "Ground",
                              hasAc: room.has_ac,
                              hasAttachedBath: room.has_attached_bath,
                              hasBalcony: room.has_balcony,
                              capacity: room.capacity,
                            })
                          }
                          className={`p-2 rounded-xl text-left border transition relative flex items-center justify-between ${
                            isSelected
                              ? "bg-accent text-white border-accent shadow-xs ring-2 ring-accent/30 font-bold"
                              : "bg-emerald-50/60 border-emerald-300 text-emerald-950 hover:bg-emerald-100 hover:border-emerald-400 font-semibold"
                          }`}
                        >
                          <div className="space-y-0.5">
                            <div className="text-[11px] leading-tight flex items-center gap-1">
                              <span className={`h-2 w-2 rounded-full ${isSelected ? "bg-white" : "bg-emerald-500"}`} />
                              <span>{bed.label}</span>
                            </div>
                            <div className={`text-[9px] ${isSelected ? "text-white/80" : "text-emerald-700"}`}>
                              🟢 Available
                            </div>
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                        </button>
                      );
                    }

                    // Disabled Non-Vacant Beds with Roommate Info
                    return (
                      <div
                        key={bed.id}
                        className={`p-2 rounded-xl border text-left cursor-not-allowed opacity-80 ${
                          isOccupied
                            ? "bg-slate-100/80 border-slate-200 text-slate-700"
                            : isNotice
                            ? "bg-amber-50/80 border-amber-200 text-amber-800"
                            : "bg-slate-200/60 border-slate-300 text-slate-500"
                        }`}
                        title={
                          isOccupied
                            ? `Occupied by ${bed.tenant_name || "Resident"}`
                            : isNotice
                            ? "Notice Served"
                            : "Blocked for maintenance"
                        }
                      >
                        <div className="text-[11px] font-medium leading-tight flex items-center gap-1">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isOccupied ? "bg-red-500" : isNotice ? "bg-amber-500" : "bg-slate-400"
                            }`}
                          />
                          <span className="truncate">{bed.label}</span>
                        </div>
                        <div className="text-[9px] text-ink-3 truncate mt-0.5">
                          {isOccupied && (bed.tenant_name ? `👤 ${bed.tenant_name}` : "🔴 Occupied")}
                          {isNotice && "🟡 Notice Served"}
                          {isBlocked && "⚪ Blocked"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
