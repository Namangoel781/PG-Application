/**
 * GET/POST/PUT /api/v1/tenants/[id]/settlement — move-out deposit reconciliation & checkout.
 */
import { z } from "zod";
import { and, eq, inArray, sql } from "drizzle-orm";

import {
  bed,
  depositEntry,
  invoice,
  moveOutSettlement,
  payment,
  property,
  room,
  tenancy,
  tenant,
} from "@/lib/server/db/schema";
import { parseBody } from "@/lib/server/http/body";
import { BadRequest, NotFound, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { isManager } from "@/lib/server/rbac/principal";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

export const GET = orgRoute("tenants:read", async ({ params, principal, tx }) => {
  const tenantId = params.id;

  // 1. Fetch active/notice tenancy for this tenant
  const [tc] = await tx
    .select()
    .from(tenancy)
    .where(and(eq(tenancy.orgId, principal.orgId!), eq(tenancy.tenantId, tenantId)))
    .orderBy(sql`${tenancy.createdAt} DESC`)
    .limit(1);

  if (!tc) throw NotFound("No tenancy record found for resident");

  const [t] = await tx.select().from(tenant).where(eq(tenant.id, tenantId)).limit(1);
  const [b] = await tx.select().from(bed).where(eq(bed.id, tc.bedId)).limit(1);
  const [r] = await tx.select().from(room).where(eq(room.id, b.roomId)).limit(1);
  const [p] = await tx.select().from(property).where(eq(property.id, r.propertyId)).limit(1);

  if (isManager(principal)) {
    assertPropertyAccess(principal, r.propertyId);
  }

  // 2. Fetch pending unpaid invoices
  const unpaidInvoices = await tx
    .select()
    .from(invoice)
    .where(
      and(
        eq(invoice.tenancyId, tc.id),
        inArray(invoice.status, ["sent", "partial", "overdue"])
      )
    );

  // Sum payments made against these invoices
  let totalPendingRentPaise = 0;
  for (const inv of unpaidInvoices) {
    const verifiedPayments = await tx
      .select({ total: sql<number>`COALESCE(SUM(amount_paise), 0)::bigint` })
      .from(payment)
      .where(and(eq(payment.invoiceId, inv.id), eq(payment.status, "verified")));
    const paidPaise = Number(verifiedPayments[0]?.total || 0);
    totalPendingRentPaise += Math.max(0, inv.amountPaise - paidPaise);
  }

  // 3. Fetch existing settlement if already drafted
  const [existingSettlement] = await tx
    .select()
    .from(moveOutSettlement)
    .where(eq(moveOutSettlement.tenancyId, tc.id))
    .limit(1);

  const depositPaise = tc.depositPaise || 0;
  const deductionsPaise = existingSettlement?.deductionsPaise || 0;
  const unbilledElectricityPaise = existingSettlement?.unbilledElectricityPaise || 0;
  const pendingRentPaise = totalPendingRentPaise;
  const netRefundPaise = Math.max(
    0,
    depositPaise - (pendingRentPaise + unbilledElectricityPaise + deductionsPaise)
  );

  return json({
    tenancy_id: tc.id,
    tenant_id: t.id,
    tenant_name: t.fullName,
    phone: t.phone,
    property_id: p.id,
    property_name: p.name,
    room_number: r.number,
    bed_label: b.label,
    join_date: tc.joinDate,
    notice_date: tc.noticeDate || new Date().toISOString().split("T")[0],
    move_out_date: tc.moveOutDate || new Date().toISOString().split("T")[0],
    tenancy_status: tc.status,
    deposit_paise: depositPaise,
    pending_rent_paise: pendingRentPaise,
    unbilled_electricity_paise: unbilledElectricityPaise,
    deductions_paise: deductionsPaise,
    deduction_breakdown: existingSettlement?.deductionBreakdown || [],
    net_refund_paise: netRefundPaise,
    status: existingSettlement?.status || "draft",
    refund_mode: existingSettlement?.refundMode || null,
    refund_utr: existingSettlement?.refundUtr || null,
    refund_account_info: existingSettlement?.refundAccountInfo || null,
    inspection_notes: existingSettlement?.inspectionNotes || "",
    settled_at: existingSettlement?.settledAt || null,
  });
});

const SettlementDraftSchema = z.object({
  notice_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  move_out_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  deductions_paise: z.number().int().min(0).default(0),
  unbilled_electricity_paise: z.number().int().min(0).default(0),
  deduction_breakdown: z.array(
    z.object({
      category: z.string(),
      amount_paise: z.number().int().min(0),
      reason: z.string(),
    })
  ).default([]),
  inspection_notes: z.string().max(1000).optional(),
});

export const POST = orgRoute("tenants:update", async ({ params, req, principal, tx }) => {
  const tenantId = params.id;
  const body = await parseBody(req, SettlementDraftSchema);

  const [tc] = await tx
    .select()
    .from(tenancy)
    .where(and(eq(tenancy.orgId, principal.orgId!), eq(tenancy.tenantId, tenantId)))
    .orderBy(sql`${tenancy.createdAt} DESC`)
    .limit(1);

  if (!tc) throw NotFound("No tenancy found");

  // Sum pending rent
  const unpaidInvoices = await tx
    .select()
    .from(invoice)
    .where(
      and(
        eq(invoice.tenancyId, tc.id),
        inArray(invoice.status, ["sent", "partial", "overdue"])
      )
    );

  let totalPendingRentPaise = 0;
  for (const inv of unpaidInvoices) {
    const verifiedPayments = await tx
      .select({ total: sql<number>`COALESCE(SUM(amount_paise), 0)::bigint` })
      .from(payment)
      .where(and(eq(payment.invoiceId, inv.id), eq(payment.status, "verified")));
    const paidPaise = Number(verifiedPayments[0]?.total || 0);
    totalPendingRentPaise += Math.max(0, inv.amountPaise - paidPaise);
  }

  const depositPaise = tc.depositPaise || 0;
  const netRefundPaise = Math.max(
    0,
    depositPaise - (totalPendingRentPaise + body.unbilled_electricity_paise + body.deductions_paise)
  );

  const [existing] = await tx
    .select()
    .from(moveOutSettlement)
    .where(eq(moveOutSettlement.tenancyId, tc.id))
    .limit(1);

  let settlement;
  if (existing) {
    [settlement] = await tx
      .update(moveOutSettlement)
      .set({
        noticeDate: body.notice_date,
        moveOutDate: body.move_out_date,
        pendingRentPaise: totalPendingRentPaise,
        unbilledElectricityPaise: body.unbilled_electricity_paise,
        deductionsPaise: body.deductions_paise,
        deductionBreakdown: body.deduction_breakdown,
        netRefundPaise,
        inspectionNotes: body.inspection_notes || null,
        inspectedByUserId: principal.userId,
        updatedAt: new Date(),
      })
      .where(eq(moveOutSettlement.id, existing.id))
      .returning();
  } else {
    [settlement] = await tx
      .insert(moveOutSettlement)
      .values({
        orgId: principal.orgId!,
        tenancyId: tc.id,
        noticeDate: body.notice_date,
        moveOutDate: body.move_out_date,
        depositPaise,
        pendingRentPaise: totalPendingRentPaise,
        unbilledElectricityPaise: body.unbilled_electricity_paise,
        deductionsPaise: body.deductions_paise,
        deductionBreakdown: body.deduction_breakdown,
        netRefundPaise,
        status: "draft",
        inspectionNotes: body.inspection_notes || null,
        inspectedByUserId: principal.userId,
      })
      .returning();
  }

  return json(settlement);
});

const FinalizeSettlementSchema = z.object({
  refund_mode: z.enum(["upi", "bank", "cash"]),
  refund_utr: z.string().max(80).optional(),
  refund_account_info: z.string().max(200).optional(),
});

export const PUT = orgRoute("tenants:update", async ({ params, req, principal, tx }) => {
  const tenantId = params.id;
  const body = await parseBody(req, FinalizeSettlementSchema);

  const [tc] = await tx
    .select()
    .from(tenancy)
    .where(and(eq(tenancy.orgId, principal.orgId!), eq(tenancy.tenantId, tenantId)))
    .orderBy(sql`${tenancy.createdAt} DESC`)
    .limit(1);

  if (!tc) throw NotFound("No tenancy found");

  const [settlement] = await tx
    .select()
    .from(moveOutSettlement)
    .where(eq(moveOutSettlement.tenancyId, tc.id))
    .limit(1);

  if (!settlement) throw BadRequest("Must draft settlement calculation before finalizing");

  const now = new Date();

  // 1. Mark settlement as settled
  const [finalSettlement] = await tx
    .update(moveOutSettlement)
    .set({
      status: "settled",
      refundMode: body.refund_mode,
      refundUtr: body.refund_utr || null,
      refundAccountInfo: body.refund_account_info || null,
      settledAt: now,
      updatedAt: now,
    })
    .where(eq(moveOutSettlement.id, settlement.id))
    .returning();

  // 2. Mark tenancy as archived + record move-out date + revoke magic token
  await tx
    .update(tenancy)
    .set({
      status: "archived",
      moveOutDate: settlement.moveOutDate,
      tokenRevoked: true,
      updatedAt: now,
    })
    .where(eq(tenancy.id, tc.id));

  // 3. Release bed to 'vacant'
  await tx
    .update(bed)
    .set({
      status: "vacant",
      blockedReason: null,
      updatedAt: now,
    })
    .where(eq(bed.id, tc.bedId));

  // 4. Record deposit entry for refund if amount > 0
  if (settlement.netRefundPaise > 0) {
    await tx.insert(depositEntry).values({
      orgId: principal.orgId!,
      tenancyId: tc.id,
      entryType: "refunded",
      amountPaise: settlement.netRefundPaise,
      note: `Move-out refund via ${body.refund_mode}${body.refund_utr ? ` (UTR: ${body.refund_utr})` : ""}`,
      authorUserId: principal.userId,
    });
  }

  // 5. Audit log
  await recordAudit(
    tx,
    principal,
    "tenancy.move_out_settled",
    "move_out_settlement",
    settlement.id,
    null,
    {
      net_refund_paise: settlement.netRefundPaise,
      refund_mode: body.refund_mode,
      refund_utr: body.refund_utr,
    }
  );

  return json(finalSettlement);
});
