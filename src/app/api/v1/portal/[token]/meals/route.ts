/**
 * GET/POST /api/v1/portal/[token]/meals — tenant food hub & 1-click opt-out.
 */
import { z } from "zod";
import { and, eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { bed, mealAttendance, mealMenu, property, room, tenancy } from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

const MealTypes = ["breakfast", "lunch", "snacks", "dinner"] as const;

function isMealPastCutoff(mealType: string, dateStr: string): boolean {
  const now = new Date();
  const todayStr = now.toISOString().split("T")[0];

  // If viewing a past date, it's past cutoff
  if (dateStr < todayStr) return true;
  // If viewing a future date, not past cutoff
  if (dateStr > todayStr) return false;

  const currentHour = now.getHours();
  const currentMinutes = now.getMinutes();
  const currentTimeVal = currentHour * 60 + currentMinutes;

  switch (mealType) {
    case "breakfast":
      // Breakfast cutoff is 10:00 PM previous day (or 7:00 AM same day)
      return currentTimeVal > 7 * 60;
    case "lunch":
      // Lunch cutoff is 9:30 AM
      return currentTimeVal > 9 * 60 + 30;
    case "snacks":
      // Snacks cutoff is 3:30 PM
      return currentTimeVal > 15 * 60 + 30;
    case "dinner":
      // Dinner cutoff is 5:30 PM
      return currentTimeVal > 17 * 60 + 30;
    default:
      return false;
  }
}

export const GET = handle(async ({ params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);

  // Find property ID for this tenancy
  const [b] = await adminDb.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = b ? await adminDb.select().from(room).where(eq(room.id, b.roomId)).limit(1) : [];
  const [p] = r ? await adminDb.select().from(property).where(eq(property.id, r.propertyId)).limit(1) : [];
  const propertyId = r?.propertyId;

  if (p && !p.hasMeals) {
    return json({
      enabled: false,
      message: "Meal & mess services are not enabled for this PG property.",
      today_meals: [],
      weekly_menu: [],
    });
  }

  const now = new Date();
  const todayStr = now.toISOString().split("T")[0];
  const dayOfWeek = now.getDay();

  // Fetch menu
  const menuRows = await adminDb
    .select()
    .from(mealMenu)
    .where(and(eq(mealMenu.orgId, tc.orgId), eq(mealMenu.propertyId, propertyId)));

  // Fetch today's attendance for this tenant
  const attendanceRows = await adminDb
    .select()
    .from(mealAttendance)
    .where(
      and(
        eq(mealAttendance.tenancyId, tc.id),
        eq(mealAttendance.date, todayStr)
      )
    );

  const cutoffLabels: Record<string, string> = {
    breakfast: "Cutoff: 07:00 AM",
    lunch: "Cutoff: 09:30 AM",
    snacks: "Cutoff: 03:30 PM",
    dinner: "Cutoff: 05:30 PM",
  };

  const mealLabels: Record<string, string> = {
    breakfast: "Breakfast",
    lunch: "Lunch",
    snacks: "Evening Snacks",
    dinner: "Dinner",
  };

  const todayMeals = MealTypes.map((mType) => {
    const menuItem = menuRows.find((m) => m.dayOfWeek === dayOfWeek && m.mealType === mType);
    const att = attendanceRows.find((a) => a.mealType === mType);
    const pastCutoff = isMealPastCutoff(mType, todayStr);

    return {
      meal_type: mType,
      label: mealLabels[mType],
      items: menuItem?.items || "Regular home-style meal",
      is_special: menuItem?.isSpecial || false,
      cutoff_time: cutoffLabels[mType],
      is_past_cutoff: pastCutoff,
      opt_out: att?.optOut || false,
      guest_count: att?.guestCount || 0,
    };
  });

  return json({
    date: todayStr,
    day_of_week: dayOfWeek,
    today_meals: todayMeals,
    weekly_menu: menuRows.map((m) => ({
      id: m.id,
      day_of_week: m.dayOfWeek,
      meal_type: m.mealType,
      items: m.items,
      is_special: m.isSpecial,
    })),
  });
});

const OptOutSchema = z.object({
  meal_type: z.enum(["breakfast", "lunch", "snacks", "dinner"]),
  opt_out: z.boolean(),
  guest_count: z.number().int().min(0).max(5).default(0),
  notes: z.string().max(200).optional(),
});

export const POST = handle(async ({ req, params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const body = await parseBody(req, OptOutSchema);

  const now = new Date();
  const todayStr = now.toISOString().split("T")[0];

  if (isMealPastCutoff(body.meal_type, todayStr)) {
    throw BadRequest(
      `Cutoff time for ${body.meal_type} has passed for today. Please contact your mess manager directly.`
    );
  }

  // Find property ID
  const [b] = await adminDb.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = b ? await adminDb.select().from(room).where(eq(room.id, b.roomId)).limit(1) : [];
  const [p] = r ? await adminDb.select().from(property).where(eq(property.id, r.propertyId)).limit(1) : [];
  if (p && !p.hasMeals) {
    throw BadRequest("Meal and mess services are disabled for this property.");
  }
  const propertyId = r.propertyId;

  // Check if attendance entry already exists
  const [existing] = await adminDb
    .select()
    .from(mealAttendance)
    .where(
      and(
        eq(mealAttendance.tenancyId, tc.id),
        eq(mealAttendance.date, todayStr),
        eq(mealAttendance.mealType, body.meal_type)
      )
    )
    .limit(1);

  if (existing) {
    const [updated] = await adminDb
      .update(mealAttendance)
      .set({
        optOut: body.opt_out,
        guestCount: body.guest_count,
        notes: body.notes,
        updatedAt: new Date(),
      })
      .where(eq(mealAttendance.id, existing.id))
      .returning();
    return json(updated);
  } else {
    const [inserted] = await adminDb
      .insert(mealAttendance)
      .values({
        orgId: tc.orgId,
        propertyId,
        tenancyId: tc.id,
        date: todayStr,
        mealType: body.meal_type,
        optOut: body.opt_out,
        guestCount: body.guest_count,
        notes: body.notes,
      })
      .returning();
    return json(inserted, 201);
  }
});
