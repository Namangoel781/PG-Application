/** GET /api/v1/portal/[token]/me — resident profile (portal.py::get_my_profile). */
import { eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { bed, property, room, tenant } from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = handle(async ({ params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const [t] = await adminDb.select().from(tenant).where(eq(tenant.id, tc.tenantId)).limit(1);
  const [b] = await adminDb.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = b ? await adminDb.select().from(room).where(eq(room.id, b.roomId)).limit(1) : [];
  const [p] = r ? await adminDb.select().from(property).where(eq(property.id, r.propertyId)).limit(1) : [];

  return json({
    tenant_id: t.id,
    full_name: t.fullName,
    phone: t.phone,
    property_name: p?.name ?? null,
    room_number: r?.number ?? null,
    bed_label: b?.label ?? null,
    agreed_rent_paise: tc.agreedRentPaise,
    deposit_paise: tc.depositPaise,
    join_date: tc.joinDate,
    status: tc.status,
  });
});
