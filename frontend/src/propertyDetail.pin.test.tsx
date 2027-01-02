import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { ALMANAC } from "./data/weather.fixture.ts";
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
    listTasks: vi.fn(),
    listZones: vi.fn(),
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

vi.mock("./office.tsx", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./office.tsx")>()),
  useOffice: () => ({ officeRole: () => "steward", offices: [], scope: "of1", crossOffice: false }),
}));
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
  FolioError,
  budgetSummary,
  listBookings,
  listCommissions,
  listDocuments,
  listSops,
  listStakeholders,
  listTasks,
  listValuations,
  listZones,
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
  vi.mocked(listTasks).mockResolvedValue(emptyPage() as never);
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
  it("shows four figures at a glance, and the boundary behind Land", async () => {
    render(<PropertyCard row={residence()} canLocate onChange={() => undefined} />);
    expect(await screen.findByRole("heading", { name: "Primary Residence" })).toBeInTheDocument();
    expect(screen.getAllByText("$774,100").length).toBeGreaterThan(0);
    expect(screen.queryByText("774100")).not.toBeInTheDocument();
    expect((await screen.findAllByText("30.32 inHg")).length).toBeGreaterThan(0);
    expect(await screen.findByText(/Well drained/)).toBeInTheDocument();
    expect(screen.queryByText("surveyed")).not.toBeInTheDocument();
    expect(screen.queryByText("Read")).not.toBeInTheDocument();
    expect((await screen.findAllByText(/25/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Home").length).toBe(1);
    expect(screen.queryByText("HomeData silent")).not.toBeInTheDocument();
    expect(screen.queryByText(/No snapshots yet/)).not.toBeInTheDocument();
    expect(screen.queryByText("No files on this record yet.")).not.toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "At a glance" })).getAllByRole("button")).toHaveLength(4);
    await userEvent.click(screen.getByRole("button", { name: /^Land/ }));
    expect(await screen.findByText("S 71°34' W")).toBeInTheDocument();
    expect(screen.getByText("412.8 ft")).toBeInTheDocument();
  });

  it("names the place first, then says where it is in one line", async () => {
    render(<PropertyCard row={residence()} canLocate onChange={() => undefined} />);
    const name = await screen.findByRole("heading", { name: "Primary Residence" });
    expect(name.nextElementSibling).toHaveTextContent("205 Ridgeline Road, Panton, VT · Addison County");
    expect(name.previousElementSibling).toBeNull();
    expect(screen.queryByText("#Property")).not.toBeInTheDocument();
  });

  it("keeps each collection behind a named chiclet with its own (i), and never says Load", async () => {
    render(<PropertyCard row={residence()} canLocate onChange={() => undefined} />);
    const shelf = await screen.findByRole("group", { name: "Kept with Primary Residence" });
    for (const name of ["People", "Files", "SOPs", "Commissions", "Budgets", "Records"]) {
      expect(within(shelf).getByRole("button", { name })).toBeInTheDocument();
      expect(within(shelf).getByRole("button", { name: `About ${name}` })).toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: /^Load/ })).not.toBeInTheDocument();
    await userEvent.click(within(shelf).getByRole("button", { name: "About SOPs" }));
    expect(await screen.findByText(/Standard Operating Procedures/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows today's forecast when no station reports, and opens the full dashboard", async () => {
    vi.mocked(propertyWeather).mockResolvedValue({ success: true, readings: [] });
    vi.mocked(propertySite).mockResolvedValue({
      success: true, property_id: "prp-calm", ref: "", parcel: null, terrain: null, soil: null, climate: ALMANAC,
      plot_id: "map-mtgjwprp", linked: true, errors: {},
    });
    render(<PropertyCard row={residence({ id: "prp-calm" })} canLocate onChange={() => undefined} />);
    const tile = await screen.findByRole("button", { name: /^Weather.*High .*low /s });
    await userEvent.click(tile);
    const dialog = await screen.findByRole("dialog", { name: "Weather" });
    expect(within(dialog).getByRole("region", { name: "Forecast" })).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: /Open in GoodEarth/ })).toBeInTheDocument();
  });

  it("names the next Task, lists this property's and its zones', and starts a new one on it", async () => {
    const task = (id: string, title: string, subject_ref: string, extra = {}) =>
      ({ id, office_id: "of2", title, subject_ref, status: "open", ...extra });
    const at = (kind: string, id: string) => `folio://office/of2/${kind}/${id}`;
    const rows = [
      task("t1", "Oil the gate", at("property", "prp-primary")),
      task("t2", "Clear the fallen tree", at("property", "prp-primary"), { due: "2020-01-03", assignee: "Lonnie" }),
      task("t3", "Prune the orchard", at("zone", "z1"), { subject: "Orchard", due: "2097-03-01" }),
      task("t4", "Wax the car", at("asset", "car")),
      task("t5", "Rake the far field", at("zone", "z2")),
      task("t6", "Sweep the flue", at("property", "prp-primary"), { status: "done", completed_on: "2026-11-02" }),
    ];
    vi.mocked(listTasks).mockResolvedValue({ ...emptyPage(), total: rows.length, rows } as never);
    vi.mocked(listZones).mockResolvedValue({ ...emptyPage(), total: 2, rows: [
      { id: "z1", office_id: "of2", property_id: "prp-primary", name: "Orchard" },
      { id: "z2", office_id: "of2", property_id: "prp-other", name: "Far field" },
    ] } as never);
    render(<MemoryRouter><PropertyCard row={residence({ officeId: "of2" })} canLocate onChange={() => undefined} /></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: /^Tasks.*Clear the fallen tree, was due.*3 to do/ }));
    const dialog = await screen.findByRole("dialog", { name: "Tasks" });
    const titles = within(dialog).getAllByRole("listitem").map((row) => within(row).getByRole("button").textContent);
    expect(titles).toEqual(["Clear the fallen tree", "Prune the orchard", "Oil the gate", "Sweep the flue"]);
    await userEvent.click(within(dialog).getByRole("button", { name: "New Task" }));
    expect((await screen.findAllByText("Primary Residence", { selector: "[role=dialog] *" })).length).toBeGreaterThan(0);
  });

  it("says the Land figure is waiting on GoodEarth credits, and where to add them", async () => {
    vi.mocked(propertySite).mockResolvedValue({
      success: true, property_id: "prp-dry", ref: "", parcel: null, terrain: null, soil: null, climate: null,
      plot_id: "map-mtgjwprp", linked: true, site_code: "insufficient_balance",
      errors: { terrain: "Needs funding.", soil: "Needs funding.", climate: "Needs funding." },
    });
    render(<MemoryRouter><PropertyCard row={residence({ id: "prp-dry" })} canLocate onChange={() => undefined} /></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: /^Land.*Add GoodEarth credits/ }));
    const dialog = await screen.findByRole("dialog", { name: "Land" });
    expect(within(dialog).getByRole("link", { name: /Add GoodEarth credits/ })).toHaveAttribute("href", expect.stringContaining("goodearth"));
    const before = vi.mocked(propertySite).mock.calls.length;
    await userEvent.click(within(dialog).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(vi.mocked(propertySite).mock.calls.length).toBe(before + 1));
  });

  it("asks only for this property's SOPs", async () => {
    render(<MemoryRouter><PropertyCard row={residence()} canLocate onChange={() => undefined} /></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: "SOPs" }));
    expect(await screen.findByRole("dialog", { name: "SOPs" })).toBeInTheDocument();
    expect(listSops).toHaveBeenCalledWith("of1", expect.objectContaining({ subject_ref: expect.stringContaining("prp-primary") }));
  });

  it("says why a collection could not be read, rather than showing nothing", async () => {
    vi.mocked(listDocuments).mockRejectedValue(new FolioError("insufficient_balance", "Insufficient balance."));
    render(<MemoryRouter><PropertyCard row={residence({ id: "prp-broke" })} canLocate onChange={() => undefined} /></MemoryRouter>);
    await userEvent.click(await screen.findByRole("button", { name: "Files" }));
    expect(await within(await screen.findByRole("dialog", { name: "Files" })).findByRole("alert")).toHaveTextContent(/credits/);
  });
});
