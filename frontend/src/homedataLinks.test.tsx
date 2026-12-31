import { render, screen } from "@testing-library/react";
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

import { linkResidenceHome, listGoodEarthPlots, listMyHomes, residenceStatus, saveProperty } from "./lib/mcp.ts";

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
    expect(screen.getByText("No HomeData homes with a home.id for this npub yet.")).toBeInTheDocument();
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
    expect(screen.getByText("No HomeData homes with a home.id for this npub yet.")).toBeInTheDocument();
    const { container } = render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={() => undefined} />);
    expect(container.querySelector(".card-actions")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add home" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save property" })).toBeInTheDocument();
  });
});
