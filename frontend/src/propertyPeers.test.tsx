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
    listStaff: vi.fn(),
    listDispatches: vi.fn(),
    listWorkOrders: vi.fn(),
    listProperties: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    getOfficeServices: vi.fn(),
    getProperty: vi.fn(),
    checkOfficeServices: vi.fn(),
    propertySite: vi.fn(),
    propertyHomeStatus: vi.fn(),
    propertyWeather: vi.fn(),
    residenceStatus: vi.fn(),
    listMyHomes: vi.fn(),
    listCommissions: vi.fn(),
    listStakeholders: vi.fn(),
    listBookings: vi.fn(),
    listValuations: vi.fn(),
  };
});

import {
  checkOfficeServices,
  getOfficeServices,
  getProperty,
  listAssets,
  listBookings,
  listCommissions,
  listDispatches,
  listMyHomes,
  listOfficeMembers,
  listOffices,
  listPendingOfficeInvites,
  listProperties,
  listStaff,
  listStakeholders,
  listValuations,
  listWorkOrders,
  propertyHomeStatus,
  propertySite,
  propertyWeather,
  residenceStatus,
} from "./lib/mcp.ts";

const page = (rows: unknown[]) => ({ success: true, total: rows.length, limit: 20, offset: 0, rows });
const HOME_ID = "2b7723d4-1905-44b2-b7fa-a91fd2a40330";
const PLOT_ID = "map-mtgjwprp";

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

const linkedProperty = {
  id: "prp-6e2a8d9aff3044dc",
  office_id: "of1",
  name: "Primary Residence",
  parcel_id: "SPAN-1",
  acreage: 12.5,
  goodearth_plot_id: PLOT_ID,
  homedata_home_id: HOME_ID,
};

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("foliosteward:office", "of1");
  vi.mocked(listOffices).mockResolvedValue(
    page([{ id: "of1", name: "VanZandt Family Estate", short: "VanZandt", principal: "Lonnie", place: "Addison County, VT", your_roles: ["principal"] }]) as never,
  );
  vi.mocked(listAssets).mockResolvedValue(page([]) as never);
  vi.mocked(listStaff).mockResolvedValue(page([]) as never);
  vi.mocked(listDispatches).mockResolvedValue(page([]) as never);
  vi.mocked(listWorkOrders).mockResolvedValue(page([]) as never);
  vi.mocked(listProperties).mockResolvedValue(page([linkedProperty]) as never);
  vi.mocked(getProperty).mockResolvedValue(linkedProperty as never);
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(page([]) as never);
  vi.mocked(listOfficeMembers).mockResolvedValue({ success: true, members: [], total: 0, limit: 20, offset: 0 } as never);
  vi.mocked(getOfficeServices).mockResolvedValue({
    success: true,
    services: { office_id: "of1", goodearth_service: "", homedata_agent: "", updated_at: "" },
  });
  vi.mocked(checkOfficeServices).mockResolvedValue({
    success: true,
    office_id: "of1",
    goodearth: { linked: false, link: "", npub: "", ok: true },
    homedata: { linked: false, link: "", npub: "", ok: false, error: "" },
  });
  vi.mocked(propertySite).mockResolvedValue({
    success: true,
    property_id: linkedProperty.id,
    ref: "folio://office/of1/property/prp-6e2a8d9aff3044dc",
    parcel: { parcel_id: "SPAN-1", acreage: 12.5 },
    terrain: { source: "USGS 3DEP" },
    soil: { drainage: "well drained" },
    climate: { ok: true },
    plot_id: PLOT_ID,
    linked: true,
    errors: {},
  });
  vi.mocked(propertyWeather).mockResolvedValue({
    success: true,
    property_id: linkedProperty.id,
    station: { station_id: "station-1", name: "Manor mast" },
    readings: [{ sensor_kind: "air_temperature", quantity: 5.1, unit: "°C" }],
  });
  vi.mocked(residenceStatus).mockResolvedValue({
    success: true,
    linked: true,
    home: "Primary Residence",
    home_id: HOME_ID,
    role: "owner",
    publishing: "live",
    publishing_label: "Live",
    last_snapshot_at: "2026-12-28T23:20:00Z",
    summary: { devices: 4, reachable: 4, unreachable: 0, battery_low: 0 },
  });
  vi.mocked(propertyHomeStatus).mockResolvedValue({
    success: true,
    property_id: linkedProperty.id,
    linked: true,
    home_id: HOME_ID,
    presence: { state: "live", last_seen: "2026-12-28T23:20:00Z", snapshots: 3, typical_gap_seconds: 300, relays: [], note: "" },
    summary: { home: "Primary Residence", taken_at: "2026-12-28T23:20:00Z", devices: 4, reachable: 4, unreachable: 0, low_battery: 0, sensors: [] },
  });
  vi.mocked(listMyHomes).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [], homes: [] });
  vi.mocked(listCommissions).mockResolvedValue(page([]) as never);
  vi.mocked(listStakeholders).mockResolvedValue(page([]) as never);
  vi.mocked(listBookings).mockResolvedValue(page([]) as never);
  vi.mocked(listValuations).mockResolvedValue(page([]) as never);
});

async function openFolio(lens: "principal" | "steward" = "steward") {
  signInForTest();
  window.history.pushState({}, "", lens === "steward" ? "/?lens=steward" : "/");
  render(<App />);
  expect(await screen.findByRole("heading", { level: 1, name: "Assets" })).toBeInTheDocument();
}

describe("property peer status", () => {
  it("shows a linked GoodEarth plot and HomeData home when office services are blank", async () => {
    await openFolio("steward");
    expect(await screen.findByRole("cell", { name: "Primary Residence" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "View" }));
    expect(await screen.findByRole("heading", { name: "Primary Residence" })).toBeInTheDocument();
    expect(await screen.findByText(`GoodEarth plot ${PLOT_ID}`)).toBeInTheDocument();
    expect(screen.getByText(/well drained/)).toBeInTheDocument();
    expect(await screen.findByText(/HomeData live|Live/)).toBeInTheDocument();
    expect(screen.queryByText("GoodEarth is not available. Try later.")).not.toBeInTheDocument();
    expect(screen.queryByText("HomeData is not available. Try later.")).not.toBeInTheDocument();
    expect(screen.queryByText("No home is linked to this residence yet.")).not.toBeInTheDocument();
    expect(propertySite).toHaveBeenCalledWith(linkedProperty.id);
    expect(residenceStatus).toHaveBeenCalledWith({ property_id: linkedProperty.id, asset_id: undefined });
  });

  it("shows the same linked property on the Principal lens", async () => {
    await openFolio("principal");
    expect(await screen.findByRole("button", { name: "Primary Residence" })).toBeInTheDocument();
    expect(screen.queryByText("No properties on this folio yet.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Primary Residence" }));
    expect(await screen.findByRole("heading", { name: "Primary Residence" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /All is well/ })).toBeInTheDocument();
    expect(screen.queryByText(`GoodEarth plot ${PLOT_ID}`)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open the full record" }));
    expect(await screen.findByText(`GoodEarth plot ${PLOT_ID}`)).toBeInTheDocument();
    expect(await screen.findByText(/HomeData live|Live/)).toBeInTheDocument();
  });

  it("keeps an unlinked property honest", async () => {
    vi.mocked(listProperties).mockResolvedValue(
      page([{ id: "prp-1", office_id: "of1", name: "Farmhouse", parcel_id: "SPAN-1" }]) as never,
    );
    vi.mocked(propertySite).mockResolvedValue({
      success: true, property_id: "prp-1", ref: "", parcel: { parcel_id: "SPAN-1" },
      terrain: null, soil: null, climate: null, plot_id: "", linked: false,
      site_note: "Save a GoodEarth plot to read terrain, soil, and climate for this ground.", errors: {},
    });
    vi.mocked(residenceStatus).mockResolvedValue({ success: true, linked: false });
    vi.mocked(propertyHomeStatus).mockResolvedValue({ success: true, property_id: "prp-1", linked: false });
    await openFolio("steward");
    expect(await screen.findByRole("cell", { name: "Farmhouse" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "View" }));
    expect(await screen.findByText("No home is linked to this residence yet.")).toBeInTheDocument();
    expect(screen.getByText("Save a GoodEarth plot to read terrain, soil, and climate for this ground.")).toBeInTheDocument();
  });

  it("names a credit error instead of calling a linked peer unavailable", async () => {
    vi.mocked(propertySite).mockRejectedValue(
      new FolioError("insufficient_balance", "Insufficient balance: 0 sats available, 5 required."),
    );
    vi.mocked(residenceStatus).mockRejectedValue(
      new FolioError("insufficient_balance", "Insufficient balance: 0 sats available, 5 required."),
    );
    vi.mocked(propertyHomeStatus).mockRejectedValue(
      new FolioError("insufficient_balance", "Insufficient balance: 0 sats available, 5 required."),
    );
    await openFolio("steward");
    expect(await screen.findByRole("cell", { name: "Primary Residence" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "View" }));
    expect((await screen.findAllByText(new RegExp(`GoodEarth plot ${PLOT_ID}`))).length).toBeGreaterThan(0);
    expect(await screen.findByText(new RegExp(`HomeData home ${HOME_ID}`))).toBeInTheDocument();
    expect(screen.getAllByText(/Not enough credits/).length).toBeGreaterThan(0);
    expect(screen.queryByText("GoodEarth is not available. Try later.")).not.toBeInTheDocument();
    expect(screen.queryByText("HomeData is not available. Try later.")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\{"success"/);
  });

  it("says a peer is unavailable only when that peer is actually down", async () => {
    vi.mocked(propertySite).mockRejectedValue(new FolioError("goodearth_unavailable", "GoodEarth is not available. Try later."));
    vi.mocked(residenceStatus).mockRejectedValue(new FolioError("homedata_unavailable", "HomeData is not available. Try later."));
    vi.mocked(propertyHomeStatus).mockRejectedValue(new FolioError("homedata_unavailable", "HomeData is not available. Try later."));
    await openFolio("steward");
    expect(await screen.findByRole("cell", { name: "Primary Residence" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "View" }));
    expect((await screen.findAllByText(new RegExp(`GoodEarth plot ${PLOT_ID}`))).length).toBeGreaterThan(0);
    expect(screen.getByText(/GoodEarth is not available/)).toBeInTheDocument();
    expect(await screen.findByText(new RegExp(`HomeData home ${HOME_ID}`))).toBeInTheDocument();
    expect(screen.getByText(/HomeData is not available/)).toBeInTheDocument();
  });
});
