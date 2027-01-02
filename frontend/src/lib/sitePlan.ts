/** The parcel as a drawing: its outline at true shape, its sides, and the survey course each side answers to. */

import type { UnitsSystem } from "@tollbooth-dpyc/web";
import type { BoundaryCourse } from "./boundary.ts";
import { IMAGERY, polygonRings, type PolygonGeom } from "./places.ts";

const FEET_PER_METER = 1 / 0.3048;
const METERS_PER_DEGREE = 111_320;

export interface PlanSide {
  from: [number, number];
  to: [number, number];
  /** The unit vector that points off the parcel, where a label has room. */
  out: [number, number];
  /** The course in the record that runs along this side. */
  course?: BoundaryCourse;
}

export interface SitePlan {
  width: number;
  height: number;
  path: string;
  sides: PlanSide[];
  bar: { length: number; label: string };
  /** The aerial photograph under the drawing, a square at a time. */
  tiles: { url: string; x: number; y: number; size: number }[];
}

const WIDTH = 440;
const MARGIN = 38;
const FOOT = 22;

function bearingDegrees(course: BoundaryCourse): number | null {
  const given = Number.parseFloat(course.azimuth);
  if (Number.isFinite(given)) return given;
  const match = /^([NS])\s*(\d+)°\s*(?:(\d+)['′])?.*([EW])/i.exec(course.bearing);
  if (!match) return null;
  const angle = Number(match[2]) + Number(match[3] ?? 0) / 60;
  const south = match[1].toUpperCase() === "S";
  const west = match[4].toUpperCase() === "W";
  if (south) return west ? 180 + angle : 180 - angle;
  return west ? 360 - angle : angle;
}

function courseMeters(course: BoundaryCourse): number {
  const length = Number.parseFloat(course.distance.replaceAll(",", ""));
  return /\bm/i.test(course.distance) ? length : length / FEET_PER_METER;
}

/** The angle between two lines, whichever way each was walked. */
function lineGap(a: number, b: number): number {
  const gap = Math.abs(a - b) % 180;
  return Math.min(gap, 180 - gap);
}

const TILE = 256;
const MAX_ZOOM = 19;

const mercatorX = (lon: number) => (lon + 180) / 360;
const mercatorY = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;

/**
 * The map tiles that cover the sheet. Across one parcel Web Mercator and the drawing's own
 * projection differ only by a scale, so a tile needs no warping, only a place and a size.
 */
function aerial(west: number, north: number, perDegree: number, origin: [number, number], width: number, height: number): SitePlan["tiles"] {
  const world = perDegree * 360;
  // Sharp at twice the drawing's own size, as most screens show it.
  const zoom = Math.min(MAX_ZOOM, Math.round(Math.log2((world * 2) / TILE)));
  const count = 2 ** zoom;
  const size = world / count;
  const column = mercatorX(west) * count - origin[0] / size;
  const line = mercatorY(north) * count - origin[1] / size;
  const tiles: SitePlan["tiles"] = [];
  for (let x = Math.floor(column); x < column + width / size; x += 1) {
    for (let y = Math.floor(line); y < line + height / size; y += 1) {
      const url = IMAGERY.replace("{z}", String(zoom)).replace("{y}", String(y)).replace("{x}", String(x));
      tiles.push({ url, x: (x - column) * size, y: (y - line) * size, size });
    }
  }
  return tiles;
}

/** The longest 1, 2 or 5 times a power of ten that fits. */
function roundLength(most: number): number {
  const power = 10 ** Math.floor(Math.log10(most));
  return ([5, 2, 1].find((step) => step * power <= most) ?? 1) * power;
}

export function sitePlan(geometry: PolygonGeom | null | undefined, courses: BoundaryCourse[], units: UnitsSystem): SitePlan | null {
  const rings = polygonRings(geometry);
  if (!rings.length) return null;
  const points = rings.flat();
  const west = Math.min(...points.map((point) => point[0]));
  const north = Math.max(...points.map((point) => point[1]));
  const south = Math.min(...points.map((point) => point[1]));
  // A degree east is shorter than a degree north away from the equator.
  const east = METERS_PER_DEGREE * Math.cos((((north + south) / 2) * Math.PI) / 180);
  const ground = rings.map((ring) => ring.map(([lon, lat]) => [(lon - west) * east, (north - lat) * METERS_PER_DEGREE] as [number, number]));
  const spanX = Math.max(...ground.flat().map((point) => point[0]), 1);
  const spanY = Math.max(...ground.flat().map((point) => point[1]), 1);
  const scale = Math.min((WIDTH - MARGIN * 2) / spanX, (WIDTH - MARGIN * 2) / spanY);
  const width = Math.max(spanX * scale + MARGIN * 2, 300);
  // The foot of the sheet keeps the scale bar clear of the lowest corner.
  const height = Math.max(spanY * scale + MARGIN * 2 + FOOT, width * 0.72);
  const left = (width - spanX * scale) / 2;
  const top = (height - FOOT - spanY * scale) / 2;
  const place = ([x, y]: [number, number]): [number, number] => [left + x * scale, top + y * scale];

  const open = new Set(courses);
  const sides: PlanSide[] = [];
  const outer = ground[0];
  const turn = outer.slice(1).reduce((sum, [x, y], i) => sum + outer[i][0] * y - x * outer[i][1], 0) > 0 ? 1 : -1;
  for (let i = 1; i < outer.length; i += 1) {
    const dx = outer[i][0] - outer[i - 1][0];
    const dy = outer[i][1] - outer[i - 1][1];
    const length = Math.hypot(dx, dy);
    if (length < 0.1) continue;
    const azimuth = (Math.atan2(dx, -dy) * 180) / Math.PI;
    const course = [...open]
      .filter((each) => {
        const bearing = bearingDegrees(each);
        const meters = courseMeters(each);
        return bearing != null && lineGap(bearing, azimuth) < 3 && Math.abs(meters - length) < Math.max(length * 0.04, 2);
      })
      .sort((a, b) => Math.abs(courseMeters(a) - length) - Math.abs(courseMeters(b) - length))[0];
    if (course) open.delete(course);
    sides.push({ from: place(outer[i - 1]), to: place(outer[i]), out: [(dy / length) * turn, (-dx / length) * turn], course });
  }

  const unit = units === "imperial" ? { perMeter: FEET_PER_METER, name: "ft" } : { perMeter: 1, name: "m" };
  const bar = roundLength((width * 0.28 * unit.perMeter) / scale);
  return {
    width,
    height,
    path: ground.map((ring) => `M${ring.map((point) => place(point).map((n) => n.toFixed(1)).join(" ")).join("L")}Z`).join(""),
    sides,
    bar: { length: (bar / unit.perMeter) * scale, label: `${bar.toLocaleString("en-US")} ${unit.name}` },
    tiles: aerial(west, north, east * scale, [left, top], width, height),
  };
}
