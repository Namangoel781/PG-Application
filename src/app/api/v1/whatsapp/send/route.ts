/**
 * POST /api/v1/whatsapp/send — Render and record a WhatsApp notification for a specific event/recipient.
 */
import { z } from "zod";
import { parseBody } from "@/lib/server/http/body";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { logAndPrepareWhatsApp } from "@/lib/server/services/whatsapp";
import type { WhatsAppEventType } from "@/lib/types";

export const runtime = "nodejs";

const SendPayloadSchema = z.object({
  recipient_name: z.string().min(1).max(200),
  recipient_phone: z.string().min(1).max(20),
  event_type: z.string(),
  variables: z.record(z.union([z.string(), z.number(), z.null(), z.undefined()])).optional(),
  custom_message: z.string().nullish(),
  metadata: z.record(z.unknown()).optional(),
});

export const POST = orgRoute("whatsapp:send", async ({ req, principal, tx }) => {
  const body = await parseBody(req, SendPayloadSchema);

  const result = await logAndPrepareWhatsApp(tx, principal.orgId!, {
    eventType: body.event_type as WhatsAppEventType,
    recipientName: body.recipient_name,
    recipientPhone: body.recipient_phone,
    variables: body.variables,
    customMessage: body.custom_message,
    metadata: body.metadata,
  });

  return json({
    success: true,
    log_id: result.logId,
    message: result.message,
    wa_link: result.waLink,
    clean_phone: result.cleanPhone,
  });
});
