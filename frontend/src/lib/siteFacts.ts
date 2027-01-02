import { formatDistance, formatTemperature, type UnitsSystem } from "@tollbooth-dpyc/web";
import { almanacOf } from "./weatherBoard.ts";

const STATUS_WORDS = new Set(["surveyed", "modeled", "read", "ok", "none", "measured", "detailed"]);

function envelope(value: unknown): unknown {
  if (value && typeof value === "object" && "value" in (value as Record<string, unknown>)) {
    return (value as { value: unknown }).value;
  }
  return value;
}

function textOf(value: unknown): string {
  const inner = envelope(value);
  if (inner == null || inner === "") return "";
  if (typeof inner === "number" && Number.isFinite(inner)) return String(inner);
  if (typeof inner === "string") {
    const trimmed = inner.trim();
    if (!trimmed || STATUS_WORDS.has(trimmed.toLowerCase())) return "";
    return trimmed;
  }
  return "";
}

function numberOf(value: unknown): number | null {
  const inner = envelope(value);
  if (typeof inner === "number" && Number.isFinite(inner)) return inner;
  if (typeof inner === "string" && inner.trim() && Number.isFinite(Number(inner))) return Number(inner);
  return null;
}

export interface SiteFact {
  label: string;
  value: string;
}

/** The lowest and highest ground, in metres, from either shape GoodEarth has sent. */
function elevationRange(terrain: Record<string, unknown>): [number, number] | null {
  const given = terrain.elevation_m as { min?: unknown; max?: unknown } | null | undefined;
  const min = numberOf(terrain.elevation_min_m) ?? numberOf(given?.min);
  const max = numberOf(terrain.elevation_max_m) ?? numberOf(given?.max);
  return min != null && max != null ? [min, max] : null;
}

export function terrainFacts(terrain: Record<string, unknown> | null | undefined, units: UnitsSystem = "metric"): SiteFact[] {
  if (!terrain) return [];
  const facts: SiteFact[] = [];
  const range = elevationRange(terrain);
  const mean = numberOf(terrain.elevation_m ?? terrain.elevation);
  if (range) {
    const [low, high] = range.map((metres) => formatDistance(metres, units));
    facts.push({ label: "Elevation", value: low === high ? low : `${low.replace(/\s.*/, "")}–${high}` });
  } else if (mean != null) facts.push({ label: "Elevation", value: formatDistance(mean, units) });
  const degrees = numberOf(terrain.slope_deg);
  const percent = numberOf(terrain.slope_pct ?? terrain.slope ?? (terrain.grade as { slope_pct?: unknown } | undefined)?.slope_pct);
  if (degrees != null) facts.push({ label: "Slope", value: `${Math.round(degrees * 10) / 10}°` });
  else if (percent != null) facts.push({ label: "Slope", value: `${percent}%` });
  const source = textOf(terrain.source) || textOf((terrain.layers as { terrain?: { source?: unknown } } | undefined)?.terrain?.source);
  if (source) facts.push({ label: "Source", value: source });
  return facts;
}

export function soilFacts(soil: Record<string, unknown> | null | undefined, units: UnitsSystem = "metric"): SiteFact[] {
  if (!soil) return [];
  const facts: SiteFact[] = [];
  const column = (soil.column && typeof soil.column === "object" ? soil.column : soil) as Record<string, unknown>;
  const drainage = textOf(column.drainage_class) || textOf(soil.drainage);
  if (drainage) facts.push({ label: "Drainage", value: drainage });
  const bands = Array.isArray(soil.bands) ? soil.bands : [];
  const top = bands.find((band) => band && typeof band === "object") as Record<string, unknown> | undefined;
  const texture = textOf(top?.texture_class) || textOf(soil.texture);
  if (texture) facts.push({ label: "Texture", value: texture });
  const ph = numberOf(top?.ph_h2o) ?? numberOf(soil.ph);
  if (ph != null) facts.push({ label: "pH", value: String(ph) });
  // GoodEarth names the key for the unit it sent.
  const inches = numberOf(column.awc_root_zone_in);
  const water = inches != null ? inches * 25.4 : numberOf(column.awc_root_zone_mm) ?? numberOf(soil.awc_root_zone_mm);
  if (water != null) facts.push({ label: "Root water", value: units === "imperial" ? `${(water / 25.4).toFixed(1)} in` : `${Math.round(water)} mm` });
  return facts;
}

export function climateFacts(climate: Record<string, unknown> | null | undefined): SiteFact[] {
  if (!climate) return [];
  const facts: SiteFact[] = [];
  const temperature = climate.temperature;
  const now =
    numberOf(temperature && typeof temperature === "object" ? (temperature as { now?: unknown }).now : temperature) ??
    numberOf(climate.temp);
  const unit =
    temperature && typeof temperature === "object" ? String((temperature as { unit?: string }).unit || "°C") : "°C";
  if (now != null) facts.push({ label: "Temperature", value: `${now} ${unit}` });
  const wind = climate.wind;
  const windNow = numberOf(wind && typeof wind === "object" ? (wind as { now?: unknown; speed?: unknown }).now ?? (wind as { speed?: unknown }).speed : wind);
  if (windNow != null) facts.push({ label: "Wind", value: `${windNow}` });
  const pressure = numberOf(
    climate.pressure && typeof climate.pressure === "object"
      ? (climate.pressure as { now?: unknown; hpa?: unknown }).now ?? (climate.pressure as { hpa?: unknown }).hpa
      : climate.pressure,
  );
  if (pressure != null) facts.push({ label: "Pressure", value: `${pressure} hPa` });
  return facts;
}

export function siteSummary(site: {
  terrain?: Record<string, unknown> | null;
  soil?: Record<string, unknown> | null;
  climate?: Record<string, unknown> | null;
  site_note?: string;
  errors?: Record<string, string>;
}, units: UnitsSystem = "metric"): SiteFact[] {
  return [...terrainFacts(site.terrain, units), ...soilFacts(site.soil, units), ...climateFacts(site.climate)];
}

export type GroundKey = "terrain" | "soil" | "climate";

export interface GroundCard {
  key: GroundKey;
  title: string;
  /** The reading that leads. Empty when GoodEarth sent none. */
  figure: string;
  notes: string[];
  /** What the card will hold, said while it is empty. */
  promise: string;
}

/** Terrain, soil and climate as three cards, each with one leading figure. All three are there even with nothing read. */
export function groundCards(
  site: { terrain?: Record<string, unknown> | null; soil?: Record<string, unknown> | null; climate?: Record<string, unknown> | null } | null,
  units: UnitsSystem,
): GroundCard[] {
  const almanac = almanacOf(site?.climate);
  const today = almanac?.conditions;
  const usual = almanac?.measures?.temp_max?.normal_today?.mean;
  const sky: SiteFact[] = almanac
    ? [
        usual != null ? { label: "Usual high", value: `${formatTemperature(usual, "F", units)} usual high` } : null,
        today?.high_f != null ? { label: "Today", value: `${formatTemperature(today.high_f, "F", units)} high today` } : null,
        today?.daylight_hours != null ? { label: "Daylight", value: `${today.daylight_hours.toFixed(1)} h of daylight` } : null,
      ].filter((fact) => fact != null)
    : climateFacts(site?.climate);
  // Where the survey came from is GoodEarth's page to tell.
  const ground = terrainFacts(site?.terrain, units).filter((fact) => fact.label !== "Source");
  const capital = (text: string) => text.replace(/^./, (letter) => letter.toUpperCase());
  const card = (key: GroundKey, title: string, promise: string, facts: SiteFact[], plain: string[]): GroundCard => ({
    key,
    title,
    promise,
    figure: capital(facts[0]?.value ?? ""),
    notes: [
      ...(facts[0]?.label === "Elevation" ? ["Above sea level"] : []),
      ...facts.slice(1).map((fact) => capital(plain.includes(fact.label) ? fact.value : `${fact.label} ${fact.value}`)),
    ],
  });
  return [
    card("terrain", "Terrain", "Elevation and slope", ground, []),
    card("soil", "Soil", "Drainage, texture and pH", soilFacts(site?.soil, units), ["Drainage", "Texture"]),
    card("climate", "Climate", "Usual temperature and daylight", sky, ["Today", "Daylight"]),
  ];
}

/** Why the Land figure has nothing from GoodEarth, and what would bring it. */
export function siteGap(site: { site_note?: string; site_code?: string; errors?: Record<string, string> } | null): string {
  if (site?.site_code === "insufficient_balance") return "Add GoodEarth credits to read the soil and terrain";
  if (site?.site_code === "goodearth_connect") return "Connect GoodEarth to read the soil and terrain";
  if (site?.errors?.terrain || site?.errors?.soil) return "GoodEarth did not answer. Try later.";
  return site?.site_note || "GoodEarth has no soil or terrain for this ground";
}

export function isStatusWord(value: string): boolean {
  return STATUS_WORDS.has(value.trim().toLowerCase());
}
