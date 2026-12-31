import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { TagInput } from "./components/TagInput.tsx";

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
    listBudgets: vi.fn(),
    listExpenses: vi.fn(),
    budgetSummary: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    getOfficeServices: vi.fn(),
    checkOfficeServices: vi.fn(),
    saveAsset: vi.fn(),
    saveProperty: vi.fn(),
  };
});

import {
  budgetSummary,
  checkOfficeServices,
  getOfficeServices,
  listAssets,
  listBudgets,
  listDispatches,
  listExpenses,
  listOfficeMembers,
  listOffices,
  listPendingOfficeInvites,
  listProperties,
  listSops,
  listStaff,
  listWorkOrders,
  saveAsset,
} from "./lib/mcp.ts";

const empty = { success: true, total: 0, limit: 20, offset: 0, rows: [] };

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("foliosteward:office", "of1");
  localStorage.setItem("foliosteward:lens", "steward");
  window.history.pushState({}, "", "/?lens=steward");
  vi.mocked(listOffices).mockResolvedValue({
    success: true,
    total: 1,
    limit: 20,
    offset: 0,
    rows: [{ id: "of1", name: "Hill House", short: "Hill", principal: "Pat", place: "Vermont", your_roles: ["steward"] }],
  } as never);
  vi.mocked(listProperties).mockResolvedValue({
    ...empty,
    total: 1,
    rows: [{ id: "prp-1", office_id: "of1", name: "Primary Residence", tags: ["Property"] }],
    tags_in_use: [{ tag: "Property", count: 1 }],
  } as never);
  vi.mocked(listAssets).mockResolvedValue({
    ...empty,
    total: 1,
    rows: [{ id: "ast-1", office_id: "of1", category: "yacht", name: "Harbor launch", tags: ["Yacht", "Vehicle"] }],
    tags_in_use: [{ tag: "Yacht", count: 1 }, { tag: "Vehicle", count: 1 }],
  } as never);
  vi.mocked(listStaff).mockResolvedValue(empty as never);
  vi.mocked(listDispatches).mockResolvedValue(empty as never);
  vi.mocked(listWorkOrders).mockResolvedValue(empty as never);
  vi.mocked(listSops).mockResolvedValue(empty as never);
  vi.mocked(listBudgets).mockResolvedValue(empty as never);
  vi.mocked(listExpenses).mockResolvedValue(empty as never);
  vi.mocked(budgetSummary).mockResolvedValue({
    success: true, office_id: "of1", fiscal_year: 2026, rows: [],
    total: { category: "total", budgeted: 0, paid: 0, pending: 0, planned: 0, remaining: 0, variance_usd: 0, variance_pct: null },
  } as never);
  vi.mocked(listOfficeMembers).mockResolvedValue({ success: true, members: [], total: 0, limit: 20, offset: 0 } as never);
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(empty as never);
  vi.mocked(getOfficeServices).mockResolvedValue({
    success: true,
    services: { office_id: "of1", goodearth_service: "", homedata_agent: "", updated_at: "" },
  });
  vi.mocked(checkOfficeServices).mockResolvedValue({
    success: true,
    office_id: "of1",
    goodearth: { linked: false, link: "", npub: "", ok: true },
    homedata: { linked: false, link: "", npub: "", ok: false, error: "" },
  });
});

describe("holding tags", () => {
  it("adds and removes tags from the input, including starter suggestions", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<TagInput value={["Property"]} onChange={onChange} suggestions={["Vehicle"]} />);
    expect(screen.getByRole("button", { name: "Remove #Property" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "#Vehicle" }));
    expect(onChange).toHaveBeenCalledWith(["Property", "Vehicle"]);
    rerender(<TagInput value={["Property", "Vehicle"]} onChange={onChange} suggestions={["Vehicle"]} />);
    await user.click(screen.getByRole("button", { name: "Remove #Vehicle" }));
    expect(onChange).toHaveBeenCalledWith(["Property"]);
  });

  it("filters the steward table by tag chips and shows tags on each row", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("cell", { name: "Primary Residence" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Harbor launch" })).toBeInTheDocument();
    expect(screen.getAllByText("#Property").length).toBeGreaterThan(0);
    expect(screen.getAllByText("#Yacht").length).toBeGreaterThan(0);
    const holdings = screen.getByRole("region", { name: "Properties and assets" });
    expect(within(holdings).getByRole("button", { name: "All" })).toBeInTheDocument();
    expect(within(holdings).queryByRole("button", { name: "House" })).not.toBeInTheDocument();
    expect(within(holdings).queryByRole("button", { name: "Real estate" })).not.toBeInTheDocument();
    await user.click(within(holdings).getByRole("button", { name: "#Yacht, 1" }));
    expect(listAssets).toHaveBeenCalledWith("of1", expect.objectContaining({ tags: "Yacht", match: "all", limit: 20, offset: 0 }));
    expect(listProperties).toHaveBeenCalledWith("of1", expect.objectContaining({ tags: "Yacht", match: "all", limit: 20, offset: 0 }));
  });

  it("saves a new asset with tags from the tag input", async () => {
    signInForTest();
    vi.mocked(saveAsset).mockResolvedValue({
      success: true,
      asset: { id: "ast-2", office_id: "of1", name: "Field jeep", category: "auto", tags: ["Vehicle"] },
    } as never);
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("cell", { name: "Primary Residence" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add" }));
    const dialog = screen.getByRole("dialog", { name: "Add" });
    await user.type(within(dialog).getByLabelText("Name"), "Field jeep");
    await user.click(within(dialog).getByRole("button", { name: "#Vehicle" }));
    await user.click(within(dialog).getByRole("button", { name: "Save asset" }));
    expect(saveAsset).toHaveBeenCalledWith(expect.objectContaining({ name: "Field jeep", tags: "Vehicle" }));
  });
});
