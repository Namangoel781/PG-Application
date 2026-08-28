/** GET/POST /api/v1/settings/staff — list + invite staff (settings.py). */
import { z } from "zod";
import { and, eq, or } from "drizzle-orm";

import { property, userAccount, type UserAccount } from "@/lib/server/db/schema";
import { hashPassword } from "@/lib/server/auth/password";
import { parseBody } from "@/lib/server/http/body";
import { Conflict, NotFound, BadRequest, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

import { sendStaffCredentialsEmail } from "@/lib/server/services/email";
import { sendStaffCredentialsWhatsApp } from "@/lib/server/services/whatsapp";

export const runtime = "nodejs";

function staffRead(u: UserAccount, extra?: { wa_link?: string | null; email_sent?: boolean }) {
  return {
    id: u.id,
    email: u.email,
    full_name: u.fullName,
    phone: u.phone,
    role: u.role,
    is_active: u.isActive,
    discount_limit_paise: u.discountLimitPaise,
    property_id: u.propertyId,
    wa_link: extra?.wa_link ?? null,
    email_sent: extra?.email_sent ?? false,
  };
}

export const GET = orgRoute("managers:read", async ({ principal, tx }) => {
  const rows = await tx
    .select()
    .from(userAccount)
    .where(
      and(
        eq(userAccount.orgId, principal.orgId!),
        or(eq(userAccount.role, "property_manager"), eq(userAccount.role, "org_owner")),
      ),
    );
  return json(rows.map((r) => staffRead(r)));
});

const StaffCreate = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  full_name: z.string().min(1).max(200),
  phone: z.string().max(20).nullish(),
  role: z.enum(["org_owner", "property_manager"]).default("property_manager"),
  role_title: z.string().max(100).nullish(),
  property_id: z.string().uuid().nullish(),
  discount_limit_paise: z.number().int().min(0).default(0),
});

export const POST = orgRoute("managers:create", async ({ req, principal, tx }) => {
  const body = await parseBody(req, StaffCreate);

  let propertyId: string | null = null;
  let propertyName: string | null = null;
  if (body.role === "property_manager") {
    if (!body.property_id) throw BadRequest("Property assignment is required for manager role");
    propertyId = body.property_id;
    // Verify property exists
    const [prop] = await tx.select().from(property).where(eq(property.id, propertyId)).limit(1);
    if (!prop) throw NotFound("Property not found");
    propertyName = prop.name;
  }

  const email = body.email.toLowerCase();
  const [dup] = await tx
    .select({ id: userAccount.id })
    .from(userAccount)
    .where(eq(userAccount.email, email))
    .limit(1);
  if (dup) throw Conflict("Email already in use");

  const roleTitle =
    body.role_title?.trim() ||
    (body.role === "org_owner" ? "Co-Owner / Owner" : "Property Manager");

  try {
    const [staff] = await tx
      .insert(userAccount)
      .values({
        email,
        fullName: body.full_name,
        phone: body.phone ?? null,
        passwordHash: await hashPassword(body.password),
        role: body.role,
        orgId: principal.orgId!,
        propertyId,
        discountLimitPaise: body.discount_limit_paise,
      })
      .returning();

    // 1. Dispatch credentials email
    const emailResult = await sendStaffCredentialsEmail(tx, {
      orgId: principal.orgId!,
      recipientName: body.full_name,
      recipientEmail: email,
      recipientPhone: body.phone,
      password: body.password,
      role: body.role,
      roleTitle,
      propertyName,
    });

    // 2. Dispatch credentials WhatsApp if phone is provided
    let waLink: string | null = null;
    if (body.phone && body.phone.trim()) {
      const waResult = await sendStaffCredentialsWhatsApp(tx, principal.orgId!, {
        recipientName: body.full_name,
        recipientPhone: body.phone,
        recipientEmail: email,
        password: body.password,
        role: body.role,
        roleTitle,
        propertyName,
      });
      waLink = waResult.waLink;
    }

    await recordAudit(tx, principal, "staff.invite", "user", staff.id, null, {
      email,
      role: body.role,
      role_title: roleTitle,
      email_sent: emailResult.success,
      has_wa_link: Boolean(waLink),
    });

    return json(
      staffRead(staff, {
        wa_link: waLink,
        email_sent: emailResult.success,
      }),
      201,
    );
  } catch (err) {
    const e = err as { code?: string; constraint_name?: string };
    if (e.code === "23505") {
      if (e.constraint_name === "one_manager_per_property") {
        throw Conflict("That property already has a manager");
      }
      if (e.constraint_name === "uq_user_email") throw Conflict("Email already in use");
      throw Conflict("Conflict creating staff account");
    }
    throw err;
  }
});

