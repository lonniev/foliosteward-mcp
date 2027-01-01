import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { bumpFolioRefresh } from "./lib/folioRefresh.ts";
import { FolioError } from "./lib/mcp.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(),
    listAssets: vi.fn(),
    listRolodex: vi.fn(),
    listPeople: vi.fn(),
    listDecisions: vi.fn(),
    listStaff: vi.fn(),
    listDispatches: vi.fn(),
    listWorkOrders: vi.fn(),
    listProperties: vi.fn(),
    listPlaybooks: vi.fn(),
    propertyWeather: vi.fn(),
    propertyHomeStatus: vi.fn(),
    lookupParcel: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    inviteOfficeMember: vi.fn(),
    acceptOfficeInvite: vi.fn(),
    declineOfficeInvite: vi.fn(),
    removeOfficeMember: vi.fn(),
    propertySite: vi.fn(),
    residenceStatus: vi.fn(),
    listMyHomes: vi.fn(),
    listCommissions: vi.fn(),
    listTeams: vi.fn(),
    listTeamMembers: vi.fn(),
    getOfficeServices: vi.fn(),
    checkOfficeServices: vi.fn(),
    listSops: vi.fn(),
    listPolicies: vi.fn(),
    listBudgets: vi.fn(),
    listExpenses: vi.fn(),
    budgetSummary: vi.fn(),
  };
});

import {
  listAssets,
  listDecisions,
  listDispatches,
  listOffices,
  listPlaybooks,
  listProperties,
  listRolodex,
  listPeople,
  listStaff,
  listWorkOrders,
  listOfficeMembers,
  listPendingOfficeInvites,
  propertyHomeStatus,
  propertyWeather,
  propertySite,
  residenceStatus,
  listMyHomes,
  listCommissions,
  listTeams,
  listTeamMembers,
  getOfficeServices,
  checkOfficeServices,
  listSops,
  listPolicies,
  listBudgets,
  listExpenses,
  budgetSummary,
} from "./lib/mcp.ts";

const SAMPLE = /Bibury Stone Manor|SY Halcyon|G-COTW Light Jet|Rancho San Mateo|Villa Aurelia|Ashcombe|San Mateo|Aurelia Trust|Slate ridge inspection|Family-office CPA|Sample folio|Sample offices|Sample operations|Sample weather|Sample device|4029 CASE STREET|Hall contact|Cellar leak/i;

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

function emptyPage() {
  return { success: true, total: 0, limit: 20, offset: 0, rows: [] };
}

function failAll(error: Error) {
  for (const fn of [
    listOffices,
    listAssets,
    listRolodex,
    listPeople,
    listDecisions,
    listStaff,
    listDispatches,
    listWorkOrders,
    listProperties,
    listPlaybooks,
    propertyWeather,
    propertyHomeStatus,
    listOfficeMembers,
    listPendingOfficeInvites,
    listSops,
    listBudgets,
    listExpenses,
    budgetSummary,
  ]) {
    vi.mocked(fn).mockRejectedValue(error);
  }
}

function emptyAll() {
  vi.mocked(listOffices).mockResolvedValue(emptyPage());
  vi.mocked(listAssets).mockResolvedValue(emptyPage());
  vi.mocked(listRolodex).mockResolvedValue(emptyPage());
  vi.mocked(listPeople).mockResolvedValue(emptyPage());
  vi.mocked(listDecisions).mockResolvedValue(emptyPage());
  vi.mocked(listStaff).mockResolvedValue(emptyPage());
  vi.mocked(listDispatches).mockResolvedValue(emptyPage());
  vi.mocked(listWorkOrders).mockResolvedValue(emptyPage());
  vi.mocked(listProperties).mockResolvedValue(emptyPage());
  vi.mocked(listPlaybooks).mockResolvedValue(emptyPage());
  vi.mocked(propertySite).mockResolvedValue({
    success: true, property_id: "prp-1", ref: "", parcel: null, terrain: null, soil: null, climate: null, errors: {},
  });
  vi.mocked(residenceStatus).mockResolvedValue({ success: true, linked: false });
  vi.mocked(listMyHomes).mockResolvedValue({ ...emptyPage(), homes: [] });
  vi.mocked(listCommissions).mockResolvedValue(emptyPage());
  vi.mocked(listPolicies).mockResolvedValue(emptyPage());
  vi.mocked(listTeams).mockResolvedValue(emptyPage());
  vi.mocked(listTeamMembers).mockResolvedValue({ ...emptyPage(), members: [] });
  vi.mocked(propertyWeather).mockResolvedValue({ success: true, readings: [] });
  vi.mocked(propertyHomeStatus).mockResolvedValue({ success: true, property_id: "", linked: false });
  vi.mocked(listOfficeMembers).mockResolvedValue({ success: true, members: [], total: 0, limit: 20, offset: 0, your_roles: ["principal"] });
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(emptyPage());
  vi.mocked(getOfficeServices).mockResolvedValue({
    success: true,
    services: { office_id: "of1", goodearth_service: "", homedata_agent: "", updated_at: "" },
  });
  vi.mocked(checkOfficeServices).mockResolvedValue({
    success: true, office_id: "of1",
    goodearth: { linked: false, link: "", npub: "", ok: true },
    homedata: { linked: false, link: "", npub: "", ok: false, error: "" },
  });
  vi.mocked(listSops).mockResolvedValue(emptyPage());
  vi.mocked(listBudgets).mockResolvedValue(emptyPage());
  vi.mocked(listExpenses).mockResolvedValue(emptyPage());
  vi.mocked(budgetSummary).mockResolvedValue({
    success: true, office_id: "of1", fiscal_year: 2026, rows: [],
    total: { category: "total", budgeted: 0, paid: 0, pending: 0, planned: 0, remaining: 0, variance_usd: 0, variance_pct: null },
  });
}

beforeEach(() => {
  localStorage.clear();
  window.history.pushState({}, "", "/");
  failAll(new Error("preview: Horizon MCP is not connected"));
});

function expectDecorativeScene(src: string) {
  const scene = document.querySelector(`img.estate-scene[src="${src}"]`);
  expect(scene).not.toBeNull();
  expect(scene).toHaveAttribute("alt", "");
  expect(scene).toHaveAttribute("aria-hidden", "true");
  expect(scene).toHaveAttribute("loading", "lazy");
}

async function expectNoSample(path: string) {
  window.history.pushState({}, "", path);
  const { unmount } = render(<App />);
  expect(await screen.findByRole("heading", { level: 1, name: /Assets|People|Decisions|Harness/ })).toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(SAMPLE);
  unmount();
}

describe("signed-in folio truth", () => {
  it("shows no sample records when live calls succeed with no rows", async () => {
    signInForTest();
    emptyAll();
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText("No family office on this folio yet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create a family office" })).toBeInTheDocument();
    expectDecorativeScene("/images/houses.jpg");
    expect(document.querySelector(".empty-state.compact")).not.toBeNull();
    expect(document.body.textContent).not.toMatch(SAMPLE);

    await user.click(screen.getByRole("button", { name: "Steward" }));
    expect(await screen.findByText("No assets yet.")).toBeInTheDocument();
    expect(screen.queryByText("No work orders on this folio yet.")).not.toBeInTheDocument();
    expectDecorativeScene("/images/houses.jpg");
    expect(document.body.textContent).not.toMatch(SAMPLE);

    await user.click(screen.getByRole("link", { name: /Work orders/ }));
    expect(await screen.findByText("No work orders on this folio yet.")).toBeInTheDocument();
    expect(screen.queryByText("No assets yet.")).not.toBeInTheDocument();
    expectDecorativeScene("/images/golf.jpg");
    expect(document.body.textContent).not.toMatch(SAMPLE);

    await user.click(screen.getByRole("link", { name: /Renewals/ }));
    await user.click(await screen.findByRole("button", { name: "Show the policies" }));
    expect(await screen.findByText("No insurance policies on this folio yet.")).toBeInTheDocument();
    expectDecorativeScene("/images/yachts.jpg");
    expect(document.body.textContent).not.toMatch(SAMPLE);

    await user.click(screen.getByRole("link", { name: "People" }));
    expect(await screen.findByText("No people on this folio yet.")).toBeInTheDocument();
    expectDecorativeScene("/images/falconry.jpg");
    expect(document.querySelector(".empty-state.compact img.estate-scene")).toHaveAttribute("src", "/images/falconry.jpg");
    expect(document.body.textContent).not.toMatch(SAMPLE);

    await user.click(screen.getByRole("link", { name: "Decisions" }));
    expect(await screen.findByText("No decisions on this folio yet.")).toBeInTheDocument();
    expectDecorativeScene("/images/falconry.jpg");
    expect(document.body.textContent).not.toMatch(SAMPLE);

    await user.click(screen.getByRole("link", { name: "Harness" }));
    expect(await screen.findByText("No playbooks on this folio yet.")).toBeInTheDocument();
    expectDecorativeScene("/images/planes.jpg");
    expect(document.body.textContent).not.toMatch(SAMPLE);
  });

  it("marks empty-state photographs as decoration, never as patron records", async () => {
    signInForTest();
    emptyAll();
    render(<App />);
    expect(await screen.findByText("No family office on this folio yet.")).toBeInTheDocument();
    const scenes = [...document.querySelectorAll("img.estate-scene")];
    expect(scenes.length).toBeGreaterThan(0);
    for (const scene of scenes) {
      expect(scene).toHaveAttribute("alt", "");
      expect(scene).toHaveAttribute("aria-hidden", "true");
      expect(scene).toHaveAttribute("loading", "lazy");
      expect(scene).toHaveAttribute("width", "1152");
      expect(scene).toHaveAttribute("height", "864");
    }
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Bibury|manor photograph|your estate photo/i);
  });

  it("shows the unfunded error and no sample records when a paid call is refused", async () => {
    signInForTest();
    failAll(new FolioError("insufficient_balance", "Insufficient balance: 0 sats available, 5 required."));
    render(<App />);
    expect((await screen.findAllByText(/Not enough credits for this folio call/)).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Buy credits" }).length).toBeGreaterThan(0);
    expect(document.querySelector(".folio-notice img.estate-scene")).toBeNull();
    expect(document.body.textContent).not.toMatch(SAMPLE);
    expect(document.body.textContent).not.toMatch(/Showing sample data/);
  });

  it("does not show the empty folio under a family-office credit error", async () => {
    signInForTest();
    emptyAll();
    vi.mocked(listOffices).mockRejectedValue(
      new FolioError("insufficient_balance", "Insufficient balance: 0 sats available, 5 required."),
    );
    render(<App />);
    expect(await screen.findByText(/Not enough credits for this folio call/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Buy credits" })).toBeInTheDocument();
    expect(screen.queryByText("No family office on this folio yet.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create a family office" })).not.toBeInTheDocument();
    expect(document.querySelector(".empty-state")).toBeNull();
  });

  it("reloads family offices after a credit error when returning from Tollbooth", async () => {
    signInForTest();
    emptyAll();
    vi.mocked(listOffices).mockRejectedValue(
      new FolioError("insufficient_balance", "Insufficient balance: 0 sats available, 5 required."),
    );
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText(/Not enough credits for this folio call/)).toBeInTheDocument();
    expect(screen.getByLabelText("Principal / Family Office")).toHaveDisplayValue("All Families");

    vi.mocked(listOffices).mockResolvedValue({
      success: true,
      total: 1,
      limit: 20,
      offset: 0,
      rows: [
        {
          id: "of-vz",
          name: "VanZandt Family Estate",
          short: "VanZandt",
          principal: "Lonnie",
          place: "Vermont",
          your_roles: ["principal"],
        },
      ],
    });
    await user.click(screen.getByRole("link", { name: "Tollbooth" }));
    await user.click(screen.getByRole("link", { name: "Folio" }));
    expect(await screen.findByRole("option", { name: /VanZandt Family Estate/ })).toBeInTheDocument();
    expect(screen.queryByText(/Not enough credits for this folio call/)).not.toBeInTheDocument();
  });

  it("reloads family offices when a top-up settles", async () => {
    signInForTest();
    emptyAll();
    vi.mocked(listOffices).mockRejectedValue(
      new FolioError("insufficient_balance", "Insufficient balance: 0 sats available, 5 required."),
    );
    render(<App />);
    expect(await screen.findByText(/Not enough credits for this folio call/)).toBeInTheDocument();

    vi.mocked(listOffices).mockResolvedValue({
      success: true,
      total: 1,
      limit: 20,
      offset: 0,
      rows: [
        {
          id: "of-vz",
          name: "VanZandt Family Estate",
          short: "VanZandt",
          principal: "Lonnie",
          place: "Vermont",
          your_roles: ["principal"],
        },
      ],
    });
    act(() => {
      bumpFolioRefresh();
    });
    expect(await screen.findByRole("option", { name: /VanZandt Family Estate/ })).toBeInTheDocument();
    expect(screen.queryByText(/Not enough credits for this folio call/)).not.toBeInTheDocument();
  });

  it("shows the unreachable error and no sample records when a call fails", async () => {
    signInForTest();
    failAll(new Error("preview: Horizon MCP is not connected"));
    const user = userEvent.setup();
    render(<App />);
    expect((await screen.findAllByText(/Can't reach the folio right now/)).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(SAMPLE);

    await user.click(screen.getByRole("button", { name: "Steward" }));
    expect((await screen.findAllByText(/Can't reach the folio right now/)).length).toBeGreaterThan(0);
    expect(screen.queryByText("No insurance policies on this folio yet.")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(SAMPLE);
  });

  it("keeps sample estate names off every signed-in page after a failed load", async () => {
    signInForTest();
    for (const path of ["/", "/steward", "/people", "/decisions", "/harness"]) {
      await expectNoSample(path);
    }
  });
});
