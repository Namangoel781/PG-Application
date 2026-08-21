/**
 * /api/v1/properties — ported from backend/app/api/v1/properties.py (list + create).
 * Reference for the ORG-SCOPED pattern: orgRoute opens withOrgTx, so every query via
 * `tx` is behind the Layer-1 RLS org wall; the permission check is Layer 2. Responses are
 * snake_case (lib/types.ts) via toPropertyRead — not raw camelCase Drizzle rows.
 */
import { z } from "zod";
import { and, asc, eq } from "drizzle-orm";

import { property } from "@/lib/server/db/schema";
import { toPropertyRead } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { isManager } from "@/lib/server/rbac/principal";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

export const GET = orgRoute("properties:read", async ({ principal, tx }) => {
  // A manager with no assigned property sees nothing (matches the original uuid4() sentinel).
  if (isManager(principal) && !principal.propertyId) return json([]);

  const rows = await tx
    .select()
    .from(property)
    .where(
      isManager(principal) && principal.propertyId
        ? and(eq(property.isArchived, false), eq(property.id, principal.propertyId))
        : eq(property.isArchived, false),
    )
    .orderBy(asc(property.name));
  return json(rows.map(toPropertyRead));
});

const PropertyCreate = z.object({
  name: z.string().min(1).max(200),
  address: z.string().max(500).nullish(),
  property_type: z.enum(["boys", "girls", "co-living"]).default("co-living"),
  has_meals: z.boolean().default(true),
  has_visitors: z.boolean().default(true),
});

export const POST = orgRoute("properties:create", async ({ req, principal, tx }) => {
  const body = await parseBody(req, PropertyCreate);
  const [created] = await tx
    .insert(property)
    .values({
      orgId: principal.orgId!,
      name: body.name,
      address: body.address ?? null,
      propertyType: body.property_type,
      hasMeals: body.has_meals,
      hasVisitors: body.has_visitors,
    })
    .returning();
  await recordAudit(tx, principal, "property.create", "property", created.id, null, {
    name: body.name,
    has_meals: body.has_meals,
    has_visitors: body.has_visitors,
  });
  return json(toPropertyRead(created), 201);
});
