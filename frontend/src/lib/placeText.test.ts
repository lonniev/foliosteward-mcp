import { expect, it } from "vitest";
import { placeText } from "./places.ts";

it.each([
  ["PANTON", "Panton"],
  ["205 RIDGELINE ROAD", "205 Ridgeline Road"],
  ["WINSTON-SALEM", "Winston-Salem"],
  ["ST. JOHN'S", "St. John's"],
  ["McLean", "McLean"],
  ["VT", "VT"],
  [undefined, ""],
])("sets %s as %s", (given, want) => expect(placeText(given)).toBe(want));
