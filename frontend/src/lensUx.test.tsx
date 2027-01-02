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
    listAssets: vi.fn(),
    listProperties: vi.fn(),
    listStaff: vi.fn(),
    listTasks: vi.fn(),
    listSops: vi.fn(),
    listBudgets: vi.fn(),
    listExpenses: vi.fn(),
    budgetSummary: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    getOfficeServices: vi.fn(),
    checkOfficeServices: vi.fn(),
    listTeams: vi.fn(),
    listTeamMembers: vi.fn(),
    listCommissions: vi.fn(),
    propertyWeather: vi.fn(),
    propertyHomeStatus: vi.fn(),
    propertySite: vi.fn(),
    residenceStatus: vi.fn(),
    listStakeholders: vi.fn(),
    listBookings: vi.fn(),
    listValuations: vi.fn(),
    listDocuments: vi.fn(),
    saveProperty: vi.fn(),
    deleteProperty: vi.fn(),
    saveAsset: vi.fn(),
    listPeople: vi.fn(),
  };
});

import {
  budgetSummary,
  checkOfficeServices,
  getOfficeServices,
  listAssets,
  listBookings,
  listBudgets,
  listCommissions,
  listDocuments,
  listExpenses,
  listOfficeMembers,
  listOffices,
  listPendingOfficeInvites,
  listPeople,
  listProperties,
  listSops,
  listStaff,
  listStakeholders,
  listTeamMembers,
  listTeams,
  listValuations,
  listTasks,
  propertyHomeStatus,
  propertySite,
  propertyWeather,
  residenceStatus,
  saveAsset,
  deleteProperty,
  saveProperty,
} from "./lib/mcp.ts";

const empty = { success: true, total: 0, limit: 20, offset: 0, rows: [] };
const SAMPLE = /Bibury Stone Manor|Rancho San Mateo|Villa Aurelia|Ashcombe|Sample folio|\$1,250,000|12\.5 acres/;

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

const office = {
  success: true,
  total: 1,
  limit: 20,
  offset: 0,
  rows: [{ id: "of1", name: "Hill House", short: "Hill", principal: "Pat", place: "Vermont", your_roles: ["steward"] }],
};

const manor = {
  id: "prp-1",
  office_id: "of1",
  name: "North pasture barn",
  address: "12 Town Hill Rd",
  town: "Middlebury",
  acreage: 18,
  assessed_total: 420000,
  estimated_value_usd: 510000,
};

const launch = {
  id: "ast-1",
  office_id: "of1",
  category: "yacht",
  name: "Harbor launch",
  image_ref: "/images/yachts.jpg",
  estimated_value_usd: 88000,
};

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("foliosteward:office", "of1");
  window.history.pushState({}, "", "/");
  vi.mocked(listOffices).mockResolvedValue(office as never);
  vi.mocked(listAssets).mockResolvedValue({ ...empty, total: 1, rows: [launch] } as never);
  vi.mocked(listProperties).mockResolvedValue({ ...empty, total: 1, rows: [manor] } as never);
  vi.mocked(listStaff).mockResolvedValue(empty as never);
  vi.mocked(listTasks).mockResolvedValue(empty as never);
  vi.mocked(listSops).mockResolvedValue(empty as never);
  vi.mocked(listBudgets).mockResolvedValue(empty as never);
  vi.mocked(listExpenses).mockResolvedValue(empty as never);
  vi.mocked(budgetSummary).mockResolvedValue({
    success: true, office_id: "of1", fiscal_year: 2026, rows: [],
    total: { category: "total", budgeted: 0, paid: 0, pending: 0, planned: 0, remaining: 0, variance_usd: 0, variance_pct: null },
  } as never);
  vi.mocked(listOfficeMembers).mockResolvedValue({ success: true, members: [], total: 0, limit: 20, offset: 0 } as never);
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(empty as never);
  vi.mocked(getOfficeServices).mockResolvedValue({
    success: true,
    services: { office_id: "of1", goodearth_service: "", homedata_agent: "", updated_at: "" },
  });
  vi.mocked(checkOfficeServices).mockResolvedValue({
    success: true, office_id: "of1",
    goodearth: { linked: false, link: "", npub: "", ok: true },
    homedata: { linked: false, link: "", npub: "", ok: false, error: "" },
  });
  vi.mocked(listTeams).mockResolvedValue(empty as never);
  vi.mocked(listTeamMembers).mockResolvedValue({ ...empty, members: [] } as never);
  vi.mocked(listCommissions).mockResolvedValue(empty as never);
  vi.mocked(propertyWeather).mockResolvedValue({ success: true, readings: [] } as never);
  vi.mocked(propertyHomeStatus).mockResolvedValue({ success: true, property_id: "prp-1", linked: false } as never);
  vi.mocked(propertySite).mockResolvedValue({
    success: true, property_id: "prp-1", ref: "", parcel: null, terrain: null, soil: null, climate: null, errors: {},
  } as never);
  vi.mocked(residenceStatus).mockResolvedValue({ success: true, linked: false } as never);
  vi.mocked(listStakeholders).mockResolvedValue(empty as never);
  vi.mocked(listBookings).mockResolvedValue(empty as never);
  vi.mocked(listValuations).mockResolvedValue(empty as never);
  vi.mocked(listDocuments).mockResolvedValue({ ...empty, vault_ready: true, folders: [] } as never);
  vi.mocked(listPeople).mockResolvedValue(empty as never);
});

describe("global folio lens", () => {
  it("puts Principal and Steward in the top bar, persists the pick, and honors ?lens=", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    const header = document.querySelector(".site-header") as HTMLElement;
    expect(within(header).getByRole("group", { name: "Folio lens" })).toBeInTheDocument();
    expect(within(header).getByLabelText("Principal / Family Office")).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: "Profile" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Assets" })?.parentElement?.querySelector(".lens-toggle")).toBeNull();
    expect(screen.getByRole("button", { name: "Principal" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Steward" }));
    expect(localStorage.getItem("foliosteward:lens")).toBe("steward");
    expect(window.location.search).toContain("lens=steward");
    expect(await screen.findByRole("button", { name: "Add asset" })).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "People" }));
    expect(await screen.findByRole("heading", { name: "People" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Steward" })).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelector("[data-lens='steward']")).not.toBeNull();
  });

  it("restores the stored lens when the query string is absent", async () => {
    signInForTest();
    localStorage.setItem("foliosteward:lens", "steward");
    window.history.pushState({}, "", "/");
    render(<App />);
    expect(await screen.findByRole("button", { name: "Steward" })).toHaveAttribute("aria-pressed", "true");
    expect(await screen.findByRole("button", { name: "Add asset" })).toBeInTheDocument();
  });
});

describe("out of credits preview", () => {
  it("keeps Buy credits and a ghosted Principal gallery with no sample numbers", async () => {
    signInForTest();
    const unfunded = new FolioError("insufficient_balance", "Insufficient balance");
    vi.mocked(listAssets).mockRejectedValue(unfunded);
    vi.mocked(listProperties).mockRejectedValue(unfunded);
    render(<App />);
    expect(await screen.findByText(/Not enough credits for this folio call/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Buy credits" })).toBeInTheDocument();
    const ghost = document.querySelector(".folio-ghost");
    expect(ghost).not.toBeNull();
    expect(ghost).toHaveAttribute("aria-hidden", "true");
    expect(ghost).toHaveClass("has-photos");
    expect(ghost?.querySelectorAll(".trophy-card").length).toBe(6);
    const photos = [...(ghost?.querySelectorAll("img.ghost-photo") ?? [])];
    expect(photos.map((img) => img.getAttribute("src"))).toEqual([
      "/images/houses.jpg",
      "/images/yachts.jpg",
      "/images/planes.jpg",
      "/images/autos.jpg",
      "/images/golf.jpg",
      "/images/falconry.jpg",
    ]);
    for (const photo of photos) {
      expect(photo).toHaveAttribute("alt", "");
      expect(photo).toHaveAttribute("aria-hidden", "true");
      expect(photo).toHaveAttribute("loading", "lazy");
    }
    expect(ghost?.querySelectorAll(".ghost-bar").length).toBeGreaterThan(0);
    expect(document.querySelector(".empty-state")).toBeNull();
    expect(document.body.textContent).not.toMatch(SAMPLE);
    expect(document.body.textContent).not.toMatch(/\{"success"/);
    expect(document.body.textContent).not.toMatch(/\$[0-9]/);
    expect(document.body.textContent).not.toMatch(/NpubGate/);
  });

  it("ghosts Steward table rows when credits run out", async () => {
    signInForTest();
    window.history.pushState({}, "", "/?lens=steward");
    const unfunded = new FolioError("insufficient_balance", "Insufficient balance");
    vi.mocked(listAssets).mockRejectedValue(unfunded);
    vi.mocked(listProperties).mockRejectedValue(unfunded);
    vi.mocked(listStaff).mockRejectedValue(unfunded);
    vi.mocked(listTasks).mockRejectedValue(unfunded);
    render(<App />);
    expect(await screen.findByText(/Not enough credits for this folio call/)).toBeInTheDocument();
    const ghost = document.querySelector(".folio-ghost");
    expect(ghost?.querySelector("table")).not.toBeNull();
    expect(document.querySelector(".empty-state")).toBeNull();
    expect(document.body.textContent).not.toMatch(SAMPLE);
  });
});

describe("principal trophy gallery", () => {
  it("shows trophy cards and opens Spotlight from a card", async () => {
    signInForTest();
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("button", { name: "North pasture barn" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Harbor launch" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous assets" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next assets" })).toBeInTheDocument();
    expect(screen.getByText("$510,000")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "North pasture barn" }));
    expect(await screen.findByRole("region", { name: "Spotlight" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "North pasture barn" })).toBeInTheDocument();
  });
});

describe("steward holdings table", () => {
  it("searches, filters, paginates, and opens modal CRUD", async () => {
    signInForTest();
    window.history.pushState({}, "", "/?lens=steward");
    vi.mocked(listProperties).mockImplementation(async (_office, opts) => {
      const offset = opts?.offset ?? 0;
      if (offset >= 20) {
        return { success: true, total: 21, limit: 20, offset, rows: [{ ...manor, id: "prp-21", name: "South meadow" }] } as never;
      }
      return { success: true, total: 21, limit: 20, offset: 0, rows: [manor] } as never;
    });
    vi.mocked(saveProperty).mockResolvedValue({ success: true, property: { ...manor, name: "Cedar lodge" } } as never);
    vi.mocked(saveAsset).mockResolvedValue({ success: true, asset: { ...launch, id: "ast-2", name: "Field jeep", category: "auto" } } as never);
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole("cell", { name: "North pasture barn" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Search assets" })).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 2 · 22 total")).toBeInTheDocument();

    await user.type(screen.getByRole("searchbox", { name: "Search assets" }), "barn");
    await user.keyboard("{Enter}");
    expect(screen.getByRole("cell", { name: "North pasture barn" })).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "Harbor launch" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear" }));

    const holdings = screen.getByRole("region", { name: "Assets" });
    await user.type(within(holdings).getByRole("combobox", { name: "Filter by tag" }), "yacht{Enter}");
    expect(listAssets).toHaveBeenCalledWith("of1", expect.objectContaining({ tags: "Yacht", match: "all", limit: 100, offset: 0 }));

    await user.click(within(holdings).getByRole("button", { name: "Remove #Yacht" }));
    await user.click(within(holdings).getByRole("button", { name: "Next →" }));
    expect(listProperties).toHaveBeenCalledWith("of1", expect.objectContaining({ limit: 20, offset: 20 }));
    expect(await screen.findByRole("cell", { name: "South meadow" })).toBeInTheDocument();

    await user.click(within(screen.getByRole("region", { name: "Assets" })).getByRole("button", { name: "← Prev" }));
    await user.click(await screen.findByRole("button", { name: "Add asset" }));
    expect(screen.getByRole("dialog", { name: "Add asset" })).toBeInTheDocument();
    await user.type(screen.getByRole("combobox", { name: "Tags" }), "prop{Enter}");
    await user.type(screen.getByLabelText("Name"), "Cedar lodge");
    await user.click(screen.getByRole("button", { name: "Save property" }));
    expect(saveProperty).toHaveBeenCalled();
    expect(await screen.findByRole("status")).toHaveTextContent("Saved Cedar lodge.");

    await user.click(screen.getByRole("button", { name: "Add asset" }));
    expect(screen.getByRole("dialog", { name: "Add asset" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Name"), "Field jeep");
    await user.click(screen.getByRole("button", { name: "Save asset" }));
    expect(saveAsset).toHaveBeenCalled();

    const lodgeRow = (await screen.findByRole("cell", { name: "Cedar lodge" })).closest("tr") as HTMLElement;
    await user.click(within(lodgeRow).getByRole("button", { name: "Edit" }));
    // Edit reads the full record before it opens.
    expect(await screen.findByRole("dialog", { name: "Edit property" })).toBeInTheDocument();

    // Deleting a property takes its records too, so it asks first.
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("dialog", { name: "Delete this property?" })).toHaveTextContent("budgets, expenses");
    expect(deleteProperty).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Delete property" }));
    expect(deleteProperty).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Edit property" })).not.toBeInTheDocument();
  });
});
