import type { LiveProperty, ReportResult, ReportSection } from "./mcp.ts";

export const REPORTS = [
  { id: "report_expense_register", label: "Expenses", labelKey: "report.expenses", needsMonth: true, needsYear: true },
  { id: "report_tax_package", label: "Tax package", labelKey: "report.tax", needsMonth: false, needsYear: true },
  { id: "report_vendor_roster", label: "Vendors", labelKey: "report.vendors", needsMonth: false, needsYear: true },
  { id: "report_payroll_summary", label: "Payroll", labelKey: "report.payroll", needsMonth: false, needsYear: true },
  { id: "report_asset_inventory", label: "Assets", labelKey: "report.assets", needsMonth: false, needsYear: false },
  { id: "report_insurance_schedule", label: "Insurance", labelKey: "report.insurance", needsMonth: false, needsYear: false },
  { id: "report_deadline_calendar", label: "Deadlines", labelKey: "report.deadlines", needsMonth: false, needsYear: true },
] as const;

export type ReportId = (typeof REPORTS)[number]["id"];

export const NUMERIC = new Set([
  "amount",
  "payments",
  "payments_sats",
  "payment_count",
  "wages",
  "assessed_total",
  "assessed_year",
  "year",
  "month",
]);

export const DATES = new Set(["due", "as_of", "renewal"]);

export function periodLabel(year: number, month: number): string {
  const mm = String(month).padStart(2, "0");
  const yy = String(year).slice(-2);
  return `${mm}/${yy}`;
}

export function propertyPlace(row: LiveProperty | undefined, fallback = "all properties"): string {
  if (!row) return fallback;
  const address = [row.address, row.town, row.state].map((part) => (part || "").trim()).filter(Boolean);
  if (address.length) return address.join(", ");
  return row.name || fallback;
}

export function agentPrompt(reportLabel: string, period: string, place: string): string {
  return `Generate for me the ${reportLabel} data for ${period} for ${place}`;
}

export function columnClass(column: string): string | undefined {
  if (NUMERIC.has(column)) return "num";
  if (DATES.has(column)) return "date";
  return undefined;
}

export function columnLabel(column: string, translate?: (key: string) => string): string {
  const key = `col.${column}`;
  const translated = translate?.(key);
  if (translated && translated !== key) return translated;
  return column.replaceAll("_", " ");
}

export function sectionTitle(section: { id: string; title: string }, translate?: (key: string) => string): string {
  const key = `section.${section.id}`;
  const translated = translate?.(key);
  if (translated && translated !== key) return translated;
  return section.title;
}

export function showCell(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : value.toFixed(2);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return "";
  return String(value);
}

export function packageSections(result: ReportResult | null): ReportSection[] {
  if (!result) return [];
  if (result.sections?.length) return result.sections;
  return [
    {
      id: result.report,
      title: result.title,
      columns: result.columns?.length ? result.columns : columnsFromRows(result.rows),
      rows: result.rows,
      total: result.total,
    },
  ];
}

function columnsFromRows(rows: Record<string, unknown>[]): string[] {
  const keys = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (key === "sources" || key === "dates" || key === "rule" || key === "your_roles") continue;
      keys.add(key);
    }
  }
  return [...keys].slice(0, 8);
}

export function reportArgs(opts: {
  officeId: string;
  report: ReportId;
  year: number;
  month: number;
  propertyId: string;
  format?: "json" | "csv" | "markdown";
}): Record<string, unknown> {
  const chosen = REPORTS.find((item) => item.id === opts.report) ?? REPORTS[0];
  const args: Record<string, unknown> = { office_id: opts.officeId, format: opts.format ?? "json" };
  if (chosen.needsYear) args.year = opts.year;
  if (chosen.needsMonth) args.month = opts.month;
  if (opts.propertyId) args.property_id = opts.propertyId;
  args.period = periodLabel(opts.year, opts.month);
  return args;
}
