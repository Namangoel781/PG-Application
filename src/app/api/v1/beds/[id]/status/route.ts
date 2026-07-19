/**
 * PATCH /api/v1/beds/[id]/status — manual block/unblock (properties.py::update_bed_status).
 * occupied/notice are driven by tenancy actions, never set directly here.
 */
import { z } from "zod";
import { eq } from "drizzle-orm";

import { bed } from "@/lib/server/db/schema";
import { bedOut, loadBed } from "@/lib/server/domain/property";
import { parseBody } from "@/lib/server/http/body";
import { Conflict, json } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const BedStatusUpdate = z.object({
  status: z.enum(["vacant", "occupied", "notice", "blocked"]),
  blocked_reason: z.string().max(300).nullish(),
});

export const PATCH = orgRoute("beds:update", async ({ req, params, principal, tx }) => {
  const { bed: b } = await loadBed(tx, principal, params.id);
  const body = await parseBody(req, BedStatusUpdate);

  if (body.status === "occupied" || body.status === "notice") {
    throw Conflict("occupied/notice are set by tenancy actions, not directly");
  }
  if (body.status === "blocked" && b.status === "occupied") {
    throw Conflict("Cannot block an occupied bed");
  }

  const before = { status: b.status };
  const [updated] = await tx
    .update(bed)
    .set({
      status: body.status,
      blockedReason: body.status === "blocked" ? (body.blocked_reason ?? null) : null,
    })
    .where(eq(bed.id, b.id))
    .returning();

  await recordAudit(tx, principal, `bed.${body.status}`, "bed", b.id, before, {
    status: updated.status,
  });
  return json(bedOut(updated));
});
