import { describe, it, expect, vi } from "vitest";

// Mock server-only
vi.mock("server-only", () => ({}));

// Mock orgRoute to bypass Next.js middleware and return the inner handler function directly
vi.mock("@/lib/server/http/handler", () => ({
  orgRoute: (permission: string, fn: any) => fn,
}));

// Mock recordAudit so we don't hit database dependencies
vi.mock("@/lib/server/services/audit", () => ({
  recordAudit: vi.fn().mockResolvedValue(undefined),
}));

import * as XLSX from "xlsx";
import { getTableConfig } from "drizzle-orm/pg-core";
import { POST as originalPOST } from "./route";

const POST = originalPOST as unknown as (args: {
  req: Request;
  principal: any;
  tx: any;
  params: Record<string, string>;
}) => Promise<Response>;

const getTableName = (table: any): string => {
  try {
    return getTableConfig(table).name;
  } catch {
    return (table && table._ && table._.name) || "";
  }
};

function createExcelFile(data: any[]): File {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(data);
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return new File([buffer], "tenants.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

const createMockTx = (config: {
  properties: any[];
  rooms: any[];
  beds: any[];
  org: any[];
}) => {
  const insertCalls: any[] = [];
  const updateCalls: any[] = [];

  const chain = {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockImplementation((table) => {
      const name = getTableName(table);
      return {
        where: vi.fn().mockImplementation(() => {
          return {
            limit: vi.fn().mockImplementation(() => {
              return {
                then: (resolve: any) => {
                  let data: any[] = [];
                  if (name === "organisation") data = config.org;
                  return Promise.resolve(resolve(data));
                },
              };
            }),
            then: (resolve: any) => {
              let data: any[] = [];
              if (name === "property") data = config.properties;
              else if (name === "room") data = config.rooms;
              else if (name === "bed") data = config.beds;
              return Promise.resolve(resolve(data));
            },
          };
        }),
        then: (resolve: any) => {
          let data: any[] = [];
          if (name === "property") data = config.properties;
          else if (name === "room") data = config.rooms;
          else if (name === "bed") data = config.beds;
          return Promise.resolve(resolve(data));
        },
      };
    }),
    insert: vi.fn().mockImplementation((table) => {
      const name = getTableName(table);
      return {
        values: vi.fn().mockImplementation((vals) => {
          insertCalls.push({ table: name, values: vals });
          return {
            returning: vi.fn().mockImplementation(() => {
              return Promise.resolve([{ id: `mock-id-${name}`, ...vals }]);
            }),
          };
        }),
      };
    }),
    update: vi.fn().mockImplementation((table) => {
      const name = getTableName(table);
      return {
        set: vi.fn().mockImplementation((vals) => {
          return {
            where: vi.fn().mockImplementation((cond) => {
              updateCalls.push({ table: name, values: vals, condition: cond });
              return Promise.resolve();
            }),
          };
        }),
      };
    }),
  };

  return { tx: chain as any, insertCalls, updateCalls };
};

describe("Excel Bulk Tenant Import Route", () => {
  const principal = {
    userId: "user-1",
    orgId: "org-1",
    role: "org_owner" as const,
    propertyId: null,
    actorLabel: "Owner User",
  };

  const mockOrg = {
    id: "org-1",
    name: "Golden Living PG",
    businessDetails: { legal_name: "Golden Living Ltd" },
    invoiceDueDay: 5,
  };

  const mockProperties = [{ id: "prop-1", name: "Sunset Residence", orgId: "org-1" }];
  const mockRooms = [
    { id: "room-1", propertyId: "prop-1", number: "101", defaultRatePaise: 800000 },
    { id: "room-2", propertyId: "prop-1", number: "102", defaultRatePaise: 1000000 },
  ];
  const mockBeds = [
    { id: "bed-1a", roomId: "room-1", label: "A", status: "vacant" },
    { id: "bed-1b", roomId: "room-1", label: "B", status: "occupied" }, // already occupied in DB
    { id: "bed-2a", roomId: "room-2", label: "A", status: "vacant" },
  ];

  it("should successfully import with explicit room and bed", async () => {
    const file = createExcelFile([
      {
        "Full Name": "Jane Doe",
        Phone: "9876543210",
        Property: "Sunset Residence",
        "Room Number": "101",
        "Bed Label": "A",
        Rent: 8000,
        Deposit: 16000,
        "Join Date": "2026-08-10",
      },
    ]);

    const formData = new FormData();
    formData.append("file", file);

    const req = new Request("http://localhost/api/v1/tenants/excel-import", {
      method: "POST",
      body: formData,
    });

    const { tx, insertCalls, updateCalls } = createMockTx({
      properties: mockProperties,
      rooms: mockRooms,
      beds: mockBeds,
      org: [mockOrg],
    });

    const res = await POST({ req, principal, tx, params: {} });
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.imported).toBe(1);

    // Verify database operations
    const tenantInsert = insertCalls.find((c) => c.table === "tenant");
    expect(tenantInsert).toBeDefined();
    expect(tenantInsert.values.fullName).toBe("Jane Doe");
    expect(tenantInsert.values.phone).toBe("9876543210");

    const tenancyInsert = insertCalls.find((c) => c.table === "tenancy");
    expect(tenancyInsert).toBeDefined();
    expect(tenancyInsert.values.bedId).toBe("bed-1a");
    expect(tenancyInsert.values.agreedRentPaise).toBe(800000);
    expect(tenancyInsert.values.depositPaise).toBe(1600000);
    expect(tenancyInsert.values.joinDate).toBe("2026-08-10");

    // Bed status updated
    const bedUpdate = updateCalls.find((c) => c.table === "bed");
    expect(bedUpdate).toBeDefined();
    expect(bedUpdate.values.status).toBe("occupied");

    // Deposit entry created
    const depositInsert = insertCalls.find((c) => c.table === "deposit_entry");
    expect(depositInsert).toBeDefined();
    expect(depositInsert.values.amountPaise).toBe(1600000);

    // Agreement generated
    const agreementInsert = insertCalls.find((c) => c.table === "agreement");
    expect(agreementInsert).toBeDefined();
    expect(agreementInsert.values.status).toBe("sent");
  });

  it("should successfully auto-allot based on rent price", async () => {
    const file = createExcelFile([
      {
        "Full Name": "John Smith",
        Phone: "9999988888",
        Property: "Sunset Residence",
        Rent: 10000, // matches room-2 priced at 1000000 paise (₹10000)
        "Join Date": "2026-08-12",
      },
    ]);

    const formData = new FormData();
    formData.append("file", file);

    const req = new Request("http://localhost/api/v1/tenants/excel-import", {
      method: "POST",
      body: formData,
    });

    const { tx, insertCalls } = createMockTx({
      properties: mockProperties,
      rooms: mockRooms,
      beds: mockBeds,
      org: [mockOrg],
    });

    const res = await POST({ req, principal, tx, params: {} });
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.imported).toBe(1);

    const tenancyInsert = insertCalls.find((c) => c.table === "tenancy");
    expect(tenancyInsert.values.bedId).toBe("bed-2a"); // auto-allotted bed-2a in room-2
    expect(tenancyInsert.values.agreedRentPaise).toBe(1000000);
  });

  it("should return detailed errors if a validation fails", async () => {
    const file = createExcelFile([
      {
        "Full Name": "Alice",
        Phone: "", // missing phone
        Property: "Sunset Residence",
      },
      {
        "Full Name": "Bob",
        Phone: "9111122222",
        Property: "Non-existent Property",
      },
      {
        "Full Name": "Charlie",
        Phone: "9333344444",
        Property: "Sunset Residence",
        Rent: 5000, // no rooms priced at 5000
      },
    ]);

    const formData = new FormData();
    formData.append("file", file);

    const req = new Request("http://localhost/api/v1/tenants/excel-import", {
      method: "POST",
      body: formData,
    });

    const { tx } = createMockTx({
      properties: mockProperties,
      rooms: mockRooms,
      beds: mockBeds,
      org: [mockOrg],
    });

    const res = await POST({ req, principal, tx, params: {} });
    expect(res.status).toBe(400);

    const errorData = await res.json();
    expect(errorData.detail).toContain("Row 2: Phone number is missing.");
    expect(errorData.detail).toContain("Row 3: Property 'Non-existent Property' not found");
    expect(errorData.detail).toContain("Row 4: No rooms in property 'Sunset Residence' are priced at ₹5,000.");
  });
});
