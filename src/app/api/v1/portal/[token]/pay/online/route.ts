/**
 * POST /api/v1/portal/[token]/pay/online
 * Online Payment Gateway simulator endpoint (Razorpay/UPI/Card/NetBanking).
 * Validates the tenant's invoice, simulates gateway authorization & capture,
 * instantly records a verified payment, settles the invoice, and logs audit record.
 */
import { z } from "zod";
import { eq } from "drizzle-orm";
import { randomBytes } from "node:crypto";

import { adminDb } from "@/lib/server/db/pools";
import { invoice, payment, organisation, tenant, bed, room, property } from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { todayISO } from "@/lib/server/domain/tenant";
import { parseBody } from "@/lib/server/http/body";
import { Forbidden, NotFound, BadRequest, json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const OnlinePayRequest = z.object({
  invoice_id: z.string().uuid(),
  payment_method: z.enum(["upi", "card", "netbanking", "gateway"]).default("gateway"),
  gateway_provider: z.string().default("mock_razorpay"),
  metadata: z.record(z.unknown()).optional(),
});

export const POST = handle(async ({ req, params }) => {
  const { tenancy: tc, principal } = await resolvePortal(params.token);
  const body = await parseBody(req, OnlinePayRequest);

  // 1. Fetch and validate invoice
  const [inv] = await adminDb
    .select()
    .from(invoice)
    .where(eq(invoice.id, body.invoice_id))
    .limit(1);

  if (!inv) throw NotFound("Invoice not found");
  if (inv.tenancyId !== tc.id) throw Forbidden("Invoice does not belong to this tenancy");
  if (inv.status === "paid") throw BadRequest("Invoice is already fully paid");

  // 2. Generate realistic Gateway Transaction ID & UTR
  const randomRef = randomBytes(4).toString("hex").toUpperCase();
  const timestamp = Date.now().toString().slice(-6);
  const gatewayTxnId = `GW-PAY-${timestamp}-${randomRef}`;
  const gatewayUtr = `UTR${Date.now()}${randomBytes(2).toString("hex").toUpperCase()}`;

  // Map payment method to schema enum (upi, bank, cash)
  const dbMode = body.payment_method === "card" || body.payment_method === "netbanking"
    ? "bank"
    : "upi";

  const p = await adminDb.transaction(async (tx) => {
    // 3. Create verified payment record
    const [inserted] = await tx
      .insert(payment)
      .values({
        orgId: tc.orgId,
        invoiceId: inv.id,
        amountPaise: inv.amountPaise,
        paidOn: todayISO(),
        mode: dbMode,
        utr: `${gatewayTxnId} / ${gatewayUtr}`,
        status: "verified", // Online gateway payments are instantly captured & verified
        claimedByTenancyId: tc.id,
        verifiedAt: new Date(),
      })
      .returning();

    // 4. Mark invoice as paid
    await tx
      .update(invoice)
      .set({ status: "paid" })
      .where(eq(invoice.id, inv.id));

    // 5. Record audit trail
    await recordAudit(tx, principal, "payment.online_gateway_capture", "payment", inserted.id, null, {
      invoice_number: inv.number,
      amount_paise: inv.amountPaise,
      method: body.payment_method,
      gateway_txn_id: gatewayTxnId,
      gateway_utr: gatewayUtr,
    });

    return inserted;
  });

  return json(
    {
      id: p.id,
      status: p.status,
      invoice_status: "paid",
      amount_paise: p.amountPaise,
      transaction_id: gatewayTxnId,
      utr: gatewayUtr,
      paid_on: p.paidOn,
      mode: body.payment_method,
      message: "Payment successfully captured and verified via online gateway.",
    },
    201,
  );
});

