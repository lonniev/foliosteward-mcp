import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
    listAssets: vi.fn(),
    listProperties: vi.fn(),
    listStaff: vi.fn(),
    listTasks: vi.fn(),
    saveTask: vi.fn(),
    listVendors: vi.fn(),
    listSops: vi.fn(),
    saveSop: vi.fn(),
    getByRef: vi.fn(),
    listPeople: vi.fn(),
    listZones: vi.fn(),
    listDocuments: vi.fn(),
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
  listTasks,
  saveTask,
  listVendors,
  type LiveTask,
  saveSop,
  getByRef,
  listPeople,
  listZones,
  listDocuments,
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
  vi.mocked(listTasks).mockResolvedValue(empty);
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
  vi.mocked(completeSop).mockResolvedValue({
    success: true,
    sop: { id: "sop-1", office_id: "off-1", subject_ref: "folio://office/off-1/property/prp-1", title: "Boiler", category: "maintenance", cadence: "monthly" },
  });
});

const BODY = `Do this after the last spring snow.

## Steps

1. Call [Pat](folio://office/off-1/person/rol-1) before 2027-04-19.
2. Park [at the manor](folio://office/off-1/property/prp-1).
3. See [Tractor repair](folio://office/off-1/sop/sop-2) and the [manual](https://example.com/manual).

> ⚠️ Keep clear. [Run this](javascript:alert(1)) <img src=x onerror=alert(1)>
`;
const SOP = {
  id: "sop-1", office_id: "off-1", subject_ref: "folio://office/off-1/property/prp-1", title: "Spring changeover",
  category: "seasonal", cadence: "annual", next_due: "2027-04-19", body: BODY, written: true,
};

function folioHolds(rows: Record<string, object>) {
  vi.mocked(getByRef).mockImplementation(async (ref) => {
    const row = rows[ref];
    if (!row) throw new Error("No such record.");
    return { success: true, row: row as never };
  });
}

beforeEach(() => {
  vi.mocked(listPeople).mockResolvedValue({ ...empty, total: 1, rows: [{ id: "rol-1", office_id: "off-1", name: "Pat", role: "", npub: "", notes: "", email: "", phone: "", category: "", teams: [], rolodex_id: "rol-1", staff_id: "" }] });
  vi.mocked(listZones).mockResolvedValue(empty);
  vi.mocked(listDocuments).mockResolvedValue(empty);
  folioHolds({
    "folio://office/off-1/sop/sop-1": SOP,
    "folio://office/off-1/sop/sop-2": { ...SOP, id: "sop-2", title: "Tractor repair", body: "", written: false },
    "folio://office/off-1/person/rol-1": { id: "rol-1", name: "Pat", role: "Groundskeeper", custom_fields: [{ key: "phone", value: "555 0100" }] },
  });
});

describe("An SOP on its own page", () => {
  it("draws the markdown, links the records, and runs nothing", async () => {
    signInForTest();
    const user = userEvent.setup();
    window.history.pushState({}, "", "/folio/sops?sop=off-1/sop-1&lens=steward");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Spring changeover" })).toBeInTheDocument();
    const page = screen.getByRole("article");
    expect(within(page).getAllByText("Monday, April 19, 2027")).toHaveLength(2);
    expect(within(page).getByRole("link", { name: "at the manor" })).toHaveAttribute("href", "/folio/properties?open=property%2Fprp-1");
    expect(within(page).getByRole("link", { name: "manual" })).toHaveAttribute("target", "_blank");
    expect(within(page).queryByRole("link", { name: "Run this" })).not.toBeInTheDocument();
    expect(page.querySelector("img")).toBeNull();

    await user.click(within(page).getByRole("button", { name: "Pat" }));
    expect(await screen.findByRole("link", { name: "555 0100" })).toHaveAttribute("href", "tel:5550100");

    await user.click(within(page).getByRole("link", { name: "Tractor repair" }));
    expect(await screen.findByRole("heading", { name: "Tractor repair" })).toBeInTheDocument();
    expect(screen.getByText("This SOP has a title and no steps yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Export as PDF" })).not.toBeInTheDocument();
  });

  it("turns to the SOP either side, and the way back leads to the list", async () => {
    signInForTest();
    const user = userEvent.setup();
    const second = { ...SOP, id: "sop-2", title: "Tractor repair", next_due: "", body: undefined, written: false };
    vi.mocked(listSops).mockResolvedValue({ ...empty, total: 2, rows: [{ ...SOP, body: undefined }, second] });
    render(<App />);
    await user.click(await screen.findByRole("link", { name: "Spring changeover" }));
    expect(await screen.findByText("Do this after the last spring snow.")).toBeInTheDocument();
    expect(await screen.findByText("1 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous SOP" })).toHaveAttribute("aria-disabled", "true");

    await user.click(screen.getByRole("button", { name: "Next SOP, Tractor repair" }));
    expect(await screen.findByText("2 of 2")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Tractor repair" })).toBeInTheDocument();
    expect(screen.queryByText("Do this after the last spring snow.")).not.toBeInTheDocument();
    expect(new URLSearchParams(window.location.search).get("sop")).toBe("off-1/sop-2");

    const pages = screen.getByRole("article").closest(".asset-pager")!;
    const at = (x: number) => ({ touches: [{ clientX: x, clientY: 300 }], changedTouches: [{ clientX: x, clientY: 300 }] });
    fireEvent.touchStart(pages, at(200));
    fireEvent.touchMove(pages, at(260));
    fireEvent.touchMove(pages, at(380));
    fireEvent.touchEnd(pages, at(380));
    expect(await screen.findByText("1 of 2")).toBeInTheDocument();
    expect(await screen.findByText("Do this after the last spring snow.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /All SOPs/ }));
    expect(await screen.findByRole("link", { name: "Tractor repair" })).toBeInTheDocument();
  });

  it("still turns the page when one SOP cannot be opened", async () => {
    signInForTest();
    vi.mocked(listSops).mockResolvedValue({ ...empty, total: 2, rows: [{ ...SOP, id: "sop-9", title: "Lost page" }, SOP] });
    window.history.pushState({}, "", "/folio/sops?sop=off-1/sop-9&lens=steward");
    render(<App />);
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Next SOP, Spring changeover" }));
    expect(await screen.findByText("Do this after the last spring snow.")).toBeInTheDocument();
  });

  it("prints the SOP alone, under its own name", async () => {
    signInForTest();
    const user = userEvent.setup();
    let printed = "";
    const print = vi.fn(() => { printed = document.title; });
    vi.stubGlobal("print", print);
    window.print = print;
    window.history.pushState({}, "", "/folio/sops?sop=off-1/sop-1&lens=steward");
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Export as PDF" }));
    await waitFor(() => expect(print).toHaveBeenCalled());
    expect(printed).toBe("Spring changeover");
    const sheet = document.querySelector("body > .sop-sheet")!;
    expect(sheet.textContent).toContain("Keep clear");
    expect(sheet.querySelector("button")).toBeNull();
    window.dispatchEvent(new Event("afterprint"));
    await waitFor(() => expect(document.querySelector(".sop-sheet")).toBeNull());
    expect(document.title).not.toBe("Spring changeover");
  });

  it("keeps the undo question open when the folio refuses", async () => {
    signInForTest();
    const user = userEvent.setup();
    folioHolds({ "folio://office/off-1/sop/sop-1": { ...SOP, recent_runs: [
      { id: "run-2", completed_at: "2026-04-17", completed_by: "Pat", notes: "New shear pin", can_undo: true },
      { id: "run-1", completed_at: "2025-04-12", can_undo: false },
    ] } });
    vi.mocked(undoSopRun).mockRejectedValueOnce(new Error("no"));
    window.history.pushState({}, "", "/folio/sops?sop=off-1/sop-1&lens=steward");
    render(<App />);
    const past = await screen.findByRole("region", { name: "Past completions" });
    expect(within(past).getByText("New shear pin")).toBeInTheDocument();
    await user.click(within(past).getByRole("button", { name: "Undo" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Undo" }));
    expect(undoSopRun).toHaveBeenCalledWith("sop-1", "run-2");
    expect(within(await screen.findByRole("dialog")).getByRole("alert")).toBeInTheDocument();
  });

  it("assigns a Task filled in from the SOP, and marks nothing done", async () => {
    signInForTest();
    const user = userEvent.setup();
    vi.mocked(listTasks).mockResolvedValue({ ...empty, total: 1, rows: [
      { id: "tsk-1", office_id: "off-1", title: "Change over", status: "assigned", assignee: "Pat", due: "2027-04-19", sop_id: "sop-1" },
    ] });
    vi.mocked(saveTask).mockResolvedValue({ success: true, task: {} as LiveTask });
    window.history.pushState({}, "", "/folio/sops?sop=off-1/sop-1&lens=steward");
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Assign Task" }));
    const form = within(await screen.findByRole("dialog", { name: "Assign Task" }));
    expect(await form.findByText(/Already assigned: Pat, due Monday, April 19, 2027/)).toBeInTheDocument();
    await user.click(form.getByRole("button", { name: "Save" }));
    expect(saveTask).toHaveBeenCalledWith({
      office_id: "off-1", title: "Spring changeover", subject_ref: "folio://office/off-1/property/prp-1", due: "2027-04-19", sop_id: "sop-1",
    });
    expect(await screen.findByText("Task assigned.")).toBeInTheDocument();
    expect(completeSop).not.toHaveBeenCalled();
  });

  it("edits the page and links a record where the writer was", async () => {
    signInForTest();
    const user = userEvent.setup();
    window.history.pushState({}, "", "/folio/sops?sop=off-1/sop-2&lens=steward");
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Write it" }));
    await user.type(await screen.findByLabelText("Procedure"), "Ask ");
    await user.type(screen.getByRole("combobox", { name: "Link a record" }), "pat");
    await user.click(await screen.findByRole("option", { name: /Pat/ }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(saveSop).toHaveBeenCalledWith(expect.objectContaining({ sop_id: "sop-2", body: "Ask [Pat](folio://office/off-1/person/rol-1)" }));
  });
});

describe("Tasks", () => {
  const TASK: LiveTask = {
    id: "tsk-1", office_id: "off-1", title: "Change the tractor over", subject_ref: "folio://office/off-1/property/prp-1", subject: "Manor",
    assignee: "A. Mason", status: "assigned", priority: "medium", sop_id: "sop-1",
  };
  beforeEach(() => {
    window.history.pushState({}, "", "/folio/tasks?lens=steward");
    vi.mocked(listSops).mockResolvedValue({ ...empty, total: 1, rows: [SOP] });
    vi.mocked(listVendors).mockResolvedValue({ ...empty, total: 1, rows: [{ id: "vnd-1", office_id: "off-1", name: "Oak Arbor" }] });
    vi.mocked(listTasks).mockResolvedValue({ ...empty, total: 1, rows: [TASK] });
    vi.mocked(saveTask).mockResolvedValue({ success: true, task: TASK });
  });

  it("offers one New Task button when there are no Tasks", async () => {
    vi.mocked(listTasks).mockResolvedValue(empty);
    signInForTest();
    render(<App />);
    expect(await screen.findByText("No Tasks on this folio yet.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "New Task" })).toHaveLength(1);
  });

  it("saves a new Task with its place, who does it, and the SOP it follows", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "New Task" }));
    const form = within(await screen.findByRole("dialog", { name: "New Task" }));
    for (const [field, typed, option] of [["For", "manor", /Manor/], ["Who", "oak", /Oak Arbor/], ["SOP to follow", "spring", "Spring changeover"]] as const) {
      await user.type(form.getByRole("combobox", { name: field }), typed);
      await user.click(await form.findByRole("option", { name: option }));
    }
    await user.click(form.getByRole("button", { name: "Save" }));
    expect(saveTask).toHaveBeenCalledWith({
      office_id: "off-1", title: "Spring changeover", sop_id: "sop-1",
      subject_ref: "folio://office/off-1/property/prp-1", assignee_ref: "folio://office/off-1/vendor/vnd-1",
    });
  });

  it("gives a crew member a Task by their crew record", async () => {
    signInForTest();
    vi.mocked(listPeople).mockResolvedValue({ ...empty, total: 1, rows: [{ id: "stf-1", office_id: "off-1", name: "Pat", staff_id: "stf-1" } as never] });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Edit Change the tractor over" }));
    const form = within(await screen.findByRole("dialog", { name: "Edit Task" }));
    await user.click(form.getByRole("button", { name: "Remove A. Mason" }));
    await user.type(form.getByRole("combobox", { name: "Who" }), "pat");
    await user.click(await form.findByRole("option", { name: /Pat/ }));
    await user.click(form.getByRole("button", { name: "Save" }));
    expect(saveTask).toHaveBeenCalledWith({ office_id: "off-1", task_id: "tsk-1", assignee_ref: "folio://office/off-1/staff/stf-1" });
  });

  it("shows a Task's crew, estimate, and instructions, and sends only what changed in them", async () => {
    signInForTest();
    const full = { ...TASK, crew: "Grounds Crew", estimated_hours: 1, description: "Stack it by the path." };
    folioHolds({ "folio://office/off-1/task/tsk-1": full });
    vi.mocked(listTasks).mockResolvedValue({ ...empty, total: 1, rows: [{ ...TASK, crew: full.crew, estimated_hours: full.estimated_hours }] });
    const user = userEvent.setup();
    render(<App />);
    const row = within((await screen.findByText("Change the tractor over")).closest("tr")!);
    expect(row.getByText("Grounds Crew")).toBeVisible();
    expect(row.getByText("1 hour")).toBeVisible();
    await user.click(row.getByRole("button", { name: "Edit Change the tractor over" }));
    const form = within(await screen.findByRole("dialog", { name: "Edit Task" }));
    await waitFor(() => expect(form.getByLabelText("Instructions")).toHaveValue("Stack it by the path."));
    await user.clear(form.getByLabelText("Estimated hours"));
    await user.type(form.getByLabelText("Instructions"), " Cover it.");
    await user.click(form.getByRole("button", { name: "Save" }));
    expect(saveTask).toHaveBeenCalledWith({ office_id: "off-1", task_id: "tsk-1", estimated_hours: 0, description: "Stack it by the path. Cover it." });
  });

  it("never clears instructions it could not read", async () => {
    signInForTest();
    folioHolds({});
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Edit Change the tractor over" }));
    const form = within(await screen.findByRole("dialog", { name: "Edit Task" }));
    expect(await form.findByRole("alert")).toBeVisible();
    expect(form.getByLabelText("Instructions")).toBeDisabled();
    await user.type(form.getByLabelText("Crew"), "Grounds Crew");
    await user.click(form.getByRole("button", { name: "Save" }));
    expect(saveTask).toHaveBeenCalledWith({ office_id: "off-1", task_id: "tsk-1", crew: "Grounds Crew" });
  });

  it("links the SOP, and puts a status back when it could not be saved", async () => {
    signInForTest();
    vi.mocked(saveTask).mockRejectedValue(new Error("down"));
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("link", { name: "Spring changeover" })).toHaveAttribute("href", "/folio/sops?sop=off-1%2Fsop-1");
    const status = screen.getByLabelText("Status Change the tractor over");
    await user.selectOptions(status, "Done");
    expect(saveTask).toHaveBeenCalledWith({ office_id: "off-1", task_id: "tsk-1", status: "done" });
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(status).toHaveValue("assigned");
  });
});
