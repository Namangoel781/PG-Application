/**
 * POST /api/v1/portal/[token]/agreement/sign — resident e-signs (v1: typed-name + OTP-lite).
 * Records signer name, timestamp, IP and a signature reference; idempotent once signed.
 * The audit fields are also written into `data` so the rendered document footer shows them.
 */
import { z } from "zod";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";

import { adminDb } from "@/lib/server/db/pools";
import { agreement } from "@/lib/server/db/schema";
import { agreementRead } from "@/lib/server/domain/agreement";
import { resolvePortal } from "@/lib/server/domain/portal";
import { parseBody } from "@/lib/server/http/body";
import { json, NotFound } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

const SignBody = z.object({ signer_name: z.string().min(1).max(200) });

export const POST = handle(async ({ req, params }) => {
  const { tenancy: tc } = await resolvePortal(params.token);

  const [a] = await adminDb.select().from(agreement).where(eq(agreement.tenancyId, tc.id)).limit(1);
  if (!a) throw NotFound("No agreement to sign yet");
  if (a.status === "signed") return json(agreementRead(a)); // already signed — no-op

  const body = await parseBody(req, SignBody);
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  const ref = randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
  const now = new Date();

  const data = {
    ...(a.data as Record<string, unknown>),
    signed_at: now.toISOString(),
    signature_ref: ref,
    signer_ip: ip,
    signer_name: body.signer_name,
  };

  const [updated] = await adminDb
    .update(agreement)
    .set({ status: "signed", signedAt: now, signerName: body.signer_name, signerIp: ip, signatureRef: ref, data })
    .where(eq(agreement.id, a.id))
    .returning();

  return json(agreementRead(updated));
});
