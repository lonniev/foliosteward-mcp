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
    listPeople: vi.fn(),
    listDocuments: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
  };
});

import { listDocuments, listOfficeMembers, listOffices, listPendingOfficeInvites, listPeople } from "./lib/mcp.ts";

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

beforeEach(() => {
  localStorage.clear();
  window.history.pushState({}, "", "/people");
  vi.mocked(listOffices).mockResolvedValue({
    success: true,
    total: 1,
    limit: 20,
    offset: 0,
    rows: [{ id: "off-ash", name: "Ashcombe", short: "Ashcombe", principal: "Owner", place: "Cotswolds", your_roles: ["principal"] }],
  });
  vi.mocked(listOfficeMembers).mockResolvedValue({
    success: true,
    members: [{ member_npub: "npub1principal", role: "principal", status: "active" }],
    total: 1,
    limit: 20,
    offset: 0,
  });
  vi.mocked(listPendingOfficeInvites).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listDocuments).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [], vault_ready: true, folders: [] });
  vi.mocked(listPeople).mockResolvedValue({
    success: true,
    total: 2,
    limit: 100,
    offset: 0,
    rows: [
      { id: "rol-1", office_id: "off-ash", name: "Ada Counsel", role: "Counsel", npub: "npub1ada", notes: "", email: "", phone: "", category: "lawyer", teams: ["advisors"], rolodex_id: "rol-1", staff_id: "" },
      { id: "rol-2", office_id: "off-ash", name: "Bea Crew", role: "Keeper", npub: "npub1bea", notes: "", email: "", phone: "", category: "vendor", teams: ["crew"], rolodex_id: "rol-2", staff_id: "stf-1" },
    ],
  });
});

describe("People", () => {
  it("uses one compact heading and filters the list by the selected chip", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("heading", { name: "People" })).toBeInTheDocument();
    expect(screen.queryByText("Live people unavailable.")).not.toBeInTheDocument();
    expect(screen.queryByText("PEOPLE")).not.toBeInTheDocument();
    expect(await screen.findByText("Ada Counsel")).toBeInTheDocument();
    expect(screen.getByText("Bea Crew")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Family Members" })).not.toBeInTheDocument();
    vi.mocked(listPeople).mockResolvedValue({
      success: true,
      total: 1,
      limit: 100,
      offset: 0,
      rows: [
        { id: "rol-2", office_id: "off-ash", name: "Bea Crew", role: "Keeper", npub: "npub1bea", notes: "", email: "", phone: "", category: "vendor", teams: ["crew"], rolodex_id: "rol-2", staff_id: "stf-1" },
      ],
    });
    await user.click(within(screen.getByRole("group", { name: "Team" })).getByRole("button", { name: "Crew" }));
    expect(await screen.findByText("Bea Crew")).toBeInTheDocument();
    expect(screen.queryByText("Ada Counsel")).not.toBeInTheDocument();
    expect(listPeople).toHaveBeenCalledWith("off-ash", "crew");
  });

  it("shows a specific load error and no large art", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    vi.mocked(listPeople).mockRejectedValue(
      new FolioError("tool_not_priced", "Tool 'foliosteward_list_people' is not yet in the pricing model."),
    );
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent("People could not be loaded.");
    expect(screen.getByRole("alert")).toHaveTextContent("no price yet");
    expect(screen.queryByText("Can't reach the folio right now.")).not.toBeInTheDocument();
    expect(document.querySelector(".folio-notice img.estate-scene")).toBeNull();
  });

  it("lists a placeholder person with no npub and asks for a key before a team seat", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    vi.mocked(listPeople).mockResolvedValue({
      success: true,
      total: 1,
      limit: 100,
      offset: 0,
      rows: [
        { id: "rol-3", office_id: "off-ash", name: "Family Cousin", role: "cousin", npub: "", notes: "", email: "", phone: "", category: "family", teams: [], rolodex_id: "rol-3", staff_id: "" },
      ],
    });
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText("Family Cousin")).toBeInTheDocument();
    expect(screen.getByText("No sign-in")).toBeInTheDocument();
    expect(screen.getByText("cousin · family")).toBeInTheDocument();
    const card = screen.getByText("Family Cousin").closest("article");
    expect(card).not.toBeNull();
    await user.click(within(card as HTMLElement).getByRole("button", { name: "Family" }));
    expect(await screen.findByRole("status")).toHaveTextContent("A Nostr key (npub) is required before assigning a signed team seat.");
  });
});
