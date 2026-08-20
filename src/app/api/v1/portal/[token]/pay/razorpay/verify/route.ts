/**
 * POST /api/v1/portal/[token]/pay/razorpay/verify
 * Verifies Razorpay payment signature, records verified payment, settles invoice,
 * and logs an audit record.
 */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { invoice, payment } from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { todayISO } from "@/lib/server/domain/tenant";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, Forbidden, NotFound, json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";
import { verifyRazorpaySignature } from "@/lib/server/services/razorpay";

export const runtime = "nodejs";

const VerifyRazorpayRequest = z.object({
  invoice_id: z.string().uuid(),
  razorpay_order_id: z.string(),
  razorpay_payment_id: z.string(),
  razorpay_signature: z.string(),
});

export const POST = handle(async ({ req, params }) => {
  const { tenancy: tc, principal } = await resolvePortal(params.token);
  const body = await parseBody(req, VerifyRazorpayRequest);

  // 1. Fetch and validate invoice
  const [inv] = await adminDb
    .select()
    .from(invoice)
    .where(eq(invoice.id, body.invoice_id))
    .limit(1);

  if (!inv) throw NotFound("Invoice not found");
  if (inv.tenancyId !== tc.id) throw Forbidden("Invoice does not belong to this resident");
  if (inv.status === "paid") throw BadRequest("Invoice is already paid");

  // 2. Verify Razorpay cryptographic signature
  const isValid = verifyRazorpaySignature(
    body.razorpay_order_id,
    body.razorpay_payment_id,
    body.razorpay_signature,
  );

  if (!isValid) {
    throw BadRequest("Invalid Razorpay payment signature verification failed");
  }

  // 3. Atomically record payment, update invoice, and record audit log
  const p = await adminDb.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(payment)
      .values({
        orgId: tc.orgId,
        invoiceId: inv.id,
        amountPaise: inv.amountPaise,
        paidOn: todayISO(),
        mode: "upi", // Razorpay online payment
        utr: `RZP: ${body.razorpay_payment_id} | ORD: ${body.razorpay_order_id}`,
        status: "verified",
        claimedByTenancyId: tc.id,
        verifiedAt: new Date(),
      })
      .returning();

    await tx
      .update(invoice)
      .set({ status: "paid" })
      .where(eq(invoice.id, inv.id));

    await recordAudit(tx, principal, "payment.razorpay_verified", "payment", inserted.id, null, {
      invoice_number: inv.number,
      amount_paise: inv.amountPaise,
      razorpay_payment_id: body.razorpay_payment_id,
      razorpay_order_id: body.razorpay_order_id,
    });

    return inserted;
  });

  return json(
    {
      status: "success",
      payment_id: p.id,
      invoice_status: "paid",
      amount_paise: p.amountPaise,
      transaction_id: body.razorpay_payment_id,
      order_id: body.razorpay_order_id,
      message: "Razorpay payment verified and invoice settled successfully.",
    },
    201,
  );
});
