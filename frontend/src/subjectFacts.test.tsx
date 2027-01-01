import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PropertyCard } from "./components/PropertyCard.tsx";
import { SubjectFacts } from "./components/SubjectFacts.tsx";
import { FolioError } from "./lib/mcp.ts";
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

vi.mock("./components/PropertySite.tsx", () => ({ PropertySite: () => null }));
vi.mock("./components/PropertyWeather.tsx", () => ({ PropertyWeather: () => null }));
vi.mock("./components/ResidenceCard.tsx", () => ({ ResidenceCard: () => null }));
vi.mock("./components/CommissionsPanel.tsx", () => ({ CommissionsPanel: () => null }));
vi.mock("./components/HomeDataBadge.tsx", () => ({ HomeDataBadge: () => null }));
vi.mock("./components/ParcelOutline.tsx", () => ({ ParcelOutline: () => null }));
vi.mock("./components/LocationMap.tsx", () => ({ LocationMap: () => null }));
vi.mock("@tollbooth-dpyc/web/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tollbooth-dpyc/web/react")>();
  return { ...actual, useAppShell: () => ({ session: { signedIn: true } }) };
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

const property = (extra: Partial<SavedParcelProperty> = {}): SavedParcelProperty => ({
  id: "prp-1",
  officeId: "of1",
  estate: "",
  name: "North pasture barn",
  address: "12 Town Hill Rd",
  town: "Middlebury",
  county: "Addison County",
  state: "VT",
  parcel_id: "VT-1",
  acreage: 12.5,
  land_use: "Barn",
  assessed_total: 234200,
  assessed_year: 2025,
  deed_book: "318",
  deed_page: "44",
  owner_name: "VanZandt Family",
  geometry: null,
  provenance: [],
  field_sources: {},
  goodearth_plot_id: "",
  location: null,
  homedata_home_id: "",
  ...extra,
});

beforeEach(() => {
  vi.mocked(listStakeholders).mockReset();
  vi.mocked(listBookings).mockReset();
  vi.mocked(listValuations).mockReset();
  vi.mocked(listSops).mockResolvedValue(emptyPage() as never);
  vi.mocked(budgetSummary).mockResolvedValue({
    success: true, office_id: "of1", fiscal_year: 2026, rows: [],
    total: { category: "total", budgeted: 0, paid: 0, pending: 0, planned: 0, remaining: 0, variance_usd: 0, variance_pct: null },
  } as never);
  vi.mocked(listDocuments).mockResolvedValue({ ...emptyPage(), vault_ready: true, folders: [] } as never);
  vi.mocked(listCommissions).mockResolvedValue(emptyPage() as never);
  vi.mocked(propertySite).mockResolvedValue({
    success: true, property_id: "prp-1", ref: "", parcel: null, terrain: null, soil: null, climate: null, errors: {},
  });
  vi.mocked(propertyWeather).mockResolvedValue({ success: true, readings: [] });
  vi.mocked(residenceStatus).mockResolvedValue({ success: true, linked: false });
  vi.mocked(propertyHomeStatus).mockResolvedValue({ success: true, property_id: "prp-1", linked: false });
});

describe("subject facts", () => {
  it("shows value, cash flow, stakeholders, and upcoming stays", async () => {
    vi.mocked(listStakeholders).mockResolvedValue({
      ...emptyPage(),
      total: 1,
      rows: [{ id: "stk-1", office_id: "of1", subject_ref: "folio://office/of1/property/prp-1", name: "Ada Owner", role: "owner", ownership_pct: 60, status: "active" }],
    });
    vi.mocked(listBookings).mockResolvedValue({
      ...emptyPage(),
      total: 1,
      rows: [{ id: "bkg-1", office_id: "of1", subject_ref: "folio://office/of1/property/prp-1", starts_on: "2027-06-01", ends_on: "2027-06-10", holder_name: "Family", kind: "family_stay", status: "confirmed" }],
    });
    vi.mocked(listValuations).mockResolvedValue({ ...emptyPage(), total: 2, rows: [] });
    render(
      <SubjectFacts
        officeId="of1"
        kind="property"
        id="prp-1"
        economics={{ estimated_value_usd: 1250000, monthly_income_usd: 4200, monthly_carrying_cost_usd: 1800 }}
      />,
    );
    expect(await screen.findByText("Ada Owner · owner")).toBeInTheDocument();
    expect(screen.getByText("$1,250,000")).toBeInTheDocument();
    expect(screen.getByText("$2,400")).toBeInTheDocument();
    expect(await screen.findByText("Family · confirmed")).toBeInTheDocument();
    expect(screen.getByText("2027-06-01 – 2027-06-10")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Book" })).toBeInTheDocument();
    expect(screen.getByText("60%")).toBeInTheDocument();
  });

  it("keeps the property card when the new tools have no price yet", async () => {
    const unpriced = new FolioError("tool_not_priced", "Tool 'foliosteward_list_stakeholders' is not yet in the pricing model.");
    vi.mocked(listStakeholders).mockRejectedValue(unpriced);
    vi.mocked(listBookings).mockRejectedValue(unpriced);
    vi.mocked(listValuations).mockRejectedValue(unpriced);
    render(<PropertyCard row={property({ estimated_value_usd: 500000 })} canLocate={false} onChange={() => undefined} />);
    expect(await screen.findByRole("heading", { name: "North pasture barn" })).toBeInTheDocument();
    expect(screen.getAllByText("$500,000").length).toBeGreaterThan(0);
    expect(screen.queryByText("Stakeholders")).not.toBeInTheDocument();
    expect(screen.queryByText(/Can't reach/)).not.toBeInTheDocument();
  });

  it("shows boundary description and notes when the property has them", async () => {
    vi.mocked(listStakeholders).mockResolvedValue(emptyPage());
    vi.mocked(listBookings).mockResolvedValue(emptyPage());
    vi.mocked(listValuations).mockResolvedValue(emptyPage());
    render(
      <PropertyCard
        row={property({
          boundary_description: "From the stone wall at the lane, clockwise around the paddock and back to the gate.",
          notes: "Primary residence of the VanZandt family.",
        })}
        canLocate={false}
        onChange={() => undefined}
      />,
    );
    await userEvent.click(document.querySelector('[data-tile="site"]') as HTMLElement);
    expect(await screen.findByText("Boundary")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await userEvent.click(screen.getByRole("button", { name: "Records" }));
    expect(screen.getByText("Notes")).toBeInTheDocument();
    expect(screen.getByText("Primary residence of the VanZandt family.")).toBeInTheDocument();
  });

  it("hides boundary and notes when they are empty", async () => {
    vi.mocked(listStakeholders).mockResolvedValue(emptyPage());
    vi.mocked(listBookings).mockResolvedValue(emptyPage());
    vi.mocked(listValuations).mockResolvedValue(emptyPage());
    render(<PropertyCard row={property()} canLocate={false} onChange={() => undefined} />);
    expect(await screen.findByRole("heading", { name: "North pasture barn" })).toBeInTheDocument();
    await userEvent.click(document.querySelector('[data-tile="site"]') as HTMLElement);
    expect(screen.queryByText("Boundary")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await userEvent.click(screen.getByRole("button", { name: "Records" }));
    expect(screen.queryByText("Notes")).not.toBeInTheDocument();
  });
});
