import { z } from "zod";
import { parseBody } from "@/lib/server/http/body";
import { json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { verifyCashHandshake } from "@/lib/server/services/cashHandshake";

export const runtime = "nodejs";

const VerifyCashRequest = z.object({
  qr_token: z.string().optional(),
  handshake_code: z.string().optional(),
  invoice_id: z.string().uuid().optional(),
});

export const POST = orgRoute("payments:record", async ({ req, principal, tx }) => {
  const body = await parseBody(req, VerifyCashRequest);

  const result = await verifyCashHandshake(tx, principal, {
    qr_token: body.qr_token,
    handshake_code: body.handshake_code,
    invoice_id: body.invoice_id,
  });

  return json(
    {
      success: true,
      message: "Cash payment verified successfully",
      ...result,
    },
    200
  );
});
