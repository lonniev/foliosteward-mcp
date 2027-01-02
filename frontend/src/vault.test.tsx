import { officePicker } from "./test/officePicker.ts";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { folderTree } from "./lib/folderTree.ts";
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
    requestVaultTicket: vi.fn(),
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
    listPolicies: vi.fn(),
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
  listPolicies,
  listProperties,
  listSops,
  listStaff,
  listTasks,
  requestVaultTicket,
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
  q?: string;
  date_from?: string;
  date_to?: string;
} = {}) {
  return vaultRows.filter((row) => {
    if (filters.folder_path && row.folder_path !== filters.folder_path && !row.folder_path.startsWith(`${filters.folder_path}/`)) {
      return false;
    }
    if (filters.q) {
      const hay = `${row.title} ${row.filename} ${row.notes || ""} ${row.category} ${row.folder_path}`.toLowerCase();
      if (!hay.includes(filters.q.toLowerCase())) return false;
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
  localStorage.setItem("foliosteward:lens", "steward");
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
  async function openPage(lens = "steward") {
    signInForTest();
    localStorage.setItem("foliosteward:lens", lens);
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await officePicker(), "off-1");
    await screen.findByRole("button", { name: /^Folder/ });
    return user;
  }
  const pdf = (name: string, text = "new") => new File([text], name, { type: "application/pdf" });
  const dropping = (...files: File[]) => ({ dataTransfer: { types: ["Files"], files, dropEffect: "none" } });

  it("keeps the folders in one menu that narrows the list", async () => {
    const user = await openPage();
    expect(await screen.findByText("Vendor COI")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Insurance" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Folder: All files" }));
    const menu = screen.getByRole("group", { name: "Folders" });
    expect(within(menu).getAllByRole("button").map((item) => item.textContent)).toEqual([
      "All files", "Insurance", "Properties", "Primary Residence", "Tax & CPA", "Vendors", "COIs",
    ]);
    await user.click(within(menu).getByRole("button", { name: "Insurance" }));
    await waitFor(() => expect(listDocuments).toHaveBeenCalledWith("off-1", expect.objectContaining({ folder_path: "/Insurance" })));
    await waitFor(() => expect(screen.queryByText("Vendor COI")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Folder: Insurance" })).toBeInTheDocument();
  });

  it("filters by words and date, then clears", async () => {
    const user = await openPage();
    await user.type(screen.getByRole("searchbox", { name: "Search files" }), "flood{Enter}");
    await waitFor(() => expect(listDocuments).toHaveBeenCalledWith("off-1", expect.objectContaining({ q: "flood" })));
    await waitFor(() => expect(screen.queryByText("Vendor COI")).not.toBeInTheDocument());
    expect(screen.getByText("Homeowners policy")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(await screen.findByText("Vendor COI")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Date range"), "30");
    await waitFor(() => expect(listDocuments).toHaveBeenCalledWith("off-1", expect.objectContaining(vaultDateRange("30"))));
  });

  it("opens a chosen file's details over the list, and asks before it is deleted", async () => {
    const user = await openPage();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Vendor COI" }));
    const details = screen.getByRole("dialog", { name: "Vendor COI" });
    await user.click(within(details).getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("dialog", { name: "Delete this file?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(deleteDocument).not.toHaveBeenCalled();
  });

  it("adds a file dropped anywhere on the page, in the folder being looked at", async () => {
    await openPage();
    await screen.findByText("Vendor COI");
    fireEvent.drop(document.body, dropping(pdf("a.pdf"), pdf("b.pdf")));
    expect(await screen.findByRole("alert")).toHaveTextContent("one file at a time");
    fireEvent.drop(document.body, dropping(pdf("Roof warranty.pdf")));
    const form = await screen.findByRole("dialog", { name: "Add file" });
    expect(within(form).getByLabelText("Title")).toHaveValue("Roof warranty");
    expect(within(form).getByLabelText("Folder")).toHaveValue("/Unfiled");
    expect(form).toHaveTextContent("Do not store alarm codes or gate PINs in plain files.");
    vi.mocked(requestVaultTicket).mockResolvedValue({ url: "https://vault.example/put", r2_key: "k" } as never);
    vi.mocked(fetch).mockResolvedValueOnce(new Response("Saved."));
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add file" })).not.toBeInTheDocument());
    expect(saveDocument).toHaveBeenLastCalledWith(expect.objectContaining({ r2_key: "k" }));
  });

  it("replaces the file something is dropped on, once confirmed, and keeps its record", async () => {
    const user = await openPage();
    vi.mocked(saveDocument).mockClear();
    const row = (await screen.findByText("Homeowners policy")).closest("tr")!;
    fireEvent.drop(row, dropping(pdf("policy-2027.pdf")));
    const ask = await screen.findByRole("dialog", { name: "Replace this file?" });
    expect(screen.queryByRole("dialog", { name: "Add file" })).not.toBeInTheDocument();
    expect(ask).toHaveTextContent("“policy-2027.pdf” will take the place of “Homeowners policy”");
    expect(saveDocument).not.toHaveBeenCalled();
    vi.mocked(requestVaultTicket).mockResolvedValue({ url: "https://vault.example/put", r2_key: "k" } as never);
    vi.mocked(fetch).mockResolvedValueOnce(new Response("Saved."));
    await user.click(within(ask).getByRole("button", { name: "Replace file" }));
    await waitFor(() => expect(saveDocument).toHaveBeenCalledWith(expect.objectContaining({
      doc_id: "doc-3", title: "Homeowners policy", folder_path: "/Insurance", filename: "policy-2027.pdf",
      sha256: expect.not.stringMatching(/^b+$/),
    })));
  });

  it("does not offer to replace a file kept at a link", async () => {
    await openPage();
    fireEvent.drop((await screen.findByText("Vendor COI")).closest("tr")!, dropping(pdf("coi-2027.pdf")));
    expect(screen.queryByRole("dialog", { name: "Replace this file?" })).not.toBeInTheDocument();
    expect(await screen.findByRole("dialog", { name: "Add file" })).toBeInTheDocument();
  });

  it("renames a file in place and stays on it when its place in the list moves", async () => {
    const user = await openPage("principal");
    await user.click(await screen.findByRole("button", { name: "Rename this file" }));
    const held = [...vaultRows];
    vi.mocked(saveDocument).mockImplementationOnce(async (args) => {
      const document = { ...vaultRows[0], title: String(args.title) };
      vaultRows.splice(0, 1);
      vaultRows.push(document);
      return { success: true, document };
    });
    const field = screen.getByLabelText("Name of this file");
    await user.clear(field);
    await user.type(field, "Vendor certificate{Enter}");
    await waitFor(() => expect(screen.getByText("3 of 3", { exact: false })).toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Vendor certificate" })).toBeInTheDocument();
    expect(saveDocument).toHaveBeenLastCalledWith(expect.objectContaining({ doc_id: "doc-1", title: "Vendor certificate", filename: "coi.pdf" }));
    vaultRows.splice(0, vaultRows.length, ...held);
  });

  it("gives the principal one file at a time, and hands its management to the steward", async () => {
    const user = await openPage("principal");
    const first = await screen.findByRole("article", { name: "Vendor COI" });
    expect(first).toHaveTextContent("January 15, 2026");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText("Unsigned")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next file, Deed" }));
    const deed = await screen.findByRole("article", { name: "Deed" });
    await user.click(within(deed).getByRole("button", { name: "Manage" }));
    expect(await screen.findByRole("dialog", { name: "Deed" })).toBeInTheDocument();
  });

  it("shows a load error without an empty state on top of it", async () => {
    signInForTest();
    const { FolioError } = await import("./lib/mcp.ts");
    vi.mocked(listDocuments).mockRejectedValue(new FolioError("insufficient_balance", "Insufficient balance"));
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await officePicker(), "off-1");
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
    await user.selectOptions(await officePicker(), "off-1");
    await screen.findByRole(lens === "steward" ? "table" : "article");
    return user;
  }

  it("links each one, leaves a long list to the details, and says how each cites it", async () => {
    const user = await openVault("steward", [
      cite("asset", "ast-1", "Tractor", ["document", "policy"]), cite("asset", "ast-2", "Loader"),
      cite("property", "prp-1", "Barn", ["display_photo"]), cite("asset", "ast-3", "Forks"),
    ]);
    expect(screen.getByRole("link", { name: "Tractor" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Forks" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "and 3 more" }));
    const cites = await screen.findByRole("list", { name: "Assets that cite this file" });
    expect(cites).toHaveTextContent("Tractor · filed with this asset, insurance policy");
    expect(cites).toHaveTextContent("Forks · insurance policy");
    expect(within(cites).getByRole("link", { name: "Barn" })).toHaveAttribute("href", "/folio/properties?open=property%2Fprp-1");
    expect(screen.getByRole("navigation", { name: "Pages" })).toHaveTextContent("Page 1 of 1");
  });

  it.each(["steward", "principal"])("tells in the %s lens what the policy on its paper says", async (lens) => {
    const policy = { office_id: "off-1", coverage: "physical_damage", effective_on: "2026-01-27", expires_on: "2027-01-27" };
    vi.mocked(listPolicies).mockResolvedValue({ ...empty, total: 2, rows: [
      { ...policy, id: "pol-1", policy_number: "P-1", carrier: "Sample Mutual", premium_usd: 250, vendor_name: "Sample Agency", document_id: vaultRows[0].id },
      { ...policy, id: "pol-2", policy_number: "P-2", carrier: "Other Mutual" },
    ] });
    const user = await openVault(lens, [cite("asset", "ast-1", "Tractor")]);
    if (lens === "steward") await user.click(screen.getByRole("button", { name: vaultRows[0].title }));
    expect((await screen.findByText("Sample Mutual")).closest("dl")).toHaveTextContent(/Physical damage.*P-1.*\$250.*Sample Agency/);
    expect(screen.queryByText("Other Mutual")).not.toBeInTheDocument();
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
    await user.selectOptions(await officePicker(), "off-1");
    await user.click(await screen.findByRole("button", { name: "add a link" }));
    await user.click(screen.getByText("Access"));
    expect(screen.getByRole("button", { name: "Whole office" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Selected people" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Selected people" }));
    expect(await screen.findByText("Ada Counsel")).toBeInTheDocument();
    expect(screen.getByLabelText("Add a person by npub")).toBeInTheDocument();
    await user.click(screen.getByLabelText(/Ada Counsel/));
    await user.type(screen.getByLabelText("Title"), "Counsel packet");
    await user.type(screen.getByLabelText("Link"), "https://example.com/packet");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(saveDocument).toHaveBeenCalledWith(expect.objectContaining({
      visibility: "selected",
      allowed_npubs: ["npub1advisorxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"],
    }));
  });

  it("shows restricted, verified, and mismatched badges, and says nothing of an unsigned file", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(await officePicker(), "off-1");
    expect(await screen.findByText("Restricted · 2 people")).toBeInTheDocument();
    expect(screen.getByText("Signed · 1 verified")).toBeInTheDocument();
    expect(screen.queryByText("Unsigned")).not.toBeInTheDocument();
    expect(screen.getByText("File changed since signed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Deed" }));
    expect(within(await screen.findByRole("dialog", { name: "Deed" })).getByText(/Verified/)).toBeInTheDocument();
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
    await user.selectOptions(await officePicker(), "off-1");
    await user.click(await screen.findByRole("button", { name: "Deed" }));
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

describe("folder tree", () => {
  it("lists each folder after its parent, naming parents no file is in", () => {
    expect(folderTree(["/Assets/B", "/Assets/A/Old", "/Assets 2", "/"]).map((item) => `${item.depth} ${item.path}`)).toEqual([
      "0 /Assets", "1 /Assets/A", "2 /Assets/A/Old", "1 /Assets/B", "0 /Assets 2",
    ]);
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
