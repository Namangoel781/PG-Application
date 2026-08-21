/** GET/PATCH /api/v1/tenants/[id] — tenant detail + update (tenants.py). */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { tenant } from "@/lib/server/db/schema";
import { assertManagerTenantAccess, tenantRead } from "@/lib/server/domain/tenant";
import { parseBody } from "@/lib/server/http/body";
import { NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

async function loadTenant(tx: Parameters<Parameters<typeof orgRoute>[1]>[0]["tx"], id: string) {
  const [t] = await tx.select().from(tenant).where(eq(tenant.id, id)).limit(1);
  if (!t) throw NotFound("Tenant not found"); // RLS: other-org id -> not found
  return t;
}

export const GET = orgRoute("tenants:read", async ({ params, principal, tx }) => {
  const t = await loadTenant(tx, params.id);
  await assertManagerTenantAccess(tx, principal, t.id);
  return json(tenantRead(t));
});

const KYCDocument = z.object({
  label: z.string(),
  url: z.string(),
  uploaded_by: z.string().nullish(),
  uploaded_at: z.string().nullish(),
});

const TenantUpdate = z.object({
  full_name: z.string().max(200).optional(),
  phone: z.string().max(20).optional(),
  photo_url: z.string().nullish(),
  govt_id: z.string().max(100).nullish(),
  permanent_address: z.string().max(500).nullish(),
  workplace: z.string().max(200).nullish(),
  emergency_contact_name: z.string().nullish(),
  emergency_contact_phone: z.string().nullish(),
  parent_contact_name: z.string().nullish(),
  parent_contact_phone: z.string().nullish(),
  documents: z.array(KYCDocument).nullish(),
});

const COLS: Record<string, string> = {
  full_name: "fullName",
  phone: "phone",
  photo_url: "photoUrl",
  govt_id: "govtId",
  permanent_address: "permanentAddress",
  workplace: "workplace",
  emergency_contact_name: "emergencyContactName",
  emergency_contact_phone: "emergencyContactPhone",
  parent_contact_name: "parentContactName",
  parent_contact_phone: "parentContactPhone",
  documents: "documents",
};

export const PATCH = orgRoute("tenants:update", async ({ req, params, principal, tx }) => {
  const t = await loadTenant(tx, params.id);
  await assertManagerTenantAccess(tx, principal, t.id);
  const data = await parseBody(req, TenantUpdate);

  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    patch[COLS[k]] = v;
  }

  const [updated] = Object.keys(patch).length
    ? await tx.update(tenant).set(patch).where(eq(tenant.id, t.id)).returning()
    : [t];
  await recordAudit(tx, principal, "tenant.update", "tenant", t.id, null, data);
  return json(tenantRead(updated));
});
