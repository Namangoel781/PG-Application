/** GET /api/v1/agreements — owner list of all rent agreements (labels read from the snapshot). */
import { desc, eq } from "drizzle-orm";

import { agreement } from "@/lib/server/db/schema";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = orgRoute("tenants:read", async ({ principal, tx }) => {
  const rows = await tx
    .select()
    .from(agreement)
    .where(eq(agreement.orgId, principal.orgId!))
    .orderBy(desc(agreement.createdAt));

  return json(
    rows.map((a) => {
      const d = a.data as Record<string, unknown>;
      return {
        id: a.id,
        tenancy_id: a.tenancyId,
        status: a.status,
        signed_at: a.signedAt,
        created_at: a.createdAt,
        tenant_name: d.tenant_name ?? "—",
        property_name: d.property_name ?? "—",
        unit_no: d.unit_no ?? null,
        bed_label: d.bed_label ?? null,
        monthly_rent_paise: d.monthly_rent_paise ?? null,
      };
    }),
  );
});
