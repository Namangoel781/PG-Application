/** GET/PATCH /api/v1/settings — org settings (ported from settings.py). */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { organisation, type Organisation } from "@/lib/server/db/schema";
import { parseBody } from "@/lib/server/http/body";
import { HttpError, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

function settingsRead(o: Organisation) {
  return {
    id: o.id,
    name: o.name,
    is_demo: o.isDemo,
    logo_url: o.logoUrl,
    accent_color: o.accentColor,
    upi_vpa: o.upiVpa,
    qr_image_url: o.qrImageUrl,
    invoice_generation_day: o.invoiceGenerationDay,
    invoice_due_day: o.invoiceDueDay,
    prorata_mode: o.prorataMode,
    gst_rate: o.gstRate,
    gst_type: o.gstType,
    gstin: o.gstin,
    business_details: o.businessDetails ?? {},
    wa_templates: o.waTemplates,
  };
}

async function getOrg(tx: Parameters<Parameters<typeof orgRoute>[1]>[0]["tx"], orgId: string) {
  const [org] = await tx.select().from(organisation).where(eq(organisation.id, orgId)).limit(1);
  if (!org) throw NotFound("Organisation not found");
  return org;
}

export const GET = orgRoute("org_settings:read", async ({ principal, tx }) => {
  return json(settingsRead(await getOrg(tx, principal.orgId!)));
});

const SettingsUpdate = z.object({
  name: z.string().max(200).optional(),
  logo_url: z.string().nullish(),
  accent_color: z.string().max(9).optional(),
  upi_vpa: z.string().nullish(),
  qr_image_url: z.string().nullish(),
  invoice_generation_day: z.number().int().min(1).max(28).optional(),
  invoice_due_day: z.number().int().min(1).max(28).optional(),
  prorata_mode: z.string().optional(),
  gst_rate: z.number().optional(),
  gst_type: z.string().optional(),
  gstin: z.string().nullish(),
  business_details: z.record(z.string()).optional(),
  wa_templates: z.record(z.string()).optional(),
});

// Map snake_case request keys -> Drizzle (camelCase) columns.
const COLS: Record<string, string> = {
  name: "name",
  logo_url: "logoUrl",
  accent_color: "accentColor",
  upi_vpa: "upiVpa",
  qr_image_url: "qrImageUrl",
  invoice_generation_day: "invoiceGenerationDay",
  invoice_due_day: "invoiceDueDay",
  prorata_mode: "prorataMode",
  gst_rate: "gstRate",
  gst_type: "gstType",
  gstin: "gstin",
  business_details: "businessDetails",
  wa_templates: "waTemplates",
};

export const PATCH = orgRoute("org_settings:update", async ({ req, principal, tx }) => {
  const org = await getOrg(tx, principal.orgId!);
  const data = await parseBody(req, SettingsUpdate);

  if (data.upi_vpa && !data.upi_vpa.includes("@")) {
    throw new HttpError(422, "UPI VPA must look like name@bank");
  }

  const patch: Record<string, unknown> = {};
  const before: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    patch[COLS[k]] = v;
    before[k] = (org as Record<string, unknown>)[COLS[k]];
  }

  const [updated] = Object.keys(patch).length
    ? await tx.update(organisation).set(patch).where(eq(organisation.id, org.id)).returning()
    : [org];
  await recordAudit(tx, principal, "org.settings.update", "organisation", org.id, before, data);
  return json(settingsRead(updated));
});
