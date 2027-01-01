import { describe, expect, it } from "vitest";
import { againstNormal, almanacOf, clockTime, compassPoint, forecastDays, stationTiles, uvWord } from "./weatherBoard.ts";
import { ALMANAC, STATION } from "../data/weather.fixture.ts";

const almanac = almanacOf(ALMANAC)!;

describe("weather dashboard", () => {
  it("shows every reading the station sent, with wind as one tile", () => {
    const tiles = stationTiles(STATION, "imperial", almanac);
    expect(tiles.map((tile) => [tile.label, tile.value, tile.note])).toEqual([
      ["Humidity", "71%", undefined],
      ["Wind", "4 mph", "From NW"],
      ["Pressure", "30.27 inHg", "Rising slowly"],
      ["Rain today", "0.10 in", undefined],
      ["Rain rate", "0.00 in/h", undefined],
      ["Sun strength", "210 W/m²", undefined],
      ["UV index", "1", "Low"],
      ["Soil temperature, Orchard", "33 °F", undefined],
      ["Soil moisture, 1", "38%", undefined],
      ["Soil moisture, 2", "44%", undefined],
    ]);
  });

  it("calls still air calm, and still shows a kind it has no name for", () => {
    const tiles = stationTiles([
      { sensor_kind: "wind_speed", quantity: 0, unit: "m/s" },
      { sensor_kind: "wind_direction", quantity: 90, unit: "deg" },
      { sensor_kind: "snow_depth", quantity: 12, unit: "cm" },
    ], "metric", null);
    expect(tiles.map((tile) => [tile.label, tile.value, tile.note])).toEqual([["Wind", "0.0 m/s", "Calm"], ["Snow depth", "12 cm", undefined]]);
  });

  it("puts the days ahead on one scale in the reader's units", () => {
    const days = forecastDays(almanac, "metric");
    expect(days).toHaveLength(14);
    expect(days[0]).toMatchObject({ name: "Today", high: "-4°", low: "-13°", chance: "20%" });
    expect(Math.min(...days.map((day) => day.from))).toBe(0);
    expect(Math.max(...days.map((day) => day.to))).toBe(1);
    expect(forecastDays(almanac, "imperial")[1].detail).toBe(
      "Snow, high 28°, low 15°. 80% chance of rain or snow. 0.31 in of water. Wind 12 mph from NW. Humidity 78%.",
    );
  });

  it("reads today against the usual high, and only from a real almanac", () => {
    expect(againstNormal(almanac, "imperial")).toBe("Today's high is 6° below usual");
    expect(almanacOf({ temperature: { now: 4.2 } })).toBeNull();
    expect(almanacOf(null)).toBeNull();
  });

  it("names compass points, UV bands, and clock times", () => {
    expect([0, 359, 225].map(compassPoint)).toEqual(["N", "N", "SW"]);
    expect([2, 5, 7, 10, 11].map(uvWord)).toEqual(["Low", "Moderate", "High", "Very high", "Extreme"]);
    expect(clockTime("2027-01-01T07:26")).toMatch(/7:26/);
    expect(clockTime(null)).toBe("");
  });
});
