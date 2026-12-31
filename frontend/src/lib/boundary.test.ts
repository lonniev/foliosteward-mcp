import { describe, expect, it } from "vitest";
import { parseBoundary } from "./boundary.ts";

const SOURCE = `Primary Residence, 205 Ridgeline Road, Panton, VT — Vermont VCGI parcel SPAN 652-148-10253.
Beginning at the southeast corner, thence clockwise (true north):
1. S 71°34' W (azimuth 251.6°), 412.8 ft along the south line to the southwest corner;
2. N 7°14' E (azimuth 7.2°), 734.4 ft along the west line;
3. N 12°18' E (azimuth 12.3°), 821.1 ft to the northwest corner;
4. N 82°50' E (azimuth 82.2°), 1,503.4 ft along the north line to the northeast corner;
5. S 12°32' W (azimuth 192.5°), 184.7 ft along the east line;
6. S 29°33' W (azimuth 209.4°), 210.8 ft;
7. S 78°02' W (azimuth 258.2°), 150.9 ft to the southeast corner, the point of beginning.
Perimeter 3,017.1 ft (919.5 m); area 21.43 acres, acreage computed from the polygon 21.43 acres.
Caveat: derived from the Vermont VCGI public GIS parcel polygon, not a surveyed deed description.`;

describe("boundary courses", () => {
  it("parses numbered courses and keeps the full surveyor text", () => {
    const parsed = parseBoundary(SOURCE);
    expect(parsed.courses).toHaveLength(7);
    expect(parsed.courses[0]).toMatchObject({ course: 1, bearing: "S 71°34' W", distance: "412.8 ft" });
    expect(parsed.courses[3].distance).toBe("1,503.4 ft");
    expect(parsed.perimeter).toMatch(/3,017.1 ft/);
    expect(parsed.caveat).toMatch(/Caveat:/);
    expect(parsed.source).toBe(SOURCE);
  });
});
