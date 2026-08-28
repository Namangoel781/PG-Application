import "server-only";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import type { Tx } from "@/lib/server/db/pools";
import {
  DEFAULT_NOTIFICATION_MATRIX,
  DEFAULT_WA_TEMPLATES,
  notificationLog,
  organisation,
} from "@/lib/server/db/schema";
import type { WhatsAppEventType } from "@/lib/types";

/**
 * Sanitizes phone number to international 12-digit Indian format for WhatsApp.
 * e.g. "+91 98765-43210" -> "919876543210"
 * "9876543210" -> "919876543210"
 */
export function normalizeIndianPhone(rawPhone: string): string {
  if (!rawPhone) return "";
  let digits = rawPhone.replace(/\D/g, "");
  if (digits.length === 10) {
    digits = `91${digits}`;
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = `91${digits.slice(1)}`;
  } else if (digits.length === 12 && digits.startsWith("91")) {
    // already clean
  }
  return digits;
}

/**
 * Replaces {{variable}} placeholders with values.
 */
export function renderTemplate(
  templateText: string,
  variables: Record<string, string | number | null | undefined>
): string {
  let rendered = templateText;
  for (const [key, val] of Object.entries(variables)) {
    const regex = new RegExp(`{{\\s*${key}\\s*}}`, "g");
    rendered = rendered.replace(regex, String(val ?? ""));
  }
  // Strip any remaining unreplaced {{tags}}
  rendered = rendered.replace(/{{\s*[\w.]+\s*}}/g, "");
  return rendered;
}

/**
 * Builds direct WhatsApp Web / Desktop / Mobile App Intent link.
 */
export function buildWhatsAppUrl(cleanPhone: string, message: string): string {
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}

/**
 * Dispatches and logs a WhatsApp message to the notification outbox.
 */
export async function logAndPrepareWhatsApp(
  tx: Tx,
  orgId: string,
  params: {
    eventType: WhatsAppEventType;
    recipientName: string;
    recipientPhone: string;
    variables?: Record<string, string | number | null | undefined>;
    customMessage?: string | null;
    metadata?: Record<string, unknown>;
  }
) {
  // 1. Fetch organization templates and notification matrix
  const [org] = await tx
    .select()
    .from(organisation)
    .where(eq(organisation.id, orgId))
    .limit(1);

  const templates = {
    ...DEFAULT_WA_TEMPLATES,
    ...(org?.waTemplates as Record<string, string> || {}),
  };

  const matrix = {
    ...DEFAULT_NOTIFICATION_MATRIX,
    ...(org?.notificationMatrix as Record<string, boolean> || {}),
  };

  // 2. Build full variable dictionary and resolve template/custom message
  const currentMonth = new Date().toLocaleString("en-IN", { month: "long", year: "numeric" });
  const allVars: Record<string, string | number | null | undefined> = {
    org: org?.name || "PG Residency",
    name: params.recipientName,
    tenant_name: params.recipientName,
    month: currentMonth,
    date: new Date().toLocaleDateString("en-IN"),
    ...(params.variables || {}),
  };

  let rawMessage = params.customMessage;
  if (!rawMessage || !rawMessage.trim()) {
    const templateKey = params.eventType in templates ? params.eventType : "announcement";
    rawMessage = (templates as Record<string, string>)[templateKey] || DEFAULT_WA_TEMPLATES.announcement;
  }

  const messageText = renderTemplate(rawMessage, allVars);

  // 3. Format Phone & build WhatsApp URL
  const cleanPhone = normalizeIndianPhone(params.recipientPhone);
  const waLink = cleanPhone ? buildWhatsAppUrl(cleanPhone, messageText) : null;

  // 4. Insert into notification_log
  const [log] = await tx
    .insert(notificationLog)
    .values({
      orgId,
      eventType: params.eventType,
      recipientName: params.recipientName,
      recipientPhone: cleanPhone || params.recipientPhone,
      message: messageText,
      channel: "whatsapp",
      status: "sent",
      waLink,
      metadata: params.metadata || {},
    })
    .returning();

  return {
    logId: log.id,
    message: messageText,
    waLink,
    cleanPhone,
    recipientName: params.recipientName,
    eventType: params.eventType,
    matrixEnabled: true,
  };
}

/**
 * Dispatches staff login credentials WhatsApp notification.
 */
export async function sendStaffCredentialsWhatsApp(
  tx: Tx,
  orgId: string,
  params: {
    recipientName: string;
    recipientPhone: string;
    recipientEmail: string;
    password: string;
    role: string;
    roleTitle: string;
    propertyName?: string | null;
    loginUrl?: string;
  }
) {
  const publicUrl = process.env.PUBLIC_BASE_URL || "http://localhost:3000";
  const loginUrl = params.loginUrl || `${publicUrl}/login`;
  const propertyLine = params.propertyName ? `• *Assigned Property:* ${params.propertyName}\n` : "";

  return await logAndPrepareWhatsApp(tx, orgId, {
    eventType: "staff_credentials",
    recipientName: params.recipientName,
    recipientPhone: params.recipientPhone,
    variables: {
      role_title: params.roleTitle,
      email: params.recipientEmail,
      password: params.password,
      login_url: loginUrl,
      property_line: propertyLine,
    },
    metadata: {
      email: params.recipientEmail,
      role: params.role,
      role_title: params.roleTitle,
      property_name: params.propertyName || null,
    },
  });
}

