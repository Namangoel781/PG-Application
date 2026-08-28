/**
 * GET/POST /api/v1/admin/orgs — super-admin org management (admin.py). Runs on the ADMIN
 * (RLS-bypassing) connection: the platform spans orgs. Guarded by requireSuperAdmin.
 * (Fixes a latent bug in the Python source, which referenced a non-existent Role.owner.)
 */
import { z } from "zod";
import { asc, eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { organisation, userAccount, type Organisation } from "@/lib/server/db/schema";
import { hashPassword } from "@/lib/server/auth/password";
import { parseBody } from "@/lib/server/http/body";
import { Conflict, json } from "@/lib/server/http/errors";
import { authRoute } from "@/lib/server/http/handler";
import { requireSuperAdmin } from "@/lib/server/rbac/guards";
import { recordAudit } from "@/lib/server/services/audit";
import type { Tx } from "@/lib/server/db/pools";

import { sendStaffCredentialsEmail } from "@/lib/server/services/email";
import { sendStaffCredentialsWhatsApp } from "@/lib/server/services/whatsapp";

export const runtime = "nodejs";

const orgSummary = (o: Organisation) => ({
  id: o.id,
  name: o.name,
  is_demo: o.isDemo,
  accent_color: o.accentColor,
  logo_url: o.logoUrl,
});

export const GET = authRoute(async ({ principal }) => {
  requireSuperAdmin(principal);
  const rows = await adminDb.select().from(organisation).orderBy(asc(organisation.createdAt));
  return json(rows.map(orgSummary));
});

const OrgCreate = z.object({
  name: z.string().min(1).max(200),
  owner_email: z.string().email(),
  owner_password: z.string().min(1),
  owner_full_name: z.string().default("Owner"),
  owner_phone: z.string().max(20).nullish(),
  is_demo: z.boolean().default(false),
});

export const POST = authRoute(async ({ req, principal }) => {
  requireSuperAdmin(principal);
  const body = await parseBody(req, OrgCreate);

  const email = body.owner_email.toLowerCase();
  const [dup] = await adminDb
    .select({ id: userAccount.id })
    .from(userAccount)
    .where(eq(userAccount.email, email))
    .limit(1);
  if (dup) throw Conflict("Owner email already in use");

  const [org] = await adminDb
    .insert(organisation)
    .values({ name: body.name, isDemo: body.is_demo })
    .returning();

  await adminDb.insert(userAccount).values({
    email,
    fullName: body.owner_full_name,
    phone: body.owner_phone ?? null,
    passwordHash: await hashPassword(body.owner_password),
    role: "org_owner",
    orgId: org.id,
  });

  // 1. Dispatch credentials email
  await sendStaffCredentialsEmail(adminDb as unknown as Tx, {
    orgId: org.id,
    recipientName: body.owner_full_name,
    recipientEmail: email,
    recipientPhone: body.owner_phone,
    password: body.owner_password,
    role: "org_owner",
    roleTitle: "Owner",
  });

  // 2. Dispatch credentials WhatsApp if phone is provided
  if (body.owner_phone && body.owner_phone.trim()) {
    await sendStaffCredentialsWhatsApp(adminDb as unknown as Tx, org.id, {
      recipientName: body.owner_full_name,
      recipientPhone: body.owner_phone,
      recipientEmail: email,
      password: body.owner_password,
      role: "org_owner",
      roleTitle: "Owner",
    });
  }

  await recordAudit(adminDb as unknown as Tx, principal, "org.create", "organisation", org.id, null, {
    name: org.name,
    owner_email: email,
  });

  return json(orgSummary(org), 201);
});

