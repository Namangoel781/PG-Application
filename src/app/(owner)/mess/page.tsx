"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Property, MealMenuItem, MealHeadcountItem, MealType } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, Select, TextInput } from "@/components/ui/Field";
import { Skeleton, EmptyState } from "@/components/ui/Misc";
import { useToast } from "@/components/ui/Toast";
import { openWhatsApp } from "@/lib/whatsapp";
import { WhatsAppIcon } from "@/components/ui/Icons";

const DAYS_OF_WEEK = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const MEAL_ICONS: Record<string, string> = {
  breakfast: "🍳",
  lunch: "🍛",
  snacks: "☕",
  dinner: "🍲",
};

interface MealsResponse {
  property_id: string;
  date: string;
  day_of_week: number;
  total_residents: number;
  headcounts: MealHeadcountItem[];
  menu: MealMenuItem[];
}

export default function MessManagementPage() {
  const { me } = useAuth();
  const qc = useQueryClient();
  const { push } = useToast();
  const isManager = me?.role === "property_manager";

  const [selectedPropertyId, setSelectedPropertyId] = useState("");
  const [selectedDate, setSelectedDate] = useState(
    () => new Date().toISOString().split("T")[0]
  );
  const [activeDayTab, setActiveDayTab] = useState(new Date().getDay());

  // Edit Modal State
  const [editOpen, setEditOpen] = useState(false);
  const [editingMeal, setEditingMeal] = useState<{
    day_of_week: number;
    meal_type: MealType;
    items: string;
    is_special: boolean;
  } | null>(null);

  // Fetch properties
  const { data: properties } = useQuery({
    queryKey: ["properties"],
    queryFn: () => api<Property[]>("/properties"),
  });

  // Effective property id
  const propId = selectedPropertyId || (properties && properties[0]?.id) || "";
  const activeProp = properties?.find((p) => p.id === propId);
  const isMealsEnabled = activeProp ? activeProp.has_meals !== false : true;

  // 1-Click Enable Meals Mutation
  const enableMealsMutation = useMutation({
    mutationFn: () =>
      api(`/properties/${propId}`, {
        method: "PATCH",
        body: { has_meals: true },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["properties"] });
      qc.invalidateQueries({ queryKey: ["mess-data"] });
      push("Meal & Mess management enabled for this property!");
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  // Fetch mess data
  const { data: messData, isLoading } = useQuery({
    queryKey: ["mess-data", propId, selectedDate],
    queryFn: () => {
      const params = new URLSearchParams();
      if (propId) params.append("property_id", propId);
      if (selectedDate) params.append("date", selectedDate);
      return api<MealsResponse>(`/meals?${params.toString()}`);
    },
    enabled: !!propId || isManager,
  });

  // Update Menu Slot Mutation
  const updateMenuMutation = useMutation({
    mutationFn: (payload: {
      property_id: string;
      day_of_week: number;
      meal_type: string;
      items: string;
      is_special: boolean;
    }) =>
      api("/meals", {
        method: "PUT",
        body: payload,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mess-data"] });
      push("Meal menu updated successfully!");
      setEditOpen(false);
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  const handleEditClick = (day: number, mealType: MealType) => {
    const existing = messData?.menu.find(
      (m) => m.day_of_week === day && m.meal_type === mealType
    );
    setEditingMeal({
      day_of_week: day,
      meal_type: mealType,
      items: existing?.items || "",
      is_special: existing?.is_special || false,
    });
    setEditOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink flex items-center gap-2">
            <span>🍽️</span> Mess &amp; Meal Operations
          </h1>
          <p className="text-sm text-ink-2">
            Weekly menu planner, daily live kitchen headcounts, and food wastage prevention.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!isManager && properties && properties.length > 1 && (
            <div className="w-48">
              <Select
                value={propId}
                onChange={(e) => setSelectedPropertyId(e.target.value)}
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="w-40">
            <TextInput
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                const d = new Date(e.target.value);
                if (!isNaN(d.getDay())) setActiveDayTab(d.getDay());
              }}
            />
          </div>
        </div>
      </div>

      {/* Feature Disabled Notification Banner */}
      {!isMealsEnabled && (
        <Card className="p-4 bg-amber-50/80 border-amber-200 text-amber-950 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="text-xl">⚠️</span>
            <div>
              <div className="text-sm font-bold">
                Mess &amp; Meal Services are currently disabled for {activeProp?.name ?? "this property"}
              </div>
              <p className="text-xs text-amber-800 mt-0.5">
                Residents cannot view daily menus or submit meal opt-outs in their portal. You can enable this module at any time.
              </p>
            </div>
          </div>
          {!isManager && (
            <Button
              variant="primary"
              size="sm"
              className="shrink-0 bg-amber-700 hover:bg-amber-800 text-white"
              onClick={() => enableMealsMutation.mutate()}
              loading={enableMealsMutation.isPending}
            >
              🍽️ Enable Mess for this PG
            </Button>
          )}
        </Card>
      )}

      {/* Live Headcount Section */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-ink-2">
            Live Kitchen Headcount · {new Date(selectedDate).toLocaleDateString("en-IN", { weekday: "long", month: "short", day: "numeric" })}
          </h2>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-accent-deep bg-accent-soft/40 px-2.5 py-1 rounded-full">
              {messData?.total_residents ?? 0} Total Active Residents
            </span>
            <Button
              variant="secondary"
              size="sm"
              className="text-xs bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 gap-1.5"
              onClick={() => {
                const propertyName = properties?.find(p => p.id === propId)?.name || "PG";
                const menuSummary = messData?.headcounts.map(h => `${MEAL_ICONS[h.meal_type]} *${h.label}*: ${h.menu_items}`).join("\n") || "Menu not set";
                const msg = `🍽️ *Today's Special Food Menu at ${propertyName}* (${new Date(selectedDate).toLocaleDateString("en-IN")}):\n\n${menuSummary}\n\n👉 Need to opt out or request guest plates? Login to your Resident Portal.`;
                openWhatsApp("", msg);
              }}
              title="Broadcast today's food menu on WhatsApp"
            >
              <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-600" />
              <span>Broadcast Menu on WhatsApp</span>
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {messData?.headcounts.map((h) => (
              <Card key={h.meal_type} className="p-4 relative overflow-hidden border border-line hover:border-accent/50 transition">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">{MEAL_ICONS[h.meal_type]}</span>
                    <span className="font-bold text-ink">{h.label}</span>
                  </div>
                  {h.is_special && (
                    <span className="text-[10px] uppercase font-extrabold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                      Special
                    </span>
                  )}
                </div>

                <div className="mt-3 flex items-baseline justify-between">
                  <div>
                    <div className="font-mono text-3xl font-extrabold text-ink">
                      {h.expected_plates}
                    </div>
                    <div className="text-[11px] font-semibold text-ink-3">Plates to Prepare</div>
                  </div>

                  <div className="text-right text-xs space-y-0.5">
                    <div className="text-crit-text font-medium">-{h.opt_outs} opted out</div>
                    {h.guests > 0 && <div className="text-good-text font-medium">+{h.guests} guests</div>}
                  </div>
                </div>

                <div className="mt-3 pt-2 border-t border-line/60 text-[11px] text-ink-2 truncate">
                  <span className="font-semibold text-ink-3">Menu: </span>
                  {h.menu_items}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Weekly Menu Planner */}
      <div className="space-y-4 pt-2">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-ink">Weekly Menu Planner</h2>
            <p className="text-xs text-ink-3">Click on any meal slot to edit the schedule &amp; food items.</p>
          </div>
        </div>

        {/* Day of Week Tabs */}
        <div className="flex overflow-x-auto gap-2 border-b border-line pb-2">
          {DAYS_OF_WEEK.map((dayName, idx) => {
            const isToday = new Date().getDay() === idx;
            const active = activeDayTab === idx;
            return (
              <button
                key={dayName}
                onClick={() => setActiveDayTab(idx)}
                className={`px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition flex items-center gap-1.5 ${
                  active
                    ? "bg-accent-deep text-white shadow-sm"
                    : "bg-surface text-ink-2 hover:bg-bg hover:text-ink border border-line"
                }`}
              >
                <span>{dayName}</span>
                {isToday && (
                  <span className={`text-[9px] px-1.5 py-0.2 rounded-full font-extrabold ${active ? "bg-white/20 text-white" : "bg-accent-soft text-accent-deep"}`}>
                    Today
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Meal Slots Grid for Active Day */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(["breakfast", "lunch", "snacks", "dinner"] as MealType[]).map((mType) => {
            const slot = messData?.menu.find(
              (m) => m.day_of_week === activeDayTab && m.meal_type === mType
            );

            return (
              <Card
                key={mType}
                className="p-4 flex flex-col justify-between border border-line hover:border-accent group transition cursor-pointer"
                onClick={() => handleEditClick(activeDayTab, mType)}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-lg">{MEAL_ICONS[mType]}</span>
                      <span className="text-xs font-bold uppercase tracking-wider text-ink-2">
                        {mType}
                      </span>
                    </div>
                    {slot?.is_special && (
                      <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded">
                        ★ Special
                      </span>
                    )}
                  </div>

                  <p className="text-sm font-medium text-ink min-h-[4rem] leading-relaxed">
                    {slot?.items || "No menu configured"}
                  </p>
                </div>

                <div className="mt-4 pt-2 border-t border-line/60 flex items-center justify-between text-xs text-accent-deep font-semibold">
                  <span>Edit slot</span>
                  <span className="group-hover:translate-x-0.5 transition-transform">→</span>
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Edit Slot Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`Edit ${editingMeal ? DAYS_OF_WEEK[editingMeal.day_of_week] : ""} ${editingMeal?.meal_type?.toUpperCase()}`}
      >
        {editingMeal && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateMenuMutation.mutate({
                property_id: propId,
                day_of_week: editingMeal.day_of_week,
                meal_type: editingMeal.meal_type,
                items: editingMeal.items,
                is_special: editingMeal.is_special,
              });
            }}
            className="space-y-4"
          >
            <Field label="Meal Items &amp; Description">
              <textarea
                rows={4}
                value={editingMeal.items}
                onChange={(e) =>
                  setEditingMeal({ ...editingMeal, items: e.target.value })
                }
                placeholder="e.g. Paneer Butter Masala, Jeera Rice, Tawa Roti, Dal Tadka, Salad"
                className="w-full rounded-lg border border-line bg-surface p-3 text-sm text-ink outline-none focus:border-accent"
                required
              />
            </Field>

            <label className="flex items-center gap-2 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={editingMeal.is_special}
                onChange={(e) =>
                  setEditingMeal({ ...editingMeal, is_special: e.target.checked })
                }
                className="h-4 w-4 rounded border-line text-accent"
              />
              <span className="text-sm font-semibold text-ink">
                Mark as Special / Feast Meal (highlights to residents)
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-3">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" loading={updateMenuMutation.isPending}>
                Save Menu
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
