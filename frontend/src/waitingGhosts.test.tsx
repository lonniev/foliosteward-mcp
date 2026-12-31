import { render, screen } from "@testing-library/react";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { FolioError } from "./lib/mcp.ts";
import { setPriceModelForTest } from "./lib/usePriceSignals.ts";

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
    listPeople: vi.fn(),
    listDecisions: vi.fn(),
    listRolodex: vi.fn(),
    listDocuments: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    getOfficeServices: vi.fn(),
    runReport: vi.fn(),
  };
});

import {
  budgetSummary,
  getOfficeServices,
  listAssets,
  listBudgets,
  listDecisions,
  listDispatches,
  listDocuments,
  listExpenses,
  listOfficeMembers,
  listOffices,
  listPendingOfficeInvites,
  listPeople,
  listProperties,
  listRolodex,
  listSops,
  listStaff,
  listWorkOrders,
  runReport,
} from "./lib/mcp.ts";

const empty = { success: true, total: 0, limit: 20, offset: 0, rows: [] };
const SAMPLE = /North pasture barn|Ada Keeper|\$[0-9]|[0-9]+ acres/i;

const PRICED = [
  "list_family_offices",
  "list_properties",
  "list_assets",
  "list_work_orders",
  "list_staff",
  "list_dispatches",
  "list_sops",
  "list_budgets",
  "list_expenses",
  "budget_summary",
  "list_people",
  "list_decisions",
  "list_rolodex",
  "list_documents",
  "get_office_services",
];

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

function unfunded() {
  return new FolioError("insufficient_balance", "Insufficient balance: 0 sats available, 5 required.");
}

function pricedModel() {
  setPriceModelForTest({
    status: "ok",
    tools: PRICED.map((name) => ({
      tool_id: name,
      tool_name: `foliosteward_${name}`,
      price_sats: 5,
      category: "read",
      intent: "",
      priced: true,
    })),
  });
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("foliosteward:office", "of1");
  pricedModel();
  vi.mocked(listOffices).mockResolvedValue({
    ...empty,
    total: 1,
    rows: [{ id: "of1", name: "Hill House", short: "Hill", principal: "Pat", place: "Vermont", your_roles: ["steward"] }],
  } as never);
  vi.mocked(listProperties).mockResolvedValue({ ...empty, total: 1, rows: [{ id: "prp-1", office_id: "of1", name: "North pasture barn" }] } as never);
  vi.mocked(listAssets).mockResolvedValue(empty as never);
  vi.mocked(listStaff).mockResolvedValue({ ...empty, total: 1, rows: [{ id: "st1", office_id: "of1", name: "Ada Keeper", status: "available" }] } as never);
  vi.mocked(listDispatches).mockResolvedValue(empty as never);
  vi.mocked(listWorkOrders).mockResolvedValue(empty as never);
  vi.mocked(listSops).mockResolvedValue(empty as never);
  vi.mocked(listBudgets).mockResolvedValue(empty as never);
  vi.mocked(listExpenses).mockResolvedValue(empty as never);
  vi.mocked(budgetSummary).mockResolvedValue({ success: true, office_id: "of1", fiscal_year: 2026, rows: [] } as never);
  vi.mocked(listPeople).mockResolvedValue(empty as never);
  vi.mocked(listDecisions).mockResolvedValue(empty as never);
  vi.mocked(listRolodex).mockResolvedValue(empty as never);
  vi.mocked(listDocuments).mockResolvedValue(empty as never);
  vi.mocked(listOfficeMembers).mockResolvedValue({ success: true, members: [], total: 0, limit: 20, offset: 0 } as never);
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(empty as never);
  vi.mocked(getOfficeServices).mockResolvedValue({
    success: true,
    services: { office_id: "of1", goodearth_service: "", homedata_agent: "", updated_at: "" },
  } as never);
  vi.mocked(runReport).mockResolvedValue({ success: true, rows: [], sections: [], total: 0 } as never);
});

const SECTIONS: { path: string; action: string; photos?: boolean; people?: boolean }[] = [
  { path: "/?lens=principal", action: "Load properties", photos: true },
  { path: "/folio/properties?lens=steward", action: "Load properties" },
  { path: "/folio/work-orders?lens=steward", action: "Load work orders" },
  { path: "/folio/sops?lens=steward", action: "Load SOPs" },
  { path: "/folio/budgets?lens=steward", action: "Load budgets" },
  { path: "/folio/commissions?lens=steward", action: "Load commissions" },
  { path: "/folio/purser?lens=steward", action: "Load crew" },
  { path: "/folio/assignments?lens=steward", action: "Load assignments" },
  { path: "/people?lens=principal", action: "Load people", people: true },
  { path: "/people?lens=steward", action: "Load people" },
  { path: "/decisions", action: "Load decisions" },
  { path: "/vault", action: "Load files" },
  { path: "/reporting?report=expenses", action: "Prepare" },
];

describe("waiting views keep a ghost of the real layout", () => {
  it.each(SECTIONS)("shows a ghost while $path waits to load", async ({ path, photos, people }) => {
    signInForTest();
    const hang = () => new Promise(() => undefined);
    vi.mocked(listOffices).mockReturnValue(hang() as never);
    vi.mocked(listProperties).mockReturnValue(hang() as never);
    vi.mocked(listAssets).mockReturnValue(hang() as never);
    vi.mocked(listWorkOrders).mockReturnValue(hang() as never);
    vi.mocked(listStaff).mockReturnValue(hang() as never);
    vi.mocked(listDispatches).mockReturnValue(hang() as never);
    vi.mocked(listSops).mockReturnValue(hang() as never);
    vi.mocked(listBudgets).mockReturnValue(hang() as never);
    vi.mocked(listPeople).mockReturnValue(hang() as never);
    vi.mocked(listDecisions).mockReturnValue(hang() as never);
    vi.mocked(listDocuments).mockReturnValue(hang() as never);
    vi.mocked(runReport).mockReturnValue(hang() as never);
    vi.mocked(budgetSummary).mockReturnValue(hang() as never);
    window.history.pushState({}, "", path);
    render(<App />);
    await screen.findByRole("heading", { level: 1 });
    const ghost = document.querySelector(".folio-ghost");
    expect(ghost).not.toBeNull();
    expect(ghost).toHaveAttribute("aria-hidden", "true");
    if (photos) {
      expect(ghost).toHaveClass("has-photos");
      expect(ghost?.querySelectorAll(".trophy-card.ghost-card").length).toBe(6);
      expect(ghost?.querySelectorAll("img.ghost-photo").length).toBe(6);
    } else if (people) {
      expect(ghost?.querySelectorAll("img.ghost-portrait.people-portrait").length).toBe(6);
    } else if (path.includes("lens=steward") || path.startsWith("/folio/")) {
      expect(ghost?.querySelector("table")).not.toBeNull();
    } else {
      expect(ghost?.querySelectorAll(".trophy-card, .ghost-bar").length).toBeGreaterThan(0);
    }
    expect(ghost?.querySelectorAll(".ghost-bar").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(SAMPLE);
  });

  it.each(SECTIONS.filter((item) => item.path !== "/reporting"))(
    "shows a ghost and Buy credits when $path is out of credits",
    async ({ path, photos, people }) => {
      signInForTest();
      pricedModel();
      setPriceModelForTest({
        status: "ok",
        tools: PRICED.map((name) => ({
          tool_id: name,
          tool_name: `foliosteward_${name}`,
          price_sats: 1,
          category: "read",
          intent: "",
          priced: true,
        })),
      });
      const refused = unfunded();
      vi.mocked(listOffices).mockRejectedValue(refused);
      vi.mocked(listProperties).mockRejectedValue(refused);
      vi.mocked(listAssets).mockRejectedValue(refused);
      vi.mocked(listWorkOrders).mockRejectedValue(refused);
      vi.mocked(listStaff).mockRejectedValue(refused);
      vi.mocked(listDispatches).mockRejectedValue(refused);
      vi.mocked(listSops).mockRejectedValue(refused);
      vi.mocked(listBudgets).mockRejectedValue(refused);
      vi.mocked(listExpenses).mockRejectedValue(refused);
      vi.mocked(budgetSummary).mockRejectedValue(refused);
      vi.mocked(listPeople).mockRejectedValue(refused);
      vi.mocked(listDecisions).mockRejectedValue(refused);
      vi.mocked(listRolodex).mockRejectedValue(refused);
      vi.mocked(listDocuments).mockRejectedValue(refused);
      window.history.pushState({}, "", path);
      render(<App />);
      expect(await screen.findByRole("link", { name: "Buy credits" })).toBeInTheDocument();
      const ghost = document.querySelector(".folio-ghost");
      expect(ghost).not.toBeNull();
      expect(ghost).toHaveAttribute("aria-hidden", "true");
      if (photos) expect(ghost?.querySelectorAll("img.ghost-photo").length).toBe(6);
      else if (people) expect(ghost?.querySelectorAll("img.ghost-portrait").length).toBe(6);
      else if (path.includes("lens=steward") || path.startsWith("/folio/")) expect(ghost?.querySelector("table")).not.toBeNull();
      else expect(ghost?.querySelectorAll(".trophy-card, .ghost-bar").length).toBeGreaterThan(0);
      expect(screen.queryByText(/time to pay/i)).not.toBeInTheDocument();
    },
  );
});
