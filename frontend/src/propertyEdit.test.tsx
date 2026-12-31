import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PropertyEditSheet } from "./components/PropertyEditSheet.tsx";
import type { SavedParcelProperty } from "./data/parcels.ts";

vi.mock("./lib/mcp.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/mcp.ts")>();
  return {
    ...actual,
    saveProperty: vi.fn(),
    saveDocument: vi.fn(),
    linkGoodEarthPlot: vi.fn(),
    linkResidenceHome: vi.fn(),
    linkPropertyStation: vi.fn(),
  };
});

vi.mock("./lib/vault.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/vault.ts")>();
  return { ...actual, uploadVaultFile: vi.fn() };
});

vi.mock("./components/PropertyPhoto.tsx", () => ({
  PropertyPhoto: () => <img alt="" src="/images/houses.jpg" />,
}));

import { saveDocument, saveProperty } from "./lib/mcp.ts";
import { uploadVaultFile } from "./lib/vault.ts";

const row: SavedParcelProperty = {
  id: "prp-1",
  officeId: "of1",
  estate: "",
  name: "Primary Residence",
  address: "205 RIDGELINE ROAD",
  town: "Panton",
  county: "Addison County",
  state: "VT",
  parcel_id: "652-148-10253",
  acreage: 21.3,
  assessed_total: 774100,
  assessed_year: 2025,
  owner_name: "VANZANDT",
  geometry: null,
  provenance: [],
  field_sources: {},
  land_use: "Residential",
  deed_book: "318",
  deed_page: "44",
  goodearth_plot_id: "",
  homedata_home_id: "",
  location: { lat: 44.13697, lon: -73.35576, source: "GoodEarth" },
  boundary_description: "1. S 71°34' W (azimuth 251.6°), 412.8 ft along the south line;",
  notes: "Grand list.",
};

beforeEach(() => {
  vi.mocked(saveProperty).mockResolvedValue({
    success: true,
    property: { id: "prp-1", office_id: "of1", name: "Primary Residence", assessed_total: 774100 },
  } as never);
  vi.mocked(saveDocument).mockResolvedValue({
    success: true,
    document: { id: "doc-1", office_id: "of1", filename: "front.jpg", title: "photo", category: "photo", folder_path: "/Properties/Primary Residence" },
  } as never);
  vi.mocked(uploadVaultFile).mockResolvedValue({
    id: "doc-1",
    office_id: "of1",
    filename: "front.jpg",
    title: "photo",
    category: "photo",
    folder_path: "/Properties/Primary Residence",
  });
});

describe("property edit sheet", () => {
  it("groups fields, keeps coordinates on one line, and formats listed value", async () => {
    render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={() => undefined} />);
    expect(screen.getByRole("dialog", { name: "Edit property" })).toBeInTheDocument();
    expect(screen.getByText("Basics")).toBeInTheDocument();
    expect(screen.getByText("Parcel and location")).toBeInTheDocument();
    expect(screen.getByText("Valuation")).toBeInTheDocument();
    expect(screen.getByText("Boundary and notes")).toBeInTheDocument();
    expect(screen.getByText("Links")).toBeInTheDocument();
    expect(screen.getByText("Display photo")).toBeInTheDocument();
    expect(screen.getByDisplayValue("44.13697, -73.35576")).toBeInTheDocument();
    expect(screen.getByText("$774,100")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(document.querySelector(".folio-drawer-foot")).toBeTruthy();
  });

  it("uploads, replaces, and removes a display photo through the vault", async () => {
    const onSaved = vi.fn();
    render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={onSaved} />);
    const file = new File(["photo"], "front.jpg", { type: "image/jpeg" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, file);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(saveDocument).toHaveBeenCalled();
    expect(uploadVaultFile).toHaveBeenCalled();
    expect(saveProperty).toHaveBeenCalledWith(expect.objectContaining({ display_photo_document_id: "doc-1" }));

    vi.mocked(saveProperty).mockClear();
    render(<PropertyEditSheet row={{ ...row, display_photo_document_id: "doc-1" }} onClose={() => undefined} onSaved={onSaved} />);
    await userEvent.click(screen.getAllByRole("button", { name: "Remove photo" })[1]);
    await userEvent.click(screen.getAllByRole("button", { name: "Save" })[1]);
    expect(saveProperty).toHaveBeenCalledWith(expect.objectContaining({ display_photo_document_id: "" }));
  });
});
