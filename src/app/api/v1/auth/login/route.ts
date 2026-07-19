/** POST /api/v1/auth/login — ported from backend/app/api/v1/auth.py::login */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { adminDb } from "@/lib/server/db/pools";
import { userAccount } from "@/lib/server/db/schema";
import { verifyPassword } from "@/lib/server/auth/password";
import { createAccessToken, createRefreshToken } from "@/lib/server/auth/jwt";
import { parseBody } from "@/lib/server/http/body";
import { Forbidden, Unauthorized, json } from "@/lib/server/http/errors";
import { handle } from "@/lib/server/http/handler";

export const runtime = "nodejs";

const LoginRequest = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const POST = handle(async ({ req }) => {
  const body = await parseBody(req, LoginRequest);
  const [user] = await adminDb
    .select()
    .from(userAccount)
    .where(eq(userAccount.email, body.email.toLowerCase()))
    .limit(1);

  if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
    throw Unauthorized("Invalid email or password");
  }
  if (!user.isActive) throw Forbidden("Account disabled");

  return json({
    access_token: await createAccessToken(user.id, user.role, user.orgId),
    refresh_token: await createRefreshToken(user.id),
  });
});
