/** One glance at a residence: is it connected, and is it well? */

import type { ResidenceStatus, WeatherReading } from "./mcp.ts";
import { seenAt } from "./places.ts";

export type HealthTone = "well" | "look" | "alert" | "lost" | "idle";

export interface Range {
  min: number;
  max: number;
  unit: string;
}

interface Sensors {
  active: number;
  sensors: number;
}

export interface HomeReading {
  tone: Exclude<HealthTone, "idle">;
  title: string;
  line: string;
  heardAt: string;
  /** The numbers below are current. When false they are the last ones known. */
  current: boolean;
  devices: number | null;
  reachable: number | null;
  lowBattery: number | null;
  temperature: Range | null;
  humidity: Range | null;
  /** Null when the home did not report this kind of sensor at all. */
  leak: Sensors | null;
  smoke: Sensors | null;
  carbonMonoxide: Sensors | null;
  /** The home sent sensor states, so a missing kind means no such sensor. */
  statesKnown: boolean;
  attention: { name: string; room: string; flags: string[] }[];
}

/** Security devices never appear on this page, whichever reading named them. */
const PRIVATE_DEVICE = /camera|lock|alarm|garage door/i;

export function agoText(iso: string, now = Date.now()): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "";
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  return seenAt(iso);
}

function count(value: number, noun: string, plural = `${noun}s`): string {
  return `${value} ${value === 1 ? noun : plural}`;
}

function widen(held: Range | null, next: Range | undefined): Range | null {
  if (!next || !Number.isFinite(next.min) || !Number.isFinite(next.max)) return held;
  if (!held) return { min: next.min, max: next.max, unit: next.unit || "" };
  if (held.unit !== (next.unit || "")) return held;
  return { ...held, min: Math.min(held.min, next.min), max: Math.max(held.max, next.max) };
}

function add(held: Sensors | null, next: Sensors | undefined): Sensors | null {
  if (!next) return held;
  return { active: (held?.active ?? 0) + (next.active || 0), sensors: (held?.sensors ?? 0) + (next.sensors || 0) };
}

function pick<T>(record: Record<string, T> | undefined, pattern: RegExp): T | undefined {
  const key = Object.keys(record ?? {}).find((name) => pattern.test(name));
  return key ? record?.[key] : undefined;
}

/** Every home linked to the asset, read as one. Null when none is linked. */
export function readHome(status: ResidenceStatus | null | undefined, now = Date.now()): HomeReading | null {
  if (!status?.linked) return null;
  const homes = status.homes?.length ? status.homes : [status];
  const read = homes.filter((home) => home.success !== false && home.access !== "none" && !home.error_code && home.summary);
  const silent = read.filter((home) => home.publishing !== "live" && home.publishing !== "late");
  const late = read.filter((home) => home.publishing === "late");
  const out = homes.length - read.length + silent.length;

  let devices = 0;
  let reachable = 0;
  let unreachable = 0;
  let lowBattery = 0;
  let temperature: Range | null = null;
  let humidity: Range | null = null;
  let leak: Sensors | null = null;
  let smoke: Sensors | null = null;
  let carbonMonoxide: Sensors | null = null;
  const attention: HomeReading["attention"] = [];
  for (const { summary } of read) {
    if (!summary) continue;
    devices += summary.devices || 0;
    reachable += summary.reachable || 0;
    unreachable += summary.unreachable || 0;
    lowBattery += summary.battery_low || 0;
    temperature = widen(temperature, pick(summary.ranges, /temp/i));
    humidity = widen(humidity, pick(summary.ranges, /humid/i));
    leak = add(leak, pick(summary.states, /leak/i));
    smoke = add(smoke, pick(summary.states, /smoke/i));
    carbonMonoxide = add(carbonMonoxide, pick(summary.states, /carbon.?monoxide/i));
    for (const row of summary.attention ?? []) {
      if (PRIVATE_DEVICE.test(`${row.accessory} ${row.room}`)) continue;
      attention.push({ name: row.accessory, room: row.room, flags: row.flags });
    }
  }

  // The oldest reading speaks for them all, so the page never sounds fresher than it is.
  const heardAt = read.map((home) => home.last_snapshot_at || "").filter(Boolean).sort()[0] ?? "";
  const heard = heardAt ? agoText(heardAt, now) : "";
  const current = out < homes.length;
  const danger = [
    leak?.active ? "Water detected" : "",
    smoke?.active ? "Smoke detected" : "",
    carbonMonoxide?.active ? "Carbon monoxide detected" : "",
  ].filter(Boolean);

  let tone: HomeReading["tone"] = "well";
  let title = "All is well";
  let line = heard ? `Connected, heard from ${heard}` : "Connected";
  if (danger.length) {
    tone = "alert";
    title = danger[0];
    line = [
      danger.length > 1 ? `Also ${danger.slice(1).join(" and ").toLowerCase()}.` : "",
      out ? `Last heard from ${heard || "some time ago"}` : line,
    ].filter(Boolean).join(" ");
  } else if (!current) {
    tone = "lost";
    title = "Out of touch";
    line = heard ? `Last heard from ${heard}` : "The home has not reported in";
  } else if (out || late.length || unreachable || lowBattery) {
    tone = "look";
    title = "Worth a look";
    line = out
      ? `${count(out, "home")} of ${homes.length} cannot be reached`
      : late.length
        ? `Running late, last heard from ${heard || "some time ago"}`
        : unreachable
          ? `Connected, but ${count(unreachable, "device is", "devices are")} quiet`
          : `Connected, but ${count(lowBattery, "battery is", "batteries are")} low`;
  }

  return {
    tone, title, line, heardAt, current,
    devices: read.length ? devices : null,
    reachable: read.length ? reachable : null,
    lowBattery: read.length ? lowBattery : null,
    temperature, humidity, leak, smoke, carbonMonoxide,
    statesKnown: read.some((home) => home.summary?.states != null),
    attention,
  };
}

/** One hazard in a word: "Dry", "Detected", "Unknown", or "No sensors". */
export function hazardText(home: HomeReading, sensors: Sensors | null, clear: string): string {
  if (sensors?.active) return "Detected";
  if (!home.current) return "Unknown";
  if (!sensors?.sensors) return home.statesKnown ? "No sensors" : "Unknown";
  return clear;
}

/** Leaks, smoke and carbon monoxide in one phrase for the panel. */
export function safetyText(home: HomeReading): string {
  if (home.leak?.active || home.smoke?.active || home.carbonMonoxide?.active) return "Detected";
  if (!home.current) return "Unknown";
  const air = Boolean(home.smoke?.sensors || home.carbonMonoxide?.sensors);
  if (home.leak?.sensors) return air ? "Dry and clear" : "Dry";
  if (air) return "Clear";
  return home.statesKnown ? "No sensors" : "Unknown";
}

/** When the station last spoke. */
export function weatherSeen(observedAt: string | undefined, readings: WeatherReading[] | undefined): string {
  return observedAt || (readings ?? []).map((row) => row.observed_at || "").sort().at(-1) || "";
}
