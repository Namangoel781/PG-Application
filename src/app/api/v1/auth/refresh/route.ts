/** POST /api/v1/auth/refresh — ported from backend/app/api/v1/auth.py::refresh */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { userAccount } from "@/lib/server/db/schema";
import { createAccessToken, createRefreshToken, decodeToken } from "@/lib/server/auth/jwt";
import { parseBody } from "@/lib/server/http/body";
import { Unauthorized, json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

const RefreshRequest = z.object({ refresh_token: z.string().min(1) });

export const POST = handle(async ({ req }) => {
  const body = await parseBody(req, RefreshRequest);

  let payload;
  try {
    payload = await decodeToken(body.refresh_token);
  } catch {
    throw Unauthorized("Invalid refresh token");
  }
  if (payload.type !== "refresh") throw Unauthorized("Wrong token type");

  const sub = typeof payload.sub === "string" ? payload.sub : null;
  const [user] = sub
    ? await adminDb.select().from(userAccount).where(eq(userAccount.id, sub)).limit(1)
    : [];
  if (!user || !user.isActive) throw Unauthorized("User not found");

  return json({
    access_token: await createAccessToken(user.id, user.role, user.orgId),
    refresh_token: await createRefreshToken(user.id),
  });
});
