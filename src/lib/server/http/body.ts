/** Parse + validate a JSON request body with Zod, mapping failures to 400 (FastAPI-style). */
import "server-only";
import { z, type ZodType } from "zod";

import { BadRequest } from "@/lib/server/http/errors";

export async function parseBody<S extends ZodType>(
  req: Request,
  schema: S,
): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw BadRequest("Invalid JSON body");
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const first = result.error.issues[0];
    const path = first?.path.join(".") || "body";
    throw BadRequest(`${path}: ${first?.message ?? "invalid"}`);
  }
  return result.data;
}
