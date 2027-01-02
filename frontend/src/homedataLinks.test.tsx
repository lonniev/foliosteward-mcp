import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PropertyEditSheet } from "./components/PropertyEditSheet.tsx";
import { ResidenceCard } from "./components/ResidenceCard.tsx";
import { serviceLight } from "./components/ConnectedServices.tsx";
import type { SavedParcelProperty } from "./data/parcels.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    saveProperty: vi.fn(),
    saveDocument: vi.fn(),
    requestVaultTicket: vi.fn(),
    linkGoodEarthPlot: vi.fn(),
    linkResidenceHome: vi.fn(),
    linkPropertyStation: vi.fn(),
    residenceStatus: vi.fn(),
    listMyHomes: vi.fn(),
    propertyHomeStatus: vi.fn(),
    listGoodEarthPlots: vi.fn(),
  };
});

vi.mock("./components/PropertyPhoto.tsx", () => ({
  PropertyPhoto: () => <img alt="" src="/images/houses.jpg" />,
}));

vi.mock("@tollbooth-dpyc/web/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tollbooth-dpyc/web/react")>();
  return {
    ...actual,
    useAppShell: () => ({ session: { signedIn: true } }),
  };
});

import { FolioError, linkResidenceHome, listGoodEarthPlots, listMyHomes, residenceStatus, saveProperty, type HomeDevice } from "./lib/mcp.ts";

const row: SavedParcelProperty = {
  id: "prp-6e2a8d9aff3044dc",
  officeId: "of1",
  estate: "",
  name: "Primary Residence",
  address: "205 RIDGELINE ROAD",
  town: "Panton",
  county: "Addison County",
  state: "VT",
  parcel_id: "652-148-10253",
  acreage: 21.8,
  land_use: "R2",
  assessed_total: 774100,
  assessed_year: 2025,
  deed_book: "",
  deed_page: "",
  owner_name: "VANZANDT",
  geometry: null,
  provenance: [],
  field_sources: {},
  goodearth_plot_id: "",
  homedata_home_id: "home-main",
  homedata_homes: [
    { home_id: "home-main", label: "Main house" },
    { home_id: "home-barn", label: "Barn" },
  ],
  location: null,
};

beforeEach(() => {
  vi.mocked(residenceStatus).mockResolvedValue({
    success: true,
    linked: true,
    home_id: "home-main",
    home: "Main house",
    publishing: "live",
    publishing_label: "Live",
    homes: [
      { success: true, linked: true, home_id: "home-main", home: "Main house", label: "Main house", publishing: "live", publishing_label: "Live", summary: { devices: 4, reachable: 4, unreachable: 0, battery_low: 0 } },
      { success: true, linked: true, home_id: "home-barn", home: "Barn", label: "Barn", publishing: "late", publishing_label: "Stale", summary: { devices: 1, reachable: 0, unreachable: 1, battery_low: 1 } },
    ],
  });
  vi.mocked(listMyHomes).mockResolvedValue({ success: true, total: 0, limit: 20, offset: 0, rows: [], homes: [] });
  vi.mocked(listGoodEarthPlots).mockResolvedValue({ success: true, total: 0, limit: 50, offset: 0, rows: [] });
  vi.mocked(linkResidenceHome).mockResolvedValue({ success: true });
  vi.mocked(saveProperty).mockResolvedValue({
    success: true,
    property: {
      id: row.id,
      office_id: row.officeId,
      name: row.name,
      homedata_home_id: row.homedata_home_id,
      homedata_homes: row.homedata_homes,
    },
  } as never);
});

describe("HomeData many-to-many links", () => {
  it("lists each linked home with its own status and an Add chip path", async () => {
    render(<ResidenceCard propertyId={row.id} homeId={row.homedata_home_id} canLink />);
    expect(await screen.findByText("Main house")).toBeInTheDocument();
    expect(screen.getByText("Barn")).toBeInTheDocument();
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.getByText("Stale")).toBeInTheDocument();
    expect(screen.queryByText(/no homes for you/)).not.toBeInTheDocument();
  });

  it("offers only a home that is not linked yet, and never asks a connected patron to connect", async () => {
    vi.mocked(listMyHomes).mockResolvedValue({
      success: true, total: 3, limit: 20, offset: 0,
      rows: [{ home_id: "home-main", home: "Main house" }, { home_id: "home-barn", home: "Barn" }, { home_id: "home-shop", home: "Shop" }],
    });
    render(<ResidenceCard propertyId="prp-three" homeId={row.homedata_home_id} canLink />);
    const picker = await screen.findByLabelText("Add another home");
    expect(within(picker).getAllByRole("option").map((option) => option.textContent)).toEqual(["Choose a home", "Shop"]);
    expect(screen.queryByRole("button", { name: "Connect HomeData" })).not.toBeInTheDocument();
  });

  it("offers Connect where no home is linked and HomeData is not connected", async () => {
    vi.mocked(residenceStatus).mockResolvedValue({ success: true, linked: false });
    vi.mocked(listMyHomes).mockRejectedValue(new FolioError("homedata_connect", "Connect HomeData first."));
    render(<ResidenceCard propertyId="prp-new" canLink />);
    expect(await screen.findByRole("button", { name: "Connect HomeData" })).toBeInTheDocument();
  });

  it("shows each room with what its devices read, and a way into HomeData", async () => {
    const device = (name: string, room: string, readings: HomeDevice["readings"], extra: Partial<HomeDevice> = {}): HomeDevice =>
      ({ name, room, reachable: true, readings, ...extra });
    vi.mocked(residenceStatus).mockResolvedValue({
      success: true, linked: true, home: "Farmhouse", home_id: "home-main", role: "owner", publishing: "live", publishing_label: "Live",
      summary: {
        devices: 4, reachable: 3, unreachable: 1, battery_low: 0,
        ranges: { temperature: { min: 20, max: 20, unit: "°C", sensors: 1 } }, states: { motion: { active: 1, sensors: 1 } },
        rooms: [
          { name: "Office", devices: [
            device("OfficeTado", "Office", [{ kind: "temperature", value: 20, unit: "°C" }, { kind: "target_temperature", value: 21, unit: "°C" }, { kind: "heating", value: 1, unit: "" }], { type: "thermostat" }),
            device("Ceiling Light", "Office", [{ kind: "power", value: 1, unit: "" }, { kind: "brightness", value: 60, unit: "%" }], { type: "light" }),
            device("Motion Sensor", "Office", [{ kind: "motion", value: 1, unit: "" }]),
          ] },
          { name: "Greenhouse", devices: [device("Seed Trays", "Greenhouse", [], { reachable: false })] },
        ],
      },
    });
    render(<ResidenceCard propertyId="prp-rooms" homeId="home-main" canLink />);
    const office = await screen.findByRole("region", { name: "Office" });
    expect(office).toHaveTextContent(/Heating to (70|21)/);
    expect(office).toHaveTextContent("On, 60%");
    expect(office).toHaveTextContent("Motion SensorMotion");
    expect(screen.queryByRole("region", { name: "Greenhouse" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Not answering" })).toHaveTextContent("Seed Trays Greenhouse");
    expect(screen.getByRole("link", { name: /Open in HomeData/ })).toHaveAttribute("href", "https://homedata.tollbooth-dpyc.com/home");
  });

  it("keeps a repeatable HomeData field in the edit dialog", async () => {
    render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={() => undefined} />);
    expect(screen.getByLabelText("HomeData home")).toHaveValue("home-main");
    expect(screen.getByLabelText("HomeData home 2")).toHaveValue("home-barn");
    await userEvent.click(screen.getByRole("button", { name: "Add home" }));
    expect(screen.getByLabelText("HomeData home 3")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("HomeData home 3"), "home-shop");
    await userEvent.click(screen.getByRole("button", { name: "Save property" }));
    expect(linkResidenceHome).toHaveBeenCalledWith({
      homes: [
        { home_id: "home-main", label: "Main house" },
        { home_id: "home-barn", label: "Barn" },
        { home_id: "home-shop", label: "" },
      ],
      property_id: row.id,
    });
  });

  it("reports a NIP-05 mismatch in the office check light", () => {
    expect(serviceLight("HomeData", {
      linked: true, link: "home-data-agent@tollbooth-dpyc.org", npub: "", ok: true,
      mismatch: true, error: "HomeData agent key doesn't match its NIP-05.",
    }).text).toMatch(/doesn't match its NIP-05/);
  });

  it.each([390, 768, 1024])("keeps HomeData actions usable at %ipx", async (width) => {
    window.innerWidth = width;
    render(<ResidenceCard propertyId={row.id} homeId={row.homedata_home_id} canLink />);
    expect(await screen.findByText("Main house")).toBeInTheDocument();
    const { container } = render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={() => undefined} />);
    expect(container.querySelector(".card-actions")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add home" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save property" })).toBeInTheDocument();
  });
});
