/** GET/POST /api/v1/settings/staff — list + invite property managers (settings.py). */
import { z } from "zod";
import { and, eq } from "drizzle-orm";

import { property, userAccount, type UserAccount } from "@/lib/server/db/schema";
import { hashPassword } from "@/lib/server/auth/password";
import { parseBody } from "@/lib/server/http/body";
import { Conflict, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

function staffRead(u: UserAccount) {
  return {
    id: u.id,
    email: u.email,
    full_name: u.fullName,
    phone: u.phone,
    role: u.role,
    is_active: u.isActive,
    discount_limit_paise: u.discountLimitPaise,
    property_id: u.propertyId,
  };
}

export const GET = orgRoute("managers:read", async ({ principal, tx }) => {
  const rows = await tx
    .select()
    .from(userAccount)
    .where(
      and(eq(userAccount.orgId, principal.orgId!), eq(userAccount.role, "property_manager")),
    );
  return json(rows.map(staffRead));
});

const StaffCreate = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  full_name: z.string().min(1).max(200),
  phone: z.string().max(20).nullish(),
  property_id: z.string().uuid(),
  discount_limit_paise: z.number().int().min(0).default(0),
});

export const POST = orgRoute("managers:create", async ({ req, principal, tx }) => {
  const body = await parseBody(req, StaffCreate);

  // A manager is bound to exactly ONE property (1:1), which must be in this org (RLS).
  const [prop] = await tx.select().from(property).where(eq(property.id, body.property_id)).limit(1);
  if (!prop) throw NotFound("Property not found");

  const email = body.email.toLowerCase();
  const [dup] = await tx
    .select({ id: userAccount.id })
    .from(userAccount)
    .where(eq(userAccount.email, email))
    .limit(1);
  if (dup) throw Conflict("Email already in use");

  try {
    const [manager] = await tx
      .insert(userAccount)
      .values({
        email,
        fullName: body.full_name,
        phone: body.phone ?? null,
        passwordHash: await hashPassword(body.password),
        role: "property_manager",
        orgId: principal.orgId!,
        propertyId: body.property_id,
        discountLimitPaise: body.discount_limit_paise,
      })
      .returning();
    await recordAudit(tx, principal, "staff.invite", "user", manager.id, null, { email });
    return json(staffRead(manager), 201);
  } catch (err) {
    const e = err as { code?: string; constraint_name?: string };
    if (e.code === "23505") {
      if (e.constraint_name === "one_manager_per_property") {
        throw Conflict("That property already has a manager");
      }
      if (e.constraint_name === "uq_user_email") throw Conflict("Email already in use");
      throw Conflict("Conflict creating manager");
    }
    throw err;
  }
});
