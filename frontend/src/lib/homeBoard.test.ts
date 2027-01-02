import { describe, expect, it } from "vitest";
import { deviceLine, houseTiles, silentDevices } from "./homeBoard.ts";
import type { HomeDevice } from "./mcp.ts";

const device = (name: string, readings: [string, number][], extra: Partial<HomeDevice> = {}): HomeDevice =>
  ({ name, room: "Hall", reachable: true, readings: readings.map(([kind, value]) => ({ kind, value, unit: "" })), ...extra });

describe("home board", () => {
  it.each([
    [device("Reading Lamp", [["power", 0]], { type: "outlet" }), "light-off", "Off"],
    [device("Floor Fan", [["power", 1]], { type: "outlet" }), "fan", "On"],
    [device("Heater plug", [["power", 1]], { type: "outlet" }), "power", "On"],
    [device("Back Door", [["contact", 1]]), "door-open", "Open"],
    [device("Basement Sensor", [["leak", 1], ["temperature", 12]]), "leak", "Water detected"],
    [device("tado Bridge", []), "device", ""],
    [device("Old device", [], { readings: undefined }), "device", ""],
  ])("words %#", (row, icon, text) => {
    expect(deviceLine(row)).toMatchObject({ icon, text });
  });

  it("gives tiles only to what the home reports", () => {
    const counts = { devices: 2, reachable: 2, unreachable: 0, battery_low: 0 };
    expect(houseTiles(counts, "imperial").map((tile) => tile.key)).toEqual(["online"]);
    const wet = houseTiles({ ...counts, states: { leak: { active: 1, sensors: 1 } } }, "imperial").find((tile) => tile.key === "safety");
    expect(wet).toMatchObject({ value: "Detected", note: "Water", alert: true });
  });

  it("counts silent devices HomeData leaves unnamed", () => {
    const rooms = [{ name: "Hall", devices: [device("Lamp", [], { reachable: false })] }];
    expect(silentDevices({ devices: 3, reachable: 1, unreachable: 2, battery_low: 0, rooms })).toEqual({ named: [{ name: "Lamp", room: "Hall" }], others: 1 });
  });
});
