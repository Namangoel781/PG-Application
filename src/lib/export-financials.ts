/**
 * Financial Reports Exporter with Accurate Live Spreadsheet Formulas
 * Generates structured, formula-enabled CSV and XLSX files compatible with
 * Microsoft Excel, Google Sheets, LibreOffice Calc, and Apple Numbers.
 */
import * as XLSX from "xlsx";

export interface FinancialExportData {
  summary: {
    total_income_paise: number;
    total_billed_paise: number;
    total_expense_paise: number;
    net_profit_paise: number;
    profit_margin_pct: number;
    collection_pct: number;
    outstanding_dues_paise: number;
    total_beds: number;
    occupied_beds: number;
    occupancy_pct: number;
    rev_per_bed_paise: number;
  };
  monthly_trends: Array<{
    month: string;
    month_label: string;
    billed_paise: number;
    income_paise: number;
    expense_paise: number;
    net_profit_paise: number;
    profit_margin_pct: number;
    is_profit?: boolean;
  }>;
  category_breakdown: Array<{
    category: string;
    amount_paise: number;
    count: number;
    percentage: number;
  }>;
  property_breakdown: Array<{
    property_id: string;
    property_name: string;
    property_type: string;
    total_beds: number;
    occupied_beds: number;
    occupancy_pct: number;
    billed_paise: number;
    income_paise: number;
    expense_paise: number;
    net_profit_paise: number;
    profit_margin_pct: number;
    dues_paise: number;
  }>;
  payment_modes: Array<{
    mode: string;
    label: string;
    amount_paise: number;
    count: number;
    percentage: number;
  }>;
}

const toRupees = (paise: number): number => {
  return Math.round(paise / 100);
};

/**
 * Generates an array of rows (each row being an array of cells)
 * and then converts it to CSV with exact row-indexed formulas.
 */
export function generateFinancialCsv(
  data: FinancialExportData,
  orgName: string = "PG Management",
  propertyName: string = "All Properties"
): string {
  const rows: Array<Array<string | number>> = [];

  const today = new Date().toLocaleDateString("en-IN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  // Helper to get the 1-based next row index
  const nextRow = () => rows.length + 1;

  // Header Banner
  rows.push(["======================================================="]);
  rows.push([`${orgName.toUpperCase()} — FINANCIAL & P&L ANALYTICS REPORT`]);
  rows.push([`Scope: ${propertyName} | Generated On: ${today}`]);
  rows.push(["======================================================="]);
  rows.push([]); // Empty line (Row 5)

  // SECTION 1: EXECUTIVE FINANCIAL SUMMARY
  rows.push(["1. EXECUTIVE FINANCIAL SUMMARY", "", ""]); // Row 6
  rows.push(["Metric", "Amount (INR)", "Calculation Formula / Note"]); // Row 7 (Header)

  // B8: Total Billed
  const rowBilled = nextRow();
  rows.push(["Total Rent Billed", toRupees(data.summary.total_billed_paise), "Total rent invoices created"]);

  // B9: Total Collections
  const rowIncome = nextRow();
  rows.push(["Total Collections (Income)", toRupees(data.summary.total_income_paise), "Verified cash and online payments"]);

  // B10: Total Expenses
  const rowExpense = nextRow();
  rows.push(["Total Operating Expenses", toRupees(data.summary.total_expense_paise), "Maintenance, utilities, salaries, food, rent"]);

  // B11: Net Profit = B9 - B10
  const rowNetProfit = nextRow();
  rows.push(["Net Profit / (Loss)", `=B${rowIncome}-B${rowExpense}`, `Formula: [Total Income - Total Expenses]`]);

  // B12: Profit Margin = Net Profit / Income
  rows.push(["Profit Margin %", `=IF(B${rowIncome}>0, B${rowNetProfit}/B${rowIncome}, 0)`, `Formula: [Net Profit / Total Income]`]);

  // B13: Collection Rate = Income / Billed
  rows.push(["Collection Efficiency %", `=IF(B${rowBilled}>0, B${rowIncome}/B${rowBilled}, 0)`, `Formula: [Collections / Total Billed]`]);

  // B14: Outstanding Dues = Billed - Income
  rows.push(["Outstanding Rent Dues", `=MAX(0, B${rowBilled}-B${rowIncome})`, `Formula: [Billed - Collected]`]);

  // B15: Total Beds
  const rowTotalBeds = nextRow();
  rows.push(["Total Beds Capacity", data.summary.total_beds, "Total active bed capacity"]);

  // B16: Occupied Beds
  const rowOccupiedBeds = nextRow();
  rows.push(["Occupied Beds", data.summary.occupied_beds, "Currently occupied and notice beds"]);

  // B17: Occupancy %
  rows.push(["Occupancy Rate %", `=IF(B${rowTotalBeds}>0, B${rowOccupiedBeds}/B${rowTotalBeds}, 0)`, `Formula: [Occupied Beds / Total Beds]`]);

  // B18: Revenue Per Bed
  rows.push(["Revenue Per Available Bed (RevPAB)", `=IF(B${rowTotalBeds}>0, B${rowIncome}/B${rowTotalBeds}, 0)`, `Formula: [Total Income / Total Beds]`]);

  rows.push([]); // Empty line separator

  // SECTION 2: MONTH-ON-MONTH PROFIT & LOSS STATEMENT
  rows.push(["2. MONTH-ON-MONTH PROFIT & LOSS STATEMENT", "", "", "", "", "", ""]);
  rows.push(["Month", "Billed (INR)", "Income Collected (INR)", "Expenses (INR)", "Net Profit / Loss (INR)", "Profit Margin %", "Collection Efficiency %"]);

  const startRowMonth = nextRow();
  data.monthly_trends.forEach((m) => {
    const currRow = nextRow();
    const billed = toRupees(m.billed_paise);
    const income = toRupees(m.income_paise);
    const expense = toRupees(m.expense_paise);

    // Columns: A=Month, B=Billed, C=Income, D=Expense, E=Net Profit, F=Margin %, G=Collection %
    const profitFormula = `=C${currRow}-D${currRow}`;
    const marginFormula = `=IF(C${currRow}>0, E${currRow}/C${currRow}, 0)`;
    const collFormula = `=IF(B${currRow}>0, C${currRow}/B${currRow}, 0)`;

    rows.push([m.month_label, billed, income, expense, profitFormula, marginFormula, collFormula]);
  });

  const endRowMonth = nextRow() - 1;
  if (data.monthly_trends.length > 0) {
    const totalRow = nextRow();
    rows.push([
      "TOTAL / AVERAGE",
      `=SUM(B${startRowMonth}:B${endRowMonth})`,
      `=SUM(C${startRowMonth}:C${endRowMonth})`,
      `=SUM(D${startRowMonth}:D${endRowMonth})`,
      `=SUM(E${startRowMonth}:E${endRowMonth})`,
      `=IF(C${totalRow}>0, E${totalRow}/C${totalRow}, 0)`,
      `=IF(B${totalRow}>0, C${totalRow}/B${totalRow}, 0)`,
    ]);
  }

  rows.push([]); // Empty line separator

  // SECTION 3: OPERATIONAL EXPENSES BY CATEGORY
  rows.push(["3. OPERATIONAL EXPENSES BY CATEGORY", "", "", ""]);
  rows.push(["Category", "Total Spent (INR)", "Expense Entries", "Share of Total Expenses %"]);

  const startRowCat = nextRow();
  data.category_breakdown.forEach((c) => {
    const currRow = nextRow();
    const amount = toRupees(c.amount_paise);
    const pctFormula = `=IF($B$${rowExpense}>0, B${currRow}/$B$${rowExpense}, 0)`;

    rows.push([c.category, amount, c.count, pctFormula]);
  });

  const endRowCat = nextRow() - 1;
  if (data.category_breakdown.length > 0) {
    rows.push([
      "TOTAL EXPENSES",
      `=SUM(B${startRowCat}:B${endRowCat})`,
      `=SUM(C${startRowCat}:C${endRowCat})`,
      `=SUM(D${startRowCat}:D${endRowCat})`,
    ]);
  }

  rows.push([]); // Empty line separator

  // SECTION 4: PROPERTY-BY-PROPERTY PERFORMANCE MATRIX
  if (data.property_breakdown.length > 1) {
    rows.push(["4. PROPERTY-BY-PROPERTY PERFORMANCE MATRIX", "", "", "", "", "", "", "", ""]);
    rows.push(["PG Building", "Total Beds", "Occupied Beds", "Occupancy %", "Revenue Collected (INR)", "Expenses (INR)", "Net Profit (INR)", "Profit Margin %", "Outstanding Dues (INR)"]);

    const startRowProp = nextRow();
    data.property_breakdown.forEach((p) => {
      const currRow = nextRow();
      const income = toRupees(p.income_paise);
      const expense = toRupees(p.expense_paise);
      const dues = toRupees(p.dues_paise);

      // Columns: A=Name, B=TotalBeds, C=OccBeds, D=Occ%, E=Income, F=Expense, G=Profit, H=Margin%, I=Dues
      const occFormula = `=IF(B${currRow}>0, C${currRow}/B${currRow}, 0)`;
      const profitFormula = `=E${currRow}-F${currRow}`;
      const marginFormula = `=IF(E${currRow}>0, G${currRow}/E${currRow}, 0)`;

      rows.push([p.property_name, p.total_beds, p.occupied_beds, occFormula, income, expense, profitFormula, marginFormula, dues]);
    });

    const endRowProp = nextRow() - 1;
    const totalPropRow = nextRow();
    rows.push([
      "PORTFOLIO TOTALS",
      `=SUM(B${startRowProp}:B${endRowProp})`,
      `=SUM(C${startRowProp}:C${endRowProp})`,
      `=IF(B${totalPropRow}>0, C${totalPropRow}/B${totalPropRow}, 0)`,
      `=SUM(E${startRowProp}:E${endRowProp})`,
      `=SUM(F${startRowProp}:F${endRowProp})`,
      `=SUM(G${startRowProp}:G${endRowProp})`,
      `=IF(E${totalPropRow}>0, G${totalPropRow}/E${totalPropRow}, 0)`,
      `=SUM(I${startRowProp}:I${endRowProp})`,
    ]);

    rows.push([]); // Empty line separator
  }

  // SECTION 5: PAYMENT COLLECTION METHODS
  rows.push(["5. PAYMENT COLLECTION METHODS", "", "", ""]);
  rows.push(["Payment Mode", "Amount Collected (INR)", "Transactions Count", "Percentage Share %"]);

  data.payment_modes.forEach((pm) => {
    const currRow = nextRow();
    const amount = toRupees(pm.amount_paise);
    const pctFormula = `=IF($B$${rowIncome}>0, B${currRow}/$B$${rowIncome}, 0)`;

    rows.push([pm.label, amount, pm.count, pctFormula]);
  });

  // Convert rows array to CSV string
  const formatCell = (val: string | number | null | undefined): string => {
    if (val === null || val === undefined) return "";
    const str = String(val);
    // If it's a formula, keep it clean for spreadsheet engines
    if (str.startsWith("=")) {
      // In CSV, formulas containing commas (like =IF(...)) must be surrounded by quotes
      if (str.includes(",")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    }
    if (str.includes(",") || str.includes('"') || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  return rows.map((r) => r.map(formatCell).join(",")).join("\r\n");
}

/**
 * Downloads the calculated CSV file directly in the browser
 */
export function downloadFinancialCsv(
  data: FinancialExportData,
  orgName: string = "PG Management",
  propertyName: string = "All Properties"
) {
  const csvContent = generateFinancialCsv(data, orgName, propertyName);
  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  const cleanPropName = propertyName.replace(/[^a-zA-Z0-9]/g, "_");
  const dateStr = new Date().toISOString().split("T")[0];
  link.setAttribute("href", url);
  link.setAttribute("download", `Financial_Report_${cleanPropName}_${dateStr}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Downloads a rich native Excel Workbook (.xlsx) with actual formula cells and formatting
 */
export function downloadFinancialExcel(
  data: FinancialExportData,
  orgName: string = "PG Management",
  propertyName: string = "All Properties"
) {
  const wb = XLSX.utils.book_new();

  // 1. Convert CSV array data or build native sheets
  const csvString = generateFinancialCsv(data, orgName, propertyName);
  const ws = XLSX.utils.aoa_to_sheet(
    csvString.split("\r\n").map((line) => {
      // Parse CSV line into cells
      const row: any[] = [];
      let inQuotes = false;
      let cur = "";

      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === "," && !inQuotes) {
          row.push(cur);
          cur = "";
        } else {
          cur += ch;
        }
      }
      row.push(cur);

      // Convert cells starting with = into formula cells for SheetJS
      return row.map((cell) => {
        if (typeof cell === "string" && cell.startsWith("=")) {
          return { t: "n", f: cell.slice(1) };
        }
        if (!isNaN(Number(cell)) && cell !== "" && typeof cell === "string" && !cell.startsWith("0")) {
          return Number(cell);
        }
        return cell;
      });
    })
  );

  // Set column widths
  ws["!cols"] = [
    { wch: 38 },
    { wch: 22 },
    { wch: 22 },
    { wch: 22 },
    { wch: 24 },
    { wch: 20 },
    { wch: 24 },
    { wch: 20 },
    { wch: 22 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, "Financial Report");

  const cleanPropName = propertyName.replace(/[^a-zA-Z0-9]/g, "_");
  const dateStr = new Date().toISOString().split("T")[0];
  XLSX.writeFile(wb, `Financial_Report_${cleanPropName}_${dateStr}.xlsx`);
}
