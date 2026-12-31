import { describe, expect, it } from "vitest";
import { climateFacts, isStatusWord, siteSummary, soilFacts, terrainFacts } from "./siteFacts.ts";
import { weatherFacts } from "./weatherFacts.ts";
import { usd } from "./money.ts";

describe("site and weather facts", () => {
  it("reads GoodEarth envelopes and never treats status words as data", () => {
    expect(isStatusWord("surveyed")).toBe(true);
    expect(terrainFacts({ elevation_m: { value: 112.5, source: "surveyed" }, source: "Vermont VCGI 2023 QL1 DEM" })).toEqual([
      { label: "Elevation", value: "112.5 m" },
      { label: "Source", value: "Vermont VCGI 2023 QL1 DEM" },
    ]);
    expect(soilFacts({ coverage: "surveyed", drainage: "", column: { drainage_class: { value: "Well drained" } } })).toEqual([
      { label: "Drainage", value: "Well drained" },
    ]);
    expect(soilFacts({ coverage: "surveyed" })).toEqual([]);
    expect(climateFacts({ temperature: { now: 4.2, unit: "°C" } })).toEqual([{ label: "Temperature", value: "4.2 °C" }]);
    expect(siteSummary({ terrain: { elevation_m: { min: 120, max: 148 } }, soil: { coverage: "surveyed" }, climate: {} })).toEqual([
      { label: "Elevation", value: "120–148 m" },
    ]);
  });

  it("shows weather fields the station sent and hides the rest", () => {
    expect(weatherFacts([{ sensor_kind: "pressure", quantity: 1026.855, unit: "hPa" }], "metric")).toEqual([
      { key: "pressure", label: "Pressure", value: "1027 hPa" },
    ]);
    expect(
      weatherFacts([
        { sensor_kind: "air_temperature", quantity: 5.1, unit: "°C" },
        { sensor_kind: "wind_speed", quantity: 8, unit: "mph" },
        { sensor_kind: "pressure", quantity: 1012, unit: "hPa" },
      ]).map((row) => row.key),
    ).toEqual(["temperature", "wind", "pressure"]);
  });

  it("formats listed value as currency", () => {
    expect(usd(774100)).toBe("$774,100");
  });
});
