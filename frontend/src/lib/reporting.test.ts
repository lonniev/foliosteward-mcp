import { describe, expect, it } from "vitest";
import { agentPrompt, jurisdictionPhrase, packageSections, periodLabel, propertyPlace, queryForReport, reportArgs, reportFromQuery, readWholeReport, readableColumns, sectionsCsv, showCell, deadlineSections, REPORTS } from "./reporting.ts";
import type { LiveProperty, ReportResult, ReportSection } from "./mcp.ts";

const vermont = {
  id: "prp-1",
  office_id: "off-1",
  name: "Middlebury",
  address: "14 Main Street",
  town: "Middlebury",
  county: "Addison County",
  state: "VT",
} as LiveProperty;

describe("reporting helpers", () => {
  it("builds a complete expense prompt from the office, property, and recorded state", () => {
    expect(periodLabel(2026, 12)).toBe("12/26");
    const prompt = agentPrompt({
      report: "report_expense_register",
      officeName: "VanZandt Family Estate",
      properties: [vermont],
      propertyId: "prp-1",
      year: 2026,
      month: 12,
    });
    expect(prompt).toContain("steward of the assets of VanZandt Family Estate");
    expect(prompt).toContain("Prepare an expense report for Middlebury for December 2026");
    expect(prompt).toContain("suitable for the expectations of Addison County, Vermont");
    expect(prompt).toContain("expense register by category and vendor");
    expect(prompt).toContain("Excel spreadsheet and a readable PDF");
    expect(prompt).toContain("foliosteward_report_expense_register for that family office with period 12/26 and address 14 Main Street, Middlebury, VT");
    expect(prompt).not.toContain("New Mexico");
  });

  it("reads the state from the address when the state field is empty", () => {
    const row = { ...vermont, state: "", county: "", address: "14 Main Street, Middlebury, VT" };
    expect(jurisdictionPhrase([row], row)).toBe(" suitable for the expectations of Vermont");
  });

  it("omits the jurisdiction clause when the state is unknown", () => {
    const row = { ...vermont, state: "", county: "", address: "14 Main Street", town: "" };
    const prompt = agentPrompt({
      report: "report_expense_register",
      officeName: "Hill House",
      properties: [row],
      propertyId: "prp-1",
      year: 2026,
      month: 12,
    });
    expect(prompt).not.toContain("suitable for the expectations");
    expect(prompt).not.toContain("Vermont");
  });

  it("names each state when all properties span more than one", () => {
    const york = { ...vermont, id: "prp-2", name: "Hudson", state: "NY", county: "" };
    expect(jurisdictionPhrase([vermont, york])).toBe(" suitable for the expectations of Vermont, New York");
  });

  it("uses the tax year and says the tax package is not tax advice", () => {
    const prompt = agentPrompt({
      report: "report_tax_package",
      officeName: "Hill House",
      properties: [vermont],
      propertyId: "",
      year: 2026,
      month: 12,
    });
    expect(prompt).toContain("all properties of Hill House");
    expect(prompt).toContain("tax year 2026");
    expect(prompt).toContain("not tax advice");
    expect(prompt).toContain("foliosteward_report_tax_package");
    // The tool takes one street address, so "all properties" must not be offered as one.
    expect(prompt).not.toContain("address");
  });

  it("uses the property address when the folio has one", () => {
    expect(propertyPlace(vermont)).toBe("14 Main Street, Middlebury, VT");
    expect(propertyPlace(undefined)).toBe("all properties");
  });

  it("keeps Prepare arguments on the same report tools", () => {
    expect(reportArgs({
      officeId: "off-1",
      report: "report_expense_register",
      year: 2026,
      month: 3,
      propertyId: "prp-1",
    })).toMatchObject({
      office_id: "off-1",
      year: 2026,
      month: 3,
      property_id: "prp-1",
      period: "03/26",
      format: "json",
    });
  });

  it("shows package columns even when the folio has no rows", () => {
    const result = {
      success: true,
      report: "expense_register",
      title: "Monthly expense register",
      principle: "",
      format: "json",
      total: 0,
      limit: 20,
      offset: 0,
      columns: ["task_id", "task", "amount"],
      rows: [],
      gaps: [],
      questions: [],
    } as ReportResult;
    expect(packageSections(result)[0]?.columns).toEqual(["task_id", "task", "amount"]);
  });

  it("maps the deadlines query onto the deadline calendar chip", () => {
    expect(reportFromQuery("deadlines")).toBe("report_deadline_calendar");
    expect(reportFromQuery(null)).toBe("report_expense_register");
    expect(queryForReport("report_deadline_calendar")).toBe("deadlines");
    expect(queryForReport("report_expense_register")).toBeNull();
  });

  it("opens each report from its own link", () => {
    for (const { id } of REPORTS) expect(reportFromQuery(queryForReport(id))).toBe(id);
    expect(reportFromQuery(queryForReport("budgets"))).toBe("budgets");
  });

  it("puts coming dates first and says when one covers every property", () => {
    const [ahead, past] = deadlineSections([
      { due: "2026-12-31", title: "Year-end", jurisdiction: "US", property: "Hudson" },
      { due: "2026-04-30", title: "Quarterly", jurisdiction: "US", property: "Hudson" },
      { due: "2026-04-30", title: "Quarterly", jurisdiction: "US", property: "Middlebury" },
      { due: "2025-01-15", title: "Past", jurisdiction: "US", property: "Hudson" },
    ], "Everywhere", "2026-04-01");
    expect(ahead.rows.map((row) => [row.title, row.property])).toEqual([["Quarterly", "Everywhere"], ["Year-end", "Hudson"]]);
    expect(past.rows.map((row) => row.title)).toEqual(["Past"]);
  });

  it("writes values the way a person would and leaves ids out", () => {
    expect(showCell("date", "2027-01-15")).toBe("Jan 15, 2027");
    expect(showCell("amount_usd", 420)).toBe("$420.00");
    expect(showCell("w9_status", "on_file")).toBe("On file");
    expect(showCell("jurisdiction", "VT/Addison")).toBe("Addison, Vermont");
    const section: ReportSection = {
      id: "vendor_roster", title: "Vendors", total: 1,
      columns: ["vendor_id", "name", "craft", "w9_status"],
      rows: [{ vendor_id: "ven-1", name: "Oak, Arbor", craft: "", w9_status: "" }],
    };
    expect(readableColumns(section)).toEqual(["name", "w9_status"]);
    expect(sectionsCsv([section])).toBe('name,craft,w9 status\r\n"Oak, Arbor",,\r\n');
  });

  it("reads every page of a long report", async () => {
    const all = Array.from({ length: 230 }, (_, index) => ({ title: `Row ${index}` }));
    const asked: unknown[] = [];
    const whole = await readWholeReport(async (args) => {
      const from = Number(args.offset ?? 0);
      asked.push(from);
      const rows = all.slice(from, from + 100);
      return { total: 230, rows, sections: [{ id: "deadline_calendar", title: "", columns: [], rows, total: 230 }] } as unknown as ReportResult;
    }, {});
    expect(asked).toEqual([0, 100, 200]);
    expect(whole.sections?.[0].rows).toHaveLength(230);
  });
});
