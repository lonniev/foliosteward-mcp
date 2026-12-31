import { describe, expect, it } from "vitest";
import {
  errorsFromServerMessage,
  summaryForErrors,
  validatePropertyDraft,
  type PropertyDraft,
} from "./propertyEditForm.ts";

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

const draft: PropertyDraft = {
  name: "Primary Residence",
  land_use: "R2",
  owner_name: "VANZANDT III LONNIE L",
  address: "205 RIDGELINE ROAD",
  town: "PANTON",
  county: "Addison County",
  state: "VT",
  parcel_id: "462-146-10253",
  acreage: "21.8",
  deed_book: "",
  deed_page: "",
  assessed_land: "228100",
  assessed_improvements: "546000",
  assessed_total: "774100",
  assessed_year: "2025",
  estimated_value_usd: "",
  valuation_source: "",
  valuation_as_of: "",
  monthly_income_usd: "",
  monthly_carrying_cost_usd: "",
  boundary_description: BOUNDARY,
  notes: "2025 Vermont VCGI grand list assessment: land $228,100, improvements $546,000, total $774,100. No public Zillow sale Zestimate available.",
  goodearth_plot_id: "map-mtgjwprp",
  homedata_home_id: "2b7723d4-1905-44b2-b7fa-a91fd2a40330",
  homedata_homes: [{ home_id: "2b7723d4-1905-44b2-b7fa-a91fd2a40330", label: "" }],
  fielddata_station_id: "ec6d3180-df8b-5d66-9ec4-1fd715563bf3",
  fielddata_station_name: "TheDellie",
};

describe("property edit validation", () => {
  it("accepts the iPad screenshot values", () => {
    const { errors, numbers } = validatePropertyDraft(draft);
    expect(errors).toEqual({});
    expect(numbers.acreage).toBe(21.8);
    expect(numbers.assessed_total).toBe(774100);
    expect(draft.boundary_description.length).toBeLessThan(2000);
  });

  it("names a blank property and an overlong boundary", () => {
    const { errors } = validatePropertyDraft({
      ...draft,
      name: "  ",
      boundary_description: "x".repeat(2001),
    });
    expect(errors.name).toMatch(/name/i);
    expect(errors.boundary_description).toMatch(/2000/);
    expect(summaryForErrors(errors)).toMatch(/Name/);
    expect(summaryForErrors(errors)).toMatch(/Boundary/);
  });

  it("maps a server field error onto HomeData home", () => {
    expect(errorsFromServerMessage("home_id must be at most 80 characters")).toEqual({
      homedata_home_id: "home_id must be at most 80 characters",
    });
  });
});
