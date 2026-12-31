import {
  formatPressure,
  formatTemperature,
  formatWind,
  type UnitsSystem,
} from "@tollbooth-dpyc/web";
import type { WeatherReading } from "./mcp.ts";
import { weatherGlyph, windGlyph } from "./weatherGlyph.ts";

export interface WeatherFact {
  key: "temperature" | "conditions" | "wind" | "pressure";
  label: string;
  value: string;
  glyph?: string;
}

const KIND: Record<string, WeatherFact["key"]> = {
  air_temperature: "temperature",
  temperature: "temperature",
  temp: "temperature",
  conditions: "conditions",
  weather: "conditions",
  sky: "conditions",
  condition: "conditions",
  wind: "wind",
  wind_speed: "wind",
  windspeed: "wind",
  pressure: "pressure",
  barometric_pressure: "pressure",
  sea_level_pressure: "pressure",
};

const LABEL: Record<WeatherFact["key"], string> = {
  temperature: "Temperature",
  conditions: "Conditions",
  wind: "Wind",
  pressure: "Pressure",
};

function formatReading(reading: WeatherReading, units: UnitsSystem): string {
  if (!Number.isFinite(reading.quantity) && reading.sensor_kind) {
    return reading.unit || "";
  }
  const kind = KIND[reading.sensor_kind.replaceAll(" ", "_").toLowerCase()];
  if (kind === "temperature") return formatTemperature(reading.quantity, reading.unit || "C", units);
  if (kind === "wind") return formatWind(reading.quantity, reading.unit || "m/s", units);
  if (kind === "pressure") return formatPressure(reading.quantity, reading.unit || "hPa", units);
  const qty = Number.isFinite(reading.quantity) ? String(Math.round(reading.quantity * 10) / 10) : "";
  return reading.unit ? `${qty} ${reading.unit}` : qty;
}

/** Temperature, conditions, wind, and pressure when the station sent them. */
export function weatherFacts(readings: WeatherReading[] | undefined, units: UnitsSystem = "metric"): WeatherFact[] {
  const found = new Map<WeatherFact["key"], WeatherFact>();
  let temperatureC: number | null = null;
  let windMps: number | null = null;
  let conditions = "";
  for (const reading of readings ?? []) {
    const key = KIND[reading.sensor_kind.replaceAll(" ", "_").toLowerCase()];
    if (!key || found.has(key)) continue;
    const value = formatReading(reading, units);
    if (!value) continue;
    if (key === "temperature" && Number.isFinite(reading.quantity)) {
      const unit = (reading.unit || "C").toLowerCase();
      temperatureC = unit.includes("f") ? (reading.quantity - 32) * (5 / 9) : reading.quantity;
    }
    if (key === "wind" && Number.isFinite(reading.quantity)) {
      const unit = (reading.unit || "m/s").toLowerCase();
      windMps = unit.includes("mph") ? reading.quantity * 0.44704 : reading.quantity;
    }
    if (key === "conditions") conditions = value;
    found.set(key, { key, label: LABEL[key], value });
  }
  const glyph = weatherGlyph(conditions, temperatureC);
  return (["temperature", "conditions", "wind", "pressure"] as const)
    .map((key) => found.get(key))
    .filter((row): row is WeatherFact => Boolean(row))
    .map((row) => ({
      ...row,
      glyph: row.key === "temperature" || row.key === "conditions" ? glyph : row.key === "wind" ? windGlyph(windMps) : undefined,
    }));
}
