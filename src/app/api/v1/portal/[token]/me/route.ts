/**
 * GET/PATCH /api/v1/portal/[token]/me — resident profile & digital self-onboarding KYC details & photo update.
 */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { bed, property, room, tenant } from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { parseBody } from "@/lib/server/http/body";
import { json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const GET = handle(async ({ params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const [t] = await adminDb.select().from(tenant).where(eq(tenant.id, tc.tenantId)).limit(1);
  const [b] = await adminDb.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = b ? await adminDb.select().from(room).where(eq(room.id, b.roomId)).limit(1) : [];
  const [p] = r ? await adminDb.select().from(property).where(eq(property.id, r.propertyId)).limit(1) : [];

  return json({
    tenant_id: t.id,
    full_name: t.fullName,
    phone: t.phone,
    photo_url: t.photoUrl,
    govt_id: t.govtId,
    permanent_address: t.permanentAddress,
    workplace: t.workplace,
    emergency_contact_name: t.emergencyContactName,
    emergency_contact_phone: t.emergencyContactPhone,
    parent_contact_name: t.parentContactName,
    parent_contact_phone: t.parentContactPhone,
    documents: t.documents ?? [],
    property_name: p?.name ?? null,
    room_number: r?.number ?? null,
    bed_label: b?.label ?? null,
    agreed_rent_paise: tc.agreedRentPaise,
    deposit_paise: tc.depositPaise,
    join_date: tc.joinDate,
    status: tc.status,
  });
});

const UpdateProfileSchema = z.object({
  photo_url: z.string().max(500).nullish(),
  govt_id: z.string().max(100).nullish(),
  permanent_address: z.string().max(500).nullish(),
  workplace: z.string().max(200).nullish(),
  parent_contact_name: z.string().max(200).nullish(),
  parent_contact_phone: z.string().max(20).nullish(),
  emergency_contact_name: z.string().max(200).nullish(),
  emergency_contact_phone: z.string().max(20).nullish(),
  documents: z
    .array(
      z.object({
        label: z.string(),
        url: z.string(),
        uploaded_by: z.string().optional(),
        uploaded_at: z.string().optional(),
      })
    )
    .optional(),
});

export const PATCH = handle(async ({ req, params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const body = await parseBody(req, UpdateProfileSchema);

  const updates: Record<string, any> = {
    updatedAt: new Date(),
  };

  if (body.photo_url !== undefined) updates.photoUrl = body.photo_url;
  if (body.govt_id !== undefined) updates.govtId = body.govt_id;
  if (body.permanent_address !== undefined) updates.permanentAddress = body.permanent_address;
  if (body.workplace !== undefined) updates.workplace = body.workplace;
  if (body.parent_contact_name !== undefined) updates.parentContactName = body.parent_contact_name;
  if (body.parent_contact_phone !== undefined) updates.parentContactPhone = body.parent_contact_phone;
  if (body.emergency_contact_name !== undefined) updates.emergencyContactName = body.emergency_contact_name;
  if (body.emergency_contact_phone !== undefined) updates.emergencyContactPhone = body.emergency_contact_phone;
  if (body.documents !== undefined) updates.documents = body.documents;

  const [updatedTenant] = await adminDb
    .update(tenant)
    .set(updates)
    .where(eq(tenant.id, tc.tenantId))
    .returning();

  return json({
    tenant_id: updatedTenant.id,
    full_name: updatedTenant.fullName,
    phone: updatedTenant.phone,
    photo_url: updatedTenant.photoUrl,
    govt_id: updatedTenant.govtId,
    permanent_address: updatedTenant.permanentAddress,
    workplace: updatedTenant.workplace,
    emergency_contact_name: updatedTenant.emergencyContactName,
    emergency_contact_phone: updatedTenant.emergencyContactPhone,
    parent_contact_name: updatedTenant.parentContactName,
    parent_contact_phone: updatedTenant.parentContactPhone,
    documents: updatedTenant.documents,
  });
});
