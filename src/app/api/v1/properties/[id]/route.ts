/**
 * /api/v1/properties/[id] — bed-grid detail (GET) + property update (PATCH),
 * ported from properties.py::get_property_grid / update_property.
 */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { property } from "@/lib/server/db/schema";
import { buildGrid, loadProperty, toPropertyRead } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

export const GET = orgRoute("properties:read", async ({ params, principal, tx }) => {
  const prop = await loadProperty(tx, principal, params.id);
  return json(await buildGrid(tx, prop));
});

const PropertyUpdate = z.object({
  name: z.string().min(1).max(200).optional(),
  address: z.string().max(500).nullish(),
  property_type: z.enum(["boys", "girls", "co-living"]).optional(),
  has_meals: z.boolean().optional(),
  has_visitors: z.boolean().optional(),
});

export const PATCH = orgRoute("properties:update", async ({ req, params, principal, tx }) => {
  const prop = await loadProperty(tx, principal, params.id);
  const body = await parseBody(req, PropertyUpdate);

  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) patch.name = body.name;
  if (body.address !== undefined) patch.address = body.address;
  if (body.property_type !== undefined) patch.propertyType = body.property_type;
  if (body.has_meals !== undefined) patch.hasMeals = body.has_meals;
  if (body.has_visitors !== undefined) patch.hasVisitors = body.has_visitors;

  const [updated] = Object.keys(patch).length
    ? await tx.update(property).set(patch).where(eq(property.id, prop.id)).returning()
    : [prop];
  await recordAudit(tx, principal, "property.update", "property", prop.id, null, patch);
  return json(toPropertyRead(updated));
});
