/** POST /api/v1/uploads — multipart file upload, org-foldered (files.py::upload_file). */
import { getStorage } from "@/lib/server/services/storage";
import { BadRequest, HttpError, json } from "@/lib/server/http/errors";
import { authRoute } from "@/lib/server/http/handler";

export const runtime = "nodejs";

export const POST = authRoute(async ({ req, principal }) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw BadRequest("Missing file");

  const data = Buffer.from(await file.arrayBuffer());
  if (data.length > 10 * 1024 * 1024) throw new HttpError(413, "File too large (max 10MB)");

  const subdir = principal.orgId ?? "shared";
  const url = await getStorage().save(data, file.name || "upload.bin", subdir);
  return json({ url });
});
