import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { FolioError } from "./lib/mcp.ts";
import { PEOPLE_PORTRAITS } from "./lib/peoplePortraits.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(),
    listPeople: vi.fn(),
    listDocuments: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    savePerson: vi.fn(),
  };
});

import { listDocuments, listOfficeMembers, listOffices, listPendingOfficeInvites, listPeople, savePerson } from "./lib/mcp.ts";

const SAMPLE = /Bibury Stone Manor|SY Halcyon|Ada Counsel|Bea Crew|Sample folio|\$[0-9]/i;

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

const peopleRows = [
  { id: "rol-1", office_id: "off-ash", name: "Ada Counsel", role: "Counsel", npub: "npub1ada", notes: "", email: "", phone: "", category: "lawyer", teams: ["advisors"], rolodex_id: "rol-1", staff_id: "" },
  { id: "rol-2", office_id: "off-ash", name: "Bea Crew", role: "Keeper", npub: "npub1bea", notes: "", email: "", phone: "", category: "vendor", teams: ["crew"], rolodex_id: "rol-2", staff_id: "stf-1" },
];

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
    rows: peopleRows,
  });
  vi.mocked(savePerson).mockResolvedValue({ success: true });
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
    expect(listPeople).toHaveBeenCalledWith("off-ash", "crew", { limit: 20, offset: 0 });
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
    expect(screen.getByText("cousin · family")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Family Cousin" }));
    const details = await screen.findByRole("region", { name: "Person details" });
    expect(within(details).getByText("No sign-in")).toBeInTheDocument();
    await user.click(within(details).getByRole("button", { name: "Family" }));
    expect(await screen.findByRole("status")).toHaveTextContent("A Nostr key (npub) is required before assigning a signed team seat.");
  });
});

describe("People layouts by lens", () => {
  it("shows a Principal portrait-card gallery and opens live details from a card", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("region", { name: "People gallery" })).toBeInTheDocument();
    expect(document.querySelectorAll(".people-gallery .trophy-card.people-card")).toHaveLength(2);
    expect(document.querySelector(".people-gallery img")).toBeNull();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Search people")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/NpubGate/);
    await user.click(screen.getByRole("button", { name: "Ada Counsel" }));
    const details = await screen.findByRole("region", { name: "Person details" });
    expect(within(details).getByRole("heading", { name: "Ada Counsel" })).toBeInTheDocument();
    expect(within(details).getByText("Counsel · lawyer")).toBeInTheDocument();
    expect(within(details).getByText("npub1ada")).toBeInTheDocument();
  });

  it("keeps the Steward directory as a searchable table with modal add and edit", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    window.history.pushState({}, "", "/people?lens=steward");
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("region", { name: "People directory" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search people" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Ada Counsel" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Bea Crew" })).toBeInTheDocument();
    expect(document.querySelector(".people-gallery")).toBeNull();
    expect(screen.getByText("Page 1 of 1 · 2 total")).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Search people" }), "Ada");
    await user.keyboard("{Enter}");
    expect(screen.getByRole("cell", { name: "Ada Counsel" })).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "Bea Crew" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear" }));

    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("dialog", { name: "Add person" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Name"), "Cora Craft");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(savePerson).toHaveBeenCalled();

    const adaRow = screen.getByRole("cell", { name: "Ada Counsel" }).closest("tr") as HTMLElement;
    await user.click(within(adaRow).getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("dialog", { name: "Edit person" })).toBeInTheDocument();
  });

  it("ghosts the Principal People page as a six-portrait trophy gallery with no live names", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    vi.mocked(listPeople).mockRejectedValue(
      new FolioError("insufficient_balance", "Insufficient balance: 0 sats available, 5 required."),
    );
    render(<App />);
    expect(await screen.findByText(/does not have enough credits/)).toBeInTheDocument();
    const ghost = document.querySelector(".folio-ghost.people-ghost.people-gallery");
    expect(ghost).not.toBeNull();
    expect(ghost).toHaveAttribute("aria-hidden", "true");
    expect(ghost?.querySelectorAll(".trophy-card.ghost-card.people-card")).toHaveLength(6);
    const portraits = [...(ghost?.querySelectorAll("img.ghost-portrait.people-portrait") ?? [])];
    expect(portraits.map((img) => img.getAttribute("src"))).toEqual([...PEOPLE_PORTRAITS]);
    for (const portrait of portraits) {
      expect(portrait).toHaveAttribute("alt", "");
      expect(portrait).toHaveAttribute("aria-hidden", "true");
    }
    expect(ghost?.querySelectorAll(".ghost-bar").length).toBeGreaterThan(0);
    expect(document.querySelector(".empty-state")).toBeNull();
    expect(screen.queryByText("No people on this folio yet.")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(SAMPLE);
    expect(document.body.textContent).not.toMatch(/NpubGate/);
  });

  it("ghosts the Steward People page as a muted table skeleton", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "off-ash");
    window.history.pushState({}, "", "/people?lens=steward");
    vi.mocked(listPeople).mockRejectedValue(
      new FolioError("insufficient_balance", "Insufficient balance: 0 sats available, 5 required."),
    );
    render(<App />);
    expect(await screen.findByText(/does not have enough credits/)).toBeInTheDocument();
    const ghost = document.querySelector(".folio-ghost.people-ghost");
    expect(ghost).not.toBeNull();
    expect(ghost).toHaveAttribute("aria-hidden", "true");
    expect(ghost?.querySelector("table")).not.toBeNull();
    expect(ghost?.querySelectorAll("img")).toHaveLength(0);
    expect(document.querySelector(".people-gallery")).toBeNull();
    expect(document.querySelector(".empty-state")).toBeNull();
    expect(document.body.textContent).not.toMatch(SAMPLE);
  });
});
