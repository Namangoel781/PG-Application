/**
 * POST /api/v1/portal/[token]/uploads — resident photo upload via magic-link (no staff JWT).
 * Identity is the token (resolvePortal); files are foldered under the resident's org.
 * Mirrors the staff /uploads endpoint but authenticated by the portal token instead.
 */
import { resolvePortal } from "@/lib/server/domain/portal";
import { getStorage } from "@/lib/server/services/storage";
import { BadRequest, HttpError, json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const POST = handle(async ({ req, params }) => {
  const { tenancy: tc } = await resolvePortal(params.token); // 404/410 on bad/revoked token

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw BadRequest("Missing file");

  const data = Buffer.from(await file.arrayBuffer());
  if (data.length > 10 * 1024 * 1024) throw new HttpError(413, "File too large (max 10MB)");

  const url = await getStorage().save(data, file.name || "upload.bin", tc.orgId);
  return json({ url });
});
