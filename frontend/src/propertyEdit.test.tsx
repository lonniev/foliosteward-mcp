import { render, screen } from "@testing-library/react";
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
  };
});

vi.mock("./components/PropertyPhoto.tsx", () => ({
  PropertyPhoto: () => <img alt="" src="/images/houses.jpg" />,
}));

import { requestVaultTicket, saveDocument, saveProperty } from "./lib/mcp.ts";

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

beforeEach(() => {
  vi.mocked(saveProperty).mockReset();
  vi.mocked(saveDocument).mockReset();
  vi.mocked(requestVaultTicket).mockReset();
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
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resize sheet" })).toBeInTheDocument();
  });

  it("saves field edits when no npub is on the form", async () => {
    const onSaved = vi.fn();
    render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={onSaved} />);
    await userEvent.clear(screen.getByLabelText("Town"));
    await userEvent.type(screen.getByLabelText("Town"), "Panton");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(saveProperty).toHaveBeenCalledWith(expect.objectContaining({
      name: "Primary Residence",
      town: "Panton",
      image_ref: "/images/houses.jpg",
    }));
    expect(onSaved).toHaveBeenCalled();
  });

  it("uploads a display photo through the vault, then saves the property", async () => {
    const onSaved = vi.fn();
    render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={onSaved} />);
    const file = new File(["photo-bytes"], "att.MoQ_photo.jpeg", { type: "image/jpeg" });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, file);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(saveDocument).toHaveBeenCalledWith(expect.objectContaining({
      office_id: "of1",
      subject_ref: "folio://office/of1/property/prp-1",
      category: "photo",
    }));
    expect(requestVaultTicket).toHaveBeenCalledWith(expect.objectContaining({
      office_id: "of1",
      doc_id: "doc-1",
      method: "PUT",
    }));
    expect(fetch).toHaveBeenCalled();
    expect(saveProperty).toHaveBeenCalledWith(expect.objectContaining({ display_photo_document_id: "doc-1" }));
    expect(onSaved).toHaveBeenCalled();
  });

  it("shows a save error instead of doing nothing", async () => {
    vi.mocked(saveProperty).mockRejectedValue(new FolioError("tool_input_invalid", "npub must be a Nostr npub"));
    render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={() => undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Could not save this property/);
    expect(screen.getByRole("alert")).toHaveTextContent(/npub must be a Nostr npub/);
  });

  it("shows an inline name error and does not call save", async () => {
    render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={() => undefined} />);
    await userEvent.clear(screen.getByLabelText("Name"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Give the property a name.")).toBeInTheDocument();
    expect(saveProperty).not.toHaveBeenCalled();
  });

  it("remembers sheet width and can expand", async () => {
    localStorage.setItem("foliosteward:drawer-width", "640");
    render(<PropertyEditSheet row={row} onClose={() => undefined} onSaved={() => undefined} />);
    const dialog = screen.getByRole("dialog", { name: "Edit property" });
    expect(dialog).toHaveStyle({ width: "640px" });
    await userEvent.click(screen.getByRole("button", { name: "Expand" }));
    expect(dialog).toHaveStyle({ width: "100%" });
    expect(screen.getByRole("button", { name: "Restore" })).toBeInTheDocument();
  });
});
