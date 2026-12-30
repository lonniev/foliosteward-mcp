import { describe, expect, it } from "vitest";
import { agentPrompt, packageSections, periodLabel, propertyPlace, reportArgs } from "./reporting.ts";
import type { LiveProperty, ReportResult } from "./mcp.ts";

describe("reporting helpers", () => {
  it("fills the agent prompt with report, mm/yy, and address", () => {
    expect(periodLabel(2026, 3)).toBe("03/26");
    expect(agentPrompt("Expenses", "03/26", "14 Main Street, Middlebury, VT")).toBe(
      "Generate for me the Expenses data for 03/26 for 14 Main Street, Middlebury, VT",
    );
  });

  it("uses the property address when the folio has one", () => {
    const row = {
      id: "prp-1",
      office_id: "off-1",
      name: "Middlebury",
      address: "14 Main Street",
      town: "Middlebury",
      state: "VT",
    } as LiveProperty;
    expect(propertyPlace(row)).toBe("14 Main Street, Middlebury, VT");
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
      columns: ["work_order_id", "task", "amount"],
      rows: [],
      gaps: [],
      questions: [],
    } as ReportResult;
    expect(packageSections(result)[0]?.columns).toEqual(["work_order_id", "task", "amount"]);
  });
});
