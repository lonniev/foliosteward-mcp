import { displayTimeZone, formatDateTime } from "@tollbooth-dpyc/web";
import type { HomeSensor, LocateOutcome, PropertyLocation } from "./mcp.ts";

export interface PolygonGeom {
  type?: string;
  coordinates?: number[][][];
}

/** The closed rings of a GeoJSON Polygon, as [lon, lat] points; nothing for anything else. */
export function polygonRings(geometry: PolygonGeom | null | undefined): number[][][] {
  if (!geometry || geometry.type !== "Polygon" || !Array.isArray(geometry.coordinates)) return [];
  return geometry.coordinates.filter((ring) => Array.isArray(ring) && ring.length >= 4);
}

/** Esri World Imagery, the aerial base every FolioSteward map uses. */
export const IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
export const IMAGERY_ATTRIBUTION = "Imagery © Esri";

/** Public records shout their place names. "PANTON" reads as "Panton"; a name with its own capitals is left alone. */
export function placeText(value: string | null | undefined): string {
  const text = (value ?? "").trim();
  if (text.length < 3 || /\p{Ll}/u.test(text)) return text;
  return text.toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (_all, before: string, letter: string) => before + letter.toUpperCase());
}

/** A moment with its four-digit year and zone, in the patron's chosen time zone. */
export function seenAt(iso: string): string {
  return formatDateTime(iso, displayTimeZone(), {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

export function locatedLabel(location: PropertyLocation): string {
  return location.source === "GoodEarth" ? "Located via GoodEarth" : location.source;
}

/** What the save of a property says about putting it on the map. */
export function locateNote(outcome: LocateOutcome | undefined): string {
  if (!outcome) return "";
  if (outcome.status === "located") return "Located via GoodEarth.";
  if (outcome.error_code === "goodearth_connect") return "Connect GoodEarth on the Services tab to put it on the map.";
  return outcome.message || outcome.error || "";
}

function amount(value: number | undefined): string {
  return Number(value ?? 0).toLocaleString("en-US", { maximumFractionDigits: 1 });
}

/** One sensor family in a line: "Temperature 18–21 °C" or "Contact 1 of 4 open". */
export function homeSensorText(sensor: HomeSensor): string {
  if (sensor.active_label) return `${sensor.label} ${sensor.active ?? 0} of ${sensor.count} ${sensor.active_label}`;
  const range = sensor.min === sensor.max ? amount(sensor.min) : `${amount(sensor.min)}–${amount(sensor.max)}`;
  return `${sensor.label} ${range}${sensor.unit ? ` ${sensor.unit}` : ""}`;
}

export function roundedHomeRange(min: number | undefined, max: number | undefined): string {
  const a = Math.round(Number(min ?? 0) * 10) / 10;
  const b = Math.round(Number(max ?? 0) * 10) / 10;
  return a === b ? String(a) : `${a}–${b}`;
}

/** Why the sensor counts are missing, and what the patron does about it. */
export function homeProblem(code: string | undefined, message: string | undefined): string {
  if (code === "homedata_connect") return "Connect HomeData on the Services tab to read the sensors.";
  if (code === "insufficient_balance" || code === "payment_required") return "Buy HomeData credits to read the sensors.";
  if (/not an owner/i.test(message ?? "")) return "Add your npub to the home's owners in the HomeData app to read the sensors.";
  return "HomeData could not read the sensors just now.";
}
