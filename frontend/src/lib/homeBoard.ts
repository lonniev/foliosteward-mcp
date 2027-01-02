/**
 * What the Home dashboard shows, from the residence status the property page already holds.
 * HomeKit reports temperature in °C; each reading's `kind` is named in the service's homedata.py.
 */

import { formatHumidity, formatTemperature, formatTemperatureRange, type UnitsSystem } from "@tollbooth-dpyc/web";
import type { HomeDevice, ResidenceStatus } from "./mcp.ts";

type Summary = NonNullable<ResidenceStatus["summary"]>;

export type BoardIcon =
  | "temperature" | "humidity" | "online" | "light" | "light-off" | "door" | "door-open" | "motion" | "leak" | "smoke"
  | "power" | "fan" | "air" | "shade" | "device";

export interface BoardTile {
  key: string;
  icon: BoardIcon;
  label: string;
  value: string;
  note?: string;
  /** How much of a whole, 0 to 1. */
  level?: number;
  alert?: boolean;
}

export interface DeviceLine {
  name: string;
  icon: BoardIcon;
  /** What it reads, in a word or two. Blank for a bridge, which reads nothing. */
  text: string;
  /** Lit, moving or open right now. */
  active: boolean;
  alert: boolean;
  lowBattery: boolean;
}

export interface RoomBoard {
  name: string;
  temperature?: string;
  humidity?: string;
  /** What the room's thermostat is doing: "Heating to 70 °F". */
  climate?: { text: string; heating: boolean };
  devices: DeviceLine[];
}

const AIR = ["Excellent", "Good", "Fair", "Inferior", "Poor"];

function read(device: HomeDevice, kind: string): number | undefined {
  return device.readings?.find((reading) => reading.kind === kind)?.value;
}

function temperature(device: HomeDevice, kind: string, units: UnitsSystem): string | undefined {
  const reading = device.readings?.find((row) => row.kind === kind);
  return reading && formatTemperature(reading.value, reading.unit || "C", units);
}

function isLight(device: HomeDevice): boolean {
  const named = /\b(lamp|lights?|bulb|dimmer)\b|lamp$/i.test(device.name);
  return device.type === "light" || (read(device, "power") != null && named);
}

/** A switch is on by its power; a fan by being active. */
function isOn(device: HomeDevice): boolean | undefined {
  const value = read(device, "power") ?? read(device, "active");
  return value == null ? undefined : value > 0;
}

function onText(on: boolean, percent: number | undefined): string {
  return on ? (percent ? `On, ${Math.round(percent)}%` : "On") : "Off";
}

/** The one thing worth saying about a device, apart from the room's own temperature and humidity. */
export function deviceLine(device: HomeDevice): DeviceLine {
  const line = (icon: BoardIcon, text: string, active = false, alert = false): DeviceLine =>
    ({ name: device.name, icon, text, active, alert, lowBattery: Boolean(device.low_battery) });
  const value = (kind: string) => read(device, kind);

  const leak = value("leak");
  if (leak != null) return line("leak", leak ? "Water detected" : "Dry", false, leak > 0);
  const smoke = value("smoke");
  const monoxide = value("carbon_monoxide");
  if (smoke != null || monoxide != null) {
    return line("smoke", smoke ? "Smoke detected" : monoxide ? "Carbon monoxide" : "Clear", false, Boolean(smoke || monoxide));
  }
  const contact = value("contact");
  if (contact != null) return line(contact ? "door-open" : "door", contact ? "Open" : "Closed", contact > 0);
  const moving = value("motion") ?? value("occupancy");
  if (moving != null) return line("motion", moving ? (value("motion") ? "Motion" : "Occupied") : "Still", moving > 0);
  const on = isOn(device);
  if (on != null && isLight(device)) return line(on ? "light" : "light-off", onText(on, value("brightness")), on);
  if (on != null && (device.type === "fan" || /\bfan\b/i.test(device.name))) return line("fan", onText(on, value("fan_speed")), on);
  if (on != null && device.type !== "thermostat") return line("power", onText(on, undefined), on);
  const position = value("position");
  if (position != null) return line("shade", position >= 99 ? "Open" : position <= 1 ? "Closed" : `${Math.round(position)}% open`, position > 1);
  const air = AIR[(value("air_quality") ?? 0) - 1];
  if (air) return line("air", `${air} air`, false, air === "Poor");
  const co2 = value("carbon_dioxide");
  if (co2 != null) return line("air", `${Math.round(co2)} ppm CO₂`);
  return line(value("temperature") != null ? "temperature" : value("humidity") != null ? "humidity" : "device", "");
}

function climateOf(device: HomeDevice, units: UnitsSystem): RoomBoard["climate"] {
  const goal = temperature(device, "target_temperature", units);
  if (!goal) return undefined;
  const now = read(device, "heating");
  if (now === 1) return { text: `Heating to ${goal}`, heating: true };
  if (now === 2) return { text: `Cooling to ${goal}`, heating: false };
  return read(device, "climate_mode") === 0 ? { text: "Heating off", heating: false } : { text: `Set to ${goal}`, heating: false };
}

/** Each room with what answers in it. Rooms where nothing answers are left to the "Not answering" list. */
export function roomBoards(summary: Summary | undefined, units: UnitsSystem): RoomBoard[] {
  return (summary?.rooms ?? []).flatMap((room) => {
    const answering = room.devices.filter((device) => device.reachable);
    if (!answering.length) return [];
    // A thermostat speaks for its room; a plain sensor does where there is none.
    const ordered = [...answering].sort((a, b) => Number(b.type === "thermostat") - Number(a.type === "thermostat"));
    const warm = ordered.find((device) => read(device, "temperature") != null);
    const damp = ordered.find((device) => read(device, "humidity") != null);
    const humidity = damp && read(damp, "humidity");
    const thermostat = ordered.find((device) => read(device, "target_temperature") != null);
    // A device whose every word is already in the room's own line needs no row, unless its battery does.
    const spoken = (device: HomeDevice) => !device.low_battery && !deviceLine(device).text && (device === warm || device === damp || device === thermostat);
    const lines = answering.filter((device) => !spoken(device)).map((device) => {
      const line = deviceLine(device);
      if (!line.text && device !== warm && read(device, "temperature") != null) line.text = temperature(device, "temperature", units) ?? "";
      return line;
    });
    return [{
      name: room.name,
      temperature: warm && temperature(warm, "temperature", units),
      humidity: humidity == null ? undefined : formatHumidity(humidity),
      climate: thermostat && climateOf(thermostat, units),
      devices: lines,
    }];
  });
}

/** Devices that do not answer, by name. `others` counts those HomeData leaves unnamed, such as locks and cameras. */
export function silentDevices(summary: Summary | undefined): { named: { name: string; room: string }[]; others: number } {
  const named = summary?.rooms?.length
    ? summary.rooms.flatMap((room) => room.devices.filter((device) => !device.reachable).map((device) => ({ name: device.name, room: room.name })))
    : (summary?.attention ?? []).filter((row) => row.flags.includes("unreachable")).map((row) => ({ name: row.accessory, room: row.room }));
  return { named, others: named.length ? Math.max(0, (summary?.unreachable ?? 0) - named.length) : 0 };
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** The house at a glance. Only what the home reports gets a tile. */
export function houseTiles(summary: Summary, units: UnitsSystem): BoardTile[] {
  const tiles: BoardTile[] = [];
  const devices = (summary.rooms ?? []).flatMap((room) => room.devices.filter((device) => device.reachable).map((device) => ({ ...device, room: room.name })));

  const heat = summary.ranges?.temperature;
  if (heat) {
    const known = devices.filter((device) => read(device, "temperature") != null)
      .sort((a, b) => (read(a, "temperature") ?? 0) - (read(b, "temperature") ?? 0));
    const coolest = known[0]?.room;
    const warmest = known.at(-1)?.room;
    tiles.push({
      key: "temperature", icon: "temperature", label: "Temperature",
      value: formatTemperatureRange(heat.min, heat.max, heat.unit || "C", units),
      note: coolest && warmest && coolest !== warmest ? `Warmest in ${warmest}, coolest in ${coolest}` : undefined,
    });
  }
  const damp = summary.ranges?.humidity;
  if (damp) {
    const low = formatHumidity(damp.min);
    const high = formatHumidity(damp.max);
    tiles.push({
      key: "humidity", icon: "humidity", label: "Humidity", value: low === high ? low : `${low}–${high}`,
      note: damp.max < 30 ? "Dry air" : damp.min > 60 ? "Damp air" : damp.min < 30 ? "Dry in places" : damp.max > 60 ? "Damp in places" : "Comfortable",
    });
  }
  const lights = devices.filter((device) => isLight(device) && isOn(device) != null);
  if (lights.length) {
    const lit = lights.filter(isOn);
    tiles.push({
      key: "lights", icon: lit.length ? "light" : "light-off", label: "Lights", value: lit.length ? `${lit.length} on` : "All off",
      note: lit.length ? [...new Set(lit.map((device) => device.room))].slice(0, 2).join(", ") + (new Set(lit.map((device) => device.room)).size > 2 ? " and more" : "") : `${plural(lights.length, "light")}`,
      level: lit.length / lights.length,
    });
  }
  const doors = summary.states?.contact;
  if (doors?.sensors) {
    tiles.push({
      key: "doors", icon: doors.active ? "door-open" : "door", label: "Doors",
      value: doors.active ? `${doors.active} open` : "All closed", note: plural(doors.sensors, "sensor"),
    });
  }
  const motion = [summary.states?.motion, summary.states?.occupancy].filter((state) => state != null);
  const watching = motion.reduce((sum, state) => sum + state.sensors, 0);
  if (watching) {
    const moving = motion.reduce((sum, state) => sum + state.active, 0);
    const where = [...new Set(devices.filter((device) => read(device, "motion") || read(device, "occupancy")).map((device) => device.room))];
    tiles.push({
      key: "motion", icon: "motion", label: "Motion", value: moving ? "Moving" : "All still",
      note: moving && where.length ? where.slice(0, 2).join(", ") : plural(watching, "sensor"),
    });
  }
  const hazards = (["leak", "smoke", "carbon_monoxide"] as const).map((key) => ({ key, state: summary.states?.[key] })).filter((row) => row.state?.sensors);
  if (hazards.length) {
    const words = { leak: "Water", smoke: "Smoke", carbon_monoxide: "Carbon monoxide" };
    const found = hazards.filter((row) => row.state?.active).map((row) => words[row.key]);
    tiles.push({
      key: "safety", icon: hazards[0].key === "leak" ? "leak" : "smoke", label: "Safety", alert: found.length > 0,
      value: found.length ? "Detected" : "Clear",
      note: found.length ? found.join(", ") : `No ${hazards.map((row) => words[row.key].toLowerCase()).join(" or ")}`,
    });
  }
  tiles.push({
    key: "online", icon: "online", label: "Online", value: `${summary.reachable} of ${summary.devices}`,
    note: summary.battery_low ? `${summary.battery_low} low ${summary.battery_low === 1 ? "battery" : "batteries"}` : summary.unreachable ? `${summary.unreachable} not answering` : "Every device answers",
    level: summary.devices ? summary.reachable / summary.devices : undefined,
  });
  return tiles;
}
