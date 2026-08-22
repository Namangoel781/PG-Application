import { z } from "zod";
import { adminDb } from "@/lib/server/db/pools";
import { resolvePortal } from "@/lib/server/domain/portal";
import { parseBody } from "@/lib/server/http/body";
import { json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";
import { createCashHandshake, getActiveCashHandshake } from "@/lib/server/services/cashHandshake";

export const runtime = "nodejs";

const CreateHandshakeRequest = z.object({
  invoice_id: z.string().uuid(),
});

export const POST = handle(async ({ req, params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const body = await parseBody(req, CreateHandshakeRequest);

  const hs = await adminDb.transaction(async (tx) => {
    return createCashHandshake(tx, tc.id, body.invoice_id);
  });

  return json(
    {
      id: hs.id,
      invoice_id: hs.invoiceId,
      amount_paise: hs.amountPaise,
      handshake_code: hs.handshakeCode,
      qr_token: hs.qrToken,
      status: hs.status,
      expires_at: hs.expiresAt,
    },
    201
  );
});

export const GET = handle(async ({ req, params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const { searchParams } = new URL(req.url);
  const invoiceId = searchParams.get("invoice_id");

  if (!invoiceId) {
    return json({ error: "invoice_id query parameter is required" }, 400);
  }

  const hs = await getActiveCashHandshake(adminDb, tc.id, invoiceId);
  return json(hs || { status: "none" });
});
