import { eq, and, sql, desc, gte } from "drizzle-orm";
import crypto from "crypto";
import {
  cashHandshake,
  invoice,
  payment,
  tenancy,
  tenant,
  userAccount,
  managerCashSettlement,
  property,
  bed,
  room,
} from "@/lib/server/db/schema";
import { NotFound, BadRequest, Forbidden } from "@/lib/server/http/errors";
import { todayISO } from "@/lib/server/domain/tenant";
import { logAndPrepareWhatsApp } from "./whatsapp";
import type { Principal } from "@/lib/server/rbac/principal";

/**
 * Creates or refreshes a dynamic Cash Handshake for an unpaid invoice.
 */
export async function createCashHandshake(
  tx: any,
  tenancyId: string,
  invoiceId: string
) {
  const [inv] = await tx
    .select()
    .from(invoice)
    .where(and(eq(invoice.id, invoiceId), eq(invoice.tenancyId, tenancyId)))
    .limit(1);

  if (!inv) {
    throw NotFound("Invoice not found for this resident.");
  }

  if (inv.status === "paid") {
    throw BadRequest("This invoice is already settled and paid.");
  }

  // Generate 4-digit code (1000 - 9999)
  const handshakeCode = Math.floor(1000 + Math.random() * 9000).toString();
  // Generate secure QR Token
  const qrToken = `cash_${crypto.randomBytes(16).toString("hex")}`;
  // 10 minutes expiry
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  // Invalidate any older pending handshakes for this invoice
  await tx
    .update(cashHandshake)
    .set({ status: "expired", updatedAt: new Date() })
    .where(
      and(
        eq(cashHandshake.invoiceId, invoiceId),
        eq(cashHandshake.status, "pending")
      )
    );

  const [hs] = await tx
    .insert(cashHandshake)
    .values({
      orgId: inv.orgId,
      tenancyId,
      invoiceId: inv.id,
      amountPaise: inv.amountPaise,
      handshakeCode,
      qrToken,
      status: "pending",
      expiresAt,
    })
    .returning();

  return hs;
}

/**
 * Gets the latest active handshake status for a tenant invoice.
 */
export async function getActiveCashHandshake(
  tx: any,
  tenancyId: string,
  invoiceId: string
) {
  const [hs] = await tx
    .select()
    .from(cashHandshake)
    .where(
      and(
        eq(cashHandshake.tenancyId, tenancyId),
        eq(cashHandshake.invoiceId, invoiceId)
      )
    )
    .orderBy(desc(cashHandshake.createdAt))
    .limit(1);

  return hs || null;
}

/**
 * Staff scans QR code or inputs 4-digit code to verify physical cash handover.
 */
export async function verifyCashHandshake(
  tx: any,
  principal: Principal,
  params: {
    qr_token?: string;
    handshake_code?: string;
    invoice_id?: string;
  }
) {
  let hsQuery;

  if (params.qr_token) {
    hsQuery = and(
      eq(cashHandshake.qrToken, params.qr_token),
      eq(cashHandshake.orgId, principal.orgId!)
    );
  } else if (params.handshake_code) {
    hsQuery = and(
      eq(cashHandshake.handshakeCode, params.handshake_code),
      params.invoice_id ? eq(cashHandshake.invoiceId, params.invoice_id) : sql`true`,
      eq(cashHandshake.orgId, principal.orgId!)
    );
  } else {
    throw BadRequest("Either qr_token or handshake_code is required.");
  }

  const [hs] = await tx
    .select()
    .from(cashHandshake)
    .where(hsQuery)
    .orderBy(desc(cashHandshake.createdAt))
    .limit(1);

  if (!hs) {
    throw NotFound("Invalid or expired Cash Handshake code / QR.");
  }

  if (hs.status === "verified") {
    throw BadRequest("This cash payment has already been verified.");
  }

  if (new Date(hs.expiresAt).getTime() < Date.now()) {
    await tx
      .update(cashHandshake)
      .set({ status: "expired" })
      .where(eq(cashHandshake.id, hs.id));
    throw BadRequest("This Cash Handshake has expired. Please ask the resident to generate a new QR.");
  }

  // Load invoice & tenant info
  const [inv] = await tx.select().from(invoice).where(eq(invoice.id, hs.invoiceId)).limit(1);
  if (!inv) throw NotFound("Associated invoice not found.");

  const [t] = await tx.select().from(tenancy).where(eq(tenancy.id, hs.tenancyId)).limit(1);
  const [tenantProfile] = await tx.select().from(tenant).where(eq(tenant.id, t.tenantId)).limit(1);
  const [bedItem] = await tx.select().from(bed).where(eq(bed.id, t.bedId)).limit(1);
  const [roomItem] = await tx.select().from(room).where(eq(room.id, bedItem.roomId)).limit(1);
  const [propItem] = await tx.select().from(property).where(eq(property.id, roomItem.propertyId)).limit(1);

  // If user is property_manager, ensure they manage this property
  if (principal.role === "property_manager" && principal.propertyId !== propItem.id) {
    throw Forbidden("You are not assigned to collect cash for this property.");
  }

  const now = new Date();

  // 1. Mark Handshake as Verified
  await tx
    .update(cashHandshake)
    .set({
      status: "verified",
      verifiedByUserId: principal.userId,
      verifiedAt: now,
      updatedAt: now,
    })
    .where(eq(cashHandshake.id, hs.id));

  // 2. Insert Verified Payment
  const [p] = await tx
    .insert(payment)
    .values({
      orgId: principal.orgId!,
      invoiceId: inv.id,
      amountPaise: hs.amountPaise,
      paidOn: todayISO(),
      mode: "cash",
      status: "verified",
      enteredByUserId: principal.userId,
      verifiedByUserId: principal.userId,
      verifiedAt: now,
    })
    .returning();

  // 3. Mark Invoice as Paid
  await tx
    .update(invoice)
    .set({
      status: "paid",
      updatedAt: now,
    })
    .where(eq(invoice.id, inv.id));

  // 4. Send Instant Verified WhatsApp Receipt
  if (tenantProfile?.phone) {
    await logAndPrepareWhatsApp(tx, principal.orgId!, {
      eventType: "receipt",
      recipientName: tenantProfile.fullName,
      recipientPhone: tenantProfile.phone,
      variables: {
        name: tenantProfile.fullName,
        amount: `₹${(hs.amountPaise / 100).toLocaleString("en-IN")}`,
        month: inv.periodMonth,
        room: roomItem.number,
        link: `${process.env.APP_URL || "http://localhost:3000"}/portal/${t.magicToken}`,
      },
      metadata: {
        invoice_number: inv.number,
        payment_id: p.id,
        collected_by_user_id: principal.userId,
        mode: "cash_qr_handshake",
      },
    });
  }

  return {
    handshake: hs,
    payment: p,
    tenant_name: tenantProfile?.fullName,
    room_number: roomItem?.number,
    property_name: propItem?.name,
    amount_paise: hs.amountPaise,
    verified_at: now,
  };
}

/**
 * Computes Cash-in-Hand balances across all managers in the organization.
 */
export async function getManagerCashLedger(tx: any, orgId: string) {
  // 1. Fetch all managers in the org with assigned property name
  const managers = await tx
    .select({
      id: userAccount.id,
      fullName: userAccount.fullName,
      email: userAccount.email,
      phone: userAccount.phone,
      propertyId: userAccount.propertyId,
      propertyName: property.name,
    })
    .from(userAccount)
    .leftJoin(property, eq(userAccount.propertyId, property.id))
    .where(
      and(
        eq(userAccount.orgId, orgId),
        eq(userAccount.role, "property_manager")
      )
    );

  // 2. Fetch all verified cash payments with tenant, room, and invoice details
  const cashPayments = await tx
    .select({
      id: payment.id,
      amountPaise: payment.amountPaise,
      paidOn: payment.paidOn,
      verifiedByUserId: payment.verifiedByUserId,
      collectorName: userAccount.fullName,
      createdAt: payment.createdAt,
      invoiceId: payment.invoiceId,
      invoiceNumber: invoice.number,
      tenantName: tenant.fullName,
      roomNumber: room.number,
      propertyName: property.name,
    })
    .from(payment)
    .leftJoin(userAccount, eq(payment.enteredByUserId, userAccount.id))
    .leftJoin(invoice, eq(payment.invoiceId, invoice.id))
    .leftJoin(tenancy, eq(invoice.tenancyId, tenancy.id))
    .leftJoin(tenant, eq(tenancy.tenantId, tenant.id))
    .leftJoin(bed, eq(tenancy.bedId, bed.id))
    .leftJoin(room, eq(bed.roomId, room.id))
    .leftJoin(property, eq(room.propertyId, property.id))
    .where(and(eq(payment.orgId, orgId), eq(payment.mode, "cash"), eq(payment.status, "verified")))
    .orderBy(desc(payment.createdAt));

  // 3. Fetch all manager physical settlements
  const settlements = await tx
    .select({
      id: managerCashSettlement.id,
      managerUserId: managerCashSettlement.managerUserId,
      managerName: userAccount.fullName,
      settledByUserId: managerCashSettlement.settledByUserId,
      amountPaise: managerCashSettlement.amountPaise,
      notes: managerCashSettlement.notes,
      settledAt: managerCashSettlement.settledAt,
    })
    .from(managerCashSettlement)
    .leftJoin(userAccount, eq(managerCashSettlement.managerUserId, userAccount.id))
    .where(eq(managerCashSettlement.orgId, orgId))
    .orderBy(desc(managerCashSettlement.settledAt));

  // 4. Compute per-manager totals
  const managerSummaries = managers.map((mgr: any) => {
    const collected = cashPayments
      .filter((p: any) => p.verifiedByUserId === mgr.id)
      .reduce((sum: number, p: any) => sum + p.amountPaise, 0);

    const settled = settlements
      .filter((s: any) => s.managerUserId === mgr.id)
      .reduce((sum: number, s: any) => sum + s.amountPaise, 0);

    return {
      manager_id: mgr.id,
      manager_name: mgr.fullName,
      email: mgr.email,
      phone: mgr.phone,
      property_name: mgr.propertyName || null,
      total_collected_paise: collected,
      total_settled_paise: settled,
      cash_in_hand_paise: Math.max(0, collected - settled),
    };
  });

  const managerIds = new Set(managers.map((m: any) => m.id));
  let ownerDirectCollectedPaise = 0;
  let managerTotalCollectedPaise = 0;

  for (const p of cashPayments) {
    if (p.verifiedByUserId && managerIds.has(p.verifiedByUserId)) {
      managerTotalCollectedPaise += p.amountPaise;
    } else {
      ownerDirectCollectedPaise += p.amountPaise;
    }
  }

  const totalCashCollectedOrg = cashPayments.reduce((sum: number, p: any) => sum + p.amountPaise, 0);
  const managerTotalSettledPaise = settlements.reduce((sum: number, s: any) => sum + s.amountPaise, 0);
  const managerTotalUnsettledPaise = Math.max(0, managerTotalCollectedPaise - managerTotalSettledPaise);

  return {
    manager_summaries: managerSummaries,
    total_unsettled_cash_paise: managerTotalUnsettledPaise,
    owner_direct_collected_paise: ownerDirectCollectedPaise,
    total_collected_cash_paise: totalCashCollectedOrg,
    total_settled_cash_paise: managerTotalSettledPaise,
    recent_settlements: settlements.slice(0, 30),
    recent_cash_collections: cashPayments.slice(0, 30),
  };
}

/**
 * Records physical cash handover from a manager to the owner.
 */
export async function recordManagerCashSettlement(
  tx: any,
  orgId: string,
  ownerUserId: string,
  params: {
    manager_user_id: string;
    amount_paise: number;
    notes?: string;
  }
) {
  if (params.amount_paise <= 0) {
    throw BadRequest("Settlement amount must be positive.");
  }

  const [mgr] = await tx
    .select()
    .from(userAccount)
    .where(and(eq(userAccount.id, params.manager_user_id), eq(userAccount.orgId, orgId)))
    .limit(1);

  if (!mgr) {
    throw NotFound("Manager not found in this organization.");
  }

  const [settlement] = await tx
    .insert(managerCashSettlement)
    .values({
      orgId,
      managerUserId: params.manager_user_id,
      settledByUserId: ownerUserId,
      amountPaise: params.amount_paise,
      notes: params.notes ?? null,
      settledAt: new Date(),
    })
    .returning();

  return settlement;
}
