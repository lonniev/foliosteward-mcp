import { describe, expect, it } from "vitest";
import { fallbackPhoto, parcelPreviewSrc } from "./propertyPhoto.ts";
import type { SavedParcelProperty } from "../data/parcels.ts";

const row = (extra: Partial<SavedParcelProperty> = {}): SavedParcelProperty => ({
  id: "prp-1",
  officeId: "of1",
  estate: "",
  name: "Primary Residence",
  address: "",
  town: "",
  county: "",
  state: "",
  parcel_id: "",
  acreage: null,
  assessed_total: null,
  assessed_year: null,
  owner_name: "",
  geometry: null,
  provenance: [],
  field_sources: {},
  land_use: "",
  deed_book: "",
  deed_page: "",
  goodearth_plot_id: "",
  homedata_home_id: "",
  location: null,
  ...extra,
});

describe("property photo fallbacks", () => {
  it("uses parcel imagery when geometry exists, otherwise the estate photo", () => {
    const geometry = { type: "Polygon" as const, coordinates: [[[-73.35, 44.13], [-73.34, 44.13], [-73.34, 44.14], [-73.35, 44.13]]] };
    expect(parcelPreviewSrc(row({ geometry }))).toMatch(/^data:image\/svg\+xml/);
    expect(fallbackPhoto(row({ geometry }))).toMatch(/^data:image\/svg\+xml/);
    expect(fallbackPhoto(row())).toBe("/images/houses.jpg");
  });
});
