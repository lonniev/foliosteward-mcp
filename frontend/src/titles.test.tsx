import { render, screen } from "@testing-library/react";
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
    listPeople: vi.fn(),
    listDecisions: vi.fn(),
    listStaff: vi.fn(),
    listDispatches: vi.fn(),
    listWorkOrders: vi.fn(),
    listProperties: vi.fn(),
    listPlaybooks: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    listSops: vi.fn(),
    listBudgets: vi.fn(),
    listBookings: vi.fn(),
  };
});

import {
  listAssets,
  listDecisions,
  listDispatches,
  listOfficeMembers,
  listOffices,
  listPendingOfficeInvites,
  listPeople,
  listPlaybooks,
  listProperties,
  listSops,
  listBudgets,
  listBookings,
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
  vi.mocked(listOffices).mockResolvedValue(empty);
  vi.mocked(listAssets).mockResolvedValue(empty);
  vi.mocked(listPeople).mockResolvedValue(empty);
  vi.mocked(listDecisions).mockResolvedValue(empty);
  vi.mocked(listStaff).mockResolvedValue(empty);
  vi.mocked(listDispatches).mockResolvedValue(empty);
  vi.mocked(listWorkOrders).mockResolvedValue(empty);
  vi.mocked(listProperties).mockResolvedValue(empty);
  vi.mocked(listPlaybooks).mockResolvedValue(empty);
  vi.mocked(listSops).mockResolvedValue(empty);
  vi.mocked(listBudgets).mockResolvedValue(empty);
  vi.mocked(listBookings).mockResolvedValue(empty);
  vi.mocked(listOfficeMembers).mockResolvedValue({ success: true, members: [], total: 0, limit: 20, offset: 0 });
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(empty);
});

const PAGES = [
  ["/", "Assets"],
  ["/folio", "Assets"],
  ["/folio/properties", "Assets"],
  ["/folio/schedule", "Schedule"],
  ["/folio/work-orders", "Work orders"],
  ["/folio/sops", "SOPs"],
  ["/folio/budgets", "Budgets"],
  ["/folio/renewals", "Renewals"],
  ["/folio/commissions", "Commissions"],
  ["/folio/purser", "Purser"],
  ["/folio/assignments", "Assignments"],
  ["/steward", "Assets"],
  ["/people", "People"],
  ["/decisions", "Decisions"],
  ["/reporting", "Reporting"],
  ["/vault", "Vault"],
  ["/sources", "Sources"],
  ["/harness", "Harness"],
  ["/tollbooth", "Tollbooth"],
] as const;

describe("page titles", () => {
  it("matches each signed-in page title to its nav label", async () => {
    signInForTest();
    for (const [path, label] of PAGES) {
      window.history.pushState({}, "", path);
      const view = render(<App />);
      expect(await screen.findByRole("heading", { level: 1, name: label })).toBeInTheDocument();
      expect(document.querySelector(".folio-source")).toBeNull();
      view.unmount();
    }
  });

  it("opens Reporting when a signed-in steward visits /deadlines", async () => {
    signInForTest();
    window.history.pushState({}, "", "/deadlines");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Reporting" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Deadlines" })).not.toBeInTheDocument();
  });

  it("titles the signed-out landing page Welcome", async () => {
    window.history.pushState({}, "", "/");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Welcome" })).toBeInTheDocument();
  });
});
