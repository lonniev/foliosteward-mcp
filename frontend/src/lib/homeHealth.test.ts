import { describe, expect, it } from "vitest";
import { hazardText, readHome, safetyText } from "./homeHealth.ts";
import type { ResidenceStatus } from "./mcp.ts";

const NOW = Date.parse("2027-06-10T12:00:00Z");
const HEARD = "2027-06-10T11:56:00Z";

function home(over: Partial<ResidenceStatus> = {}, summary: Partial<NonNullable<ResidenceStatus["summary"]>> = {}): ResidenceStatus {
  return {
    success: true, linked: true, access: "owner", publishing: "live", last_snapshot_at: HEARD,
    summary: {
      devices: 42, reachable: 42, unreachable: 0, battery_low: 0,
      ranges: { temperature: { min: 19, max: 21, unit: "C", sensors: 4 } },
      states: { leak: { active: 0, sensors: 3 }, smoke: { active: 0, sensors: 2 } },
      ...summary,
    },
    ...over,
  };
}

describe("readHome", () => {
  it("is null when no home is linked", () => {
    expect(readHome({ success: true, linked: false }, NOW)).toBeNull();
    expect(readHome(null, NOW)).toBeNull();
  });

  it("says all is well only when the home is live and nothing is wrong", () => {
    const read = readHome(home(), NOW)!;
    expect(read).toMatchObject({ tone: "well", title: "All is well", line: "Connected, heard from 4 minutes ago" });
    expect(safetyText(read)).toBe("Dry and clear");
  });

  it.each([
    ["a quiet device", home({}, { unreachable: 1, reachable: 41 }), "Connected, but 1 device is quiet"],
    ["low batteries", home({}, { battery_low: 2 }), "Connected, but 2 batteries are low"],
    ["a late report", home({ publishing: "late" }), "Running late, last heard from 4 minutes ago"],
  ])("asks for a look at %s", (_what, status, line) => {
    expect(readHome(status, NOW)).toMatchObject({ tone: "look", title: "Worth a look", line });
  });

  it("never reports a silent home as dry", () => {
    const read = readHome(home({ publishing: "silent" }), NOW)!;
    expect(read).toMatchObject({ tone: "lost", title: "Out of touch", current: false });
    expect(safetyText(read)).toBe("Unknown");
    expect(hazardText(read, read.leak, "Dry")).toBe("Unknown");
  });

  it("names a hazard before anything else, even when the home has since gone silent", () => {
    const wet = { states: { leak: { active: 1, sensors: 3 } } };
    expect(readHome(home({}, wet), NOW)).toMatchObject({ tone: "alert", title: "Water detected" });
    const silent = readHome(home({ publishing: "silent" }, wet), NOW)!;
    expect(silent).toMatchObject({ tone: "alert", title: "Water detected", line: "Last heard from 4 minutes ago" });
    expect(safetyText(silent)).toBe("Detected");
  });

  it("tells sensors that were not reported from sensors that are not there", () => {
    expect(safetyText(readHome(home({}, { states: undefined }), NOW)!)).toBe("Unknown");
    expect(safetyText(readHome(home({}, { states: { motion: { active: 0, sensors: 1 } } }), NOW)!)).toBe("No sensors");
  });

  it("reads several homes as one, and says when one cannot be reached", () => {
    const read = readHome({
      success: true, linked: true,
      homes: [home(), { success: false, linked: true, error_code: "homedata_unavailable" }],
    }, NOW)!;
    expect(read).toMatchObject({ tone: "look", line: "1 home of 2 cannot be reached", devices: 42 });
  });

  it("keeps security devices off the page", () => {
    const read = readHome(home({}, {
      unreachable: 2,
      attention: [
        { accessory: "Front door lock", room: "Hall", flags: ["unreachable"] },
        { accessory: "Boathouse thermostat", room: "Boathouse", flags: ["unreachable"] },
      ],
    }), NOW)!;
    expect(read.attention.map((row) => row.name)).toEqual(["Boathouse thermostat"]);
  });
});
