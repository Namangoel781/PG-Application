/**
 * POST /api/v1/portal/[token]/pay/razorpay/create-order
 * Creates an official Razorpay payment order for the specified invoice.
 */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { invoice, organisation, tenant } from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { parseBody } from "@/lib/server/http/body";
import { Forbidden, NotFound, BadRequest, json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";
import { createRazorpayOrder } from "@/lib/server/services/razorpay";

export const runtime = "nodejs";

const CreateOrderRequest = z.object({
  invoice_id: z.string().uuid(),
});

export const POST = handle(async ({ req, params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const body = await parseBody(req, CreateOrderRequest);

  // 1. Fetch and validate invoice
  const [inv] = await adminDb
    .select()
    .from(invoice)
    .where(eq(invoice.id, body.invoice_id))
    .limit(1);

  if (!inv) throw NotFound("Invoice not found");
  if (inv.tenancyId !== tc.id) throw Forbidden("Invoice does not belong to this resident");
  if (inv.status === "paid") throw BadRequest("Invoice is already paid");

  // 2. Fetch organisation & tenant info for checkout display
  const [org] = await adminDb
    .select()
    .from(organisation)
    .where(eq(organisation.id, tc.orgId))
    .limit(1);

  const [t] = await adminDb
    .select()
    .from(tenant)
    .where(eq(tenant.id, tc.tenantId))
    .limit(1);

  // 3. Create order via Razorpay service
  const order = await createRazorpayOrder(inv.amountPaise, inv.number, {
    invoice_id: inv.id,
    tenancy_id: tc.id,
    period_month: inv.periodMonth,
  });

  return json({
    order_id: order.orderId,
    amount_paise: order.amountPaise,
    currency: order.currency,
    key_id: order.keyId,
    invoice_id: inv.id,
    invoice_number: inv.number,
    org_name: org?.name ?? "PG Residency",
    tenant_name: t?.fullName ?? "Resident",
    tenant_phone: t?.phone ?? "",
    is_mock: order.isMock,
  });
});
