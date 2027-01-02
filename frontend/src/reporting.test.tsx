import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(),
    listObligations: vi.fn(),
    listProperties: vi.fn(),
    budgetSummary: vi.fn(),
    runReport: vi.fn(),
  };
});

import { budgetSummary, listObligations, listOffices, listProperties, runReport } from "./lib/mcp.ts";

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

const expensePackage = {
  success: true,
  report: "expense_register",
  title: "Monthly expense register",
  principle: "FolioSteward prepares inputs and flags questions.",
  format: "json",
  total: 0,
  limit: 50,
  offset: 0,
  columns: ["expense_id", "date", "description", "vendor", "category", "subject", "status", "amount_usd", "receipt_ref"],
  rows: [],
  sections: [{
    id: "expense_register",
    title: "Monthly expense register",
    columns: ["expense_id", "date", "description", "vendor", "category", "subject", "status", "amount_usd", "receipt_ref"],
    rows: [],
    total: 0,
  }],
  gaps: [],
    missing: [{ code: "expense.none", text: "No expenses are dated in this month.", href: "/folio/budgets?lens=steward", link: "Budgets" }],
  questions: [],
};

beforeEach(() => {
  localStorage.clear();
  window.history.pushState({}, "", "/");
  vi.mocked(listOffices).mockResolvedValue({
    success: true,
    total: 1,
    limit: 20,
    offset: 0,
    rows: [{ id: "off-1", name: "Hill House", short: "Hill", principal: "Pat", place: "Vermont" }],
  });
  vi.mocked(listObligations).mockResolvedValue({
    success: true,
    total: 1,
    limit: 50,
    offset: 0,
    rows: [{
      id: "fl-hire",
      title: "New hire report",
      obligation_type: "new_hire_report",
      jurisdiction_level: "state",
      jurisdiction_code: "FL",
      source_url: "https://servicesforemployers.floridarevenue.com/Pages/how_to_report.aspx",
      source_title: "New hire reporting for employers",
      verified: false,
      review: "unverified",
      as_of: "2026-12-29",
    }],
  });
  vi.mocked(listProperties).mockResolvedValue({
    success: true,
    total: 1,
    limit: 20,
    offset: 0,
    rows: [{
      id: "prp-1",
      office_id: "off-1",
      name: "Middlebury",
      address: "14 Main Street",
      town: "Middlebury",
      state: "VT",
    }],
  });
  vi.mocked(runReport).mockImplementation(async (tool: string) => {
    if (tool === "report_deadline_calendar") {
      return {
        success: true,
        report: "deadline_calendar",
        title: "Jurisdiction deadline calendar",
        principle: "FolioSteward prepares inputs and flags questions.",
        format: "json",
        total: 1,
        limit: 50,
        offset: 0,
        columns: ["due", "title", "jurisdiction", "property", "state", "county", "recipient", "status"],
        rows: [{ due: "2026-04-30", title: "Quarterly unemployment wage report", jurisdiction: "VT", status: "verified" }],
        sections: [{
          id: "deadline_calendar",
          title: "Jurisdiction deadline calendar",
          columns: ["due", "title", "jurisdiction", "property", "state", "county", "recipient", "status"],
          rows: [{ due: "2026-04-30", title: "Quarterly unemployment wage report", jurisdiction: "VT", status: "verified" }],
          total: 1,
        }],
        gaps: [],
        missing: [],
        questions: ["Which of these dates apply?"],
      };
    }
    return expensePackage;
  });
});

describe("reporting pages", () => {
  it("sends a stranger away from Sources", () => {
    window.history.pushState({}, "", "/sources");
    render(<App />);
    expect(screen.getByRole("heading", { name: "Welcome" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sources" })).not.toBeInTheDocument();
  });

  it("shows obligation rows with review flags and no sample folio", async () => {
    signInForTest();
    window.history.pushState({}, "", "/sources");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Sources" })).toBeInTheDocument();
    expect(await screen.findByText("New hire report")).toBeInTheDocument();
    expect(screen.getByText("Unverified")).toBeInTheDocument();
    expect(screen.getByText("2026-12-29").className).toMatch(/date/);
    expect(document.body.textContent).not.toMatch(/NpubGate|Sample folio|Bibury/);
    expect(screen.queryByText(/CPA and counsel/)).not.toBeInTheDocument();
  });

  it("opens Sources on the chosen office's places and links each source", async () => {
    signInForTest();
    window.history.pushState({}, "", "/sources");
    render(<App />);
    expect(await screen.findByRole("link", { name: "New hire reporting for employers" })).toHaveAttribute(
      "href", "https://servicesforemployers.floridarevenue.com/Pages/how_to_report.aspx",
    );
    expect(screen.getByLabelText("Jurisdiction")).toHaveDisplayValue("Your places");
    expect(listObligations).toHaveBeenLastCalledWith("", 50, 0, "all");
    await userEvent.selectOptions(screen.getByLabelText("Jurisdiction"), "Vermont");
    await waitFor(() => expect(listObligations).toHaveBeenLastCalledWith("VT", 50, 0, ""));
  });

  it("shows the Sources table structure when the catalog view is empty", async () => {
    signInForTest();
    vi.mocked(listObligations).mockResolvedValue({
      success: true,
      total: 0,
      limit: 50,
      offset: 0,
      rows: [],
    });
    window.history.pushState({}, "", "/sources");
    render(<App />);
    expect(await screen.findByRole("columnheader", { name: "Obligation" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Place" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Review" })).toBeInTheDocument();
    expect(screen.queryByText("No obligations in this view.")).not.toBeInTheDocument();
    expect(screen.queryByText("No sources yet.")).not.toBeInTheDocument();
  });

  it("does not call a failed office load an empty folio", async () => {
    signInForTest();
    vi.mocked(listOffices).mockRejectedValue(new Error("failed to fetch"));
    window.history.pushState({}, "", "/reporting");
    render(<App />);
    expect(await screen.findByText(/Can't reach the folio right now/)).toBeInTheDocument();
    expect(screen.queryByText("No family office yet.")).not.toBeInTheDocument();
  });

  async function openReporting(path = "/reporting") {
    signInForTest();
    window.history.pushState({}, "", path);
    render(<App />);
    await screen.findByText("Choose one family office to see its reports.");
    await userEvent.selectOptions(screen.getByLabelText("Principal / Family Office"), "off-1");
  }

  it("says an empty month is empty and where to add to it, with a prompt to copy", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    await openReporting();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    expect(await screen.findByRole("heading", { level: 2, name: "Expenses" })).toBeInTheDocument();
    expect(await screen.findByText(/No expenses are dated in this month/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Budgets" })).toHaveAttribute("href", "/folio/budgets?lens=steward");
    expect(screen.getByRole("columnheader", { name: "Amount" }).className).toMatch(/num/);
    expect(screen.getByRole("button", { name: "Save as spreadsheet" })).toBeDisabled();
    expect(screen.queryByText("Quarterly unemployment wage report")).not.toBeInTheDocument();
    await screen.findByRole("option", { name: /Middlebury/ });
    await userEvent.selectOptions(screen.getByLabelText("Property"), "prp-1");
    const prompt = await screen.findByText(/Prepare an expense report for Middlebury/);
    await userEvent.click(screen.getByRole("button", { name: "Copy prompt" }));
    expect(writeText).toHaveBeenCalledWith(prompt.textContent);
  });

  it("lists what was spent, with totals, and no raw ids", async () => {
    const rows = [{ expense_id: "exp-9f", date: "2027-01-05", description: "Chimney sweep", vendor: "Ash & Co", category: "preventive_maintenance", subject: "Manor", status: "paid", amount_usd: 180.5 }];
    vi.mocked(runReport).mockResolvedValue({
      ...expensePackage, total: 1, rows, sections: [{ ...expensePackage.sections[0], rows, total: 1 }], missing: [], totals: { paid: 180.5, pending: 0, planned: 0 },
    });
    await openReporting();
    const row = await screen.findByRole("row", { name: /Chimney sweep/ });
    expect(row).toHaveTextContent("Jan 5, 2027");
    expect(row).toHaveTextContent("Preventive maintenance");
    expect(screen.getAllByText("$180.50")).toHaveLength(2);
    expect(document.body.textContent).not.toMatch(/exp-9f|off-1/);
    expect(screen.getByRole("button", { name: "Save as spreadsheet" })).toBeEnabled();
  });

  it("opens the report that was picked, and offers only the choices it answers to", async () => {
    vi.mocked(budgetSummary).mockResolvedValue({ success: true, office_id: "off-1", fiscal_year: 2027, rows: [], total: {} } as never);
    await openReporting();
    for (const [name, tool] of [
      ["Tax package", "report_tax_package"], ["Vendors", "report_vendor_roster"], ["Payroll", "report_payroll_summary"],
      ["Assets", "report_asset_inventory"], ["Insurance", "report_insurance_schedule"], ["Deadlines", "report_deadline_calendar"],
    ]) {
      await userEvent.click(screen.getByRole("button", { name }));
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
      await waitFor(() => expect(runReport).toHaveBeenCalledWith(tool, expect.anything()));
    }
    expect(screen.queryByLabelText("Month")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Vendors" }));
    expect(screen.queryByLabelText("Property")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Budgets" }));
    expect(await screen.findByText(/No budgets are set for this year/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Month")).not.toBeInTheDocument();
  });

  it("redirects /deadlines to Reporting with Deadlines open", async () => {
    await openReporting("/deadlines");
    expect(await screen.findByRole("button", { name: "Deadlines" })).toHaveAttribute("aria-current", "page");
    expect(await screen.findByText("Quarterly unemployment wage report")).toBeInTheDocument();
    expect(screen.getByText("Vermont", { selector: "td" })).toBeInTheDocument();
  });

  it("drops the chosen property when the family office changes", async () => {
    signInForTest();
    const hill = { id: "off-1", name: "Hill House", short: "Hill", principal: "Pat", place: "Vermont" };
    vi.mocked(listOffices).mockResolvedValue({
      success: true, total: 2, limit: 20, offset: 0, rows: [hill, { ...hill, id: "off-2", name: "Lake House", short: "Lake" }],
    });
    window.history.pushState({}, "", "/reporting");
    render(<App />);
    await screen.findByText("Choose one family office to see its reports.");
    await userEvent.selectOptions(screen.getByLabelText("Principal / Family Office"), "off-1");
    await screen.findByRole("option", { name: /Middlebury/ });
    await userEvent.selectOptions(screen.getByLabelText("Property"), "prp-1");
    await waitFor(() => expect(runReport).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ office_id: "off-1", property_id: "prp-1" })));
    await userEvent.selectOptions(screen.getByLabelText("Principal / Family Office"), "off-2");
    await waitFor(() => expect(runReport).toHaveBeenCalledWith("report_expense_register", expect.objectContaining({ office_id: "off-2" })));
    expect(screen.getByLabelText("Property")).toHaveValue("");
    const lakeReads = vi.mocked(runReport).mock.calls.filter(([, args]) => args.office_id === "off-2");
    for (const [, args] of lakeReads) expect(args.property_id || "").toBe("");
  });
});
