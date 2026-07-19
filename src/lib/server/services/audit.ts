/**
 * Append-only audit log (ported from backend/app/services/audit.py). The caller passes
 * the org-scoped `tx` so the insert commits as part of the same transaction as the write
 * it records — and is subject to the same RLS org wall.
 */
import "server-only";

import { auditLog } from "@/lib/server/db/schema";
import type { Tx } from "@/lib/server/db/pools";
import type { Principal } from "@/lib/server/rbac/principal";

export async function recordAudit(
  tx: Tx,
  principal: Principal,
  action: string,
  entityType: string,
  entityId?: string | null,
  before?: unknown,
  after?: unknown,
): Promise<void> {
  await tx.insert(auditLog).values({
    orgId: principal.orgId,
    actorUserId: principal.userId,
    actorLabel: principal.actorLabel,
    action,
    entityType,
    entityId: entityId != null ? String(entityId) : null,
    before: before ?? null,
    after: after ?? null,
  });
}
