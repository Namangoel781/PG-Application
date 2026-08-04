/**
 * GET/POST /api/v1/expenses — list or create expenses.
 */
import { z } from "zod";
import { and, eq, desc } from "drizzle-orm";

import { expense, property } from "@/lib/server/db/schema";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { isManager } from "@/lib/server/rbac/principal";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const ExpenseCreate = z.object({
  property_id: z.string().uuid(),
  category: z.string().min(1).max(50),
  amount_paise: z.number().int().positive(),
  spent_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().max(500).nullish(),
});

export const GET = orgRoute("expenses:read", async ({ req, principal, tx }) => {
  const url = new URL(req.url);
  let propertyId = url.searchParams.get("property_id") || null;

  if (isManager(principal)) {
    if (!propertyId) propertyId = principal.propertyId;
    assertPropertyAccess(principal, propertyId!);
  } else if (propertyId) {
    const [p] = await tx.select().from(property).where(eq(property.id, propertyId)).limit(1);
    if (!p) throw NotFound("Property not found");
  }

  const filters = [eq(expense.orgId, principal.orgId!)];
  if (propertyId) {
    filters.push(eq(expense.propertyId, propertyId));
  }

  const list = await tx
    .select()
    .from(expense)
    .where(and(...filters))
    .orderBy(desc(expense.spentOn), desc(expense.createdAt));

  // Map to snake_case for response format matching typical client expect
  const formatted = list.map((e) => ({
    id: e.id,
    property_id: e.propertyId,
    category: e.category,
    amount_paise: e.amountPaise,
    spent_on: e.spentOn,
    description: e.description,
    created_at: e.createdAt,
    updated_at: e.updatedAt,
  }));

  return json(formatted);
});

export const POST = orgRoute("expenses:create", async ({ req, principal, tx }) => {
  const body = await parseBody(req, ExpenseCreate);

  // Check property exists and verify manager permissions
  const [p] = await tx.select().from(property).where(eq(property.id, body.property_id)).limit(1);
  if (!p) throw NotFound("Property not found");

  if (isManager(principal)) {
    assertPropertyAccess(principal, body.property_id);
  }

  const [e] = await tx
    .insert(expense)
    .values({
      orgId: principal.orgId!,
      propertyId: body.property_id,
      category: body.category,
      amountPaise: body.amount_paise,
      spentOn: body.spent_on,
      description: body.description || null,
    })
    .returning();

  await recordAudit(tx, principal, "expense.create", "expense", e.id, null, {
    property_id: body.property_id,
    category: body.category,
    amount_paise: body.amount_paise,
  });

  return json({
    id: e.id,
    property_id: e.propertyId,
    category: e.category,
    amount_paise: e.amountPaise,
    spent_on: e.spentOn,
    description: e.description,
    created_at: e.createdAt,
    updated_at: e.updatedAt,
  }, 201);
});
