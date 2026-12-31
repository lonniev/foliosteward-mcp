import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { generateSecretKey, getPublicKey, nip19 } from "nostr-tools";
import { setSessionNsec, setStoredNpub } from "@tollbooth-dpyc/web";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App.tsx";
import { setPriceModelForTest } from "./lib/usePriceSignals.ts";
import type { SavedParcelProperty } from "./data/parcels.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listOffices: vi.fn(),
    listAssets: vi.fn(),
    listProperties: vi.fn(),
    listStaff: vi.fn(),
    listDispatches: vi.fn(),
    listWorkOrders: vi.fn(),
    listSops: vi.fn(),
    listBudgets: vi.fn(),
    listOfficeMembers: vi.fn(),
    listPendingOfficeInvites: vi.fn(),
    getOfficeServices: vi.fn(),
    getProperty: vi.fn(),
    checkOfficeServices: vi.fn(),
    propertyWeather: vi.fn(),
    propertySite: vi.fn(),
    residenceStatus: vi.fn(),
    propertyHomeStatus: vi.fn(),
    listStakeholders: vi.fn(),
    listValuations: vi.fn(),
    listBookings: vi.fn(),
    listDocuments: vi.fn(),
    listCommissions: vi.fn(),
    budgetSummary: vi.fn(),
    listMyHomes: vi.fn(),
  };
});

vi.mock("./components/LocationMap.tsx", () => ({ LocationMap: () => <div>Property map</div> }));
vi.mock("./components/ParcelOutline.tsx", () => ({ ParcelOutline: () => <div>Parcel outline</div> }));

import {
  budgetSummary,
  checkOfficeServices,
  getOfficeServices,
  getProperty,
  listAssets,
  listBookings,
  listBudgets,
  listCommissions,
  listDispatches,
  listDocuments,
  listMyHomes,
  listOffices,
  listPendingOfficeInvites,
  listProperties,
  listSops,
  listStaff,
  listStakeholders,
  listValuations,
  listWorkOrders,
  propertyHomeStatus,
  propertySite,
  propertyWeather,
  residenceStatus,
} from "./lib/mcp.ts";

const emptyPage = () => ({ success: true, total: 0, limit: 20, offset: 0, rows: [] });

const PRIMARY: SavedParcelProperty = {
  id: "prp-primary",
  officeId: "of1",
  estate: "",
  name: "Primary Residence",
  address: "205 RIDGELINE ROAD",
  town: "Panton",
  county: "Addison County",
  state: "VT",
  parcel_id: "652-148-10253",
  acreage: 21.3,
  land_use: "Residential",
  assessed_total: 774100,
  assessed_year: 2025,
  deed_book: "318",
  deed_page: "44",
  owner_name: "VANZANDT R LONNIE L",
  geometry: { type: "Polygon", coordinates: [[[-73.35, 44.13], [-73.34, 44.13], [-73.34, 44.14], [-73.35, 44.13]]] },
  provenance: [],
  field_sources: {},
  goodearth_plot_id: "map-mtgjwprp",
  location: { lat: 44.13697, lon: -73.35576, source: "GoodEarth" },
  homedata_home_id: "home-1",
  notes: "2025 Vermont VCGI grand list assessment.",
};

function signInForTest() {
  const secret = generateSecretKey();
  setSessionNsec(nip19.nsecEncode(secret));
  setStoredNpub(nip19.npubEncode(getPublicKey(secret)));
}

const PAID = {
  listOffices,
  listAssets,
  listProperties,
  listStaff,
  listDispatches,
  listWorkOrders,
  listSops,
  listBudgets,
  listPendingOfficeInvites,
  getOfficeServices,
  getProperty,
  checkOfficeServices,
  propertyWeather,
  propertySite,
  residenceStatus,
  propertyHomeStatus,
  listStakeholders,
  listValuations,
  listBookings,
  listDocuments,
  listCommissions,
  budgetSummary,
  listMyHomes,
} as const;

function paidCallCount(): number {
  return Object.values(PAID).reduce((sum, fn) => sum + vi.mocked(fn).mock.calls.length, 0);
}

function paidBreakdown(): Record<string, number> {
  return Object.fromEntries(
    Object.entries(PAID)
      .map(([name, fn]) => [name, vi.mocked(fn).mock.calls.length])
      .filter(([, count]) => Number(count) > 0),
  );
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("foliosteward:office", "of1");
  setPriceModelForTest({
    status: "ok",
    tools: [
      "list_family_offices",
      "list_properties",
      "list_assets",
      "list_work_orders",
      "list_staff",
      "list_dispatches",
      "get_office_services",
      "get_property",
      "property_weather",
      "property_site",
      "residence_status",
    ].map((name) => ({
      tool_id: name,
      tool_name: `foliosteward_${name}`,
      price_sats: 5,
      category: "read",
      intent: "",
      priced: true,
    })),
  });
  for (const fn of Object.values(PAID)) vi.mocked(fn).mockClear();
  vi.mocked(listOffices).mockResolvedValue({
    success: true,
    total: 1,
    limit: 20,
    offset: 0,
    rows: [{ id: "of1", name: "VanZandt Family Estate", short: "VanZandt", principal: "Lonnie", place: "Vermont", your_roles: ["principal"] }],
  });
  vi.mocked(listAssets).mockResolvedValue(emptyPage() as never);
  vi.mocked(listProperties).mockResolvedValue({
    ...emptyPage(),
    total: 1,
    rows: [{
      id: PRIMARY.id,
      office_id: PRIMARY.officeId,
      name: PRIMARY.name,
      address: PRIMARY.address,
      town: PRIMARY.town,
      state: PRIMARY.state,
      parcel_id: PRIMARY.parcel_id,
      acreage: PRIMARY.acreage,
      assessed_total: PRIMARY.assessed_total,
      goodearth_plot_id: PRIMARY.goodearth_plot_id,
      homedata_home_id: PRIMARY.homedata_home_id,
    }],
  } as never);
  vi.mocked(listStaff).mockResolvedValue(emptyPage() as never);
  vi.mocked(listDispatches).mockResolvedValue(emptyPage() as never);
  vi.mocked(listWorkOrders).mockResolvedValue(emptyPage() as never);
  vi.mocked(listSops).mockResolvedValue(emptyPage() as never);
  vi.mocked(listBudgets).mockResolvedValue(emptyPage() as never);
  vi.mocked(listPendingOfficeInvites).mockResolvedValue(emptyPage() as never);
  vi.mocked(getProperty).mockResolvedValue({
    id: PRIMARY.id,
    office_id: PRIMARY.officeId,
    name: PRIMARY.name,
    address: PRIMARY.address,
    town: PRIMARY.town,
    state: PRIMARY.state,
    parcel_id: PRIMARY.parcel_id,
    acreage: PRIMARY.acreage,
    assessed_total: PRIMARY.assessed_total,
    goodearth_plot_id: PRIMARY.goodearth_plot_id,
    homedata_home_id: PRIMARY.homedata_home_id,
    notes: PRIMARY.notes,
  } as never);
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
  vi.mocked(propertyWeather).mockResolvedValue({
    success: true,
    property_id: PRIMARY.id,
    station: { station_id: "station-1", name: "TheDell" },
    readings: [{ sensor_kind: "pressure", quantity: 1026.855, unit: "hPa" }],
  });
  vi.mocked(propertySite).mockResolvedValue({
    success: true,
    property_id: PRIMARY.id,
    ref: "folio://office/of1/property/prp-primary",
    parcel: { parcel_id: "652-148-10253", acreage: 21.3 },
    terrain: { elevation_m: { value: 112.5 } },
    soil: { coverage: "surveyed", column: { drainage_class: { value: "Well drained" } } },
    climate: { temperature: { now: 4.2, unit: "°C" } },
    plot_id: "map-mtgjwprp",
    linked: true,
    errors: {},
  });
  vi.mocked(residenceStatus).mockResolvedValue({
    success: true,
    linked: true,
    home: "Nadie and Lonnie's Home",
    home_id: "home-1",
    role: "owner",
    publishing: "silent",
    publishing_label: "Silent",
    last_snapshot_at: "2026-12-30T19:53:00Z",
    summary: { devices: 31, reachable: 25, unreachable: 6, battery_low: 0 },
  });
  vi.mocked(propertyHomeStatus).mockResolvedValue({
    success: true,
    property_id: PRIMARY.id,
    linked: true,
    home_id: "home-1",
    presence: { state: "silent", last_seen: "", snapshots: 0, typical_gap_seconds: null, relays: [], note: "" },
    summary: {
      home: "Nadie and Lonnie's Home",
      taken_at: "2026-12-30T19:53:00Z",
      devices: 31,
      reachable: 25,
      unreachable: 6,
      low_battery: 0,
      sensors: [],
    },
  });
  vi.mocked(listStakeholders).mockResolvedValue(emptyPage() as never);
  vi.mocked(listValuations).mockResolvedValue(emptyPage() as never);
  vi.mocked(listBookings).mockResolvedValue(emptyPage() as never);
  vi.mocked(listDocuments).mockResolvedValue({ ...emptyPage(), vault_ready: true, folders: [] } as never);
  vi.mocked(listCommissions).mockResolvedValue(emptyPage() as never);
  vi.mocked(budgetSummary).mockResolvedValue({
    success: true, office_id: "of1", fiscal_year: 2026, rows: [],
    total: { category: "total", budgeted: 0, paid: 0, pending: 0, planned: 0, remaining: 0, variance_usd: 0, variance_pct: null },
  } as never);
  vi.mocked(listMyHomes).mockResolvedValue({ ...emptyPage(), homes: [] } as never);
});

describe("paid folio calls after the fetch cleanup", () => {
  it("counts a cold Principal Folio load", async () => {
    signInForTest();
    window.history.pushState({}, "", "/");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Properties" })).toBeInTheDocument();
    expect(paidCallCount()).toBe(0);
    await userEvent.click(await screen.findByRole("button", { name: "Load offices" }));
    await userEvent.click(await screen.findByRole("button", { name: "Load properties" }));
    expect(await screen.findByText("Primary Residence")).toBeInTheDocument();
    const breakdown = paidBreakdown();
    expect(breakdown.listOffices).toBe(1);
    expect(breakdown.listProperties).toBe(1);
    expect(breakdown.listAssets).toBe(1);
    expect(breakdown.listWorkOrders).toBeUndefined();
    expect(breakdown.listSops).toBeUndefined();
    expect(breakdown.listBudgets).toBeUndefined();
    expect(paidCallCount()).toBe(3);
  });

  it("counts a cold Steward Folio load", async () => {
    signInForTest();
    window.history.pushState({}, "", "/?lens=steward");
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "Properties" })).toBeInTheDocument();
    expect(paidCallCount()).toBe(0);
    await userEvent.click(await screen.findByRole("button", { name: "Load offices" }));
    await userEvent.click(await screen.findByRole("button", { name: "Load properties" }));
    expect(await screen.findByRole("cell", { name: /Primary Residence/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Connected services" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Office services" })).not.toBeInTheDocument();
    const breakdown = paidBreakdown();
    expect(breakdown.listOffices).toBe(1);
    expect(breakdown.listProperties).toBe(1);
    expect(breakdown.listAssets).toBe(1);
    expect(breakdown.getOfficeServices).toBeUndefined();
    expect(breakdown.checkOfficeServices).toBeUndefined();
    expect(paidCallCount()).toBe(3);
  });

  it("does not reload holdings lists when the lens switches", async () => {
    signInForTest();
    window.history.pushState({}, "", "/");
    const user = userEvent.setup();
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Load offices" }));
    await userEvent.click(await screen.findByRole("button", { name: "Load properties" }));
    expect(await screen.findByText("Primary Residence")).toBeInTheDocument();
    const before = vi.mocked(listProperties).mock.calls.length;
    await user.click(screen.getByRole("button", { name: "Steward" }));
    expect(await screen.findByRole("cell", { name: /Primary Residence/ })).toBeInTheDocument();
    expect(vi.mocked(listProperties).mock.calls.length).toBe(before);
  });

  it("counts opening Primary Residence property detail", async () => {
    signInForTest();
    window.history.pushState({}, "", "/?lens=steward");
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Load offices" }));
    await user.click(await screen.findByRole("button", { name: "Load properties" }));
    expect(await screen.findByRole("cell", { name: /Primary Residence/ })).toBeInTheDocument();
    for (const fn of Object.values(PAID)) vi.mocked(fn).mockClear();
    await user.click(await screen.findByRole("button", { name: "View" }));
    expect(await screen.findByRole("heading", { name: "Primary Residence" })).toBeInTheDocument();
    expect((await screen.findAllByText("1026.855 hPa")).length).toBeGreaterThan(0);
    expect(await screen.findByText(/Well drained/)).toBeInTheDocument();
    const breakdown = paidBreakdown();
    expect(breakdown.getProperty).toBe(1);
    expect(breakdown.propertyWeather).toBe(1);
    expect(breakdown.propertySite).toBe(1);
    expect(breakdown.residenceStatus).toBe(1);
    expect(breakdown.propertyHomeStatus).toBeUndefined();
    expect(breakdown.listStakeholders).toBeUndefined();
    expect(breakdown.listValuations).toBeUndefined();
    expect(breakdown.listBookings).toBeUndefined();
    expect(breakdown.listSops).toBeUndefined();
    expect(breakdown.budgetSummary).toBeUndefined();
    expect(breakdown.listCommissions).toBeUndefined();
    expect(paidCallCount()).toBe(Object.values(breakdown).reduce((sum, n) => sum + n, 0));
    expect(paidCallCount()).toBe(4);
  });

  it("does not refetch site or weather when those tiles open", async () => {
    signInForTest();
    window.history.pushState({}, "", "/?lens=steward");
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Load offices" }));
    await user.click(await screen.findByRole("button", { name: "Load properties" }));
    expect(await screen.findByRole("cell", { name: /Primary Residence/ })).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "View" }));
    expect(await screen.findByText(/Well drained/)).toBeInTheDocument();
    await user.click(document.querySelector('[data-tile="site"]') as HTMLElement);
    const siteDialog = await screen.findByRole("dialog", { name: "Site" });
    expect(vi.mocked(propertySite).mock.calls.length).toBe(1);
    await user.click(within(siteDialog).getByRole("button", { name: "Close" }));
    await user.click(document.querySelector('[data-tile="weather"]') as HTMLElement);
    expect(await screen.findByRole("dialog", { name: "Weather" })).toBeInTheDocument();
    expect(vi.mocked(propertyWeather).mock.calls.length).toBe(1);
  });
});
