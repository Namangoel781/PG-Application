/** POST /api/v1/portal/[token]/pay — resident claims payment on own invoice (portal.py::pay_own_invoice). */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { invoice, payment } from "@/lib/server/db/schema";
import { resolvePortal } from "@/lib/server/domain/portal";
import { todayISO } from "@/lib/server/domain/tenant";
import { parseBody } from "@/lib/server/http/body";
import { Forbidden, NotFound, json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

const PayRequest = z.object({ invoice_id: z.string().uuid(), utr: z.string().nullish() });

export const POST = handle(async ({ req, params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);
  const body = await parseBody(req, PayRequest);

  const [inv] = await adminDb.select().from(invoice).where(eq(invoice.id, body.invoice_id)).limit(1);
  if (!inv) throw NotFound("Invoice not found");
  if (inv.tenancyId !== tc.id) throw Forbidden("Not your invoice");

  const [p] = await adminDb
    .insert(payment)
    .values({
      orgId: tc.orgId,
      invoiceId: inv.id,
      amountPaise: inv.amountPaise,
      paidOn: todayISO(),
      mode: "upi",
      utr: body.utr ?? null,
      status: "claimed", // awaits manager verification
      claimedByTenancyId: tc.id,
    })
    .returning();
  return json({ id: p.id, status: p.status }, 201);
});
