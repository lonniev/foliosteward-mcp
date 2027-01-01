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
  "limit_usd",
  "purchase_price_usd",
]);

export const DATES = new Set(["due", "as_of", "renewal", "purchased_on"]);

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

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const STATE_NAMES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
  CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia",
  HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri",
  MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio",
  OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina",
  SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont",
  VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  DC: "District of Columbia",
};

const REPORT_FIELDS: Record<ReportId, { title: string; deliverable: string; outputs: string }> = {
  report_expense_register: {
    title: "Expense Report",
    deliverable: "an expense register by category and vendor",
    outputs: "an Excel spreadsheet and a readable PDF report with formatted tables and charts",
  },
  report_tax_package: {
    title: "Tax package",
    deliverable: "inputs for the preparer, noting that this is not tax advice",
    outputs: "an Excel workbook of the inputs and a readable PDF summary",
  },
  report_vendor_roster: {
    title: "Vendor roster",
    deliverable: "a vendor roster with W-9 and 1099 status",
    outputs: "an Excel spreadsheet and a readable PDF report with formatted tables",
  },
  report_payroll_summary: {
    title: "Payroll summary",
    deliverable: "a payroll summary by worker and period, with household-employer filings",
    outputs: "an Excel spreadsheet and a readable PDF report with formatted tables",
  },
  report_asset_inventory: {
    title: "Asset inventory",
    deliverable: "an asset inventory with valuations",
    outputs: "an Excel spreadsheet and a readable PDF report with formatted tables and charts",
  },
  report_insurance_schedule: {
    title: "Insurance schedule",
    deliverable: "a policy schedule with renewal dates",
    outputs: "an Excel spreadsheet and a readable PDF report with formatted tables",
  },
  report_deadline_calendar: {
    title: "Deadline calendar",
    deliverable: "a calendar of filings and due dates, with an .ics calendar file as an option",
    outputs: "an Excel spreadsheet, a readable PDF report with formatted tables, and an .ics file",
  },
};

export function humanPeriod(report: ReportId, year: number, month: number): string {
  const chosen = REPORTS.find((item) => item.id === report) ?? REPORTS[0];
  if (report === "report_tax_package") return `tax year ${year}`;
  if (chosen.needsMonth) return `${MONTHS[month - 1] ?? month} ${year}`;
  if (chosen.needsYear) return String(year);
  return String(year);
}

function recordedState(row: LiveProperty): string {
  const direct = (row.state || "").trim();
  if (direct) return STATE_NAMES[direct.toUpperCase()] ?? direct;
  const address = (row.address || "").trim();
  const match = address.match(/,\s*([A-Za-z]{2})\s*$/);
  if (!match) return "";
  return STATE_NAMES[match[1].toUpperCase()] ?? "";
}

export function jurisdictionPhrase(properties: LiveProperty[], selected?: LiveProperty): string {
  const rows = selected ? [selected] : properties;
  const states = [...new Set(rows.map(recordedState).filter(Boolean))];
  if (states.length === 0) return "";
  if (states.length === 1) {
    const county = (selected?.county || "").trim();
    const place = county ? `${county}, ${states[0]}` : states[0];
    return ` suitable for the expectations of ${place}`;
  }
  return ` suitable for the expectations of ${states.join(", ")}`;
}

export function agentPrompt(opts: {
  report: ReportId;
  officeName: string;
  properties: LiveProperty[];
  propertyId: string;
  year: number;
  month: number;
}): string {
  const fields = REPORT_FIELDS[opts.report];
  const selected = opts.properties.find((row) => row.id === opts.propertyId);
  const scope = selected
    ? (selected.name || propertyPlace(selected))
    : `all properties of ${opts.officeName}`;
  const period = humanPeriod(opts.report, opts.year, opts.month);
  const jurisdiction = jurisdictionPhrase(opts.properties, selected);
  const address = selected ? propertyPlace(selected, selected.name) : `all properties of ${opts.officeName}`;
  const toolPeriod = periodLabel(opts.year, opts.month);
  return (
    `You are the steward of the assets of ${opts.officeName} and you are connected to the FolioSteward MCP. ` +
    `You are prompted now to generate a ${fields.title} for ${scope} for the timeframe ${period}${jurisdiction}. ` +
    `Generate ${fields.deliverable} as ${fields.outputs}. ` +
    `Call foliosteward_${opts.report} with period ${toolPeriod} and address ${address}.`
  );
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

export const DEADLINE_REPORT: ReportId = "report_deadline_calendar";

export const UPCOMING_DEADLINE_COLUMNS = ["due", "title", "jurisdiction"] as const;

export function reportFromQuery(value: string | null): ReportId {
  if (!value) return "report_expense_register";
  if (value === "deadlines" || value === DEADLINE_REPORT) return DEADLINE_REPORT;
  const found = REPORTS.find((item) => item.id === value);
  return found?.id ?? "report_expense_register";
}

export function queryForReport(id: ReportId): string | null {
  if (id === "report_expense_register") return null;
  if (id === DEADLINE_REPORT) return "deadlines";
  return id.replace(/^report_/, "");
}

export function upcomingDeadlineRows(
  rows: Record<string, unknown>[],
  today = new Date().toISOString().slice(0, 10),
): Record<string, unknown>[] {
  const dated = rows
    .filter((row) => String(row.due || "").trim())
    .slice()
    .sort((left, right) => String(left.due).localeCompare(String(right.due)));
  const upcoming = dated.filter((row) => String(row.due) >= today);
  return (upcoming.length ? upcoming : dated).slice(0, 8);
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
