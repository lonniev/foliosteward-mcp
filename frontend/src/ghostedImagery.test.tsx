import { render, screen } from "@testing-library/react";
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
    listAssets: vi.fn(),
    listProperties: vi.fn(),
    listPeople: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    listDocuments: vi.fn(),
  };
});

import {
  listAssets,
  listDocuments,
  listOfficeMembers,
  listOffices,
  listPendingOfficeInvites,
  listPeople,
  listProperties,
} from "./lib/mcp.ts";

const SAMPLE = /Bibury Stone Manor|SY Halcyon|G-COTW Light Jet|Rancho San Mateo|Villa Aurelia|Ashcombe|Sample folio|Ada Counsel|Bea Crew|\$[0-9]|[0-9]+ acres/i;
const ESTATE_PHOTOS = [
  "/images/houses.jpg",
  "/images/yachts.jpg",
  "/images/planes.jpg",
  "/images/autos.jpg",
  "/images/golf.jpg",
  "/images/falconry.jpg",
];

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

function unfunded() {
  return new FolioError("insufficient_balance", "Insufficient balance: 0 sats available, 5 required.");
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.setAttribute("data-theme", "light");
  window.history.pushState({}, "", "/");
  vi.mocked(listOffices).mockResolvedValue({
    success: true,
    total: 1,
    limit: 20,
    offset: 0,
    rows: [{ id: "of1", name: "Hill House", short: "Hill", principal: "Pat", place: "Vermont", your_roles: ["principal"] }],
  });
  vi.mocked(listPendingOfficeInvites).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [] });
  vi.mocked(listDocuments).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [], vault_ready: true, folders: [] });
  vi.mocked(listOfficeMembers).mockResolvedValue({
    success: true,
    members: [{ member_npub: "npub1principal", role: "principal", status: "active" }],
    total: 1,
    limit: 20,
    offset: 0,
    your_roles: ["principal"],
  });
});

function expectGhostPhotos(selector: string, sources: readonly string[], width: string, height: string) {
  const photos = [...document.querySelectorAll(selector)];
  expect(photos.map((img) => img.getAttribute("src"))).toEqual([...sources]);
  for (const photo of photos) {
    expect(photo).toHaveAttribute("alt", "");
    expect(photo).toHaveAttribute("aria-hidden", "true");
    expect(photo).toHaveAttribute("loading", "lazy");
    expect(photo).toHaveAttribute("width", width);
    expect(photo).toHaveAttribute("height", height);
  }
}

describe("ghosted placeholder imagery", () => {
  it("shows muted estate photographs on the out-of-credits Principal gallery", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "of1");
    vi.mocked(listAssets).mockRejectedValue(unfunded());
    vi.mocked(listProperties).mockRejectedValue(unfunded());
    render(<App />);

    expect(await screen.findByText(/Not enough credits for this folio call/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Buy credits" })).toBeInTheDocument();
    const ghost = document.querySelector(".folio-ghost.has-photos");
    expect(ghost).not.toBeNull();
    expect(ghost).toHaveAttribute("aria-hidden", "true");
    expect(ghost?.querySelectorAll(".trophy-card.ghost-card")).toHaveLength(6);
    expectGhostPhotos(".folio-ghost img.ghost-photo", ESTATE_PHOTOS, "1152", "864");
    expect(ghost?.querySelectorAll(".ghost-bar").length).toBeGreaterThan(0);
    expect(ghost?.querySelectorAll(".ghost-chip").length).toBeGreaterThan(0);
    expect(document.querySelector(".empty-state")).toBeNull();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(SAMPLE);
    expect(document.body.textContent).not.toMatch(/NpubGate/);
  });

  it("shows muted editorial portraits on the out-of-credits Principal People gallery", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "of1");
    window.history.pushState({}, "", "/people");
    vi.mocked(listPeople).mockRejectedValue(unfunded());
    render(<App />);

    expect(await screen.findByText(/does not have enough credits/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Buy credits" })).toBeInTheDocument();
    const ghost = document.querySelector(".folio-ghost.people-ghost.people-gallery");
    expect(ghost).not.toBeNull();
    expect(ghost).toHaveAttribute("aria-hidden", "true");
    expect(ghost).toHaveClass("has-photos");
    expect(ghost?.querySelectorAll(".trophy-card.ghost-card.people-card")).toHaveLength(6);
    expectGhostPhotos(".folio-ghost img.ghost-portrait.people-portrait", PEOPLE_PORTRAITS, "720", "720");
    expect(ghost?.querySelectorAll(".ghost-bar").length).toBeGreaterThan(0);
    expect(ghost?.querySelectorAll(".ghost-chip").length).toBeGreaterThan(0);
    expect(document.querySelector(".empty-state")).toBeNull();
    expect(screen.queryByText("No people on this folio yet.")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(SAMPLE);
    expect(document.body.textContent).not.toMatch(/NpubGate/);
  });

  it("keeps ghosted portraits readable as preview art in the dark theme", async () => {
    signInForTest();
    document.documentElement.setAttribute("data-theme", "dark");
    localStorage.setItem("foliosteward:office", "of1");
    window.history.pushState({}, "", "/people");
    vi.mocked(listPeople).mockRejectedValue(unfunded());
    render(<App />);

    expect(await screen.findByRole("heading", { name: "People" })).toBeInTheDocument();
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expectGhostPhotos(".folio-ghost img.ghost-portrait.people-portrait", PEOPLE_PORTRAITS, "720", "720");
    expect(document.querySelector(".folio-ghost")).toHaveAttribute("aria-hidden", "true");
    expect(document.body.textContent).not.toMatch(SAMPLE);
  });

  it("keeps the out-of-credits Steward People page as a muted table skeleton", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:office", "of1");
    window.history.pushState({}, "", "/people?lens=steward");
    vi.mocked(listPeople).mockRejectedValue(unfunded());
    render(<App />);

    expect(await screen.findByText(/does not have enough credits/)).toBeInTheDocument();
    const ghost = document.querySelector(".folio-ghost.people-ghost");
    expect(ghost).not.toBeNull();
    expect(ghost).toHaveAttribute("aria-hidden", "true");
    expect(ghost?.querySelector("table")).not.toBeNull();
    expect(ghost?.querySelectorAll("img.ghost-portrait")).toHaveLength(0);
    expect(document.querySelector(".people-gallery")).toBeNull();
    expect(document.querySelector(".empty-state")).toBeNull();
    expect(document.body.textContent).not.toMatch(SAMPLE);
    expect(document.body.textContent).not.toMatch(/NpubGate/);
  });
});
