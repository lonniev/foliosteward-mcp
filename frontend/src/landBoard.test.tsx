import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { LandBoard, type LandRead } from "./components/LandBoard.tsx";
import type { SavedParcelProperty } from "./data/parcels.ts";
import { parseBoundary } from "./lib/boundary.ts";
import type { PropertySite } from "./lib/mcp.ts";
import { groundCards } from "./lib/siteFacts.ts";
import { sitePlan } from "./lib/sitePlan.ts";

// About 400 m east to west and 200 m north to south, at 44° north.
const LON = 400 / (111_320 * Math.cos((44.0009 * Math.PI) / 180));
const LAT = 200 / 111_320;
const FIELD = { type: "Polygon", coordinates: [[[-73, 44], [-73, 44 + LAT], [-73 + LON, 44 + LAT], [-73 + LON, 44], [-73, 44]]] };
const BOUNDARY = [
  "1. N 0°00' E (azimuth 0.0°), 656.2 ft along the west line;",
  "2. N 90°00' E, 400 m along the north line;",
  "3. S 45°00' E, 900 ft to a stone that is not on the map;",
].join("\n");

const field = (extra: Partial<SavedParcelProperty> = {}) => ({
  id: "p1", officeId: "of1", name: "Long Field", town: "ASHCOMBE", state: "VT", acreage: 19.8, parcel_id: "1-2-3",
  geometry: FIELD, boundary_description: BOUNDARY, goodearth_plot_id: "plot-1", ...extra,
}) as SavedParcelProperty;
const read = (data: Partial<PropertySite> | null, extra: Partial<LandRead> = {}): LandRead =>
  ({ data: data as PropertySite | null, failed: false, fault: null, message: "", loading: false, retry: () => undefined, ...extra });

describe("the Land board", () => {
  it("matches each course to the side it runs along, whichever way the outline was drawn", () => {
    const { courses } = parseBoundary(BOUNDARY);
    const named = (ring: number[][]) => sitePlan({ type: "Polygon", coordinates: [ring] }, courses, "metric")!.sides.map((side) => side.course?.course);
    // A rectangle's facing sides are alike, so a course takes the first that fits.
    expect(named(FIELD.coordinates[0]).sort()).toEqual([1, 2, undefined, undefined]);
    expect(named([...FIELD.coordinates[0]].reverse()).sort()).toEqual([1, 2, undefined, undefined]);
  });

  it("points labels off the parcel, and keeps a round scale", () => {
    for (const ring of [FIELD.coordinates[0], [...FIELD.coordinates[0]].reverse()]) {
      const plan = sitePlan({ type: "Polygon", coordinates: [ring] }, [], "metric")!;
      const west = plan.sides.find((side) => side.from[0] === side.to[0] && side.from[0] < plan.width / 2)!;
      expect(west.out[0]).toBeCloseTo(-1);
      expect(plan.bar.label).toBe("100 m");
    }
  });

  it("lays the photograph so that a corner of the parcel falls on its own pixel", () => {
    const plan = sitePlan(FIELD, [], "metric")!;
    const corner = { lon: -73 + LON, lat: 44 };
    // The same point as the tile service counts it.
    const at = (zoom: number) => {
      const lat = (corner.lat * Math.PI) / 180;
      return [((corner.lon + 180) / 360) * 2 ** zoom, ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * 2 ** zoom];
    };
    const spots = plan.tiles.map((tile) => {
      const [zoom, row, column] = /tile\/(\d+)\/(\d+)\/(\d+)/.exec(tile.url)!.slice(1).map(Number);
      const [x, y] = at(zoom);
      return [tile.x + (x - column) * tile.size, tile.y + (y - row) * tile.size];
    });
    const drawn = plan.sides.find((side) => side.from[0] > plan.width / 2 && side.from[1] > plan.height / 2)!.from;
    for (const [x, y] of spots) {
      expect(Math.abs(x - drawn[0])).toBeLessThan(0.5);
      expect(Math.abs(y - drawn[1])).toBeLessThan(0.5);
    }
    expect(Math.min(...plan.tiles.map((tile) => tile.x))).toBeLessThanOrEqual(0);
    expect(Math.max(...plan.tiles.map((tile) => tile.y + tile.size))).toBeGreaterThanOrEqual(plan.height);
  });

  it("lights the side on the drawing when its course is chosen", async () => {
    render(<LandBoard row={field()} load={read({ errors: {} })} canWrite />);
    const list = within(screen.getByRole("region", { name: "Boundary" }));
    expect(list.getAllByRole("button")).toHaveLength(2);
    await userEvent.click(list.getByRole("button", { name: /N 0°00' E/ }));
    expect(document.querySelectorAll(".plan-side.is-lit")).toHaveLength(1);
  });

  it("keeps all three cards, and asks once for credits, when GoodEarth is unfunded", () => {
    render(<LandBoard row={field()} load={read({ site_code: "insufficient_balance", errors: { terrain: "Needs funding.", soil: "Needs funding." } })} canWrite />);
    for (const name of ["Terrain", "Soil", "Climate"]) expect(screen.getByRole("heading", { name })).toBeInTheDocument();
    expect(screen.queryByText(/Needs funding/)).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Add GoodEarth credits/ })).toHaveLength(1);
  });

  it("stands with no outline, size or survey", () => {
    render(<LandBoard row={field({ geometry: null, acreage: undefined, boundary_description: "", goodearth_plot_id: "" })} load={read(null, { loading: true })} canWrite={false} />);
    expect(screen.getByText("Not measured yet")).toBeInTheDocument();
    expect(screen.getAllByText("Reading…")).toHaveLength(3);
  });

  it("reads the terrain and soil fields GoodEarth sends, in the reader's units", () => {
    const site = {
      terrain: { elevation_m: { value: 40 }, elevation_min_m: { value: 33.2 }, elevation_max_m: { value: 48.9 }, slope_deg: { value: 2.43 } },
      soil: { column: { drainage_class: { value: "Well drained" }, awc_root_zone_in: { value: 6.2 } } },
    };
    const [terrain, soil] = groundCards(site, "imperial");
    expect([terrain.figure, ...terrain.notes]).toEqual(["109–160 ft", "Above sea level", "Slope 2.4°"]);
    expect([soil.figure, ...soil.notes]).toEqual(["Well drained", "Root water 6.2 in"]);
    expect(groundCards(site, "metric")[1].notes).toEqual(["Root water 157 mm"]);
  });
});
