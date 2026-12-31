import { render, screen, within } from "@testing-library/react";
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
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    inviteOfficeMember: vi.fn(),
    listTeams: vi.fn(),
    listTeamMembers: vi.fn(),
    listPeople: vi.fn(),
    listProperties: vi.fn(),
    listWorkOrders: vi.fn(),
  };
});

import { inviteOfficeMember, listAssets, listOfficeMembers, listOffices, listPendingOfficeInvites, listPeople, listProperties, listTeamMembers, listTeams, listWorkOrders } from "./lib/mcp.ts";

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

beforeEach(() => {
  localStorage.clear();
  window.history.pushState({}, "", "/");
  vi.mocked(listAssets).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listProperties).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listWorkOrders).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listPendingOfficeInvites).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listOfficeMembers).mockResolvedValue({
    success: true,
    members: [{ member_npub: "npub1principal", role: "principal", status: "active" }],
    total: 1,
    limit: 20,
    offset: 0,
    your_roles: ["principal"],
  });
  vi.mocked(listOffices).mockResolvedValue({
    success: true,
    total: 1,
    limit: 20,
    offset: 0,
    rows: [{ id: "off-ash", name: "Ashcombe", short: "Ashcombe", principal: "Owner", place: "Cotswolds", your_roles: ["principal"] }],
  });
  vi.mocked(listTeams).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listTeamMembers).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [], members: [] });
  vi.mocked(listPeople).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
});

describe("office roles", () => {
  it("shows the signed-in role in the office selector and lets a principal invite", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    vi.mocked(inviteOfficeMember).mockResolvedValue({ success: true, nonce: "amber-lantern" });
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("option", { name: "Ashcombe · Principal" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Folio lens" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Assets" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Teams" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Family Members" })).not.toBeInTheDocument();
    await user.click(within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: "People" }));
    expect(await screen.findByRole("heading", { name: "People" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Family Members" })).not.toBeInTheDocument();
    await user.click(within(screen.getByRole("group", { name: "Team" })).getByRole("button", { name: "Family" }));
    expect(await screen.findByRole("heading", { name: "Family Members" })).toBeInTheDocument();
    expect(screen.getByText("No office invites waiting.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("npub"), "npub1steward");
    await user.click(screen.getByRole("button", { name: "Invite" }));
    expect(inviteOfficeMember).toHaveBeenCalledWith("off-ash", "npub1steward", "steward");
    expect(await screen.findByText("Invite sent. They accept with the phrase in the message.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/NpubGate/);
    expect(document.body.textContent).not.toMatch(/\{"success"/);
  });
});
