import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { folderForRecord, vaultDateRange } from "./lib/vault.ts";
import { audienceLabel, signatureBadge } from "./lib/documentSign.ts";
import type { LiveDocument } from "./lib/mcp.ts";
import { defaultSigner } from "@tollbooth-dpyc/web";

vi.mock("@tollbooth-dpyc/web", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tollbooth-dpyc/web")>();
  return {
    ...actual,
    defaultSigner: vi.fn(),
  };
});

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(),
    listDocuments: vi.fn(),
    saveDocument: vi.fn(),
    deleteDocument: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    listAssets: vi.fn(),
    getAsset: vi.fn(),
    listProperties: vi.fn(),
    listPeople: vi.fn(),
    listStaff: vi.fn(),
    listTasks: vi.fn(),
    listSops: vi.fn(),
    listBudgets: vi.fn(),
    listExpenses: vi.fn(),
    budgetSummary: vi.fn(),
  };
});

import {
  budgetSummary,
  deleteDocument,
  getAsset,
  listAssets,
  listBudgets,
  listDocuments,
  listExpenses,
  listOfficeMembers,
  listOffices,
  listPendingOfficeInvites,
  listPeople,
  listProperties,
  listSops,
  listStaff,
  listTasks,
  saveDocument,
} from "./lib/mcp.ts";

const empty = { success: true, total: 0, limit: 20, offset: 0, rows: [] };

const vaultRows: LiveDocument[] = [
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
    notes: "Acme liability certificate",
    created_at: "2026-12-10T12:00:00Z",
  },
  {
    id: "doc-2",
    office_id: "off-1",
    folder_path: "/Properties/Primary Residence",
    filename: "deed.pdf",
    title: "Deed",
    category: "deed",
    subject_ref: "folio://office/off-1/property/prp-1",
    notes: "Recorded warranty deed",
    created_at: "2024-03-12T12:00:00Z",
    visibility: "selected",
    allowed_npubs: ["npub1aaa", "npub1bbb"],
    sha256: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    signature_status: { verified_count: 1, unsigned: false, mismatched: false },
    verified_count: 1,
    signatures: [{
      signer_npub: "npub1signerxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
      signed_at: "2026-12-01T00:00:00Z",
      sha256: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      matches_current_sha256: true,
      valid: true,
    }],
  },
  {
    id: "doc-3",
    office_id: "off-1",
    folder_path: "/Insurance",
    filename: "home-policy.pdf",
    title: "Homeowners policy",
    category: "insurance",
    notes: "Flood endorsement",
    created_at: "2026-11-02T12:00:00Z",
    sha256: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    signature_status: { verified_count: 0, unsigned: false, mismatched: true },
    signatures: [{
      signer_npub: "npub1oldxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
      sha256: "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
      matches_current_sha256: false,
      valid: false,
      stale: true,
    }],
  },
];

function documentDate(row: LiveDocument): string {
  return String(row.created_at || row.updated_at || "").slice(0, 10);
}

function filterVaultRows(filters: {
  folder_path?: string;
  name?: string;
  content?: string;
  date_from?: string;
  date_to?: string;
} = {}) {
  return vaultRows.filter((row) => {
    if (filters.folder_path && row.folder_path !== filters.folder_path && !row.folder_path.startsWith(`${filters.folder_path}/`)) {
      return false;
    }
    if (filters.name) {
      const hay = `${row.title} ${row.filename}`.toLowerCase();
      if (!hay.includes(filters.name.toLowerCase())) return false;
    }
    if (filters.content) {
      const hay = `${row.notes || ""} ${row.category} ${row.folder_path} ${row.subject_ref || ""}`.toLowerCase();
      if (!hay.includes(filters.content.toLowerCase())) return false;
    }
    const stamp = documentDate(row);
    if (filters.date_from && stamp < filters.date_from) return false;
    if (filters.date_to && stamp > filters.date_to) return false;
    return true;
  });
}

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
  vi.mocked(listDocuments).mockImplementation(async (_officeId, filters = {}) => {
    const rows = filterVaultRows(filters);
    return {
      ...empty,
      vault_ready: true,
      folders: ["/Properties/Primary Residence", "/Insurance", "/Vendors/COIs", "/Tax & CPA"],
      rows,
      total: rows.length,
    };
  });
  vi.mocked(listOfficeMembers).mockResolvedValue({
    success: true,
    members: [
      { member_npub: "npub1advisorxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", role: "advisor", status: "active" },
      { member_npub: "npub1staffxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", role: "staff", status: "active" },
    ],
    total: 2,
    limit: 20,
    offset: 0,
  });
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(empty);
  vi.mocked(listAssets).mockResolvedValue(empty);
  vi.mocked(listProperties).mockResolvedValue(empty);
  vi.mocked(listPeople).mockResolvedValue({
    ...empty,
    rows: [{
      id: "ppl-1",
      office_id: "off-1",
      name: "Ada Counsel",
      role: "Counsel",
      npub: "npub1advisorxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
      notes: "",
      email: "",
      phone: "",
      category: "lawyer",
      teams: ["advisors"],
      rolodex_id: "ppl-1",
      staff_id: "",
    }],
    total: 1,
  });
  vi.mocked(listStaff).mockResolvedValue(empty);
  vi.mocked(listTasks).mockResolvedValue(empty);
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
  it("shows the folder tree, files, and name date content filters", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await screen.findByLabelText("Principal / Family Office"), "off-1");
    expect(await screen.findByRole("heading", { level: 1, name: "Vault" })).toBeInTheDocument();
    expect(await screen.findByRole("navigation", { name: "Folders" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All files" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Properties" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Insurance" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tax & CPA" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vendors" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "COIs" })).toBeInTheDocument();
    expect(await screen.findByText("Vendor COI")).toBeInTheDocument();
    expect(screen.getByText("Deed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Expiring soon" })).not.toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Name" })).toBeInTheDocument();
    expect(screen.getByLabelText("Date range")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Content" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear" })).not.toBeInTheDocument();
  });

  it("filters by name, date, and content, then clears", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await screen.findByLabelText("Principal / Family Office"), "off-1");
    expect(await screen.findByText("Vendor COI")).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Name" }), "Deed");
    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(listDocuments).toHaveBeenCalledWith("off-1", expect.objectContaining({ name: "Deed" }));
    });
    expect(await screen.findByText("Deed")).toBeInTheDocument();
    expect(screen.queryByText("Vendor COI")).not.toBeInTheDocument();

    await user.clear(screen.getByRole("searchbox", { name: "Name" }));
    await user.keyboard("{Enter}");
    await user.selectOptions(screen.getByLabelText("Date range"), "30");
    const recent = vaultDateRange("30");
    await waitFor(() => {
      expect(listDocuments).toHaveBeenCalledWith("off-1", expect.objectContaining(recent));
    });
    expect(await screen.findByText("Vendor COI")).toBeInTheDocument();
    expect(screen.queryByText("Deed")).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Date range"), "custom");
    expect(screen.getByLabelText("From date")).toBeInTheDocument();
    expect(screen.getByLabelText("To date")).toBeInTheDocument();
    await user.type(screen.getByLabelText("From date"), "2024-03-01");
    await user.type(screen.getByLabelText("To date"), "2024-03-31");
    await waitFor(() => {
      expect(listDocuments).toHaveBeenCalledWith(
        "off-1",
        expect.objectContaining({ date_from: "2024-03-01", date_to: "2024-03-31" }),
      );
    });
    expect(await screen.findByText("Deed")).toBeInTheDocument();
    expect(screen.queryByText("Vendor COI")).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Date range"), "any");
    await user.type(screen.getByRole("searchbox", { name: "Content" }), "flood");
    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(listDocuments).toHaveBeenCalledWith("off-1", expect.objectContaining({ content: "flood" }));
    });
    expect(await screen.findByText("Homeowners policy")).toBeInTheDocument();
    expect(screen.queryByText("Deed")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Insurance" }));
    await waitFor(() => {
      expect(listDocuments).toHaveBeenCalledWith(
        "off-1",
        expect.objectContaining({ folder_path: "/Insurance", content: "flood" }),
      );
    });
    expect(await screen.findByText("Homeowners policy")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("searchbox", { name: "Name" })).toHaveValue("");
    expect(screen.getByRole("searchbox", { name: "Content" })).toHaveValue("");
    expect(screen.getByLabelText("Date range")).toHaveValue("any");
    expect(screen.queryByRole("button", { name: "Clear" })).not.toBeInTheDocument();
    expect(await screen.findByText("Homeowners policy")).toBeInTheDocument();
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

  it("asks before a file is deleted", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await screen.findByLabelText("Principal / Family Office"), "off-1");
    await user.click((await screen.findAllByRole("button", { name: "Delete" }))[0]);
    expect(screen.getByRole("dialog", { name: "Delete this file?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(deleteDocument).not.toHaveBeenCalled();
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

describe("assets that cite a file", () => {
  const cite = (kind: "asset" | "property", id: string, name: string, via = ["policy"]) => ({
    ref: `folio://office/off-1/${kind}/${id}`, kind, id, name, via,
  });
  const tractor = { id: "ast-1", office_id: "off-1", category: "tractor", name: "Tractor", tags: ["tractor"] };

  async function openVault(lens: string, cited_by: LiveDocument["cited_by"]) {
    signInForTest();
    localStorage.setItem("foliosteward:lens", lens);
    // The live list leaves out what it does not hold, a folder included, so the page may not lean on one.
    const { folder_path: _gone, ...row } = { ...vaultRows[0], cited_by };
    vi.mocked(listDocuments).mockResolvedValue({ ...empty, vault_ready: true, folders: ["/Insurance"], rows: [row as LiveDocument], total: 1 });
    vi.mocked(listAssets).mockResolvedValue({ ...empty, rows: [tractor], total: 1 });
    vi.mocked(getAsset).mockResolvedValue(tractor);
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await screen.findByLabelText("Principal / Family Office"), "off-1");
    await screen.findByText("Vendor COI");
    return user;
  }

  it("links each one, leaves a long list to the details, and says how each cites it", async () => {
    const user = await openVault("steward", [
      cite("asset", "ast-1", "Tractor", ["document", "policy"]), cite("asset", "ast-2", "Loader"),
      cite("property", "prp-1", "Barn", ["display_photo"]), cite("asset", "ast-3", "Forks"),
    ]);
    expect(screen.getByRole("link", { name: "Barn" })).toHaveAttribute("href", "/folio/properties?open=property%2Fprp-1");
    expect(screen.queryByRole("link", { name: "Forks" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "and 1 more" }));
    const cites = await screen.findByRole("list", { name: "Assets that cite this file" });
    expect(cites).toHaveTextContent("Tractor · filed with this asset, insurance policy");
    expect(cites).toHaveTextContent("Forks · insurance policy");
    expect(screen.getByRole("navigation", { name: "Pages" })).toHaveTextContent("Page 1 of 1");
    await user.click(screen.getByRole("button", { name: "Insurance" }));
    await waitFor(() => expect(listDocuments).toHaveBeenCalledWith("off-1", expect.objectContaining({ folder_path: "/Insurance" })));
    expect(await screen.findByRole("cell", { name: /Vendor COI/ })).toBeInTheDocument();
  });

  it.each([["steward", "dialog", "Edit asset"], ["principal", "heading", "Tractor"]])("opens the asset in the %s lens", async (lens, role, name) => {
    const user = await openVault(lens, [cite("asset", "ast-1", "Tractor")]);
    await user.click(screen.getByRole("link", { name: "Tractor" }));
    expect(await screen.findByRole(role, { name })).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).not.toContain("open="));
  });
});

describe("vault access and signatures", () => {
  it("shows the visibility selector and selected-people picker", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await screen.findByLabelText("Principal / Family Office"), "off-1");
    await user.click(await screen.findByRole("button", { name: "Add file" }));
    expect(screen.getByRole("button", { name: "Whole office" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Selected people" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Selected people" }));
    expect(await screen.findByText("Ada Counsel")).toBeInTheDocument();
    expect(screen.getByLabelText("Add a person by npub")).toBeInTheDocument();
    await user.click(screen.getByLabelText(/Ada Counsel/));
    await user.type(screen.getByLabelText("Title"), "Counsel packet");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(saveDocument).toHaveBeenCalledWith(expect.objectContaining({
      visibility: "selected",
      allowed_npubs: ["npub1advisorxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"],
    }));
  });

  it("shows restricted, verified, unsigned, and mismatched badges", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await screen.findByLabelText("Principal / Family Office"), "off-1");
    expect(await screen.findByText("Restricted · 2 people")).toBeInTheDocument();
    expect(screen.getByText("Signed · 1 verified")).toBeInTheDocument();
    expect(screen.getByText("Unsigned")).toBeInTheDocument();
    expect(screen.getByText("File changed since signed")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Details" })[1]);
    expect(await screen.findByLabelText("File details")).toBeInTheDocument();
    expect(screen.getByText(/Verified/)).toBeInTheDocument();
  });

  it("signs a document with the connected signer", async () => {
    signInForTest();
    const user = userEvent.setup();
    vi.mocked(defaultSigner).mockReturnValue({
      kind: "session",
      getPublicKey: async () => "ab".repeat(32),
      signEvent: async (template) => ({
        ...template,
        id: "11".repeat(32),
        pubkey: "ab".repeat(32),
        sig: "cd".repeat(64),
      }) as never,
      nip44Encrypt: async () => "",
      nip44Decrypt: async () => "",
    });
    vi.mocked(saveDocument).mockResolvedValue({
      success: true,
      document: {
        ...vaultRows[1],
        signature_status: { verified_count: 1, unsigned: false, mismatched: false },
        verified_count: 1,
      },
    });
    render(<App />);
    await user.selectOptions(await screen.findByLabelText("Principal / Family Office"), "off-1");
    await user.click((await screen.findAllByRole("button", { name: "Details" }))[1]);
    await user.click(await screen.findByRole("button", { name: "Sign document" }));
    expect(saveDocument).toHaveBeenCalledWith(expect.objectContaining({
      doc_id: "doc-2",
      signature_event: expect.objectContaining({ kind: 24243 }),
    }));
  });
});

describe("signature helpers", () => {
  it("labels audience and signature state without alarmist unsigned copy", () => {
    expect(audienceLabel(vaultRows[1])).toBe("Restricted · 2 people");
    expect(signatureBadge(vaultRows[0]).label).toBe("Unsigned");
    expect(signatureBadge(vaultRows[1]).label).toBe("Signed · 1 verified");
    expect(signatureBadge(vaultRows[2]).label).toBe("File changed since signed");
  });
});

describe("attachment folders", () => {
  it("assigns a sensible folder for each record kind", () => {
    expect(folderForRecord("property", "Primary Residence")).toBe("/Properties/Primary Residence");
    expect(folderForRecord("vendor", "Acme")).toBe("/Vendors/Acme");
    expect(folderForRecord("expense", "Boiler", 2026)).toBe("/Budgets/2026");
  });
});

describe("vault date presets", () => {
  it("maps compact presets onto inclusive from and to dates", () => {
    const today = new Date(2026, 11, 30);
    expect(vaultDateRange("any", "", "", today)).toEqual({});
    expect(vaultDateRange("30", "", "", today)).toEqual({ date_from: "2026-11-30", date_to: "2026-12-30" });
    expect(vaultDateRange("90", "", "", today)).toEqual({ date_from: "2026-10-01", date_to: "2026-12-30" });
    expect(vaultDateRange("year", "", "", today)).toEqual({ date_from: "2026-01-01", date_to: "2026-12-30" });
    expect(vaultDateRange("custom", "2026-01-02", "2026-02-03", today)).toEqual({
      date_from: "2026-01-02",
      date_to: "2026-02-03",
    });
  });
});
