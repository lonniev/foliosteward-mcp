import type { WeatherReading } from "./mcp.ts";

export interface WeatherFact {
  key: "temperature" | "conditions" | "wind" | "pressure";
  label: string;
  value: string;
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

function formatReading(reading: WeatherReading): string {
  const qty = Number.isFinite(reading.quantity) ? String(reading.quantity) : "";
  return reading.unit ? `${qty} ${reading.unit}` : qty;
}

/** Temperature, conditions, wind, and pressure when the station sent them. */
export function weatherFacts(readings: WeatherReading[] | undefined): WeatherFact[] {
  const found = new Map<WeatherFact["key"], WeatherFact>();
  for (const reading of readings ?? []) {
    const key = KIND[reading.sensor_kind.replaceAll(" ", "_").toLowerCase()];
    if (!key || found.has(key)) continue;
    const value = formatReading(reading);
    if (!value) continue;
    found.set(key, { key, label: LABEL[key], value });
  }
  return (["temperature", "conditions", "wind", "pressure"] as const)
    .map((key) => found.get(key))
    .filter((row): row is WeatherFact => Boolean(row));
}
