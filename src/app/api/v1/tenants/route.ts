/** GET/POST /api/v1/tenants — tenant directory + create (tenants.py). */
import { z } from "zod";
import { and, eq, ilike, ne, or } from "drizzle-orm";

import { bed, property, room, tenancy, tenant } from "@/lib/server/db/schema";
import { tenantRead } from "@/lib/server/domain/tenant";
import { parseBody } from "@/lib/server/http/body";
import { Forbidden, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { isManager } from "@/lib/server/rbac/principal";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

export const GET = orgRoute("tenants:read", async ({ req, principal, tx }) => {
  const url = new URL(req.url);
  const search = url.searchParams.get("search")?.trim() || null;
  const statusFilter = url.searchParams.get("status_filter") || null;
  let propertyId = url.searchParams.get("property_id") || null;

  // Manager scoping — forced to their single property.
  if (isManager(principal)) {
    if (propertyId && propertyId !== principal.propertyId) {
      throw Forbidden("No access to this property");
    }
    propertyId = principal.propertyId;
  }

  const filters = [eq(tenant.orgId, principal.orgId!)];
  if (propertyId) filters.push(eq(room.propertyId, propertyId));
  if (search) {
    filters.push(or(ilike(tenant.fullName, `%${search}%`), ilike(tenant.phone, `%${search}%`))!);
  }

  const rows = await tx
    .select({ tenant, tenancy, bed, room, property })
    .from(tenant)
    .leftJoin(tenancy, and(eq(tenancy.tenantId, tenant.id), ne(tenancy.status, "archived")))
    .leftJoin(bed, eq(tenancy.bedId, bed.id))
    .leftJoin(room, eq(bed.roomId, room.id))
    .leftJoin(property, eq(room.propertyId, property.id))
    .where(and(...filters));

  const items = [];
  for (const r of rows) {
    const t_status = r.tenancy ? r.tenancy.status : "moved_out";
    if (statusFilter && t_status !== statusFilter) continue;
    items.push({
      id: r.tenant.id,
      full_name: r.tenant.fullName,
      phone: r.tenant.phone,
      status: t_status,
      tenancy_id: r.tenancy?.id ?? null,
      property_name: r.property?.name ?? null,
      room_number: r.room?.number ?? null,
      bed_label: r.bed?.label ?? null,
      agreed_rent_paise: r.tenancy?.agreedRentPaise ?? null,
      deposit_paise: r.tenancy?.depositPaise ?? null,
      magic_token: r.tenancy?.magicToken ?? null,
      stay_type: r.tenancy?.stayType ?? "monthly",
      daily_rate_paise: r.tenancy?.dailyRatePaise ?? 0,
      total_days: r.tenancy?.totalDays ?? null,
      check_in_date: r.tenancy?.checkInDate ?? r.tenancy?.joinDate ?? null,
      check_out_date: r.tenancy?.checkOutDate ?? null,
      includes_meals: r.tenancy?.includesMeals ?? true,
    });
  }
  return json(items);
});

const TenantCreate = z.object({
  full_name: z.string().min(1).max(200),
  phone: z.string().min(1).max(20),
  photo_url: z.string().nullish(),
  govt_id: z.string().max(100).nullish(),
  permanent_address: z.string().max(500).nullish(),
  workplace: z.string().max(200).nullish(),
  emergency_contact_name: z.string().nullish(),
  emergency_contact_phone: z.string().nullish(),
  parent_contact_name: z.string().nullish(),
  parent_contact_phone: z.string().nullish(),
});

export const POST = orgRoute("tenants:create", async ({ req, principal, tx }) => {
  const body = await parseBody(req, TenantCreate);
  const [created] = await tx
    .insert(tenant)
    .values({
      orgId: principal.orgId!,
      fullName: body.full_name,
      phone: body.phone,
      photoUrl: body.photo_url ?? null,
      govtId: body.govt_id ?? null,
      permanentAddress: body.permanent_address ?? null,
      workplace: body.workplace ?? null,
      emergencyContactName: body.emergency_contact_name ?? null,
      emergencyContactPhone: body.emergency_contact_phone ?? null,
      parentContactName: body.parent_contact_name ?? null,
      parentContactPhone: body.parent_contact_phone ?? null,
    })
    .returning();
  await recordAudit(tx, principal, "tenant.create", "tenant", created.id, null, {
    full_name: body.full_name,
  });
  return json(tenantRead(created), 201);
});
