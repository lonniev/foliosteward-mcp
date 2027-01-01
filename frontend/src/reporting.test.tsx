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
    runReport: vi.fn(),
  };
});

import { listObligations, listOffices, listProperties, runReport } from "./lib/mcp.ts";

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
  columns: ["task_id", "entity", "property", "task", "status", "due", "amount", "repair_or_improvement"],
  rows: [],
  sections: [{
    id: "expense_register",
    title: "Monthly expense register",
    columns: ["task_id", "entity", "property", "task", "status", "due", "amount", "repair_or_improvement"],
    rows: [],
    total: 0,
  }],
  gaps: [],
    missing: [{ code: "expense.no_tasks", text: "No Tasks in this month.", href: "/?lens=steward", link: "Folio" }],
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

  it("previews the Prepare package and a copyable agent prompt", async () => {
    signInForTest();
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    window.history.pushState({}, "", "/reporting");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Reporting" })).toBeInTheDocument();
    expect(screen.queryByText("Ask your agent")).not.toBeInTheDocument();
    expect(screen.queryByText(/Prepare inputs for your CPA/)).not.toBeInTheDocument();
    expect(await screen.findByText("Choose one family office to prepare a report.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Principal / Family Office"), "off-1");
    expect(await screen.findByRole("columnheader", { name: "Task ID" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Amount" }).className).toMatch(/num/);
    expect(screen.getAllByRole("columnheader", { name: "Due" }).every((header) => header.className.match(/date/))).toBe(true);
    expect(screen.getByRole("heading", { name: "Deadlines" })).toBeInTheDocument();
    expect(await screen.findByText("Quarterly unemployment wage report")).toBeInTheDocument();
    expect(screen.queryByText("No report yet.")).not.toBeInTheDocument();
    expect(screen.queryByText("Nothing on the folio for this report.")).not.toBeInTheDocument();
    expect(screen.getByText(/No Tasks in this month/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Folio" }).some((link) => link.getAttribute("href") === "/?lens=steward" && !link.className.includes("chip"))).toBe(true);
    await screen.findByRole("option", { name: /Middlebury/ });
    await user.selectOptions(screen.getByLabelText("Property"), "prp-1");
    expect(await screen.findByText("Prompt for your Agents")).toBeInTheDocument();
    const prompt = await screen.findByText(/Expense Report for Middlebury/);
    expect(prompt.textContent).toContain("Vermont");
    expect(prompt.textContent).toContain("foliosteward_report_expense_register");
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith(prompt.textContent);
    expect(document.body.textContent).not.toMatch(/\{"success"/);
    expect(document.body.textContent).not.toMatch(/NpubGate|Sample folio|Bibury/);
  });

  it("redirects /deadlines to Reporting with the Deadlines chip selected", async () => {
    signInForTest();
    const user = userEvent.setup();
    window.history.pushState({}, "", "/deadlines");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Reporting" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "Deadlines" })).not.toBeInTheDocument();
    expect(await screen.findByText("Choose one family office to prepare a report.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Principal / Family Office"), "off-1");
    expect(await screen.findByRole("button", { name: "Deadlines" })).toHaveClass("chip-on");
    await user.click(screen.getAllByRole("button", { name: "Prepare" })[0]);
    expect(await screen.findAllByText("Quarterly unemployment wage report")).not.toHaveLength(0);
    expect(screen.queryByText("No report yet.")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\{"success"/);
  });

  it("drops the chosen property when the family office changes", async () => {
    signInForTest();
    const hill = { id: "off-1", name: "Hill House", short: "Hill", principal: "Pat", place: "Vermont" };
    vi.mocked(listOffices).mockResolvedValue({
      success: true, total: 2, limit: 20, offset: 0, rows: [hill, { ...hill, id: "off-2", name: "Lake House", short: "Lake" }],
    });
    window.history.pushState({}, "", "/reporting");
    render(<App />);
    await screen.findByText("Choose one family office to prepare a report.");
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
