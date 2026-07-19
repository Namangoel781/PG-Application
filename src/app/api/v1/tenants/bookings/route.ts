/** POST /api/v1/tenants/bookings — create a tenancy (books a vacant bed) (tenants.py::create_booking). */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { bed, depositEntry, room, tenancy, tenant } from "@/lib/server/db/schema";
import { generateMagicToken } from "@/lib/server/auth/jwt";
import { loadProperty } from "@/lib/server/domain/property";
import { tenancyRead } from "@/lib/server/domain/tenant";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const TenancyCreate = z.object({
  tenant_id: z.string().uuid(),
  bed_id: z.string().uuid(),
  agreed_rent_paise: z.number().int().positive(),
  deposit_paise: z.number().int().min(0).default(0),
  join_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  prorata_mode: z.enum(["actual_days", "thirty_day"]).default("actual_days"),
});

export const POST = orgRoute("bookings:create", async ({ req, principal, tx }) => {
  const body = await parseBody(req, TenancyCreate);

  const [t] = await tx.select().from(tenant).where(eq(tenant.id, body.tenant_id)).limit(1);
  if (!t) throw NotFound("Tenant not found");

  const [b] = await tx.select().from(bed).where(eq(bed.id, body.bed_id)).limit(1);
  if (!b) throw NotFound("Bed not found");

  const [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);
  await loadProperty(tx, principal, r.propertyId); // org wall + manager scope

  if (b.status !== "vacant") throw BadRequest(`Bed ${b.label} is currently ${b.status}`);

  const [tc] = await tx
    .insert(tenancy)
    .values({
      orgId: principal.orgId!,
      tenantId: body.tenant_id,
      bedId: body.bed_id,
      agreedRentPaise: body.agreed_rent_paise,
      depositPaise: body.deposit_paise,
      joinDate: body.join_date,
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
      note: "Security Deposit Paid",
      authorUserId: principal.userId,
    });
  }

  await recordAudit(tx, principal, "booking.create", "tenancy", tc.id, null, {
    bed_id: body.bed_id,
    agreed_rent_paise: body.agreed_rent_paise,
    deposit_paise: body.deposit_paise,
  });
  return json(tenancyRead(tc), 201);
});
