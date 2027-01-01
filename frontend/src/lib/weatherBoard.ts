/**
 * What the Weather dashboard shows, from two answers the property page already holds:
 * the FieldData station's readings (SI units) and the GoodEarth almanac for the linked plot
 * (°F, mph, and inches, as `region_almanac` sends them).
 */

import { formatPressure, formatTemperature, formatWind, type UnitsSystem } from "@tollbooth-dpyc/web";
import type { WeatherReading } from "./mcp.ts";

export interface Sky { label: string; emoji: string }
export interface AlmanacWind { from?: string | null; speed_mph?: number | null }

export interface AlmanacDay {
  date: string;
  sky: Sky;
  wind?: AlmanacWind | null;
  high_f: number | null;
  low_f: number | null;
  humidity_pct?: number | null;
  precip_in?: number | null;
  precip_chance_pct?: number | null;
}

export interface Almanac {
  as_of?: string;
  conditions?: (AlmanacDay & {
    sunrise?: string | null;
    sunset?: string | null;
    daylight_hours?: number | null;
  }) | null;
  upcoming: AlmanacDay[];
  measures?: { temp_max?: { normal_today?: { mean: number } | null } };
  sun?: { daylight_change_min_per_day?: number | null };
  moon?: { name: string; illumination: number; next_full?: string | null };
  pressure?: {
    tendency?: { words: string } | null;
    level?: string;
    reason?: string;
  } | null;
}

/** The almanac inside a property's site answer, or null when GoodEarth sent none. */
export function almanacOf(climate: Record<string, unknown> | null | undefined): Almanac | null {
  if (!climate || !Array.isArray(climate.upcoming)) return null;
  const almanac = climate as unknown as Almanac;
  return almanac.upcoming.length || almanac.conditions ? almanac : null;
}

const has = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value);

export function formatRain(mm: number, units: UnitsSystem): string {
  return units === "imperial" ? `${(mm / 25.4).toFixed(2)} in` : `${mm.toFixed(1)} mm`;
}

const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

/** The point of the compass the wind blows from. */
export function compassPoint(degrees: number): string {
  return POINTS[Math.round((((degrees % 360) + 360) % 360) / 22.5) % 16];
}

/** The World Health Organization's words for the UV index. */
export function uvWord(index: number): string {
  const uv = Math.round(index);
  if (uv < 3) return "Low";
  if (uv < 6) return "Moderate";
  if (uv < 8) return "High";
  return uv < 11 ? "Very high" : "Extreme";
}

export interface StationTile {
  key: string;
  kind: string;
  label: string;
  value: string;
  note?: string;
  /** Where the reading falls on its instrument's scale, 0 to 1. */
  level?: number;
  /** Where the wind blows from, in degrees. */
  bearing?: number;
}

/** Scales are FieldData's own instrument scales, in SI. */
const TILES: Record<string, { label: string; min?: number; max?: number }> = {
  relative_humidity: { label: "Humidity", min: 0, max: 100 },
  wind_speed: { label: "Wind" },
  pressure: { label: "Pressure", min: 950, max: 1050 },
  rain_total: { label: "Rain today" },
  rain_rate: { label: "Rain rate" },
  solar_radiation: { label: "Sun strength", min: 0, max: 1200 },
  uv_index: { label: "UV index", min: 0, max: 12 },
  soil_temperature: { label: "Soil temperature", min: -10, max: 40 },
  soil_moisture: { label: "Soil moisture", min: 0, max: 100 },
  leaf_wetness: { label: "Leaf wetness", min: 0, max: 100 },
};
const ORDER = Object.keys(TILES);

const kindOf = (reading: WeatherReading) => reading.sensor_kind.replaceAll(" ", "_").toLowerCase();

function readingValue(reading: WeatherReading, units: UnitsSystem): string {
  const { quantity, unit = "" } = reading;
  switch (unit) {
    case "°C": return formatTemperature(quantity, unit, units);
    case "hPa": return formatPressure(quantity, unit, units);
    case "m/s": return formatWind(quantity, unit, units);
    case "mm": return formatRain(quantity, units);
    case "mm/h": return `${formatRain(quantity, units)}/h`;
    case "%": return `${Math.round(quantity)}%`;
    case "index": return String(Math.round(quantity));
    default: return `${Math.round(quantity * 10) / 10} ${unit}`.trim();
  }
}

/** The air temperature the station reports now, as the headline shows it. */
export function airTemperature(readings: WeatherReading[]): WeatherReading | undefined {
  return readings.find((row) => ["air_temperature", "temperature", "temp"].includes(kindOf(row)) && has(row.quantity));
}

/** Every reading but the air temperature, sky first and then the ground. Wind speed and direction share a tile. */
export function stationTiles(readings: WeatherReading[], units: UnitsSystem, almanac: Almanac | null): StationTile[] {
  const air = airTemperature(readings);
  const rows = readings.filter((row) => row !== air && has(row.quantity));
  const bearing = rows.find((row) => kindOf(row) === "wind_direction")?.quantity;
  const speed = rows.some((row) => kindOf(row) === "wind_speed");
  const rank = (row: WeatherReading) => {
    const at = ORDER.indexOf(kindOf(row));
    return at < 0 ? ORDER.length : at;
  };
  return rows
    .filter((row) => !(speed && kindOf(row) === "wind_direction"))
    .sort((a, b) => rank(a) - rank(b) || (a.channel ?? 0) - (b.channel ?? 0))
    .map((row) => {
      const kind = kindOf(row);
      const spec = TILES[kind];
      const name = spec?.label ?? kind.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
      const probe = row.channel_name || (row.channel != null ? String(row.channel) : "");
      const tile: StationTile = {
        key: `${kind}:${row.channel ?? ""}:${row.channel_name ?? ""}`,
        kind,
        label: probe ? `${name}, ${probe}` : name,
        value: kind === "wind_direction" ? compassPoint(row.quantity) : readingValue(row, units),
      };
      if (spec?.min != null && spec.max != null) {
        tile.level = Math.min(1, Math.max(0, (row.quantity - spec.min) / (spec.max - spec.min)));
      }
      if (kind === "wind_direction") tile.bearing = row.quantity;
      if (kind === "wind_speed" && has(bearing)) {
        tile.bearing = bearing;
        // A vane in still air still points somewhere, and that is not a wind.
        tile.note = row.quantity > 0 ? `From ${compassPoint(bearing)}` : "Calm";
      }
      if (kind === "uv_index") tile.note = uvWord(row.quantity);
      const words = almanac?.pressure?.tendency?.words;
      if (kind === "pressure" && words) tile.note = words.replace(/^./, (letter) => letter.toUpperCase());
      return tile;
    });
}

const atNoon = (day: string) => new Date(`${day.slice(0, 10)}T12:00:00`);

export const weekday = (day: string) => atNoon(day).toLocaleDateString(undefined, { weekday: "short" });
export const shortDate = (day: string) => atNoon(day).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** A local clock time from the almanac's `2027-01-01T07:26`, which carries no offset. */
export function clockTime(iso: string | null | undefined): string {
  const [, hour, minute] = /T(\d{2}):(\d{2})/.exec(iso ?? "") ?? [];
  if (!hour) return "";
  return new Date(2000, 0, 1, Number(hour), Number(minute)).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export interface ForecastDay {
  date: string;
  name: string;
  sky: Sky;
  high: string;
  low: string;
  /** The day's range on the fortnight's shared scale, 0 at its coldest and 1 at its warmest. */
  from: number;
  to: number;
  chance: string;
  detail: string;
}

const degree = (f: number | null, units: UnitsSystem) => (has(f) ? formatTemperature(f, "F", units).replace(/\s*°.*/, "°") : "—");

/** The days ahead, every one on the same temperature scale. */
export function forecastDays(almanac: Almanac, units: UnitsSystem): ForecastDay[] {
  const temps = almanac.upcoming.flatMap((day) => [day.high_f, day.low_f]).filter(has);
  const floor = Math.min(...temps);
  const span = Math.max(...temps) - floor || 1;
  return almanac.upcoming.map((day) => {
    const today = day.date === almanac.as_of;
    const chance = has(day.precip_chance_pct) ? Math.round(day.precip_chance_pct) : 0;
    const wind = has(day.wind?.speed_mph)
      ? `Wind ${formatWind(day.wind.speed_mph, "mph", units)}${day.wind.from ? ` from ${day.wind.from}` : ""}`
      : "";
    return {
      date: day.date,
      name: today ? "Today" : weekday(day.date),
      sky: day.sky,
      high: degree(day.high_f, units),
      low: degree(day.low_f, units),
      from: has(day.low_f) ? (day.low_f - floor) / span : 0,
      to: has(day.high_f) ? (day.high_f - floor) / span : 0,
      chance: chance ? `${chance}%` : "",
      detail: [
        `${day.sky.label}, high ${degree(day.high_f, units)}, low ${degree(day.low_f, units)}`,
        chance ? `${chance}% chance of rain or snow` : "No rain or snow expected",
        has(day.precip_in) && day.precip_in > 0 ? `${formatRain(day.precip_in * 25.4, units)} of water` : "",
        wind,
        has(day.humidity_pct) ? `Humidity ${Math.round(day.humidity_pct)}%` : "",
      ].filter(Boolean).join(". ") + ".",
    };
  });
}

/** Today's forecast high against the ten-season mean for the date. */
export function againstNormal(almanac: Almanac, units: UnitsSystem): string {
  const high = almanac.conditions?.high_f;
  const usual = almanac.measures?.temp_max?.normal_today?.mean;
  if (!has(high) || !has(usual)) return "";
  const gap = Math.round(units === "imperial" ? high - usual : (high - usual) * (5 / 9));
  if (gap === 0) return "Today's high is usual for the date";
  return `Today's high is ${Math.abs(gap)}° ${gap > 0 ? "above" : "below"} usual`;
}

/** GoodEarth words its storm reason in hPa; this says it in the reader's units. */
export function stormReason(reason: string, units: UnitsSystem): string {
  if (units === "metric") return reason;
  return reason.replace(/(\d+(?:\.\d+)?) hPa/g, (_, hpa) => formatPressure(Number(hpa), "hPa", units));
}
