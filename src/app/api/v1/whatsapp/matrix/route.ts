/**
 * GET/PATCH /api/v1/whatsapp/matrix — Manage Automated WhatsApp Notification Matrix & Custom Templates.
 */
import { z } from "zod";
import { eq } from "drizzle-orm";

import {
  DEFAULT_NOTIFICATION_MATRIX,
  DEFAULT_WA_TEMPLATES,
  organisation,
} from "@/lib/server/db/schema";
import { parseBody } from "@/lib/server/http/body";
import { NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

export const GET = orgRoute("whatsapp:read", async ({ principal, tx }) => {
  const [org] = await tx
    .select()
    .from(organisation)
    .where(eq(organisation.id, principal.orgId!))
    .limit(1);

  if (!org) throw NotFound("Organization not found");

  const matrix = {
    ...DEFAULT_NOTIFICATION_MATRIX,
    ...((org.notificationMatrix as Record<string, boolean>) || {}),
  };

  const templates = {
    ...DEFAULT_WA_TEMPLATES,
    ...((org.waTemplates as Record<string, string>) || {}),
  };

  return json({
    notification_matrix: matrix,
    wa_templates: templates,
  });
});

const MatrixUpdateSchema = z.object({
  notification_matrix: z.record(z.boolean()).optional(),
  wa_templates: z.record(z.string()).optional(),
});

export const PATCH = orgRoute("whatsapp:update", async ({ req, principal, tx }) => {
  const body = await parseBody(req, MatrixUpdateSchema);

  const updates: Record<string, any> = {
    updatedAt: new Date(),
  };

  if (body.notification_matrix) {
    updates.notificationMatrix = body.notification_matrix;
  }
  if (body.wa_templates) {
    updates.waTemplates = body.wa_templates;
  }

  const [updatedOrg] = await tx
    .update(organisation)
    .set(updates)
    .where(eq(organisation.id, principal.orgId!))
    .returning();

  await recordAudit(tx, principal, "whatsapp.matrix.update", "organisation", principal.orgId!, null, body);

  return json({
    notification_matrix: updatedOrg.notificationMatrix,
    wa_templates: updatedOrg.waTemplates,
  });
});
