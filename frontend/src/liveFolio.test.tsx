import { render, screen } from "@testing-library/react";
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
  vi.mocked(listTeams).mockResolvedValue(emptyPage());
  vi.mocked(listTeamMembers).mockResolvedValue({ ...emptyPage(), members: [] });
  vi.mocked(propertyWeather).mockResolvedValue({ success: true, readings: [] });
  vi.mocked(propertyHomeStatus).mockResolvedValue({ success: true, property_id: "", linked: false });
  vi.mocked(listOfficeMembers).mockResolvedValue({ success: true, members: [], total: 0, limit: 20, offset: 0, your_roles: ["principal"] });
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(emptyPage());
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
  expect(await screen.findByRole("heading", { name: /Cross-Families View|Visual Gallery|Bring-Your-Own-AI|Family Governance|Consents|Tasks|People/ })).toBeInTheDocument();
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
    expect(document.querySelector(".empty-state.hero")).not.toBeNull();
    expect(document.body.textContent).not.toMatch(SAMPLE);

    await user.click(screen.getByRole("link", { name: "Steward" }));
    expect(await screen.findByText("No work orders on this folio yet.")).toBeInTheDocument();
    expect(screen.getByText("Renewals and warranties are not on this folio yet.")).toBeInTheDocument();
    expectDecorativeScene("/images/golf.jpg");
    expectDecorativeScene("/images/yachts.jpg");
    expectDecorativeScene("/images/falconry.jpg");
    expectDecorativeScene("/images/autos.jpg");
    expect(new Set([...document.querySelectorAll("img.estate-scene")].map((img) => img.getAttribute("src"))).size).toBe(4);
    expect(document.body.textContent).not.toMatch(SAMPLE);

    await user.click(screen.getByRole("link", { name: "People" }));
    expect(await screen.findByText("No people on this folio yet.")).toBeInTheDocument();
    expectDecorativeScene("/images/falconry.jpg");
    expect(document.querySelector(".empty-state.hero img.estate-scene")).toHaveAttribute("src", "/images/falconry.jpg");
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
    expectDecorativeScene("/images/houses.jpg");
    expect(document.body.textContent).not.toMatch(SAMPLE);
    expect(document.body.textContent).not.toMatch(/Showing sample data/);
  });

  it("shows the unreachable error and no sample records when a call fails", async () => {
    signInForTest();
    failAll(new Error("preview: Horizon MCP is not connected"));
    const user = userEvent.setup();
    render(<App />);
    expect((await screen.findAllByText(/Can't reach the folio right now/)).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(SAMPLE);

    await user.click(screen.getByRole("link", { name: "Steward" }));
    expect((await screen.findAllByText(/Can't reach the folio right now/)).length).toBeGreaterThan(0);
    expect(screen.queryByText("Renewals and warranties are not on this folio yet.")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(SAMPLE);
  });

  it("keeps sample estate names off every signed-in page after a failed load", async () => {
    signInForTest();
    for (const path of ["/", "/steward", "/people", "/decisions", "/harness"]) {
      await expectNoSample(path);
    }
  });
});
