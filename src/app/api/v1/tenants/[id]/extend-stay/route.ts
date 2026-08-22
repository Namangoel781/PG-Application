import { z } from "zod";
import { and, eq, desc } from "drizzle-orm";
import { tenancy, tenant, invoice, room, bed, property } from "@/lib/server/db/schema";
import { parseBody } from "@/lib/server/http/body";
import { NotFound, BadRequest, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertManagerTenantAccess, tenancyRead } from "@/lib/server/domain/tenant";
import { logAndPrepareWhatsApp } from "@/lib/server/services/whatsapp";

export const runtime = "nodejs";

const ExtendStayRequest = z.object({
  additional_days: z.number().int().min(1).max(180),
  daily_rate_paise: z.number().int().positive().optional(),
  notes: z.string().optional(),
});

export const POST = orgRoute("bookings:create", async ({ req, principal, params, tx }) => {
  const { id: tenantId } = await params;
  await assertManagerTenantAccess(tx, principal, tenantId);

  const body = await parseBody(req, ExtendStayRequest);

  // 1. Fetch active tenancy
  const [tc] = await tx
    .select()
    .from(tenancy)
    .where(and(eq(tenancy.tenantId, tenantId), eq(tenancy.status, "active")))
    .orderBy(desc(tenancy.createdAt))
    .limit(1);

  if (!tc) throw NotFound("No active tenancy found for this resident.");

  const [t] = await tx.select().from(tenant).where(eq(tenant.id, tenantId)).limit(1);
  const [b] = await tx.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);
  const [p] = await tx.select().from(property).where(eq(property.id, r.propertyId)).limit(1);

  // 2. Compute extension dates & amounts
  const currentCheckOut = tc.checkOutDate ? new Date(tc.checkOutDate) : new Date(tc.joinDate);
  const newCheckOut = new Date(currentCheckOut);
  newCheckOut.setDate(newCheckOut.getDate() + body.additional_days);
  const newCheckOutISO = newCheckOut.toISOString().slice(0, 10);

  const dailyRate = body.daily_rate_paise ?? tc.dailyRatePaise;
  const extAmountPaise = body.additional_days * dailyRate;
  const newTotalDays = (tc.totalDays || 0) + body.additional_days;

  // 3. Update Tenancy
  const [updatedTc] = await tx
    .update(tenancy)
    .set({
      stayType: "short_term",
      checkOutDate: newCheckOutISO,
      totalDays: newTotalDays,
      dailyRatePaise: dailyRate,
      agreedRentPaise: tc.agreedRentPaise + extAmountPaise,
      updatedAt: new Date(),
    })
    .where(eq(tenancy.id, tc.id))
    .returning();

  // 4. Generate Supplementary Extension Invoice
  const invNumber = `INV-EXT-${Date.now().toString().slice(-6)}`;
  const periodMonth = newCheckOutISO.slice(0, 7);
  const lineItems = [
    {
      label: `Stay Extension (+${body.additional_days} Days up to ${newCheckOutISO})`,
      amount_paise: extAmountPaise,
      note: `Rate: ₹${(dailyRate / 100).toFixed(0)}/day · ${body.notes || "Stay extension requested"}`,
    },
  ];

  const [inv] = await tx
    .insert(invoice)
    .values({
      orgId: principal.orgId!,
      tenancyId: tc.id,
      number: invNumber,
      periodMonth,
      lineItems,
      amountPaise: extAmountPaise,
      dueDate: new Date().toISOString().slice(0, 10),
      status: "sent",
      sentAt: new Date(),
    })
    .returning();

  // 5. Send WhatsApp Update to Tenant
  if (t?.phone) {
    const portalUrl = `${process.env.APP_URL || "http://localhost:3000"}/portal/${tc.magicToken}`;
    await logAndPrepareWhatsApp(tx, principal.orgId!, {
      eventType: "rent_invoice",
      recipientName: t.fullName,
      recipientPhone: t.phone,
      variables: {
        name: t.fullName,
        amount: `₹${(extAmountPaise / 100).toLocaleString("en-IN")}`,
        month: `Stay Extension (+${body.additional_days} Days)`,
        room: r.number,
        due_date: newCheckOutISO,
        link: portalUrl,
      },
      metadata: {
        tenancy_id: tc.id,
        invoice_id: inv.id,
        extended_days: body.additional_days,
        new_checkout_date: newCheckOutISO,
      },
    });
  }

  return json(
    {
      success: true,
      message: `Stay extended by ${body.additional_days} days until ${newCheckOutISO}`,
      tenancy: tenancyRead(updatedTc),
      extension_invoice: inv,
    },
    200
  );
});
