import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { folderForRecord } from "./lib/vault.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(),
    listDocuments: vi.fn(),
    saveDocument: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    listAssets: vi.fn(),
    listProperties: vi.fn(),
    listPeople: vi.fn(),
    listStaff: vi.fn(),
    listDispatches: vi.fn(),
    listWorkOrders: vi.fn(),
    listSops: vi.fn(),
    listBudgets: vi.fn(),
    listExpenses: vi.fn(),
    budgetSummary: vi.fn(),
  };
});

import {
  budgetSummary,
  listAssets,
  listBudgets,
  listDispatches,
  listDocuments,
  listExpenses,
  listOfficeMembers,
  listOffices,
  listPendingOfficeInvites,
  listPeople,
  listProperties,
  listSops,
  listStaff,
  listWorkOrders,
  saveDocument,
} from "./lib/mcp.ts";

const empty = { success: true, total: 0, limit: 20, offset: 0, rows: [] };

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

beforeEach(() => {
  localStorage.clear();
  window.history.pushState({}, "", "/vault");
  vi.mocked(listOffices).mockResolvedValue({
    success: true,
    total: 1,
    limit: 20,
    offset: 0,
    rows: [{ id: "off-1", name: "Ashcombe", short: "Ash", principal: "Owner", place: "Cotswolds", your_roles: ["principal"] }],
  });
  vi.mocked(listDocuments).mockResolvedValue({
    ...empty,
    vault_ready: true,
    folders: ["/Properties/Primary Residence", "/Insurance", "/Vendors/COIs", "/Tax & CPA"],
    rows: [
      {
        id: "doc-1",
        office_id: "off-1",
        folder_path: "/Vendors/COIs",
        filename: "coi.pdf",
        title: "Vendor COI",
        category: "coi",
        mime_type: "application/pdf",
        expires_at: "2026-01-15",
        file_url: "https://example.com/coi.pdf",
      },
      {
        id: "doc-2",
        office_id: "off-1",
        folder_path: "/Properties/Primary Residence",
        filename: "deed.pdf",
        title: "Deed",
        category: "deed",
        subject_ref: "folio://office/off-1/property/prp-1",
      },
    ],
    total: 2,
  });
  vi.mocked(listOfficeMembers).mockResolvedValue({ success: true, members: [], total: 0, limit: 20, offset: 0 });
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(empty);
  vi.mocked(listAssets).mockResolvedValue(empty);
  vi.mocked(listProperties).mockResolvedValue(empty);
  vi.mocked(listPeople).mockResolvedValue(empty);
  vi.mocked(listStaff).mockResolvedValue(empty);
  vi.mocked(listDispatches).mockResolvedValue(empty);
  vi.mocked(listWorkOrders).mockResolvedValue(empty);
  vi.mocked(listSops).mockResolvedValue(empty);
  vi.mocked(listBudgets).mockResolvedValue(empty);
  vi.mocked(listExpenses).mockResolvedValue(empty);
  vi.mocked(budgetSummary).mockResolvedValue({
    success: true, office_id: "off-1", fiscal_year: 2026, rows: [],
    total: { category: "total", budgeted: 0, paid: 0, pending: 0, planned: 0, remaining: 0, variance_usd: 0, variance_pct: null },
  });
  vi.mocked(saveDocument).mockResolvedValue({
    success: true,
    document: {
      id: "doc-3",
      office_id: "off-1",
      folder_path: "/Unfiled",
      filename: "note.pdf",
      title: "Note",
      category: "other",
    },
  });
});

describe("vault page", () => {
  it("shows the folder tree, files, and the expiring filter", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await screen.findByLabelText("Principal / Family Office"), "off-1");
    expect(await screen.findByRole("heading", { level: 1, name: "Vault" })).toBeInTheDocument();
    expect(await screen.findByRole("navigation", { name: "Folders" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Properties" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Insurance" })).toBeInTheDocument();
    expect(await screen.findByText("Vendor COI")).toBeInTheDocument();
    expect(screen.getByText("Deed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Expiring soon" }));
    expect(listDocuments).toHaveBeenCalledWith("off-1", expect.objectContaining({ expiring_within_days: 30 }));
  });

  it("keeps Add file collapsed until the right-aligned action opens it", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await screen.findByLabelText("Principal / Family Office"), "off-1");
    expect(await screen.findByRole("heading", { name: "Vault" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Add file")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add file" }));
    expect(screen.getByLabelText("Add file")).toBeInTheDocument();
    expect(screen.getByText("Do not store alarm codes or gate PINs in plain files.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Add file")).not.toBeInTheDocument();
  });

  it("shows a load error without an empty state on top of it", async () => {
    signInForTest();
    const { FolioError } = await import("./lib/mcp.ts");
    vi.mocked(listDocuments).mockRejectedValue(new FolioError("insufficient_balance", "Insufficient balance"));
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await screen.findByLabelText("Principal / Family Office"), "off-1");
    expect(await screen.findByText(/does not have enough credits/)).toBeInTheDocument();
    expect(screen.queryByText("No files in this folder yet.")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\{"success"/);
  });
});

describe("attachment folders", () => {
  it("assigns a sensible folder for each record kind", () => {
    expect(folderForRecord("property", "Primary Residence")).toBe("/Properties/Primary Residence");
    expect(folderForRecord("vendor", "Acme")).toBe("/Vendors/Acme");
    expect(folderForRecord("expense", "Boiler", 2026)).toBe("/Budgets/2026");
  });
});
