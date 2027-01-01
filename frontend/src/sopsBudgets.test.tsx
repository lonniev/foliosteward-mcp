import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { FolioError } from "./lib/mcp.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(),
    listAssets: vi.fn(),
    listProperties: vi.fn(),
    listStaff: vi.fn(),
    listDispatches: vi.fn(),
    listWorkOrders: vi.fn(),
    listSops: vi.fn(),
    saveSop: vi.fn(),
    completeSop: vi.fn(),
    undoSopRun: vi.fn(),
    deleteSop: vi.fn(),
    listBudgets: vi.fn(),
    listExpenses: vi.fn(),
    budgetSummary: vi.fn(),
    saveBudget: vi.fn(),
    saveExpense: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    getOfficeServices: vi.fn(),
    checkOfficeServices: vi.fn(),
    listTeams: vi.fn(),
    listTeamMembers: vi.fn(),
    listCommissions: vi.fn(),
    propertyWeather: vi.fn(),
    propertyHomeStatus: vi.fn(),
    propertySite: vi.fn(),
    residenceStatus: vi.fn(),
    listStakeholders: vi.fn(),
    listBookings: vi.fn(),
    listValuations: vi.fn(),
  };
});

import {
  budgetSummary,
  listAssets,
  listBudgets,
  listExpenses,
  listOffices,
  listProperties,
  listSops,
  listStaff,
  listDispatches,
  listWorkOrders,
  saveSop,
  completeSop,
  undoSopRun,
  listOfficeMembers,
  listPendingOfficeInvites,
  getOfficeServices,
  checkOfficeServices,
  listTeams,
  listTeamMembers,
  listCommissions,
  propertyWeather,
  propertyHomeStatus,
  propertySite,
  residenceStatus,
  listStakeholders,
  listBookings,
  listValuations,
} from "./lib/mcp.ts";

const empty = { success: true, total: 0, limit: 20, offset: 0, rows: [] };

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

beforeEach(() => {
  localStorage.clear();
  window.history.pushState({}, "", "/folio/sops?lens=steward");
  vi.mocked(listOffices).mockResolvedValue({
    success: true,
    total: 1,
    limit: 20,
    offset: 0,
    rows: [{ id: "off-1", name: "Hill House", short: "Hill", principal: "Pat", place: "Vermont", your_roles: ["steward"] }],
  });
  vi.mocked(listAssets).mockResolvedValue(empty);
  vi.mocked(listProperties).mockResolvedValue({
    success: true,
    total: 1,
    limit: 20,
    offset: 0,
    rows: [{ id: "prp-1", office_id: "off-1", name: "Manor", address: "12 Town Hill Rd" }],
  });
  vi.mocked(listStaff).mockResolvedValue(empty);
  vi.mocked(listDispatches).mockResolvedValue(empty);
  vi.mocked(listWorkOrders).mockResolvedValue(empty);
  vi.mocked(listSops).mockResolvedValue(empty);
  vi.mocked(listBudgets).mockResolvedValue(empty);
  vi.mocked(listExpenses).mockResolvedValue(empty);
  vi.mocked(budgetSummary).mockResolvedValue({
    success: true,
    office_id: "off-1",
    fiscal_year: 2026,
    rows: [],
    total: { category: "total", budgeted: 0, paid: 0, pending: 0, planned: 0, remaining: 0, variance_usd: 0, variance_pct: null },
  });
  vi.mocked(listOfficeMembers).mockResolvedValue({ success: true, members: [], total: 0, limit: 20, offset: 0, your_roles: ["steward"] });
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(empty);
  vi.mocked(getOfficeServices).mockResolvedValue({
    success: true,
    services: { office_id: "off-1", goodearth_service: "", homedata_agent: "", updated_at: "" },
  });
  vi.mocked(checkOfficeServices).mockResolvedValue({
    success: true, office_id: "off-1",
    goodearth: { linked: false, link: "", npub: "", ok: true },
    homedata: { linked: false, link: "", npub: "", ok: false, error: "" },
  });
  vi.mocked(listTeams).mockResolvedValue(empty);
  vi.mocked(listTeamMembers).mockResolvedValue({ ...empty, members: [] });
  vi.mocked(listCommissions).mockResolvedValue(empty);
  vi.mocked(propertyWeather).mockResolvedValue({ success: true, readings: [] });
  vi.mocked(propertyHomeStatus).mockResolvedValue({ success: true, property_id: "", linked: false });
  vi.mocked(propertySite).mockResolvedValue({
    success: true, property_id: "prp-1", ref: "", parcel: null, terrain: null, soil: null, climate: null, errors: {},
  });
  vi.mocked(residenceStatus).mockResolvedValue({ success: true, linked: false });
  vi.mocked(listStakeholders).mockResolvedValue(empty);
  vi.mocked(listBookings).mockResolvedValue(empty);
  vi.mocked(listValuations).mockResolvedValue(empty);
  vi.mocked(saveSop).mockResolvedValue({
    success: true,
    sop: { id: "sop-1", office_id: "off-1", subject_ref: "folio://office/off-1/property/prp-1", title: "Boiler", category: "maintenance", cadence: "monthly" },
  });
  vi.mocked(undoSopRun).mockResolvedValue({
    success: true, next_due_restored: true,
    sop: { id: "sop-1", office_id: "off-1", subject_ref: "folio://office/off-1/property/prp-1", title: "Boiler", category: "maintenance", cadence: "monthly", next_due: "2026-03-01" },
  });
  vi.mocked(completeSop).mockResolvedValue({
    success: true,
    run: { id: "run-1", completed_at: "2026-02-27T10:00:00Z" },
    sop: { id: "sop-1", office_id: "off-1", subject_ref: "folio://office/off-1/property/prp-1", title: "Boiler", category: "maintenance", cadence: "monthly" },
  });
});

describe("SOPs and budgets on the Folio", () => {
  it("keeps Add SOP collapsed until the right-aligned button opens it, then Cancel closes it", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await screen.findByLabelText("Principal / Family Office"), "off-1");
    expect(await screen.findByRole("heading", { name: "SOPs" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Add SOP")).not.toBeInTheDocument();
    expect(await screen.findByText("No SOPs on this folio yet.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add SOP" }));
    expect(screen.getByLabelText("Add SOP")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Add SOP")).not.toBeInTheDocument();
  });

  it("shows SOP due badges, a link to the page, and Complete run", async () => {
    signInForTest();
    vi.mocked(listSops).mockResolvedValue({
      success: true,
      total: 1,
      limit: 50,
      offset: 0,
      rows: [{
        id: "sop-1",
        office_id: "off-1",
        subject_ref: "folio://office/off-1/property/prp-1",
        title: "Boiler service",
        category: "maintenance",
        cadence: "quarterly",
        next_due: "2026-03-01",
        written: true,
      }],
    });
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await screen.findByLabelText("Principal / Family Office"), "off-1");
    expect((await screen.findAllByText("Boiler service")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("2026-03-01").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Boiler service" })).toHaveAttribute("href", "/folio/sops?sop=off-1%2Fsop-1");
    await user.click(screen.getAllByRole("button", { name: "Complete run" })[0]);
    expect(completeSop).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(completeSop).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Complete + order" }));
    expect(screen.getByText("It also files a finished work order.")).toBeInTheDocument();
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Complete run" }));
    expect(completeSop).toHaveBeenCalledWith({ sop_id: "sop-1", create_work_order: true });

    await user.click(await screen.findByRole("button", { name: "Undo" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Undo run" }));
    expect(undoSopRun).toHaveBeenCalledWith("sop-1", "run-1");
    expect(await screen.findByText(/Run undone/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("keeps Add budget and Add expense collapsed, and right-aligns money columns", async () => {
    signInForTest();
    vi.mocked(budgetSummary).mockResolvedValue({
      success: true,
      office_id: "off-1",
      fiscal_year: 2026,
      rows: [{
        category: "grounds_landscaping",
        budgeted: 1000,
        paid: 250,
        pending: 100,
        planned: 50,
        remaining: 750,
        variance_usd: -750,
        variance_pct: -75,
      }],
      total: {
        category: "total",
        budgeted: 1000,
        paid: 250,
        pending: 100,
        planned: 50,
        remaining: 750,
        variance_usd: -750,
        variance_pct: -75,
      },
    });
    const user = userEvent.setup();
    window.history.pushState({}, "", "/folio/budgets?lens=steward");
    render(<App />);
    await user.selectOptions(await screen.findByLabelText("Principal / Family Office"), "off-1");
    expect(await screen.findByRole("heading", { name: "Budgets" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Add budget")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Add expense")).not.toBeInTheDocument();
    const budgets = screen.getByLabelText("Budgets");
    expect(budgets.querySelector("th.num")?.textContent).toBe("Budgeted");
    for (const name of ["Budgeted", "Actual", "Pending", "Remaining", "Variance"]) {
      expect([...budgets.querySelectorAll("th")].find((header) => header.textContent === name)?.className).toMatch(/num/);
    }
    await user.click(screen.getByRole("button", { name: "Add budget" }));
    expect(screen.getByLabelText("Add budget")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Add budget")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add expense" }));
    expect(screen.getByLabelText("Add expense")).toBeInTheDocument();
  });

  it("shows a budget load error without an empty state on top of it", async () => {
    signInForTest();
    vi.mocked(budgetSummary).mockRejectedValue(new FolioError("insufficient_balance", "Insufficient balance"));
    vi.mocked(listBudgets).mockRejectedValue(new FolioError("insufficient_balance", "Insufficient balance"));
    vi.mocked(listExpenses).mockRejectedValue(new FolioError("insufficient_balance", "Insufficient balance"));
    window.history.pushState({}, "", "/folio/budgets?lens=steward");
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await screen.findByLabelText("Principal / Family Office"), "off-1");
    expect(await screen.findByText(/Not enough credits for this folio call/)).toBeInTheDocument();
    expect(screen.queryByText("No budgets on this folio yet.")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\{"success"/);
  });
});
