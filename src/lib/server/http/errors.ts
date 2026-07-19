/**
 * HTTP error + response helpers. Mirrors FastAPI's HTTPException + the {"detail": ...}
 * body shape the frontend's lib/api.ts already parses, so the client is unchanged.
 */
import { NextResponse } from "next/server";

export class HttpError extends Error {
  status: number;
  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.name = "HttpError";
  }
}

// Convenience constructors matching the status codes used across the FastAPI handlers.
export const Unauthorized = (d = "Not authenticated") => new HttpError(401, d);
export const Forbidden = (d = "Forbidden") => new HttpError(403, d);
export const NotFound = (d = "Not found") => new HttpError(404, d);
export const BadRequest = (d = "Bad request") => new HttpError(400, d);
export const Conflict = (d = "Conflict") => new HttpError(409, d);

/** JSON body with FastAPI-compatible {"detail": ...} on errors. */
export function jsonError(status: number, detail: string) {
  return NextResponse.json({ detail }, { status });
}

/** Success helper — mirrors returning a model (200) or None (204). */
export function json<T>(data: T, status = 200) {
  if (status === 204 || data === undefined) return new NextResponse(null, { status: 204 });
  return NextResponse.json(data, { status });
}
