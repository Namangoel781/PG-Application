import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));

import {
  createCashHandshake,
  getManagerCashLedger,
  recordManagerCashSettlement,
} from "./cashHandshake";
import { getTableConfig } from "drizzle-orm/pg-core";

const getTableName = (table: any): string => {
  try {
    return getTableConfig(table).name;
  } catch {
    return (table && table._ && table._.name) || "";
  }
};

function createMockTx(config: {
  invoice?: any[];
  cash_handshake?: any[];
  user_account?: any[];
  payment?: any[];
  manager_cash_settlement?: any[];
}) {
  const data: Record<string, any[]> = {
    invoice: config.invoice || [],
    cash_handshake: config.cash_handshake || [],
    user_account: config.user_account || [],
    payment: config.payment || [],
    manager_cash_settlement: config.manager_cash_settlement || [],
  };

  const createQueryChain = (tableName: string) => {
    const tableData = data[tableName] || [];
    const chain: any = {
      leftJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockImplementation((n: number) => tableData.slice(0, n)),
      orderBy: vi.fn().mockReturnThis(),
      then: (resolve: any) => resolve(tableData),
    };
    return chain;
  };

  const mockTx: any = {
    select: vi.fn().mockImplementation(() => ({
      from: vi.fn().mockImplementation((table) => {
        const name = getTableName(table);
        return createQueryChain(name);
      }),
    })),
    insert: vi.fn().mockImplementation((table) => {
      const name = getTableName(table);
      return {
        values: vi.fn().mockImplementation((val) => ({
          returning: vi.fn().mockImplementation(() => {
            const row = { id: `id_${Date.now()}_${Math.random()}`, ...val, createdAt: new Date() };
            if (!data[name]) data[name] = [];
            data[name].push(row);
            return [row];
          }),
        })),
      };
    }),
    update: vi.fn().mockImplementation((table) => {
      const name = getTableName(table);
      return {
        set: vi.fn().mockImplementation((val) => ({
          where: vi.fn().mockImplementation(() => {
            if (data[name] && data[name].length > 0) {
              Object.assign(data[name][0], val);
            }
            return data[name] || [];
          }),
        })),
      };
    }),
  };

  return mockTx;
}

describe("Cash Handshake & Manager Cash Ledger Service", () => {
  it("generates a valid 4-digit code and QR token for an unpaid invoice", async () => {
    const mockTx = createMockTx({
      invoice: [
        {
          id: "inv-101",
          tenancyId: "tenancy-1",
          orgId: "org-1",
          amountPaise: 850000,
          status: "sent",
        },
      ],
    });

    const hs = await createCashHandshake(mockTx as any, "tenancy-1", "inv-101");
    expect(hs.handshakeCode).toBeDefined();
    expect(hs.handshakeCode.length).toBe(4);
    expect(hs.qrToken).toMatch(/^cash_/);
    expect(hs.amountPaise).toBe(850000);
    expect(hs.status).toBe("pending");
    expect(new Date(hs.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("calculates Manager Cash-in-Hand balance correctly (collected - settled)", async () => {
    const managerId = "mgr-42";
    const mockTx = createMockTx({
      user_account: [
        {
          id: managerId,
          fullName: "Rahul Sharma",
          email: "rahul@pg.com",
          role: "property_manager",
          orgId: "org-1",
        },
      ],
      payment: [
        { id: "p1", amountPaise: 800000, mode: "cash", status: "verified", verifiedByUserId: managerId },
        { id: "p2", amountPaise: 600000, mode: "cash", status: "verified", verifiedByUserId: managerId },
      ],
      manager_cash_settlement: [
        { id: "s1", managerUserId: managerId, amountPaise: 500000, settledAt: new Date() },
      ],
    });

    const ledger = await getManagerCashLedger(mockTx as any, "org-1");
    expect(ledger.manager_summaries.length).toBe(1);
    const mgrSummary = ledger.manager_summaries[0];
    expect(mgrSummary.total_collected_paise).toBe(1400000); // 8000 + 6000 = 14000
    expect(mgrSummary.total_settled_paise).toBe(500000);    // 5000
    expect(mgrSummary.cash_in_hand_paise).toBe(900000);     // 14000 - 5000 = 9000
    expect(ledger.total_unsettled_cash_paise).toBe(900000);
  });

  it("records Owner Physical Cash Settlement and resets balance", async () => {
    const managerId = "mgr-42";
    const ownerId = "owner-1";
    const mockTx = createMockTx({
      user_account: [
        { id: managerId, fullName: "Rahul Sharma", orgId: "org-1", role: "property_manager" },
      ],
    });

    const settlement = await recordManagerCashSettlement(mockTx as any, "org-1", ownerId, {
      manager_user_id: managerId,
      amount_paise: 900000,
      notes: "Weekly cash deposit received in full",
    });

    expect(settlement.amountPaise).toBe(900000);
    expect(settlement.managerUserId).toBe(managerId);
    expect(settlement.settledByUserId).toBe(ownerId);
    expect(settlement.notes).toBe("Weekly cash deposit received in full");
  });
});
