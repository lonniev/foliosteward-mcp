import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PropertyEditSheet } from "./components/PropertyEditSheet.tsx";
import type { SavedParcelProperty } from "./data/parcels.ts";
import { FolioError } from "./lib/mcp.ts";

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
    listGoodEarthPlots: vi.fn(),
  };
});

vi.mock("./components/PropertyPhoto.tsx", () => ({
  PropertyPhoto: () => <img alt="" src="/images/houses.jpg" />,
}));

import { linkGoodEarthPlot, linkPropertyStation, linkResidenceHome, listGoodEarthPlots, requestVaultTicket, saveDocument, saveProperty } from "./lib/mcp.ts";

const BOUNDARY = `Primary Residence, 205 Ridgeline Road, Panton, VT — Vermont VCGI parcel SPAN 462-146-10253.
Beginning at the southeast corner, thence clockwise (true north):
1. S 73°48' W (azimuth 253.8°), 1,420.6 ft along the south line to the southwest corner;
2. N 7°14' E (azimuth 7.2°), 734.4 ft along the west line;
3. N 12°19' E (azimuth 12.3°), 62.1 ft to the northwest corner;
4. N 82°02' E (azimuth 82.0°), 1,503.4 ft along the north line to the northeast corner;
5. S 10°32' W (azimuth 190.5°), 184.7 ft along the east line;
6. S 29°25' W (azimuth 209.4°), 315.8 ft;
7. S 16°02' W (azimuth 196.0°), 150.3 ft to the southeast corner, the point of beginning.
Perimeter 4,371.6 ft. Listed acreage 21.8 acres; acreage computed from the polygon 21.80 acres.
Caveat: derived from the Vermont VCGI public GIS parcel polygon, not a surveyed deed description. Nearly collinear GIS vertices were combined into single courses.`;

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
  image_ref: "/images/houses.jpg",
  location: { lat: 44.13697, lon: -73.35576, source: "GoodEarth" },
  boundary_description: "1. S 71°34' W (azimuth 251.6°), 412.8 ft along the south line;",
  notes: "Grand list.",
};

const screenshotRow: SavedParcelProperty = {
  ...row,
  id: "prp-6e2a8d9aff3044dc",
  officeId: "off-24e9761a023444a5",
  town: "PANTON",
  parcel_id: "462-146-10253",
  acreage: 21.8,
  assessed_land: 228100,
  assessed_improvements: 546000,
  owner_name: "VANZANDT III LONNIE L",
  land_use: "R2",
  deed_book: "",
  deed_page: "",
  goodearth_plot_id: "map-mtgjwprp",
  homedata_home_id: "2b7723d4-1905-44b2-b7fa-a91fd2a40330",
  fielddata_station_id: "ec6d3180-df8b-5d66-9ec4-1fd715563bf3",
  fielddata_station_name: "TheDellie",
  image_ref: "",
  display_photo_document_id: "doc-f7f62e4ecc594c1f",
  boundary_description: BOUNDARY,
  notes: "2025 Vermont VCGI grand list assessment: land $228,100, improvements $546,000, total $774,100. No public Zillow sale Zestimate available.",
  tags: ["Property"],
};

beforeEach(() => {
  vi.mocked(saveProperty).mockReset();
  vi.mocked(saveDocument).mockReset();
  vi.mocked(requestVaultTicket).mockReset();
  vi.mocked(linkGoodEarthPlot).mockReset();
  vi.mocked(linkResidenceHome).mockReset();
  vi.mocked(linkPropertyStation).mockReset();
  vi.mocked(listGoodEarthPlots).mockResolvedValue({ success: true, total: 1, limit: 50, offset: 0, rows: [{ plot_id: "map-mtgjwprp", name: "Primary Residence" }] });
  vi.mocked(saveProperty).mockResolvedValue({
    success: true,
    property: { id: "prp-1", office_id: "of1", name: "Primary Residence", assessed_total: 774100 },
  } as never);
  vi.mocked(saveDocument).mockResolvedValue({
    success: true,
    document: {
      id: "doc-1",
      office_id: "of1",
      filename: "front.jpg",
      title: "photo",
      category: "photo",
      folder_path: "/Properties/Primary Residence",
      r2_key: "npub1owner/of1/doc-1/front.jpg",
      subject_ref: "folio://office/of1/property/prp-1",
    },
  } as never);
  vi.mocked(requestVaultTicket).mockResolvedValue({
    url: "https://vault.example/put",
    r2_key: "npub1owner/of1/doc-1/front.jpg",
  } as never);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 200 })));
});

describe("property edit sheet", () => {
  it("groups fields, keeps coordinates on one line, and formats listed value", async () => {
    render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={() => undefined} />);
    expect(screen.getByRole("dialog", { name: "Edit property" })).toBeInTheDocument();
    expect(screen.getByText("Basics")).toBeInTheDocument();
    expect(screen.getByText("Display photo")).toBeInTheDocument();
    expect(screen.queryByText("Image URL")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("44.13697, -73.35576")).toBeInTheDocument();
    expect(screen.getByText("$774,100")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save property" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resize se" })).toBeInTheDocument();
    expect(document.querySelector("form.property-edit")).toHaveAttribute("novalidate");
  });

  it("saves field edits when no npub is on the form", async () => {
    const onSaved = vi.fn();
    render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={onSaved} />);
    await userEvent.clear(screen.getByLabelText("Town"));
    await userEvent.type(screen.getByLabelText("Town"), "Panton");
    await userEvent.click(screen.getByRole("button", { name: "Save property" }));
    expect(saveProperty).toHaveBeenCalledWith(expect.objectContaining({
      name: "Primary Residence",
      town: "Panton",
      image_ref: "/images/houses.jpg",
    }));
    expect(onSaved).toHaveBeenCalled();
  });

  it("saves the exact iPad screenshot values, including HomeData, plot, station, and boundary", async () => {
    const onSaved = vi.fn();
    vi.mocked(saveProperty).mockResolvedValue({
      success: true,
      property: {
        id: screenshotRow.id,
        office_id: screenshotRow.officeId,
        name: screenshotRow.name,
        assessed_total: 774100,
        goodearth_plot_id: screenshotRow.goodearth_plot_id,
        homedata_home_id: screenshotRow.homedata_home_id,
        fielddata_station_id: screenshotRow.fielddata_station_id,
        fielddata_station_name: screenshotRow.fielddata_station_name,
      },
    } as never);
    render(<PropertyEditSheet row={screenshotRow} onClose={() => undefined} onSaved={onSaved} />);
    const home = screen.getByLabelText("HomeData home");
    expect(home).toHaveValue("2b7723d4-1905-44b2-b7fa-a91fd2a40330");
    expect(screen.getByLabelText("GoodEarth plot")).toHaveValue("map-mtgjwprp");
    expect(screen.getByLabelText("FieldData station")).toHaveValue("ec6d3180-df8b-5d66-9ec4-1fd715563bf3");
    expect(screen.getByLabelText("Station name")).toHaveValue("TheDellie");
    home.focus();
    await userEvent.click(screen.getByRole("button", { name: "Save property" }));
    expect(saveProperty).toHaveBeenCalledWith(expect.objectContaining({
      name: "Primary Residence",
      acreage: 21.8,
      assessed_total: 774100,
      boundary_description: BOUNDARY,
      display_photo_document_id: "doc-f7f62e4ecc594c1f",
    }));
    expect(linkResidenceHome).not.toHaveBeenCalled();
    expect(linkGoodEarthPlot).not.toHaveBeenCalled();
    expect(linkPropertyStation).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("uploads a display photo through the vault, then saves the property", async () => {
    const onSaved = vi.fn();
    render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={onSaved} />);
    const file = new File(["photo-bytes"], "att.MoQ_photo.jpeg", { type: "image/jpeg" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, file);
    await waitFor(() => {
      expect(document.querySelector(".property-photo-preview")).toBeTruthy();
    });
    await userEvent.click(screen.getByRole("button", { name: "Save property" }));
    await waitFor(() => {
      expect(saveDocument).toHaveBeenCalledWith(expect.objectContaining({
        office_id: "of1",
        subject_ref: "folio://office/of1/property/prp-1",
        category: "photo",
      }));
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(requestVaultTicket).toHaveBeenCalledWith(expect.objectContaining({
      office_id: "of1",
      doc_id: "doc-1",
      method: "PUT",
    }));
    expect(fetch).toHaveBeenCalled();
    expect(saveProperty).toHaveBeenCalledWith(expect.objectContaining({ display_photo_document_id: "doc-1" }));
  });

  it("shows a save error instead of doing nothing", async () => {
    vi.mocked(saveProperty).mockRejectedValue(new FolioError("tool_input_invalid", "npub must be a Nostr npub"));
    render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "Save property" }));
    const alerts = await screen.findAllByRole("alert");
    expect(alerts.some((node) => /Could not save this property/.test(node.textContent || ""))).toBe(true);
    expect(alerts.some((node) => /npub must be a Nostr npub/.test(node.textContent || ""))).toBe(true);
    expect(document.querySelector("[data-save-error]")).toHaveTextContent(/Could not save this property/);
  });

  it("shows an inline name error and a summary near Save, and does not call save", async () => {
    render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={() => undefined} />);
    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.click(screen.getByRole("button", { name: "Save property" }));
    expect(await screen.findByText("Give the property a name.")).toBeInTheDocument();
    expect(document.querySelector("[data-save-error]")).toHaveTextContent(/Fix Name before saving/);
    expect(saveProperty).not.toHaveBeenCalled();
  });

  it("shows a HomeData npub error under the field and in the summary", async () => {
    render(<PropertyEditSheet row={screenshotRow} onClose={() => undefined} onSaved={() => undefined} />);
    const home = screen.getByLabelText("HomeData home");
    await userEvent.clear(home);
    await userEvent.type(home, "npub1notahomeid");
    await userEvent.click(screen.getByRole("button", { name: "Save property" }));
    expect(await screen.findByText(/home's home.id/)).toBeInTheDocument();
    expect(document.querySelector("[data-save-error]")).toHaveTextContent(/HomeData home/);
    expect(saveProperty).not.toHaveBeenCalled();
  });

  it("remembers dialog position and can expand", async () => {
    localStorage.setItem(
      "foliosteward:dialog-rect:property-edit",
      JSON.stringify({ x: 48, y: 36, width: 640, height: 520 }),
    );
    render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={() => undefined} />);
    const dialog = screen.getByRole("dialog", { name: "Edit property" });
    expect(dialog).toHaveStyle({ width: "640px", height: "520px", left: "48px", top: "36px" });
    await userEvent.click(screen.getByRole("button", { name: "Expand" }));
    expect(dialog.className).toMatch(/folio-dialog-full/);
    expect(screen.getByRole("button", { name: "Restore" })).toBeInTheDocument();
  });
});
