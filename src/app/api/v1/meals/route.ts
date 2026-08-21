/**
 * GET/PUT /api/v1/meals — weekly menu and live kitchen headcounts.
 */
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";

import { mealAttendance, mealMenu, property, tenancy } from "@/lib/server/db/schema";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { isManager } from "@/lib/server/rbac/principal";

export const runtime = "nodejs";

const DEFAULT_WEEKLY_MENU: Record<number, Record<string, string>> = {
  0: { // Sunday
    breakfast: "Puri Bhaji, Halwa, Chai & Coffee",
    lunch: "Special Paneer Butter Masala, Veg Pulao, Dal Tadka, Roti, Gulab Jamun",
    snacks: "Samosa & Masala Chai",
    dinner: "Veg Biryani, Raita, Dal Fry, Chapatis",
  },
  1: { // Monday
    breakfast: "Poha, Boiled Eggs / Sprouts, Chai & Coffee",
    lunch: "Rajma Masala, Steamed Basmati Rice, Seasonal Veg, Phulkas, Curd",
    snacks: "Biscuits, Mathri & Tea",
    dinner: "Aloo Gobhi, Mix Dal, Fresh Phulkas, Rice, Salad",
  },
  2: { // Tuesday
    breakfast: "Idli Sambar, Coconut Chutney, Filter Coffee / Chai",
    lunch: "Chole Bhature / Rice, Jeera Aloo, Cucumber Raita",
    snacks: "Veg Puff & Tea",
    dinner: "Matar Paneer, Yellow Dal, Phulkas, Rice, Kheer",
  },
  3: { // Wednesday
    breakfast: "Aloo Paratha with Curd & Pickle, Tea / Coffee",
    lunch: "Egg Curry / Kadai Paneer, Steamed Rice, Tawa Roti, Salad",
    snacks: "Poha Chivda & Tea",
    dinner: "Mix Veg Curry, Dal Makhani, Phulkas, Jeera Rice",
  },
  4: { // Thursday
    breakfast: "Upma, Kesari Bath, Chutney, Tea / Coffee",
    lunch: "Kadhi Pakora, Steamed Rice, Aloo Bhindi, Phulkas, Papad",
    snacks: "Rusks, Biscuits & Ginger Chai",
    dinner: "Soyabean Curry, Dal Tadka, Phulkas, Steamed Rice",
  },
  5: { // Friday
    breakfast: "Methi / Plain Thepla, Mint Chutney, Chai & Coffee",
    lunch: "Dal Palak, Aloo Shimla Mirch, Steamed Rice, Phulkas, Boondi Raita",
    snacks: "Bread Pakora & Green Chutney, Tea",
    dinner: "Paneer Bhurji / Veg Korma, Dal Fry, Hot Rotis, Rice",
  },
  6: { // Saturday
    breakfast: "Masala Dosa, Sambar, Coconut Chutney, Filter Coffee",
    lunch: "Dal Khichdi, Gujarati Kadhi, Begun Bhaja / Papad, Pickle",
    snacks: "Bhel Puri / Sev Puri & Tea",
    dinner: "Pav Bhaji with Butter Pavs, Pulao, Sweet",
  },
};

const MealTypes = ["breakfast", "lunch", "snacks", "dinner"] as const;

export const GET = orgRoute("meals:read", async ({ req, principal, tx }) => {
  const url = new URL(req.url);
  let propertyId = url.searchParams.get("property_id") || null;
  const dateStr = url.searchParams.get("date") || new Date().toISOString().split("T")[0];

  if (isManager(principal)) {
    if (!propertyId) propertyId = principal.propertyId;
    assertPropertyAccess(principal, propertyId!);
  }

  if (!propertyId) {
    // Pick the first property in org
    const [firstProp] = await tx
      .select({ id: property.id })
      .from(property)
      .where(and(eq(property.orgId, principal.orgId!), eq(property.isArchived, false)))
      .limit(1);
    if (!firstProp) {
      return json({ property_id: null, menu: [], headcounts: [], total_residents: 0 });
    }
    propertyId = firstProp.id;
  }

  // 1. Fetch menu for this property
  const existingMenu = await tx
    .select()
    .from(mealMenu)
    .where(and(eq(mealMenu.orgId, principal.orgId!), eq(mealMenu.propertyId, propertyId)));

  // If no menu set up yet, seed default weekly menu
  let menuList = existingMenu;
  if (existingMenu.length === 0) {
    const toInsert = [];
    for (let day = 0; day <= 6; day++) {
      for (const mType of MealTypes) {
        toInsert.push({
          orgId: principal.orgId!,
          propertyId,
          dayOfWeek: day,
          mealType: mType,
          items: DEFAULT_WEEKLY_MENU[day]?.[mType] || "Standard nutritious meal",
          isSpecial: day === 0 || mType === "lunch" && day === 2,
        });
      }
    }
    menuList = await tx.insert(mealMenu).values(toInsert).returning();
  }

  // 2. Count active residents in this property
  const [residentCountRow] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(tenancy)
    .innerJoin(property, eq(tenancy.orgId, property.orgId))
    .where(
      and(
        eq(tenancy.orgId, principal.orgId!),
        eq(tenancy.status, "active"),
      )
    );

  const totalResidents = residentCountRow?.count ?? 0;

  // 3. Query meal attendance overrides for this date
  const attendanceRecords = await tx
    .select()
    .from(mealAttendance)
    .where(
      and(
        eq(mealAttendance.orgId, principal.orgId!),
        eq(mealAttendance.propertyId, propertyId),
        eq(mealAttendance.date, dateStr)
      )
    );

  const targetDate = new Date(dateStr);
  const dayOfWeek = targetDate.getDay();

  const cutoffTimes: Record<string, string> = {
    breakfast: "10:00 PM (prev day)",
    lunch: "09:00 AM",
    snacks: "03:00 PM",
    dinner: "05:00 PM",
  };

  const mealLabels: Record<string, string> = {
    breakfast: "Breakfast",
    lunch: "Lunch",
    snacks: "Evening Snacks",
    dinner: "Dinner",
  };

  const headcounts = MealTypes.map((mType) => {
    const records = attendanceRecords.filter((a) => a.mealType === mType);
    const optOuts = records.filter((a) => a.optOut).length;
    const guests = records.reduce((acc, a) => acc + (a.guestCount || 0), 0);
    const expectedPlates = Math.max(0, totalResidents - optOuts + guests);

    const menuItem = menuList.find((m) => m.dayOfWeek === dayOfWeek && m.mealType === mType);

    return {
      meal_type: mType,
      label: mealLabels[mType],
      cutoff_time: cutoffTimes[mType],
      total_residents: totalResidents,
      opt_outs: optOuts,
      guests,
      expected_plates: expectedPlates,
      menu_items: menuItem?.items || "Standard meal",
      is_special: menuItem?.isSpecial || false,
    };
  });

  const [targetProp] = await tx
    .select()
    .from(property)
    .where(and(eq(property.orgId, principal.orgId!), eq(property.id, propertyId)))
    .limit(1);

  return json({
    property_id: propertyId,
    has_meals: targetProp?.hasMeals ?? true,
    date: dateStr,
    day_of_week: dayOfWeek,
    total_residents: totalResidents,
    headcounts,
    menu: menuList.map((m) => ({
      id: m.id,
      property_id: m.propertyId,
      day_of_week: m.dayOfWeek,
      meal_type: m.mealType,
      items: m.items,
      is_special: m.isSpecial,
    })),
  });
});

const MenuUpdateSchema = z.object({
  property_id: z.string().uuid(),
  day_of_week: z.number().int().min(0).max(6),
  meal_type: z.enum(["breakfast", "lunch", "snacks", "dinner"]),
  items: z.string().min(1).max(500),
  is_special: z.boolean().default(false),
});

export const PUT = orgRoute("meals:update", async ({ req, principal, tx }) => {
  const body = await parseBody(req, MenuUpdateSchema);

  if (isManager(principal)) {
    assertPropertyAccess(principal, body.property_id);
  }

  // Upsert meal menu slot
  const [existing] = await tx
    .select()
    .from(mealMenu)
    .where(
      and(
        eq(mealMenu.orgId, principal.orgId!),
        eq(mealMenu.propertyId, body.property_id),
        eq(mealMenu.dayOfWeek, body.day_of_week),
        eq(mealMenu.mealType, body.meal_type)
      )
    )
    .limit(1);

  if (existing) {
    const [updated] = await tx
      .update(mealMenu)
      .set({
        items: body.items,
        isSpecial: body.is_special,
        updatedAt: new Date(),
      })
      .where(eq(mealMenu.id, existing.id))
      .returning();
    return json(updated);
  } else {
    const [inserted] = await tx
      .insert(mealMenu)
      .values({
        orgId: principal.orgId!,
        propertyId: body.property_id,
        dayOfWeek: body.day_of_week,
        mealType: body.meal_type,
        items: body.items,
        isSpecial: body.is_special,
      })
      .returning();
    return json(inserted, 201);
  }
});
