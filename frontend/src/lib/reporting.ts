import type { BudgetSummary, LiveProperty, ReportResult, ReportSection } from "./mcp.ts";
import { todayIso } from "./assetCalendar.ts";
import { usdExact } from "./money.ts";

/** Which of the three choices each report answers to. A choice that changes nothing is not offered. */
export const REPORTS = [
  { id: "report_expense_register", labelKey: "report.expenses", needsMonth: true, needsYear: true, byProperty: true },
  { id: "report_tax_package", labelKey: "report.tax", needsMonth: false, needsYear: true, byProperty: true },
  { id: "report_vendor_roster", labelKey: "report.vendors", needsMonth: false, needsYear: true, byProperty: false },
  { id: "report_payroll_summary", labelKey: "report.payroll", needsMonth: false, needsYear: true, byProperty: false },
  { id: "report_asset_inventory", labelKey: "report.assets", needsMonth: false, needsYear: false, byProperty: true },
  { id: "report_insurance_schedule", labelKey: "report.insurance", needsMonth: false, needsYear: false, byProperty: true },
  { id: "report_deadline_calendar", labelKey: "report.deadlines", needsMonth: false, needsYear: true, byProperty: true },
] as const;

export type ReportId = (typeof REPORTS)[number]["id"];

/** Budget vs actual is drawn from the budgets themselves, not from a report tool. */
export const BUDGETS = { id: "budgets", labelKey: "report.budgets", needsMonth: false, needsYear: true, byProperty: true } as const;

export type PageReportId = ReportId | "budgets";

const USD = new Set(["amount_usd", "amount", "wages", "assessed_total", "limit_usd", "purchase_price_usd", "estimated_value_usd", "net_monthly_cash_flow_usd", "budgeted", "paid", "pending", "remaining"]);

export const NUMERIC = new Set([...USD, "payments_sats", "payment_count", "assessed_year"]);

export const DATES = new Set(["date", "due", "as_of", "renewal", "purchased_on", "valuation_as_of"]);

/** Stored as one lowercase word, as in on_file. */
const WORDS = new Set(["status", "category", "w9_status", "entity_type", "kind", "role", "craft", "coverage"]);

/** Ids and bookkeeping that say nothing to a reader. */
const NOT_SHOWN = new Set(["id", "entity", "section", "year", "task_id", "expense_id", "vendor_id", "staff_id", "asset_id", "property_id", "receipt_ref"]);

/** Worth showing even when every cell is empty, because the blank is the news. */
const BLANK_MATTERS = new Set(["w9_status", "entity_type", "wages", "work_location", "carrier", "owner", "amount_usd"]);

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

export const MONTHS = [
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
    title: "an expense report",
    deliverable: "an expense register by category and vendor",
    outputs: "an Excel spreadsheet and a readable PDF report with formatted tables and charts",
  },
  report_tax_package: {
    title: "a tax package",
    deliverable: "inputs for the preparer, noting that this is not tax advice",
    outputs: "an Excel workbook of the inputs and a readable PDF summary",
  },
  report_vendor_roster: {
    title: "a vendor roster",
    deliverable: "a vendor roster with W-9 and 1099 status",
    outputs: "an Excel spreadsheet and a readable PDF report with formatted tables",
  },
  report_payroll_summary: {
    title: "a payroll summary",
    deliverable: "a payroll summary by worker and period, with household-employer filings",
    outputs: "an Excel spreadsheet and a readable PDF report with formatted tables",
  },
  report_asset_inventory: {
    title: "an asset inventory",
    deliverable: "an asset inventory with valuations",
    outputs: "an Excel spreadsheet and a readable PDF report with formatted tables and charts",
  },
  report_insurance_schedule: {
    title: "an insurance schedule",
    deliverable: "a policy schedule with renewal dates",
    outputs: "an Excel spreadsheet and a readable PDF report with formatted tables",
  },
  report_deadline_calendar: {
    title: "a deadline calendar",
    deliverable: "a calendar of filings and due dates, with an .ics calendar file as an option",
    outputs: "an Excel spreadsheet, a readable PDF report with formatted tables, and an .ics file",
  },
};

export function humanPeriod(report: ReportId, year: number, month: number): string {
  const chosen = REPORTS.find((item) => item.id === report) ?? REPORTS[0];
  if (report === "report_tax_package") return `tax year ${year}`;
  if (chosen.needsMonth) return `${MONTHS[month - 1] ?? month} ${year}`;
  if (chosen.needsYear) return String(year);
  return "";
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
  const chosen = REPORTS.find((item) => item.id === opts.report) ?? REPORTS[0];
  const selected = opts.properties.find((row) => row.id === opts.propertyId);
  const scope = selected
    ? (selected.name || propertyPlace(selected))
    : `all properties of ${opts.officeName}`;
  const period = humanPeriod(opts.report, opts.year, opts.month);
  const jurisdiction = jurisdictionPhrase(opts.properties, selected);
  const args = [
    chosen.needsYear || chosen.needsMonth ? `period ${periodLabel(opts.year, opts.month)}` : "",
    selected && chosen.byProperty ? `address ${propertyPlace(selected, selected.name)}` : "",
  ].filter(Boolean);
  return (
    `You are the steward of the assets of ${opts.officeName} and you are connected to the FolioSteward MCP. ` +
    `Prepare ${fields.title} for ${scope}${period ? ` for ${period}` : " as it stands today"}${jurisdiction}. ` +
    `Produce ${fields.deliverable} as ${fields.outputs}. ` +
    `Call foliosteward_${opts.report} for that family office${args.length ? ` with ${args.join(" and ")}` : ""}.`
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

type Translate = (key: string) => string;

/** The columns worth reading: no ids, and none that is empty all the way down. */
export function readableColumns(section: ReportSection, narrow = false): string[] {
  const order = [...section.columns];
  // On a phone the amount comes third, where it is in view without a sideways scroll.
  if (narrow && order.includes("amount_usd")) {
    order.splice(order.indexOf("amount_usd"), 1);
    order.splice(order.indexOf("description") + 1, 0, "amount_usd");
  }
  const columns = order.filter((column) => !NOT_SHOWN.has(column));
  if (!section.rows.length) return columns;
  return columns.filter((column) => BLANK_MATTERS.has(column) || section.rows.some((row) => row[column] != null && row[column] !== ""));
}

/** 2027-01-15 as Jan 15, 2027. Anything that is not a day is left as it is. */
function shortDate(value: string): string {
  const day = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}/.test(value) || Number.isNaN(day.getTime())) return value;
  return day.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

/** US, VT, or VT/Addison, as a place. */
function placeName(code: string): string {
  if (code === "US") return "Federal";
  const [state, locality] = code.split("/");
  const name = STATE_NAMES[state.toUpperCase()] ?? state;
  return locality ? `${locality}, ${name}` : name;
}

const REVIEW_KEYS: Record<string, string> = {
  verified: "review.verified",
  unverified: "review.unverified",
  needs_review: "review.needs",
  none_found: "review.none",
  gap: "review.gap",
};

function plainWords(value: string): string {
  const text = value.replaceAll("_", " ");
  if (/^(llc|llp|lp)$/i.test(text)) return text.toUpperCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** One stored value as a person would write it. */
export function showCell(column: string, value: unknown, translate?: Translate): string {
  if (value == null || value === "") return "";
  if (typeof value === "number") {
    if (USD.has(column)) return usdExact(value);
    if (column === "payments_sats") return `${value.toLocaleString("en-US")} sats`;
    return Number.isInteger(value) ? String(value) : value.toFixed(2);
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return "";
  const text = String(value);
  if (DATES.has(column)) return shortDate(text);
  if (column === "jurisdiction") return placeName(text);
  if (column === "status" && translate && REVIEW_KEYS[text]) return translate(REVIEW_KEYS[text]);
  return WORDS.has(column) ? plainWords(text) : text;
}

/** Every section as one spreadsheet, under the headings on the page. Amounts and dates stay plain, so they add up and sort. */
export function sectionsCsv(sections: ReportSection[], translate?: Translate): string {
  const quote = (value: string) => (/[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
  const cell = (column: string, value: unknown) =>
    typeof value === "number" || DATES.has(column) ? String(value ?? "") : showCell(column, value, translate);
  return sections.map((section) => {
    const columns = section.columns.filter((column) => !NOT_SHOWN.has(column));
    const lines = [
      columns.map((column) => columnLabel(column, translate)),
      ...section.rows.map((row) => columns.map((column) => cell(column, row[column]))),
    ].map((line) => line.map(quote).join(","));
    return (sections.length > 1 ? [quote(sectionTitle(section, translate)), ...lines] : lines).join("\r\n");
  }).join("\r\n\r\n") + "\r\n";
}

export function budgetSection(summary: BudgetSummary): ReportSection {
  const rows = summary.rows.map((row) => ({ ...row }));
  return { id: "budgets", title: "Budgets", columns: ["category", "budgeted", "paid", "pending", "remaining"], rows, total: rows.length };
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

export function reportFromQuery(value: string | null): PageReportId {
  if (value === "budgets") return "budgets";
  if (value === "deadlines") return DEADLINE_REPORT;
  const found = REPORTS.find((item) => item.id === value || item.id === `report_${value}`);
  return found?.id ?? "report_expense_register";
}

export function queryForReport(id: PageReportId): string | null {
  if (id === "report_expense_register") return null;
  if (id === DEADLINE_REPORT) return "deadlines";
  return id.replace(/^report_/, "");
}

const DEADLINE_COLUMNS = ["due", "title", "jurisdiction", "property", "recipient", "status"];

/** What is still to come, then what has passed. A date that several properties share is one line naming them, or `everywhere` for all. */
export function deadlineSections(
  rows: Record<string, unknown>[],
  everywhere = "All properties",
  today = todayIso(),
): ReportSection[] {
  const merged = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const key = [row.due, row.title, row.jurisdiction].join("|");
    const seen = merged.get(key);
    if (!seen) merged.set(key, row);
    else if (row.property && !String(seen.property || "").split("; ").includes(String(row.property))) {
      merged.set(key, { ...seen, property: [seen.property, row.property].filter(Boolean).join("; ") });
    }
  }
  const places = new Set(rows.map((row) => row.property).filter(Boolean)).size;
  const named = [...merged.values()].map((row) =>
    places > 1 && String(row.property || "").split("; ").length === places ? { ...row, property: everywhere } : row);
  // When each date covers the same ground, saying so on every line is noise.
  const columns = new Set(named.map((row) => row.property || "")).size > 1 ? DEADLINE_COLUMNS : DEADLINE_COLUMNS.filter((column) => column !== "property");
  const all = named.sort((left, right) => String(left.due || "9999").localeCompare(String(right.due || "9999")));
  const section = (id: string, title: string, kept: Record<string, unknown>[]) => ({ id, title, columns, rows: kept, total: kept.length });
  const ahead = section("upcoming", "Coming up", all.filter((row) => !row.due || String(row.due) >= today));
  const past = section("past", "Already passed", all.filter((row) => row.due && String(row.due) < today));
  return past.rows.length ? [ahead, past] : [ahead];
}

const PAGE = 100;

/** The whole report, however many pages it takes. A tax package comes in one answer. */
export async function readWholeReport(
  read: (args: Record<string, unknown>) => Promise<ReportResult>,
  args: Record<string, unknown>,
): Promise<ReportResult> {
  const first = await read({ ...args, limit: PAGE });
  if ((first.sections?.length ?? 0) > 1) return first;
  const rows = [...(first.rows ?? [])];
  while (rows.length < first.total) {
    const next = await read({ ...args, limit: PAGE, offset: rows.length });
    if (!next.rows.length) break;
    rows.push(...next.rows);
  }
  return { ...first, rows, sections: first.sections?.map((section) => ({ ...section, rows })) };
}

export function reportArgs(opts: {
  officeId: string;
  report: ReportId;
  year: number;
  month: number;
  propertyId: string;
}): Record<string, unknown> {
  const chosen = REPORTS.find((item) => item.id === opts.report) ?? REPORTS[0];
  const args: Record<string, unknown> = { office_id: opts.officeId, format: "json" };
  if (chosen.needsYear) args.year = opts.year;
  if (chosen.needsMonth) args.month = opts.month;
  if (opts.propertyId && chosen.byProperty) args.property_id = opts.propertyId;
  args.period = periodLabel(opts.year, opts.month);
  return args;
}
