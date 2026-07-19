/**
 * JWT for staff (super_admin / org_owner / property_manager), ported from
 * backend/app/core/security.py. Same HS256 secret + claim shape ({sub, type, iat, exp,
 * role, org_id}), so tokens are wire-compatible with the FastAPI implementation.
 *
 * Uses `jose` (Web Crypto) — works in both the Node and Edge runtimes.
 */
import "server-only";
import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { randomBytes } from "node:crypto";

import { config } from "@/lib/server/config";

const secret = () => new TextEncoder().encode(config.jwtSecret);

export type TokenType = "access" | "refresh";

export interface AccessClaims extends JWTPayload {
  sub: string;
  type: "access";
  role: string;
  org_id: string | null;
}

async function sign(sub: string, type: TokenType, ttlSeconds: number, extra: JWTPayload) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ type, ...extra })
    .setProtectedHeader({ alg: config.jwtAlgorithm })
    .setSubject(sub)
    .setIssuedAt(now)
    .setExpirationTime(now + ttlSeconds)
    .sign(secret());
}

export function createAccessToken(userId: string, role: string, orgId: string | null) {
  return sign(userId, "access", config.accessTokenTtlMinutes * 60, { role, org_id: orgId });
}

export function createRefreshToken(userId: string) {
  return sign(userId, "refresh", config.refreshTokenTtlDays * 24 * 60 * 60, {});
}

/** Verify signature + expiry and return the raw payload. Throws on any failure. */
export async function decodeToken(token: string): Promise<JWTPayload> {
  const { payload } = await jwtVerify(token, secret(), {
    algorithms: [config.jwtAlgorithm],
  });
  return payload;
}

/** Opaque tenant magic-link token (long-lived; revoked on move-out). */
export function generateMagicToken(): string {
  return randomBytes(32).toString("base64url");
}
