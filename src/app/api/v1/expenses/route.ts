/**
 * GET/POST /api/v1/expenses — list or create expenses.
 */
import { z } from "zod";
import { and, eq, desc } from "drizzle-orm";

import { adminSql } from "@/lib/server/db/pools";
import { expense, property, userAccount } from "@/lib/server/db/schema";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { isManager } from "@/lib/server/rbac/principal";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

let schemaEnsured = false;
async function ensureExpenseSchema() {
  if (schemaEnsured) return;
  try {
    await adminSql.unsafe(`
      ALTER TABLE "expense" ADD COLUMN IF NOT EXISTS "recorded_by_user_id" uuid;
      DO $$ BEGIN
        ALTER TABLE "expense" ADD CONSTRAINT "expense_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by_user_id") REFERENCES "public"."user_account"("id") ON DELETE SET NULL;
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
      CREATE INDEX IF NOT EXISTS "ix_expense_recorded_by" ON "expense" ("recorded_by_user_id");
    `);
    schemaEnsured = true;
  } catch (err) {
    console.warn("Auto-schema check for expense.recorded_by_user_id:", err);
  }
}

const ExpenseCreate = z.object({
  property_id: z.string().uuid(),
  category: z.string().min(1).max(50),
  amount_paise: z.number().int().positive(),
  spent_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().max(500).nullish(),
});

export const GET = orgRoute("expenses:read", async ({ req, principal, tx }) => {
  await ensureExpenseSchema();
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

  const rows = await tx
    .select({
      e: expense,
      propertyName: property.name,
      recordedByName: userAccount.fullName,
      recordedByRole: userAccount.role,
    })
    .from(expense)
    .leftJoin(property, eq(expense.propertyId, property.id))
    .leftJoin(userAccount, eq(expense.recordedByUserId, userAccount.id))
    .where(and(...filters))
    .orderBy(desc(expense.spentOn), desc(expense.createdAt));

  // Map to snake_case for response format matching typical client expect
  const formatted = rows.map((r) => ({
    id: r.e.id,
    property_id: r.e.propertyId,
    property_name: r.propertyName ?? "—",
    recorded_by_name: r.recordedByName || "Nayan Agrawal (Owner)",
    recorded_by_role: r.recordedByRole || "org_owner",
    category: r.e.category,
    amount_paise: r.e.amountPaise,
    spent_on: r.e.spentOn,
    description: r.e.description,
    created_at: r.e.createdAt,
    updated_at: r.e.updatedAt,
  }));

  return json(formatted);
});

export const POST = orgRoute("expenses:create", async ({ req, principal, tx }) => {
  await ensureExpenseSchema();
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
      recordedByUserId: principal.userId,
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
