/**
 * POST /api/v1/tenants/excel-import — bulk tenant import from an .xlsx sheet.
 * TODO(Phase 3 follow-up): port tenants.py::bulk_import_tenants. Needs an xlsx parser
 * (the Python side uses openpyxl); add `xlsx`/`exceljs` and replicate the header-matching
 * + per-row resolve (property/room/bed by name) + tenancy creation. This maps to the
 * "Reports/Import" (M6) surface, which the UI still marks as SOON.
 */
import { jsonError } from "@/lib/server/http/errors";
import { authRoute } from "@/lib/server/http/handler";
import { requirePermission } from "@/lib/server/rbac/guards";

export const runtime = "nodejs";

export const POST = authRoute(async ({ principal }) => {
  requirePermission(principal, "tenants:create");
  return jsonError(501, "Excel import not yet ported (Phase 3 follow-up / M6)");
});
