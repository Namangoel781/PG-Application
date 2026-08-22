/** POST /api/v1/tenants/bookings — create a tenancy (books a vacant bed) with monthly or short-term support. */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { bed, depositEntry, invoice, room, tenancy, tenant } from "@/lib/server/db/schema";
import { generateMagicToken } from "@/lib/server/auth/jwt";
import { loadProperty } from "@/lib/server/domain/property";
import { tenancyRead } from "@/lib/server/domain/tenant";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";
import { logAndPrepareWhatsApp } from "@/lib/server/services/whatsapp";

export const runtime = "nodejs";

const TenancyCreate = z.object({
  tenant_id: z.string().uuid(),
  bed_id: z.string().uuid(),
  agreed_rent_paise: z.number().int().positive(),
  deposit_paise: z.number().int().min(0).default(0),
  join_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  prorata_mode: z.enum(["actual_days", "thirty_day"]).default("actual_days"),
  // Short-Term Stay Fields (1 to N Days)
  stay_type: z.enum(["monthly", "short_term"]).default("monthly"),
  daily_rate_paise: z.number().int().min(0).default(0),
  total_days: z.number().int().min(1).nullish(),
  check_in_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  check_out_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  includes_meals: z.boolean().default(true),
});

export const POST = orgRoute("bookings:create", async ({ req, principal, tx }) => {
  const body = await parseBody(req, TenancyCreate);

  const [t] = await tx.select().from(tenant).where(eq(tenant.id, body.tenant_id)).limit(1);
  if (!t) throw NotFound("Tenant not found");

  const [b] = await tx.select().from(bed).where(eq(bed.id, body.bed_id)).limit(1);
  if (!b) throw NotFound("Bed not found");

  const [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);
  const prop = await loadProperty(tx, principal, r.propertyId); // org wall + manager scope

  if (b.status !== "vacant") throw BadRequest(`Bed ${b.label} is currently ${b.status}`);

  const checkIn = body.check_in_date || body.join_date;
  const checkOut = body.check_out_date || null;

  const [tc] = await tx
    .insert(tenancy)
    .values({
      orgId: principal.orgId!,
      tenantId: body.tenant_id,
      bedId: body.bed_id,
      agreedRentPaise: body.agreed_rent_paise,
      depositPaise: body.deposit_paise,
      joinDate: checkIn,
      stayType: body.stay_type,
      dailyRatePaise: body.daily_rate_paise,
      totalDays: body.total_days ?? (body.stay_type === "short_term" ? 1 : null),
      checkInDate: checkIn,
      checkOutDate: checkOut,
      includesMeals: body.includes_meals,
      prorataMode: body.prorata_mode,
      status: "active",
      magicToken: generateMagicToken(),
    })
    .returning();

  await tx.update(bed).set({ status: "occupied" }).where(eq(bed.id, b.id));

  if (body.deposit_paise > 0) {
    await tx.insert(depositEntry).values({
      orgId: principal.orgId!,
      tenancyId: tc.id,
      entryType: "collected",
      amountPaise: body.deposit_paise,
      note: body.stay_type === "short_term" ? "Short-Term Security Token" : "Security Deposit Paid",
      authorUserId: principal.userId,
    });
  }

  // If Short-Term stay (1 to N days), generate upfront all-inclusive stay invoice
  if (body.stay_type === "short_term") {
    const invNumber = `INV-ST-${Date.now().toString().slice(-6)}`;
    const periodMonth = checkIn.slice(0, 7);
    const lineItems = [
      {
        label: `Short-Term Stay (${body.total_days || 1} Days: ${checkIn} to ${checkOut || checkIn})`,
        amount_paise: body.agreed_rent_paise,
        note: `Rate: ₹${((body.daily_rate_paise || 0) / 100).toFixed(0)}/day · Includes meals: ${body.includes_meals ? "Yes" : "No"}`,
      },
    ];

    await tx.insert(invoice).values({
      orgId: principal.orgId!,
      tenancyId: tc.id,
      number: invNumber,
      periodMonth,
      lineItems,
      amountPaise: body.agreed_rent_paise,
      dueDate: checkIn,
      status: "sent",
      sentAt: new Date(),
    });
  }

  // Send WhatsApp Welcome Message
  if (t.phone) {
    const portalUrl = `${process.env.APP_URL || "http://localhost:3000"}/portal/${tc.magicToken}`;
    await logAndPrepareWhatsApp(tx, principal.orgId!, {
      eventType: "welcome",
      recipientName: t.fullName,
      recipientPhone: t.phone,
      variables: {
        name: t.fullName,
        property_name: prop.name,
        room: r.number,
        bed: b.label,
        stay_type: body.stay_type === "short_term" ? `Short-Term (${body.total_days || 1} Days)` : "Monthly",
        link: portalUrl,
      },
      metadata: {
        tenancy_id: tc.id,
        stay_type: body.stay_type,
        check_in: checkIn,
        check_out: checkOut,
      },
    });
  }

  await recordAudit(tx, principal, "booking.create", "tenancy", tc.id, null, {
    bed_id: body.bed_id,
    stay_type: body.stay_type,
    agreed_rent_paise: body.agreed_rent_paise,
    deposit_paise: body.deposit_paise,
    total_days: body.total_days,
  });

  return json(tenancyRead(tc), 201);
});
