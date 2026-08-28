import "server-only";
import nodemailer from "nodemailer";
import type { Tx } from "@/lib/server/db/pools";
import { notificationLog, organisation } from "@/lib/server/db/schema";
import { eq } from "drizzle-orm";

export interface StaffCredentialsEmailParams {
  orgId: string;
  recipientName: string;
  recipientEmail: string;
  recipientPhone?: string | null;
  password: string;
  role: string;
  roleTitle: string; // e.g. "Owner", "Co-Owner", "Property Manager"
  propertyName?: string | null;
  loginUrl?: string;
}

/**
 * Builds plaintext version of the credentials email.
 */
export function buildCredentialsTextEmail(params: StaffCredentialsEmailParams & { orgName: string; loginUrl: string }): string {
  let text = `Hello ${params.recipientName},\n\n`;
  text += `You have been added as ${params.roleTitle} for ${params.orgName}.\n\n`;
  text += `Here are your login credentials to access the management portal:\n\n`;
  text += `• Portal URL: ${params.loginUrl}\n`;
  text += `• Login Email: ${params.recipientEmail}\n`;
  text += `• Temporary Password: ${params.password}\n`;
  if (params.propertyName) {
    text += `• Assigned Property: ${params.propertyName}\n`;
  }
  text += `\nPlease log in and change your password upon your first sign-in for security.\n\n`;
  text += `Best regards,\n${params.orgName} Management Team`;
  return text;
}

/**
 * Builds responsive, styled HTML email for staff credentials.
 */
export function buildCredentialsHtmlEmail(params: StaffCredentialsEmailParams & { orgName: string; loginUrl: string }): string {
  const roleBadgeColor =
    params.roleTitle.toLowerCase().includes("owner")
      ? "background: #eef2ff; color: #4338ca; border: 1px solid #c7d2fe;"
      : "background: #fef3c7; color: #92400e; border: 1px solid #fde68a;";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your Account Credentials - ${escapeHtml(params.orgName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 24px 12px; }
    .container { max-width: 540px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }
    .header { background: #0f172a; padding: 28px 24px; text-align: center; color: #ffffff; }
    .header h1 { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
    .header p { margin: 6px 0 0; font-size: 13px; color: #94a3b8; }
    .content { padding: 28px 24px; }
    .greeting { font-size: 16px; font-weight: 600; margin-bottom: 8px; }
    .subtitle { font-size: 14px; color: #64748b; line-height: 1.5; margin-bottom: 20px; }
    .role-badge { display: inline-block; padding: 4px 12px; border-radius: 9999px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; ${roleBadgeColor} margin-bottom: 20px; }
    .credentials-box { background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 12px; padding: 18px; margin: 20px 0; }
    .cred-row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px dashed #cbd5e1; font-size: 13px; }
    .cred-row:last-child { border-bottom: none; }
    .cred-label { color: #64748b; font-weight: 500; }
    .cred-val { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-weight: 700; color: #0f172a; word-break: break-all; }
    .btn-container { text-align: center; margin: 26px 0 16px; }
    .btn { display: inline-block; background: #2563eb; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 10px; font-weight: 600; font-size: 14px; box-shadow: 0 2px 4px rgba(37, 99, 235, 0.2); }
    .notice { font-size: 12px; color: #64748b; background: #fffbeb; border: 1px solid #fef3c7; border-radius: 8px; padding: 10px 14px; margin-top: 20px; line-height: 1.4; }
    .footer { border-top: 1px solid #f1f5f9; padding: 18px 24px; text-align: center; font-size: 11px; color: #94a3b8; background: #fafafa; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${escapeHtml(params.orgName)}</h1>
      <p>Management &amp; Team Portal</p>
    </div>
    <div class="content">
      <div class="greeting">Hello, ${escapeHtml(params.recipientName)} 👋</div>
      <div class="subtitle">
        You have been granted access to <strong>${escapeHtml(params.orgName)}</strong>.
      </div>
      <div>
        <span class="role-badge">${escapeHtml(params.roleTitle)}</span>
      </div>

      <div class="credentials-box">
        <div class="cred-row">
          <span class="cred-label">Login Email</span>
          <span class="cred-val">${escapeHtml(params.recipientEmail)}</span>
        </div>
        <div class="cred-row">
          <span class="cred-label">Temporary Password</span>
          <span class="cred-val">${escapeHtml(params.password)}</span>
        </div>
        ${
          params.propertyName
            ? `<div class="cred-row">
                <span class="cred-label">Assigned Property</span>
                <span class="cred-val">${escapeHtml(params.propertyName)}</span>
              </div>`
            : ""
        }
      </div>

      <div class="btn-container">
        <a href="${escapeHtml(params.loginUrl)}" class="btn" target="_blank">Login to Management Portal &rarr;</a>
      </div>

      <div class="notice">
        🔒 <strong>Security Tip:</strong> Please log in and immediately update your password under your profile settings.
      </div>
    </div>
    <div class="footer">
      This is an automated administrative notification for ${escapeHtml(params.recipientEmail)}.
    </div>
  </div>
</body>
</html>`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Creates nodemailer transport if SMTP config is present in env.
 */
function getEmailTransporter() {
  const host = process.env.SMTP_HOST?.trim();
  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.replace(/\s+/g, ""); // Strip whitespace from App Passwords

  if (host && user && pass) {
    return nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
  }
  return null;
}

/**
 * Dispatches staff login credentials email and records it in notification_log.
 */
export async function sendStaffCredentialsEmail(
  tx: Tx,
  params: StaffCredentialsEmailParams
): Promise<{ success: boolean; logId: string; mocked?: boolean; error?: string }> {
  // 1. Resolve Org name
  let orgName = "PG Residency";
  if (params.orgId) {
    const [org] = await tx
      .select({ name: organisation.name })
      .from(organisation)
      .where(eq(organisation.id, params.orgId))
      .limit(1);
    if (org?.name) orgName = org.name;
  }

  const publicUrl = process.env.PUBLIC_BASE_URL || "http://localhost:3000";
  const loginUrl = params.loginUrl || `${publicUrl}/login`;

  const fullParams = {
    ...params,
    orgName,
    loginUrl,
  };

  const textContent = buildCredentialsTextEmail(fullParams);
  const htmlContent = buildCredentialsHtmlEmail(fullParams);
  const subject = `Welcome to ${orgName} - Your Login Credentials (${params.roleTitle})`;
  const smtpUser = process.env.SMTP_USER?.trim();
  const defaultFrom = smtpUser ? `"${orgName}" <${smtpUser}>` : `"${orgName}" <no-reply@pgapp.io>`;
  const fromAddress = process.env.SMTP_FROM?.trim() || defaultFrom;

  let isMocked = true;
  let sendError: string | undefined;

  const transporter = getEmailTransporter();
  if (transporter) {
    try {
      await transporter.sendMail({
        from: fromAddress,
        to: params.recipientEmail,
        subject,
        text: textContent,
        html: htmlContent,
      });
      isMocked = false;
    } catch (err: any) {
      console.error("[EmailService] Failed to dispatch email via SMTP:", err);
      sendError = err?.message || "SMTP dispatch failed";
    }
  } else {
    // Log cleanly in dev/mock mode
    console.info(`[EmailService:Mock] Credentials email generated for ${params.recipientEmail} (${params.roleTitle}):\n${textContent}`);
  }

  // 2. Persist in notification_log
  const [log] = await tx
    .insert(notificationLog)
    .values({
      orgId: params.orgId,
      eventType: "staff_credentials",
      recipientName: params.recipientName,
      recipientPhone: params.recipientPhone || "N/A",
      message: textContent,
      channel: "email",
      status: sendError ? "failed" : "sent",
      metadata: {
        recipient_email: params.recipientEmail,
        role: params.role,
        role_title: params.roleTitle,
        property_name: params.propertyName || null,
        mocked: isMocked,
        error: sendError || null,
      },
    })
    .returning();

  return {
    success: !sendError,
    logId: log.id,
    mocked: isMocked,
    error: sendError,
  };
}
