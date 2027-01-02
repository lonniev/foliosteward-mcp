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

export function terrainFacts(terrain: Record<string, unknown> | null | undefined): SiteFact[] {
  if (!terrain) return [];
  const facts: SiteFact[] = [];
  const elevation = terrain.elevation_m ?? terrain.elevation;
  const elevNum = numberOf(elevation);
  if (elevNum != null) facts.push({ label: "Elevation", value: `${elevNum} m` });
  else if (elevation && typeof elevation === "object") {
    const min = numberOf((elevation as { min?: unknown }).min);
    const max = numberOf((elevation as { max?: unknown }).max);
    if (min != null && max != null) facts.push({ label: "Elevation", value: `${min}–${max} m` });
  }
  const slope = numberOf(terrain.slope_pct ?? terrain.slope ?? (terrain.grade as { slope_pct?: unknown } | undefined)?.slope_pct);
  if (slope != null) facts.push({ label: "Slope", value: `${slope}%` });
  const source = textOf(terrain.source) || textOf((terrain.layers as { terrain?: { source?: unknown } } | undefined)?.terrain?.source);
  if (source) facts.push({ label: "Source", value: source });
  return facts;
}

export function soilFacts(soil: Record<string, unknown> | null | undefined): SiteFact[] {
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
  const water = numberOf(column.awc_root_zone_mm) ?? numberOf(soil.awc_root_zone_mm);
  if (water != null) facts.push({ label: "Root water", value: `${water} mm` });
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
}): SiteFact[] {
  return [...terrainFacts(site.terrain), ...soilFacts(site.soil), ...climateFacts(site.climate)];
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
