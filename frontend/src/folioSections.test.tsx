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
    listBudgets: vi.fn(),
    listExpenses: vi.fn(),
    budgetSummary: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    getOfficeServices: vi.fn(),
    checkOfficeServices: vi.fn(),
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
    rows: [{ id: "prp-1", office_id: "of1", name: "North pasture barn" }],
  } as never);
  vi.mocked(listAssets).mockResolvedValue({ ...empty, total: 1, rows: [{ id: "as1", office_id: "of1", category: "auto", name: "Land Rover" }] } as never);
  vi.mocked(listWorkOrders).mockResolvedValue({
    ...empty,
    total: 1,
    rows: [{ id: "wo1", office_id: "of1", asset: "Boiler", task: "Service the boiler", priority: "high", status: "open" }],
  } as never);
  vi.mocked(listStaff).mockResolvedValue({ ...empty, total: 2, rows: [{ id: "st1", office_id: "of1", name: "Ada Keeper", npub: "", status: "available" }] } as never);
  vi.mocked(listDispatches).mockResolvedValue({ ...empty, total: 3, rows: [] } as never);
  vi.mocked(listSops).mockResolvedValue({ ...empty, total: 4, rows: [] } as never);
  vi.mocked(listBudgets).mockResolvedValue({ ...empty, total: 5, rows: [] } as never);
  vi.mocked(listExpenses).mockResolvedValue(empty as never);
  vi.mocked(budgetSummary).mockResolvedValue({
    success: true,
    office_id: "of1",
    fiscal_year: 2026,
    rows: [],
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

describe("Folio section routes", () => {
  it("defaults / to Properties and keeps other collections off that page", async () => {
    signInForTest();
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Assets" })).toBeInTheDocument();
    expect(await screen.findByRole("cell", { name: "North pasture barn" })).toBeInTheDocument();
    expect(screen.queryByText("Service the boiler")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "SOPs" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "CommissionMarket" })).not.toBeInTheDocument();
    const side = screen.getByRole("navigation", { name: "Folio sections" });
    expect(within(side).getByRole("link", { name: /Assets/ })).toHaveAttribute("aria-current", "page");
    expect(within(side).getByRole("link", { name: /Assets/ })).toHaveTextContent("2");
    expect(within(side).getByRole("link", { name: /Work orders/ })).not.toHaveTextContent("1");
  });

  it("opens a deep-linked section, keeps the lens query, and restores the previous section with Back", async () => {
    signInForTest();
    const user = userEvent.setup();
    window.history.pushState({}, "", "/folio/work-orders?lens=steward");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Work orders" })).toBeInTheDocument();
    expect(await screen.findByRole("cell", { name: "Service the boiler" })).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "North pasture barn" })).not.toBeInTheDocument();
    expect(listWorkOrders).toHaveBeenCalledWith("of1", expect.objectContaining({ limit: 20, offset: 0 }));
    expect(listSops).not.toHaveBeenCalledWith("of1", expect.objectContaining({ limit: 20 }));

    await user.click(screen.getByRole("link", { name: /SOPs/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "SOPs" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/folio/sops");
    expect(window.location.search).toContain("lens=steward");
    expect(screen.queryByText("Service the boiler")).not.toBeInTheDocument();

    window.history.back();
    expect(await screen.findByRole("heading", { level: 1, name: "Work orders" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/folio/work-orders");
  });

  it("redirects /folio to Properties and keeps Principal on the gallery", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:lens", "principal");
    window.history.pushState({}, "", "/folio");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Assets" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "North pasture barn" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add asset" })).not.toBeInTheDocument();
    expect(window.location.pathname).toBe("/folio/properties");
  });

  it("ghosts the active Steward section when credits run out", async () => {
    signInForTest();
    window.history.pushState({}, "", "/folio/work-orders?lens=steward");
    const unfunded = new FolioError("insufficient_balance", "Insufficient balance");
    vi.mocked(listWorkOrders).mockRejectedValue(unfunded);
    render(<App />);
    expect(await screen.findByText(/Not enough credits for this folio call/)).toBeInTheDocument();
    expect(document.querySelector(".folio-ghost")).not.toBeNull();
    expect(screen.queryByText("No work orders on this folio yet.")).not.toBeInTheDocument();
  });

  it("slides the section list away on the Principal lens, remembers it, and leaves the Steward lens alone", async () => {
    signInForTest();
    const user = userEvent.setup();
    window.history.pushState({}, "", "/folio/schedule?lens=principal");
    const { unmount } = render(<App />);
    await user.click(await screen.findByRole("button", { name: "Hide the section list" }));
    const tab = screen.getByRole("button", { name: "Show the section list" });
    expect(tab).toHaveAttribute("aria-expanded", "false");
    expect(tab).toHaveFocus();
    expect(document.querySelector(".folio-layout")).toHaveClass("is-tucked");

    unmount();
    render(<App />);
    expect(await screen.findByRole("button", { name: "Show the section list" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Steward" }));
    expect(document.querySelector(".folio-layout")).not.toHaveClass("is-tucked");
    expect(screen.queryByRole("button", { name: /the section list/ })).not.toBeInTheDocument();
  });
});
