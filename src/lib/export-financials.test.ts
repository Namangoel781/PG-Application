import { describe, expect, it } from "vitest";
import { generateFinancialCsv } from "./export-financials";

describe("Financial Analytics & CSV Formula Exporter", () => {
  const mockData = {
    summary: {
      total_income_paise: 50000000, // ₹5,00,000
      total_billed_paise: 55000000, // ₹5,50,000
      total_expense_paise: 15000000, // ₹1,50,000
      net_profit_paise: 35000000, // ₹3,50,000
      profit_margin_pct: 70.0,
      collection_pct: 90.9,
      outstanding_dues_paise: 5000000,
      total_beds: 50,
      occupied_beds: 45,
      occupancy_pct: 90,
      rev_per_bed_paise: 1000000,
    },
    monthly_trends: [
      {
        month: "2026-07",
        month_label: "Jul 2026",
        billed_paise: 27000000,
        income_paise: 25000000,
        expense_paise: 7500000,
        net_profit_paise: 17500000,
        profit_margin_pct: 70.0,
      },
      {
        month: "2026-08",
        month_label: "Aug 2026",
        billed_paise: 28000000,
        income_paise: 25000000,
        expense_paise: 7500000,
        net_profit_paise: 17500000,
        profit_margin_pct: 70.0,
      },
    ],
    category_breakdown: [
      {
        category: "Electricity, Water & WiFi",
        amount_paise: 5000000,
        count: 4,
        percentage: 33.3,
      },
      {
        category: "Staff Salaries",
        amount_paise: 6000000,
        count: 2,
        percentage: 40.0,
      },
    ],
    property_breakdown: [
      {
        property_id: "prop-1",
        property_name: "Sunrise PG Sector 62",
        property_type: "co-living",
        total_beds: 30,
        occupied_beds: 28,
        occupancy_pct: 93,
        billed_paise: 30000000,
        income_paise: 28000000,
        expense_paise: 8000000,
        net_profit_paise: 20000000,
        profit_margin_pct: 71.4,
        dues_paise: 2000000,
      },
      {
        property_id: "prop-2",
        property_name: "Green View PG",
        property_type: "boys",
        total_beds: 20,
        occupied_beds: 17,
        occupancy_pct: 85,
        billed_paise: 25000000,
        income_paise: 22000000,
        expense_paise: 7000000,
        net_profit_paise: 15000000,
        profit_margin_pct: 68.2,
        dues_paise: 3000000,
      },
    ],
    payment_modes: [
      {
        mode: "upi",
        label: "⚡ UPI / Online Gateway",
        amount_paise: 35000000,
        count: 25,
        percentage: 70.0,
      },
      {
        mode: "cash",
        label: "💵 Cash",
        amount_paise: 15000000,
        count: 10,
        percentage: 30.0,
      },
    ],
  };

  it("generates a CSV containing live Excel formulas for Net Profit and Margins", () => {
    const csv = generateFinancialCsv(mockData, "Stanza Living", "Sunrise PG");

    expect(csv).toContain("STANZA LIVING — FINANCIAL & P&L ANALYTICS REPORT");
    expect(csv).toContain("Scope: Sunrise PG");
    expect(csv).toContain("=B9-B10"); // Net Profit formula (Income B9 - Expense B10)
    expect(csv).toContain("=IF(B9>0, B11/B9, 0)"); // Margin formula (Net Profit B11 / Income B9)
    expect(csv).toContain("=SUM("); // Sum formula
  });

  it("correctly includes category breakdowns and property comparison", () => {
    const csv = generateFinancialCsv(mockData, "Stanza Living", "All Properties");

    expect(csv).toContain("Electricity, Water & WiFi");
    expect(csv).toContain("Sunrise PG Sector 62");
    expect(csv).toContain("Green View PG");
    expect(csv).toContain("PROPERTY-BY-PROPERTY PERFORMANCE MATRIX");
  });
});
