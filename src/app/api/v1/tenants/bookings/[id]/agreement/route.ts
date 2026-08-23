/**
 * POST /api/v1/tenants/bookings/[id]/agreement — generate (or refresh) the rent agreement
 *   for a tenancy. Idempotent: one per tenancy; a SIGNED agreement is never overwritten.
 * GET  — fetch the tenancy's agreement (null if none yet).
 */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { agreement, bed, organisation, room, tenancy, tenant } from "@/lib/server/db/schema";
import {
  agreementRead,
  buildAgreementData,
  TEMPLATE_VERSION,
} from "@/lib/server/domain/agreement";
import { loadProperty } from "@/lib/server/domain/property";
import { json, NotFound } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

const Overrides = z.object({
  tenant_govt_id: z.string().optional(),
  tenant_permanent_address: z.string().optional(),
  lock_in_months: z.number().int().min(0).max(60).optional(),
  notice_period_days: z.number().int().min(0).max(365).optional(),
  deposit_refund_days: z.number().int().min(0).max(365).optional(),
  electricity_type: z.string().optional(),
  electricity_rate_per_unit: z.number().optional(),
  electricity_fixed_amount: z.number().optional(),
  special_terms: z.string().optional(),
});

async function loadContext(tx: Parameters<Parameters<typeof orgRoute>[1]>[0]["tx"], principal: Parameters<Parameters<typeof orgRoute>[1]>[0]["principal"], tenancyId: string) {
  const [tc] = await tx.select().from(tenancy).where(eq(tenancy.id, tenancyId)).limit(1);
  if (!tc) throw NotFound("Booking not found");
  const [b] = await tx.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);
  const property = await loadProperty(tx, principal, r.propertyId); // scope + org wall
  const [t] = await tx.select().from(tenant).where(eq(tenant.id, tc.tenantId)).limit(1);
  const [org] = await tx.select().from(organisation).where(eq(organisation.id, principal.orgId!)).limit(1);
  return { tc, b, r, property, t, org };
}

export const GET = orgRoute("bookings:read", async ({ params, principal, tx }) => {
  await loadContext(tx, principal, params.id); // 404 + scope check
  const [a] = await tx.select().from(agreement).where(eq(agreement.tenancyId, params.id)).limit(1);
  return json(a ? agreementRead(a) : null);
});

export const POST = orgRoute("bookings:update", async ({ req, params, principal, tx }) => {
  const { tc, b, r, property, t, org } = await loadContext(tx, principal, params.id);

  const raw = await req.json().catch(() => ({}));
  const parsed = Overrides.safeParse(raw);
  const overrides = parsed.success ? parsed.data : {};

  const data = buildAgreementData({ org, tenant: t, tenancy: tc, bed: b, room: r, property, overrides });

  const [existing] = await tx.select().from(agreement).where(eq(agreement.tenancyId, tc.id)).limit(1);
  let row;
  if (existing) {
    if (existing.status === "signed") {
      row = existing; // never touch a signed agreement
    } else {
      [row] = await tx
        .update(agreement)
        .set({ data, templateVersion: TEMPLATE_VERSION, status: "sent" })
        .where(eq(agreement.id, existing.id))
        .returning();
    }
  } else {
    [row] = await tx
      .insert(agreement)
      .values({
        orgId: principal.orgId!,
        tenancyId: tc.id,
        tenantId: t.id,
        templateVersion: TEMPLATE_VERSION,
        status: "sent",
        data,
      })
      .returning();
  }

  await recordAudit(tx, principal, "agreement.generate", "agreement", row.id);
  return json(agreementRead(row), 201);
});
