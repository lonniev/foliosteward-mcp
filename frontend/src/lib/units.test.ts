import { formatPressure, formatTemperature, formatTemperatureRange, formatWind } from "@tollbooth-dpyc/web";
import { describe, expect, it } from "vitest";
import { weatherGlyph } from "./weatherGlyph.ts";

describe("display units", () => {
  it("rounds FieldData readings for Imperial and Metric", () => {
    expect(formatTemperature(-7.22, "C", "imperial")).toBe("19 °F");
    expect(formatWind(0.501, "m/s", "imperial")).toBe("1 mph");
    expect(formatPressure(1025.399, "hPa", "imperial")).toBe("30.28 inHg");
    expect(formatTemperatureRange(14.199999809265137, 21.100004196166992, "C", "metric")).toBe("14–21 °C");
  });

  it("uses GoodEarth weather emoji for the strip", () => {
    expect(weatherGlyph("Clear")).toBe("☀️");
    expect(weatherGlyph("", -7.22)).toBe("❄️");
  });
});
