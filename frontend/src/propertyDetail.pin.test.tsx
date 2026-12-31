import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PropertyCard } from "./components/PropertyCard.tsx";
import type { SavedParcelProperty } from "./data/parcels.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    listStakeholders: vi.fn(),
    listBookings: vi.fn(),
    listValuations: vi.fn(),
    listSops: vi.fn(),
    budgetSummary: vi.fn(),
    listDocuments: vi.fn(),
    listCommissions: vi.fn(),
    propertySite: vi.fn(),
    propertyWeather: vi.fn(),
    residenceStatus: vi.fn(),
    propertyHomeStatus: vi.fn(),
    locateProperty: vi.fn(),
  };
});

vi.mock("./components/LocationMap.tsx", () => ({ LocationMap: () => <div>Property map</div> }));
vi.mock("./components/ParcelOutline.tsx", () => ({ ParcelOutline: () => <div>Parcel outline</div> }));

vi.mock("@tollbooth-dpyc/web/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tollbooth-dpyc/web/react")>();
  return {
    ...actual,
    useAppShell: () => ({ session: { signedIn: true } }),
  };
});

import {
  budgetSummary,
  listBookings,
  listCommissions,
  listDocuments,
  listSops,
  listStakeholders,
  listValuations,
  propertyHomeStatus,
  propertySite,
  propertyWeather,
  residenceStatus,
} from "./lib/mcp.ts";

const emptyPage = () => ({ success: true, total: 0, limit: 20, offset: 0, rows: [] });

const BOUNDARY =
  "Primary Residence, 205 Ridgeline Road, Panton, VT — Vermont VCGI parcel SPAN 652-148-10253.\n" +
  "Beginning at the southeast corner, thence clockwise (true north):\n" +
  "1. S 71°34' W (azimuth 251.6°), 412.8 ft along the south line to the southwest corner;\n" +
  "2. N 7°14' E (azimuth 7.2°), 734.4 ft along the west line;\n" +
  "Perimeter 3,017.1 ft (919.5 m); area 21.43 acres.";

const residence = (extra: Partial<SavedParcelProperty> = {}): SavedParcelProperty => ({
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
  boundary_description: BOUNDARY,
  notes: "2025 Vermont VCGI grand list assessment.",
  ...extra,
});

beforeEach(() => {
  vi.mocked(listStakeholders).mockResolvedValue(emptyPage() as never);
  vi.mocked(listBookings).mockResolvedValue(emptyPage() as never);
  vi.mocked(listValuations).mockResolvedValue(emptyPage() as never);
  vi.mocked(listSops).mockResolvedValue(emptyPage() as never);
  vi.mocked(budgetSummary).mockResolvedValue({
    success: true, office_id: "of1", fiscal_year: 2026, rows: [],
    total: { category: "total", budgeted: 0, paid: 0, pending: 0, planned: 0, remaining: 0, variance_usd: 0, variance_pct: null },
  } as never);
  vi.mocked(listDocuments).mockResolvedValue({ ...emptyPage(), vault_ready: true, folders: [] } as never);
  vi.mocked(listCommissions).mockResolvedValue(emptyPage() as never);
  vi.mocked(propertyWeather).mockResolvedValue({
    success: true,
    property_id: "prp-primary",
    station: { station_id: "station-1", name: "TheDell" },
    readings: [{ sensor_kind: "pressure", quantity: 1026.855, unit: "hPa" }],
  });
  vi.mocked(propertySite).mockResolvedValue({
    success: true,
    property_id: "prp-primary",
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
    property_id: "prp-primary",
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
});

describe("property detail layout", () => {
  it("shows currency, one Home tile, weather pressure, site data, and empty chips", async () => {
    render(<PropertyCard row={residence()} canLocate onChange={() => undefined} />);
    expect(await screen.findByRole("heading", { name: "Primary Residence" })).toBeInTheDocument();
    expect(screen.getAllByText("$774,100").length).toBeGreaterThan(0);
    expect(screen.queryByText("774100")).not.toBeInTheDocument();
    expect((await screen.findAllByText("1026.855 hPa")).length).toBeGreaterThan(0);
    expect(await screen.findByText(/Well drained/)).toBeInTheDocument();
    expect(screen.queryByText("surveyed")).not.toBeInTheDocument();
    expect(screen.queryByText("Read")).not.toBeInTheDocument();
    expect((await screen.findAllByText(/25/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Home").length).toBe(1);
    expect(screen.queryByText("HomeData silent")).not.toBeInTheDocument();
    expect(screen.queryByText(/No snapshots yet/)).not.toBeInTheDocument();
    expect(screen.queryByText("No files on this record yet.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load files" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load SOPs" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load commissions" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Boundary/ }));
    expect(await screen.findByText("S 71°34' W")).toBeInTheDocument();
    expect(screen.getByText("412.8 ft")).toBeInTheDocument();
  });
});
