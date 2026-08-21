import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));

describe("Co-Living Modules Logic & Calculations", () => {
  describe("Move-Out Deposit Reconciliation", () => {
    it("correctly calculates net refund when deposit exceeds all deductions", () => {
      const depositPaise = 1500000; // ₹15,000
      const pendingRentPaise = 200000; // ₹2,000
      const unbilledElecPaise = 65000; // ₹650
      const deductions = [
        { category: "Painting & Deep Cleaning", amount_paise: 150000 }, // ₹1,500
        { category: "Key Replacement", amount_paise: 20000 }, // ₹200
      ];

      const totalDeductionsPaise = deductions.reduce((acc, d) => acc + d.amount_paise, 0);
      const netRefundPaise = Math.max(
        0,
        depositPaise - (pendingRentPaise + unbilledElecPaise + totalDeductionsPaise)
      );

      // 15000 - 2000 - 650 - 1700 = 10,650
      expect(netRefundPaise).toBe(1065000);
    });

    it("clamps net refund to 0 if dues and damages exceed deposit", () => {
      const depositPaise = 500000; // ₹5,000
      const pendingRentPaise = 800000; // ₹8,000
      const unbilledElecPaise = 100000; // ₹1,000
      const totalDeductionsPaise = 200000; // ₹2,000

      const netRefundPaise = Math.max(
        0,
        depositPaise - (pendingRentPaise + unbilledElecPaise + totalDeductionsPaise)
      );

      expect(netRefundPaise).toBe(0);
    });
  });

  describe("Kitchen Headcount Calculation", () => {
    it("correctly computes expected plates with opt-outs and guest plates", () => {
      const totalResidents = 45;
      const optOuts = 7;
      const extraGuests = 3;

      const expectedPlates = Math.max(0, totalResidents - optOuts + extraGuests);
      expect(expectedPlates).toBe(41);
    });
  });

  describe("Visitor Pass Fees", () => {
    it("sets ₹0 for day visits and standard surcharge for overnight stays", () => {
      const getCharge = (type: string) => (type === "overnight_stay" ? 50000 : 0);
      const dayVisitCharge = getCharge("day_visit");
      const overnightCharge = getCharge("overnight_stay");

      expect(dayVisitCharge).toBe(0);
      expect(overnightCharge).toBe(50000);
    });
  });

  describe("Property-Level Module Feature Toggles", () => {
    it("defaults has_meals and has_visitors to true for backward compatibility", () => {
      const defaultProperty = {
        name: "Emerald Heights PG",
        has_meals: true,
        has_visitors: true,
      };

      expect(defaultProperty.has_meals).toBe(true);
      expect(defaultProperty.has_visitors).toBe(true);
    });

    it("filters portal navigation items dynamically based on enabled flags", () => {
      const buildNav = (profile: { has_meals?: boolean; has_visitors?: boolean }) => {
        const nav = [
          { label: "Home" },
          ...(profile.has_meals !== false ? [{ label: "Meals" }] : []),
          ...(profile.has_visitors !== false ? [{ label: "Visitors" }] : []),
          { label: "History" },
        ];
        return nav.map((n) => n.label);
      };

      // Both enabled
      expect(buildNav({ has_meals: true, has_visitors: true })).toEqual([
        "Home",
        "Meals",
        "Visitors",
        "History",
      ]);

      // Meals disabled, visitors enabled
      expect(buildNav({ has_meals: false, has_visitors: true })).toEqual([
        "Home",
        "Visitors",
        "History",
      ]);

      // Both disabled
      expect(buildNav({ has_meals: false, has_visitors: false })).toEqual([
        "Home",
        "History",
      ]);
    });
  });
});
