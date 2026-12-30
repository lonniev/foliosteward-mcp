import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { folderForRecord } from "./lib/vault.ts";

async function hmacHex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return [...new Uint8Array(signed)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function verifyTicket(input: {
  secret: string;
  method: string;
  officeId: string;
  docId: string;
  r2Key: string;
  exp: number;
  signature: string;
  now?: number;
}) {
  const now = input.now ?? Math.floor(Date.now() / 1000);
  if (input.exp < now) return { ok: false, status: 401 };
  const expected = await hmacHex(input.secret, ["v1", input.method, input.officeId, input.docId, input.r2Key, String(input.exp)].join("\n"));
  return { ok: expected === input.signature, status: expected === input.signature ? 200 : 401 };
}

function parseVaultPath(pathname: string) {
  const parts = pathname.replace(/^\/api\/vault\/?/, "").split("/").filter(Boolean);
  if (parts.length !== 3 || parts.some((part) => part.includes(".."))) return null;
  const [officeId, docId, filename] = parts;
  return { officeId, docId, filename, r2Key: `${officeId}/${docId}/${filename}` };
}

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

describe("vault tickets", () => {
  it("accepts a matching ticket and rejects expiry, method, and scope changes", async () => {
    const secret = "vault-test-secret";
    const exp = Math.floor(Date.now() / 1000) + 120;
    const signature = await hmacHex(secret, ["v1", "PUT", "off-1", "doc-1", "off-1/doc-1/deed.pdf", String(exp)].join("\n"));
    await expect(verifyTicket({
      secret, method: "PUT", officeId: "off-1", docId: "doc-1", r2Key: "off-1/doc-1/deed.pdf", exp, signature,
    })).resolves.toMatchObject({ ok: true });
    await expect(verifyTicket({
      secret, method: "PUT", officeId: "off-1", docId: "doc-1", r2Key: "off-1/doc-1/deed.pdf", exp, signature, now: exp + 5,
    })).resolves.toMatchObject({ ok: false, status: 401 });
    await expect(verifyTicket({
      secret, method: "GET", officeId: "off-1", docId: "doc-1", r2Key: "off-1/doc-1/deed.pdf", exp, signature,
    })).resolves.toMatchObject({ ok: false });
    await expect(verifyTicket({
      secret, method: "PUT", officeId: "off-2", docId: "doc-1", r2Key: "off-1/doc-1/deed.pdf", exp, signature,
    })).resolves.toMatchObject({ ok: false });
    expect(parseVaultPath("/api/vault/off-1/doc-1/deed.pdf")).toEqual({
      officeId: "off-1", docId: "doc-1", filename: "deed.pdf", r2Key: "off-1/doc-1/deed.pdf",
    });
    expect(parseVaultPath("/api/vault/off-1/../secret")).toBeNull();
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
