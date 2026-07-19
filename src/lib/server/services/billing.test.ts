import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { generateTenancyInvoice } from "./billing";
import { getTableConfig } from "drizzle-orm/pg-core";
import {
  bed,
  electricityReading,
  invoice,
  organisation,
  room,
  tenancy,
} from "../db/schema";

const getTableName = (table: any): string => {
  try {
    return getTableConfig(table).name;
  } catch {
    return (table && table._ && table._.name) || "";
  }
};

const createMockTx = (config: {
  existingInvoice?: any[];
  organisation?: any[];
  bed?: any[];
  room?: any[];
  readings?: any[];
  occupants?: any[];
  existingInvoicesForOccupants?: any[];
  insertedInvoice?: any[];
}) => {
  const updateCalls: any[] = [];
  const insertCalls: any[] = [];
  let selectCallCount = 0;

  const chain = {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockImplementation((table) => {
      const tableName = getTableName(table);
      return {
        leftJoin: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        then: (resolve: any) => {
          let data: any = [];
          if (tableName === "invoice") {
            // First call is checking existing invoice for the tenancy
            // Second call is checking existing invoices for all occupants
            selectCallCount++;
            if (selectCallCount === 1) {
              data = config.existingInvoice || [];
            } else {
              data = config.existingInvoicesForOccupants || [];
            }
          } else if (tableName === "organisation") {
            data = config.organisation || [];
          } else if (tableName === "bed") {
            data = config.bed || [];
          } else if (tableName === "room") {
            data = config.room || [];
          } else if (tableName === "electricity_reading") {
            data = config.readings || [];
          } else if (tableName === "tenancy") {
            data = config.occupants || [];
          }
          return Promise.resolve(resolve(data));
        },
      };
    }),
    update: vi.fn().mockImplementation((table) => {
      return {
        set: vi.fn().mockImplementation((values) => {
          return {
            where: vi.fn().mockImplementation((whereClause) => {
              updateCalls.push({ table: getTableName(table), values });
              return Promise.resolve();
            }),
          };
        }),
      };
    }),
    insert: vi.fn().mockImplementation((table) => {
      return {
        values: vi.fn().mockImplementation((values) => {
          return {
            returning: vi.fn().mockImplementation(() => {
              insertCalls.push({ table: getTableName(table), values });
              return Promise.resolve(config.insertedInvoice || [values]);
            }),
          };
        }),
      };
    }),
  };

  return { tx: chain as any, updateCalls, insertCalls };
};

describe("generateTenancyInvoice Electricity Split", () => {
  const mockOrg = { id: "org-1", gstRate: 0, gstType: "exclusive", invoiceDueDay: 5 };
  const mockBed = { id: "bed-1", roomId: "room-1" };
  const mockRoom = { id: "room-1", defaultRatePaise: 100000 };
  const mockReading = {
    id: "reading-1",
    roomId: "room-1",
    billingMonth: "2026-07",
    previousReading: 100,
    currentReading: 200,
    ratePerUnitPaise: 10,
    totalAmountPaise: 1000, // 1000 paise (10 Rs)
    isBilled: false,
  };
  const mockOccupants = [{ id: "tenancy-1" }, { id: "tenancy-2" }];

  it("should bill first occupant their split, and NOT set isBilled = true", async () => {
    const { tx, updateCalls, insertCalls } = createMockTx({
      existingInvoice: [],
      organisation: [mockOrg],
      bed: [mockBed],
      room: [mockRoom],
      readings: [mockReading],
      occupants: mockOccupants,
      existingInvoicesForOccupants: [], // no existing invoices yet
      insertedInvoice: [{ id: "inv-1" }],
    });

    const activeTenancy = {
      id: "tenancy-1",
      orgId: "org-1",
      bedId: "bed-1",
      tenantId: "tenant-1",
      status: "active" as const,
      agreedRentPaise: 50000,
      joinDate: "2026-07-01",
    };

    const inv = await generateTenancyInvoice(tx, activeTenancy as any, "2026-07");

    expect(inv).not.toBeNull();
    expect(insertCalls).toHaveLength(1);
    const lineItems = insertCalls[0].values.lineItems;

    // Check electricity split is 1000 / 2 = 500 paise
    const elecItem = lineItems.find((item: any) => item.label === "Electricity Bill Split");
    expect(elecItem).toBeDefined();
    expect(elecItem.amount_paise).toBe(500);

    // Reading should NOT be updated to isBilled = true yet
    expect(updateCalls).toHaveLength(0);
  });

  it("should bill second occupant their split, and set isBilled = true because all occupants are invoiced", async () => {
    const { tx, updateCalls, insertCalls } = createMockTx({
      existingInvoice: [],
      organisation: [mockOrg],
      bed: [mockBed],
      room: [mockRoom],
      readings: [mockReading],
      occupants: mockOccupants,
      // First occupant tenancy-1 already has an invoice
      existingInvoicesForOccupants: [{ tenancyId: "tenancy-1", periodMonth: "2026-07" }],
      insertedInvoice: [{ id: "inv-2" }],
    });

    const activeTenancy = {
      id: "tenancy-2",
      orgId: "org-1",
      bedId: "bed-1",
      tenantId: "tenant-2",
      status: "active" as const,
      agreedRentPaise: 50000,
      joinDate: "2026-07-01",
    };

    const inv = await generateTenancyInvoice(tx, activeTenancy as any, "2026-07");

    expect(inv).not.toBeNull();
    expect(insertCalls).toHaveLength(1);
    const lineItems = insertCalls[0].values.lineItems;

    const elecItem = lineItems.find((item: any) => item.label === "Electricity Bill Split");
    expect(elecItem).toBeDefined();
    expect(elecItem.amount_paise).toBe(500);

    // Reading should be updated to isBilled = true since tenancy-1 has an invoice and we are processing tenancy-2
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0].table).toBe("electricity_reading");
    expect(updateCalls[0].values).toEqual({ isBilled: true });
  });
});
