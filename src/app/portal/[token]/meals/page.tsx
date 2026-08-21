"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { TenantMealStatus, MealMenuItem, MealType } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Misc";
import { useToast } from "@/components/ui/Toast";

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

interface PortalMealsResponse {
  date: string;
  day_of_week: number;
  today_meals: TenantMealStatus[];
  weekly_menu: MealMenuItem[];
  enabled?: boolean;
  message?: string;
}

export default function PortalMealsPage() {
  const params = useParams();
  const token = params.token as string;
  const qc = useQueryClient();
  const { push } = useToast();

  const [activeTab, setActiveTab] = useState<"today" | "weekly">("today");
  const [weeklyDay, setWeeklyDay] = useState(new Date().getDay());

  const { data, isLoading } = useQuery({
    queryKey: ["portal-meals", token],
    queryFn: () => api<PortalMealsResponse>(`/portal/${token}/meals`),
  });

  const optMutation = useMutation({
    mutationFn: (payload: { meal_type: MealType; opt_out: boolean; guest_count?: number }) =>
      api(`/portal/${token}/meals`, {
        method: "POST",
        body: payload,
      }),
    onSuccess: (_, variables) => {
      qc.invalidateQueries({ queryKey: ["portal-meals", token] });
      if (variables.opt_out) {
        push(`Recorded: Skipping ${variables.meal_type} today.`);
      } else {
        push(`Recorded: You will be having ${variables.meal_type} today!`);
      }
    },
    onError: (err: Error) => push(err.message, "error"),
  });

  if (!isLoading && data && data.enabled === false) {
    return (
      <Card className="p-8 text-center space-y-3 border border-line">
        <div className="text-4xl">🍽️</div>
        <h2 className="text-lg font-bold text-ink">Mess Services Not Active</h2>
        <p className="text-xs text-ink-2 max-w-md mx-auto">
          {data.message || "Meal & mess services are not enabled for this PG. Please contact your property manager if you need meal arrangements."}
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink flex items-center gap-2">
            <span>🍽️</span> Daily Meals &amp; Mess
          </h1>
          <p className="text-xs text-ink-2">
            Check today&apos;s menu, opt out if you are eating outside, or invite a guest.
          </p>
        </div>

        {/* View toggle */}
        <div className="flex bg-surface border border-line rounded-lg p-1 self-start">
          <button
            onClick={() => setActiveTab("today")}
            className={`px-3 py-1.5 rounded-md text-xs font-bold transition ${
              activeTab === "today"
                ? "bg-accent-deep text-white shadow-sm"
                : "text-ink-2 hover:text-ink"
            }`}
          >
            Today&apos;s Meals
          </button>
          <button
            onClick={() => setActiveTab("weekly")}
            className={`px-3 py-1.5 rounded-md text-xs font-bold transition ${
              activeTab === "weekly"
                ? "bg-accent-deep text-white shadow-sm"
                : "text-ink-2 hover:text-ink"
            }`}
          >
            Full Week Menu
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : activeTab === "today" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {data?.today_meals.map((meal) => {
              const isSkipping = meal.opt_out;

              return (
                <Card
                  key={meal.meal_type}
                  className={`p-5 flex flex-col justify-between border transition-all ${
                    isSkipping
                      ? "border-neutral-200 bg-neutral-50/70 opacity-80"
                      : meal.is_special
                      ? "border-amber-300 bg-amber-50/20"
                      : "border-line bg-surface hover:border-accent/40"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-2xl">{MEAL_ICONS[meal.meal_type]}</span>
                        <div>
                          <h2 className="text-base font-bold text-ink">{meal.label}</h2>
                          <div className="text-[11px] text-ink-3">{meal.cutoff_time}</div>
                        </div>
                      </div>

                      {meal.is_past_cutoff ? (
                        <span className="text-[10px] font-bold bg-neutral-200 text-neutral-700 px-2 py-0.5 rounded-full">
                          Cutoff closed
                        </span>
                      ) : isSkipping ? (
                        <span className="text-[10px] font-bold bg-crit-bg text-crit-text px-2 py-0.5 rounded-full">
                          Skipping
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold bg-good-bg text-good-text px-2 py-0.5 rounded-full">
                          Attending
                        </span>
                      )}
                    </div>

                    <div className="mt-4 p-3 rounded-lg bg-bg/40 border border-line/40 text-sm font-medium text-ink leading-relaxed">
                      {meal.items}
                    </div>
                  </div>

                  {/* Actions footer */}
                  <div className="mt-4 pt-3 border-t border-line/60 flex items-center justify-between">
                    {meal.is_past_cutoff ? (
                      <span className="text-xs text-ink-3 italic">
                        Opt-out window closed for this session.
                      </span>
                    ) : (
                      <div className="flex items-center justify-between w-full">
                        <span className="text-xs font-semibold text-ink-2">
                          {isSkipping ? "Not eating this meal" : "Eating at mess"}
                        </span>

                        <Button
                          variant={isSkipping ? "secondary" : "destructive"}
                          size="sm"
                          loading={optMutation.isPending}
                          onClick={() =>
                            optMutation.mutate({
                              meal_type: meal.meal_type,
                              opt_out: !isSkipping,
                              guest_count: meal.guest_count,
                            })
                          }
                        >
                          {isSkipping ? "I will attend" : "Skip meal"}
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>

          <Card className="p-4 bg-accent-soft/20 border-accent/20 flex items-center gap-3">
            <span className="text-xl">💡</span>
            <p className="text-xs text-ink-2">
              <strong>Tip:</strong> Please mark your meal opt-out before the cutoff time. It directly helps our kitchen team prevent food waste and maintain top quality!
            </p>
          </Card>
        </div>
      ) : (
        /* Weekly View */
        <div className="space-y-4">
          <div className="flex overflow-x-auto gap-2 border-b border-line pb-2">
            {DAYS_OF_WEEK.map((dayName, idx) => {
              const active = weeklyDay === idx;
              return (
                <button
                  key={dayName}
                  onClick={() => setWeeklyDay(idx)}
                  className={`px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition ${
                    active
                      ? "bg-accent-deep text-white shadow-sm"
                      : "bg-surface text-ink-2 hover:bg-bg border border-line"
                  }`}
                >
                  {dayName}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(["breakfast", "lunch", "snacks", "dinner"] as MealType[]).map((mType) => {
              const slot = data?.weekly_menu.find(
                (m) => m.day_of_week === weeklyDay && m.meal_type === mType
              );

              return (
                <Card key={mType} className="p-4 border border-line">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-lg">{MEAL_ICONS[mType]}</span>
                    <span className="text-xs font-bold uppercase tracking-wider text-ink-2">
                      {mType}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-ink leading-relaxed">
                    {slot?.items || "Standard wholesome meal"}
                  </p>
                </Card>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
