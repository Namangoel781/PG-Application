/**
 * GET /files/[...path] — serve a stored upload (files.py::serve_file). Root-level (not under
 * /api/v1) because storage.save() returns `${PUBLIC_BASE_URL}/files/<rel>` URLs.
 */
import { stat } from "node:fs/promises";
import { extname } from "node:path";

import { getStorage } from "@/lib/server/services/storage";
import { jsonError } from "@/lib/server/http/errors";

export const runtime = "nodejs";

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const rel = path.join("/");
  const storage = getStorage();
  const fsPath = storage.localPath(`/files/${rel}`);
  if (!fsPath) return jsonError(404, "File not found");

  try {
    const info = await stat(fsPath);
    if (!info.isFile()) return jsonError(404, "File not found");
  } catch {
    return jsonError(404, "File not found");
  }

  const data = await storage.read(rel);
  const type = MIME[extname(fsPath).toLowerCase()] ?? "application/octet-stream";
  return new Response(new Uint8Array(data), { headers: { "content-type": type } });
}
