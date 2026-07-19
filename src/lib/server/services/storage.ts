/**
 * Storage abstraction — local disk in v1 (ported from backend/app/services/storage.py).
 * Swappable for Supabase Storage / S3 later without touching callers.
 *
 * NOTE: on serverless (Vercel) the filesystem is ephemeral — switch getStorage() to a
 * Supabase Storage implementation there. On a long-running Node host, local disk works.
 */
import "server-only";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { basename, dirname, join, extname } from "node:path";
import { randomUUID } from "node:crypto";

import { config } from "@/lib/server/config";

const MIME_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

export interface StorageBackend {
  save(data: Buffer, filename: string, subdir?: string): Promise<string>;
  localPath(url: string): string | null;
  read(relPath: string): Promise<Buffer>;
}

class LocalStorage implements StorageBackend {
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

class SupabaseStorage implements StorageBackend {
  constructor(
    private supabaseUrl: string,
    private serviceRoleKey: string,
    private bucket: string,
  ) {}

  /** Persist bytes; return a public URL of the form `${supabaseUrl}/storage/v1/object/public/${bucket}/${path}`. */
  async save(data: Buffer, filename: string, subdir = ""): Promise<string> {
    const safe = `${randomUUID().replace(/-/g, "")}-${basename(filename)}`;
    const relPath = subdir ? `${subdir}/${safe}` : safe;
    const normalizedPath = relPath.replace(/\\/g, "/");

    const ext = extname(filename).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";

    const url = `${this.supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/${this.bucket}/${normalizedPath}`;

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "apikey": this.serviceRoleKey,
        "Authorization": `Bearer ${this.serviceRoleKey}`,
        "Content-Type": contentType,
      },
      body: new Uint8Array(data),
    });

    if (!res.ok) {
      const errorText = await res.text().catch(() => "");
      throw new Error(`Failed to upload to Supabase Storage: ${res.status} ${res.statusText} - ${errorText}`);
    }

    return `${this.supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${this.bucket}/${normalizedPath}`;
  }

  localPath(url: string): string | null {
    // Supabase does not have local path for uploads
    return null;
  }

  async read(relPath: string): Promise<Buffer> {
    const url = `${this.supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${this.bucket}/${relPath.replace(/\\/g, "/")}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to read from Supabase Storage: ${res.status} ${res.statusText}`);
    }
    const arrayBuffer = await res.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }
}

export function getStorage(): StorageBackend {
  if (config.storageBackend === "supabase") {
    return new SupabaseStorage(
      config.supabaseUrl,
      config.supabaseServiceRoleKey,
      config.supabaseStorageBucket,
    );
  }
  return new LocalStorage(config.uploadDir, config.publicBaseUrl);
}
