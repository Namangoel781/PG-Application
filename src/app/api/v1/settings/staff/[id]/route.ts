/** GET/PATCH/DELETE /api/v1/settings/staff/[id] — update or delete staff members. */
import { z } from "zod";
import { and, eq } from "drizzle-orm";

import { userAccount, property } from "@/lib/server/db/schema";
import { hashPassword } from "@/lib/server/auth/password";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, Forbidden, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";
import { sendStaffCredentialsEmail } from "@/lib/server/services/email";
import { sendStaffCredentialsWhatsApp } from "@/lib/server/services/whatsapp";

export const runtime = "nodejs";

const StaffUpdate = z.object({
  full_name: z.string().min(1).max(200).optional(),
  phone: z.string().max(20).nullish(),
  role: z.enum(["org_owner", "property_manager"]).optional(),
  property_id: z.string().uuid().nullish(),
  discount_limit_paise: z.number().int().min(0).optional(),
  password: z.string().min(1).optional(),
});

export const PATCH = orgRoute("managers:update", async ({ req, params, principal, tx }) => {
  const { id } = params;
  if (id === principal.userId) {
    throw Forbidden("Cannot modify your own account from the staff list");
  }

  const [staff] = await tx
    .select()
    .from(userAccount)
    .where(and(eq(userAccount.id, id), eq(userAccount.orgId, principal.orgId!)))
    .limit(1);
  if (!staff) throw NotFound("Staff member not found");

  const body = await parseBody(req, StaffUpdate);

  const values: Record<string, any> = {};
  if (body.full_name !== undefined) values.fullName = body.full_name;
  if (body.phone !== undefined) values.phone = body.phone;
  if (body.discount_limit_paise !== undefined) values.discountLimitPaise = body.discount_limit_paise;
  if (body.password !== undefined) {
    values.passwordHash = await hashPassword(body.password);
  }

  if (body.role !== undefined) {
    values.role = body.role;
    if (body.role === "org_owner") {
      values.propertyId = null;
    } else if (body.role === "property_manager") {
      const propId = body.property_id || staff.propertyId;
      if (!propId) throw BadRequest("Property assignment is required for manager role");
      values.propertyId = propId;
      // Verify property exists
      const [prop] = await tx.select().from(property).where(eq(property.id, propId)).limit(1);
      if (!prop) throw NotFound("Property not found");
    }
  } else if (staff.role === "property_manager" && body.property_id !== undefined) {
    if (!body.property_id) throw BadRequest("Property assignment is required for manager role");
    values.propertyId = body.property_id;
    // Verify property exists
    const [prop] = await tx.select().from(property).where(eq(property.id, body.property_id)).limit(1);
    if (!prop) throw NotFound("Property not found");
  }

  const [updated] = await tx
    .update(userAccount)
    .set(values)
    .where(and(eq(userAccount.id, id), eq(userAccount.orgId, principal.orgId!)))
    .returning();

  let waLink: string | null = null;
  let emailSent = false;

  // If password was updated, send new credentials notification
  if (body.password) {
    let propName: string | null = null;
    if (updated.propertyId) {
      const [p] = await tx.select().from(property).where(eq(property.id, updated.propertyId)).limit(1);
      propName = p?.name ?? null;
    }

    const roleTitle = updated.role === "org_owner" ? "Co-Owner / Owner" : "Property Manager";

    const emailRes = await sendStaffCredentialsEmail(tx, {
      orgId: principal.orgId!,
      recipientName: updated.fullName,
      recipientEmail: updated.email,
      recipientPhone: updated.phone,
      password: body.password,
      role: updated.role,
      roleTitle,
      propertyName: propName,
    });
    emailSent = emailRes.success;

    if (updated.phone && updated.phone.trim()) {
      const waRes = await sendStaffCredentialsWhatsApp(tx, principal.orgId!, {
        recipientName: updated.fullName,
        recipientPhone: updated.phone,
        recipientEmail: updated.email,
        password: body.password,
        role: updated.role,
        roleTitle,
        propertyName: propName,
      });
      waLink = waRes.waLink;
    }
  }

  await recordAudit(tx, principal, "staff.update", "user", id, staff, body);

  return json({
    id: updated.id,
    email: updated.email,
    full_name: updated.fullName,
    phone: updated.phone,
    role: updated.role,
    is_active: updated.isActive,
    discount_limit_paise: updated.discountLimitPaise,
    property_id: updated.propertyId,
    wa_link: waLink,
    email_sent: emailSent,
  });
});

export const DELETE = orgRoute("managers:delete", async ({ params, principal, tx }) => {
  const { id } = params;
  if (id === principal.userId) {
    throw Forbidden("Cannot delete your own account");
  }

  const [staff] = await tx
    .select()
    .from(userAccount)
    .where(and(eq(userAccount.id, id), eq(userAccount.orgId, principal.orgId!)))
    .limit(1);
  if (!staff) throw NotFound("Staff member not found");

  await tx
    .delete(userAccount)
    .where(and(eq(userAccount.id, id), eq(userAccount.orgId, principal.orgId!)));

  await recordAudit(tx, principal, "staff.delete", "user", id, staff, null);

  return json({ success: true });
});
