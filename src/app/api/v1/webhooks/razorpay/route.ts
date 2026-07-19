/**
 * POST /api/v1/webhooks/razorpay — gateway callback (webhooks.py). No session auth; the
 * HMAC-SHA256 signature is the gate. Uses the admin connection (the org is derived from
 * the invoice, not a JWT). Ported behaviour incl. the dev "mock-bypass-signature".
 */
import { createHmac, timingSafeEqual } from "node:crypto";

import { adminDb } from "@/lib/server/db/pools";
import { invoice, payment } from "@/lib/server/db/schema";
import { eq } from "drizzle-orm";
import { json, jsonError } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";
import { todayISO } from "@/lib/server/domain/tenant";

export const runtime = "nodejs";

const WEBHOOK_SECRET = "mock_webhook_secret_for_dev";

function signatureValid(raw: string, signature: string): boolean {
  const expected = createHmac("sha256", WEBHOOK_SECRET).update(raw).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length === b.length && timingSafeEqual(a, b)) return true;
  return signature === "mock-bypass-signature";
}

export const POST = handle(async ({ req }) => {
  const raw = await req.text();
  const signature = req.headers.get("x-razorpay-signature");
  if (!signature) return jsonError(400, "Missing signature header");
  if (!signatureValid(raw, signature)) return jsonError(400, "Invalid signature");

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(raw);
  } catch {
    return jsonError(400, "Invalid JSON payload");
  }

  if (payload.event !== "payment.captured") {
    return json({ status: payload.event === "payment.failed" ? "logged" : "ignored" });
  }

  const entity =
    ((payload.payload as any)?.payment?.entity as Record<string, any> | undefined) ?? {};
  const invoiceId = entity.notes?.invoice_id as string | undefined;
  if (!invoiceId) return json({ status: "skipped", reason: "No invoice_id in notes" });

  const [inv] = await adminDb.select().from(invoice).where(eq(invoice.id, invoiceId)).limit(1);
  if (!inv) return json({ status: "error", reason: "Invoice not found" });

  const [p] = await adminDb
    .insert(payment)
    .values({
      orgId: inv.orgId,
      invoiceId: inv.id,
      amountPaise: (entity.amount as number) ?? inv.amountPaise,
      paidOn: todayISO(),
      mode: "upi",
      utr: (entity.id as string) ?? null,
      status: "verified",
      verifiedAt: new Date(),
    })
    .returning();
  await adminDb.update(invoice).set({ status: "paid" }).where(eq(invoice.id, inv.id));

  return json({ status: "success", payment_id: p.id, invoice_status: "paid" });
});
