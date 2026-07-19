/**
 * Storage abstraction — local disk in v1 (ported from backend/app/services/storage.py).
 * Swappable for Supabase Storage / S3 later without touching callers.
 *
 * NOTE: on serverless (Vercel) the filesystem is ephemeral — switch getStorage() to a
 * Supabase Storage implementation there. On a long-running Node host, local disk works.
 */
import "server-only";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { randomUUID } from "node:crypto";

import { config } from "@/lib/server/config";

class LocalStorage {
  constructor(
    private baseDir: string,
    private publicBaseUrl: string,
  ) {
    this.publicBaseUrl = publicBaseUrl.replace(/\/+$/, "");
  }

  /** Persist bytes; return a public URL of the form `${base}/files/<rel>`. */
  async save(data: Buffer, filename: string, subdir = ""): Promise<string> {
    const safe = `${randomUUID().replace(/-/g, "")}-${basename(filename)}`;
    const rel = subdir ? join(subdir, safe) : safe;
    const absPath = join(this.baseDir, rel);
    await mkdir(dirname(absPath), { recursive: true });
    await writeFile(absPath, data);
    return `${this.publicBaseUrl}/files/${rel}`;
  }

  /** Resolve a stored URL back to a filesystem path (for serving), if local. */
  localPath(url: string): string | null {
    const marker = "/files/";
    const i = url.indexOf(marker);
    if (i === -1) return null;
    return join(this.baseDir, url.slice(i + marker.length));
  }

  async read(relPath: string): Promise<Buffer> {
    return readFile(join(this.baseDir, relPath));
  }
}

export function getStorage() {
  return new LocalStorage(config.uploadDir, config.publicBaseUrl);
}
