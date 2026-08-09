/**
 * POST /api/v1/tenants/excel-import — bulk tenant import from an .xlsx sheet.
 * Normalizes headers, resolves property/room/bed in memory (or auto-allocates based on pricing),
 * creates tenant and tenancy, updates bed status, creates deposit entries, and generates lease agreements.
 */
import { and, eq, inArray } from "drizzle-orm";
import * as XLSX from "xlsx";

import { generateMagicToken } from "@/lib/server/auth/jwt";
import {
  agreement,
  bed,
  depositEntry,
  organisation,
  property,
  room,
  tenancy,
  tenant,
} from "@/lib/server/db/schema";
import { buildAgreementData, TEMPLATE_VERSION } from "@/lib/server/domain/agreement";
import { json, jsonError } from "@/lib/server/http/errors";
import { orgRoute } from "@/lib/server/http/handler";
import { assertPropertyAccess } from "@/lib/server/rbac/guards";
import { recordAudit } from "@/lib/server/services/audit";

export const runtime = "nodejs";

const normalizeKey = (key: string) => key.toLowerCase().replace(/[^a-z0-9]/g, "");

export const POST = orgRoute("tenants:create", async ({ req, principal, tx }) => {
  const orgId = principal.orgId!;

  // 1. Read file from request
  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file") as File | null;
  if (!file) {
    return jsonError(400, "No file uploaded.");
  }

  const bytes = await file.arrayBuffer();
  const buffer = Buffer.from(bytes);

  // 2. Parse Excel
  let rows: Record<string, any>[] = [];
  try {
    const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: "" });
  } catch (err: any) {
    return jsonError(400, `Failed to parse Excel file: ${err.message || err}`);
  }

  if (rows.length === 0) {
    return jsonError(400, "Excel file is empty.");
  }

  // 3. Query all properties in organisation to perform in-memory resolution
  const allProperties = await tx.select().from(property).where(eq(property.orgId, orgId));
  if (allProperties.length === 0) {
    return jsonError(400, "No properties found in this organisation. Please create a property first.");
  }

  // Filter properties scoped by manager access
  const accessibleProperties = allProperties.filter((p) => {
    try {
      assertPropertyAccess(principal, p.id);
      return true;
    } catch {
      return false;
    }
  });

  if (accessibleProperties.length === 0) {
    return jsonError(400, "You do not have access to any properties in this organisation.");
  }

  const propertyIds = accessibleProperties.map((p) => p.id);
  const allRooms = await tx.select().from(room).where(inArray(room.propertyId, propertyIds));
  const roomIds = allRooms.map((r) => r.id);
  const allBeds = roomIds.length
    ? await tx.select().from(bed).where(inArray(bed.roomId, roomIds))
    : [];

  // 4. Build helper maps for O(1) matching in loop
  const propertyByNameMap = new Map<string, typeof property.$inferSelect>();
  for (const p of accessibleProperties) {
    propertyByNameMap.set(p.name.toLowerCase().trim(), p);
  }

  const roomByPropAndNumMap = new Map<string, typeof room.$inferSelect>();
  for (const r of allRooms) {
    const key = `${r.propertyId}:${r.number.toLowerCase().trim()}`;
    roomByPropAndNumMap.set(key, r);
  }

  const roomNumberByIdMap = new Map<string, string>();
  for (const r of allRooms) {
    roomNumberByIdMap.set(r.id, r.number.toLowerCase().trim());
  }

  const bedByRoomAndLabelMap = new Map<string, typeof bed.$inferSelect>();
  for (const b of allBeds) {
    const labelLower = b.label.toLowerCase().trim();
    // Key 1: exact label match
    bedByRoomAndLabelMap.set(`${b.roomId}:${labelLower}`, b);

    // Key 2: if label is roomNumber-label (e.g. "101-a"), also register it with just the suffix (e.g. "a")
    const rNum = roomNumberByIdMap.get(b.roomId);
    if (rNum) {
      const prefix = `${rNum}-`;
      if (labelLower.startsWith(prefix)) {
        const suffix = labelLower.substring(prefix.length);
        bedByRoomAndLabelMap.set(`${b.roomId}:${suffix}`, b);
      }
    }
  }

  const bedsByRoomIdMap = new Map<string, (typeof bed.$inferSelect)[]>();
  for (const b of allBeds) {
    const list = bedsByRoomIdMap.get(b.roomId) ?? [];
    list.push(b);
    bedsByRoomIdMap.set(b.roomId, list);
  }

  const roomsByPropIdMap = new Map<string, (typeof room.$inferSelect)[]>();
  for (const r of allRooms) {
    const list = roomsByPropIdMap.get(r.propertyId) ?? [];
    list.push(r);
    roomsByPropIdMap.set(r.propertyId, list);
  }

  // 5. Validation loop
  const errors: string[] = [];
  const validatedRows: {
    fullName: string;
    phone: string;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
    parentContactName: string | null;
    parentContactPhone: string | null;
    bed: typeof bed.$inferSelect;
    room: typeof room.$inferSelect;
    property: typeof property.$inferSelect;
    agreedRentPaise: number;
    depositPaise: number;
    joinDate: string;
    prorataMode: "actual_days" | "thirty_day";
  }[] = [];

  const alreadyAllottedBedIds = new Set<string>();

  for (let i = 0; i < rows.length; i++) {
    const rawRow = rows[i];
    const rowNumber = i + 2; // Row 1 is header

    // Normalize keys
    const normRow: Record<string, any> = {};
    for (const [k, v] of Object.entries(rawRow)) {
      normRow[normalizeKey(k)] = v;
    }

    // Extract fields
    const fullName = String(normRow["fullname"] || "").trim();
    const phone = String(normRow["phone"] || "").trim();
    const propName = String(normRow["propertyname"] || normRow["property"] || "").trim();
    const roomNum = String(normRow["roomnumber"] || normRow["room"] || "").trim();
    const bedLabel = String(normRow["bedlabel"] || normRow["bed"] || "").trim();

    const rawRent = normRow["agreedrent"] || normRow["rent"];
    const rawDeposit = normRow["deposit"];
    const rawJoinDate = normRow["joindate"] || normRow["date"];
    const prorataModeVal = String(normRow["proratamode"] || "actual_days").trim();

    const emergencyName = String(normRow["emergencycontactname"] || "").trim();
    const emergencyPhone = String(normRow["emergencycontactphone"] || "").trim();
    const parentName = String(normRow["parentcontactname"] || "").trim();
    const parentPhone = String(normRow["parentcontactphone"] || "").trim();

    // Validate essentials
    if (!fullName) {
      errors.push(`Row ${rowNumber}: Resident name is missing.`);
      continue;
    }
    if (!phone) {
      errors.push(`Row ${rowNumber}: Phone number is missing.`);
      continue;
    }
    if (!propName) {
      errors.push(`Row ${rowNumber}: Property name is missing.`);
      continue;
    }

    // Find Property
    const prop = propertyByNameMap.get(propName.toLowerCase());
    if (!prop) {
      errors.push(`Row ${rowNumber}: Property '${propName}' not found or you do not have access to it.`);
      continue;
    }

    // Parse Agreed Rent
    let agreedRentVal = 0;
    if (rawRent !== undefined && rawRent !== "") {
      agreedRentVal = Number(rawRent);
      if (isNaN(agreedRentVal) || agreedRentVal <= 0) {
        errors.push(`Row ${rowNumber}: Invalid monthly rent '${rawRent}'. Must be a positive number.`);
        continue;
      }
    }

    // Parse Deposit
    let depositVal = 0;
    if (rawDeposit !== undefined && rawDeposit !== "") {
      depositVal = Number(rawDeposit);
      if (isNaN(depositVal) || depositVal < 0) {
        errors.push(`Row ${rowNumber}: Invalid deposit '${rawDeposit}'. Must be a non-negative number.`);
        continue;
      }
    }

    // Parse Join Date
    let joinDateStr = "";
    if (rawJoinDate) {
      if (rawJoinDate instanceof Date) {
        joinDateStr = rawJoinDate.toISOString().split("T")[0];
      } else {
        const dateStr = String(rawJoinDate).trim();
        const numDate = Number(dateStr);
        if (!isNaN(numDate) && numDate > 0) {
          const dateObj = new Date((numDate - 25569) * 86400 * 1000);
          joinDateStr = dateObj.toISOString().split("T")[0];
        } else if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
          joinDateStr = dateStr;
        } else {
          const dateObj = new Date(dateStr);
          if (!isNaN(dateObj.getTime())) {
            joinDateStr = dateObj.toISOString().split("T")[0];
          } else {
            errors.push(`Row ${rowNumber}: Invalid join date '${dateStr}'.`);
            continue;
          }
        }
      }
    } else {
      joinDateStr = new Date().toISOString().split("T")[0];
    }

    const prorataMode: "actual_days" | "thirty_day" =
      prorataModeVal === "thirty_day" || prorataModeVal === "30_day"
        ? "thirty_day"
        : "actual_days";

    let selectedBed: typeof bed.$inferSelect | null = null;
    let selectedRoom: typeof room.$inferSelect | null = null;

    if (roomNum && bedLabel) {
      // Case A: Room and bed specified
      const roomKey = `${prop.id}:${roomNum.toLowerCase()}`;
      const targetRoom = roomByPropAndNumMap.get(roomKey);
      if (!targetRoom) {
        errors.push(`Row ${rowNumber}: Room '${roomNum}' not found in property '${propName}'.`);
        continue;
      }

      const bedKey = `${targetRoom.id}:${bedLabel.toLowerCase()}`;
      const targetBed = bedByRoomAndLabelMap.get(bedKey);
      if (!targetBed) {
        errors.push(`Row ${rowNumber}: Bed '${bedLabel}' not found in room '${roomNum}'.`);
        continue;
      }

      if (targetBed.status !== "vacant") {
        errors.push(`Row ${rowNumber}: Bed '${bedLabel}' in room '${roomNum}' is currently '${targetBed.status}'.`);
        continue;
      }

      if (alreadyAllottedBedIds.has(targetBed.id)) {
        errors.push(`Row ${rowNumber}: Bed '${bedLabel}' in room '${roomNum}' is already assigned to a previous row in this sheet.`);
        continue;
      }

      selectedBed = targetBed;
      selectedRoom = targetRoom;
    } else if (!roomNum && !bedLabel) {
      // Case B: Auto-allot based on rent price
      if (agreedRentVal <= 0) {
        errors.push(`Row ${rowNumber}: agreed_rent is required for auto-allotment when room and bed labels are not specified.`);
        continue;
      }

      const targetRentPaise = Math.round(agreedRentVal * 100);
      const propRooms = roomsByPropIdMap.get(prop.id) ?? [];
      const matchingRooms = propRooms.filter((r) => r.defaultRatePaise === targetRentPaise);

      if (matchingRooms.length === 0) {
        errors.push(`Row ${rowNumber}: No rooms in property '${propName}' are priced at ₹${agreedRentVal.toLocaleString()}.`);
        continue;
      }

      for (const r of matchingRooms) {
        const roomBeds = bedsByRoomIdMap.get(r.id) ?? [];
        const vacantBed = roomBeds.find(
          (b) => b.status === "vacant" && !alreadyAllottedBedIds.has(b.id)
        );
        if (vacantBed) {
          selectedBed = vacantBed;
          selectedRoom = r;
          break;
        }
      }

      if (!selectedBed || !selectedRoom) {
        errors.push(`Row ${rowNumber}: No vacant beds found in property '${propName}' with pricing matching ₹${agreedRentVal.toLocaleString()}.`);
        continue;
      }
    } else {
      errors.push(`Row ${rowNumber}: Both room_number and bed_label must be specified, or both left empty for auto-allotment.`);
      continue;
    }

    const agreedRentPaise = agreedRentVal > 0 ? Math.round(agreedRentVal * 100) : selectedRoom.defaultRatePaise;
    const depositPaise =
      rawDeposit !== undefined && rawDeposit !== ""
        ? Math.round(depositVal * 100)
        : agreedRentPaise * 2;

    alreadyAllottedBedIds.add(selectedBed.id);

    validatedRows.push({
      fullName,
      phone,
      emergencyContactName: emergencyName || null,
      emergencyContactPhone: emergencyPhone || null,
      parentContactName: parentName || null,
      parentContactPhone: parentPhone || null,
      bed: selectedBed,
      room: selectedRoom,
      property: prop,
      agreedRentPaise,
      depositPaise,
      joinDate: joinDateStr,
      prorataMode,
    });
  }

  // If there are any validation errors, abort and return a summary
  if (errors.length > 0) {
    return jsonError(400, `Import failed:\n${errors.join("\n")}`);
  }

  // 6. DB transaction insertions
  const [org] = await tx.select().from(organisation).where(eq(organisation.id, orgId)).limit(1);
  if (!org) {
    return jsonError(400, "Organisation not found.");
  }

  for (const rowData of validatedRows) {
    // A. Insert tenant
    const [tRow] = await tx
      .insert(tenant)
      .values({
        orgId,
        fullName: rowData.fullName,
        phone: rowData.phone,
        emergencyContactName: rowData.emergencyContactName,
        emergencyContactPhone: rowData.emergencyContactPhone,
        parentContactName: rowData.parentContactName,
        parentContactPhone: rowData.parentContactPhone,
      })
      .returning();

    // B. Insert tenancy (active status, magic token)
    const [tcRow] = await tx
      .insert(tenancy)
      .values({
        orgId,
        tenantId: tRow.id,
        bedId: rowData.bed.id,
        agreedRentPaise: rowData.agreedRentPaise,
        depositPaise: rowData.depositPaise,
        joinDate: rowData.joinDate,
        prorataMode: rowData.prorataMode,
        status: "active",
        magicToken: generateMagicToken(),
      })
      .returning();

    // C. Set bed status to occupied
    await tx.update(bed).set({ status: "occupied" }).where(eq(bed.id, rowData.bed.id));

    // D. Deposit entry if deposit > 0
    if (rowData.depositPaise > 0) {
      await tx.insert(depositEntry).values({
        orgId,
        tenancyId: tcRow.id,
        entryType: "collected",
        amountPaise: rowData.depositPaise,
        note: "Security Deposit Paid",
        authorUserId: principal.userId,
      });
    }

    // E. Create agreement merging properties
    const agreementData = buildAgreementData({
      org,
      tenant: tRow,
      tenancy: tcRow,
      bed: rowData.bed,
      room: rowData.room,
      property: rowData.property,
    });

    await tx.insert(agreement).values({
      orgId,
      tenancyId: tcRow.id,
      tenantId: tRow.id,
      templateVersion: TEMPLATE_VERSION,
      status: "sent",
      data: agreementData,
    });

    // F. Audit logs
    await recordAudit(tx, principal, "tenant.create", "tenant", tRow.id, null, {
      full_name: rowData.fullName,
    });
    await recordAudit(tx, principal, "booking.create", "tenancy", tcRow.id, null, {
      bed_id: rowData.bed.id,
      agreed_rent_paise: rowData.agreedRentPaise,
      deposit_paise: rowData.depositPaise,
    });
  }

  return json({ imported: validatedRows.length });
});
