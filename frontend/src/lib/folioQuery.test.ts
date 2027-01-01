import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tollbooth-dpyc/web", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tollbooth-dpyc/web")>()),
  callTool: vi.fn(),
}));

import { callTool } from "@tollbooth-dpyc/web";
import {
  listAssets, listPeople, listTasks, officeCalendar, propertyWeather, requestVaultTicket, saveTask, shareMyLocation, WHOLE_LIST,
} from "./mcp.ts";

const send = vi.mocked(callTool);
const sent = (tool: string) => send.mock.calls.filter(([name]) => name === tool).length;

beforeEach(() => {
  send.mockReset();
  send.mockImplementation(async (tool: string) => (
    tool.startsWith("list_") ? { success: true, total: 0, limit: 100, offset: 0, rows: [] } : { success: true }
  ));
});

describe("the shared cache of folio answers", () => {
  it("pays once when two parts of a page need the same list", async () => {
    await Promise.all([listAssets("of1", WHOLE_LIST), listAssets("of1", { offset: 0, limit: 100 })]);
    await listAssets("of1", WHOLE_LIST);
    expect(sent("list_assets")).toBe(1);
  });

  it("reads a different question on its own", async () => {
    await listAssets("of1", WHOLE_LIST);
    await listAssets("of1", { ...WHOLE_LIST, tags: "Yacht", match: "all" });
    await listAssets("of2", WHOLE_LIST);
    expect(sent("list_assets")).toBe(3);
  });

  it("reads again after a save", async () => {
    await listTasks("of1", WHOLE_LIST);
    await saveTask({ office_id: "of1", title: "Sweep the barn" });
    await listTasks("of1", WHOLE_LIST);
    expect(sent("list_tasks")).toBe(2);
  });

  it("keeps everything but the people when a location is shared", async () => {
    await listTasks("of1", WHOLE_LIST);
    await listPeople("of1", "", WHOLE_LIST);
    await shareMyLocation("of1", { lat: 44.1, lon: -73.3 });
    await listTasks("of1", WHOLE_LIST);
    await listPeople("of1", "", WHOLE_LIST);
    expect(sent("list_tasks")).toBe(1);
    expect(sent("list_people")).toBe(2);
  });

  it("keeps everything when a photo asks for its ticket", async () => {
    await listTasks("of1", WHOLE_LIST);
    await requestVaultTicket({ office_id: "of1", doc_id: "doc-1", method: "GET" });
    await listTasks("of1", WHOLE_LIST);
    expect(sent("list_tasks")).toBe(1);
  });

  describe("with the service's change stamp", () => {
    let stamps: Record<string, string>;

    beforeEach(() => {
      vi.useFakeTimers({ now: new Date("2027-01-01T12:00:00Z") });
      stamps = { tasks: "aaaa", assets: "bbbb", person_locations: "cccc" };
      send.mockImplementation(async (tool: string) => (
        tool === "office_changes" ? { success: true, office_id: "of1", stamps: { ...stamps } }
          : { success: true, total: 0, limit: 100, offset: 0, rows: [] }
      ));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("asks nothing at all for half a minute", async () => {
      await listTasks("of1", WHOLE_LIST);
      vi.advanceTimersByTime(20_000);
      await listTasks("of1", WHOLE_LIST);
      expect(sent("list_tasks")).toBe(1);
      expect(sent("office_changes")).toBe(1);
    });

    it("keeps an answer for as long as the office has not changed", async () => {
      await listTasks("of1", WHOLE_LIST);
      for (let minute = 0; minute < 40; minute += 1) {
        vi.advanceTimersByTime(60_000);
        await listTasks("of1", WHOLE_LIST);
      }
      expect(sent("list_tasks")).toBe(1);
      expect(sent("office_changes")).toBe(41);
    });

    it("reads again once the office has changed", async () => {
      await listTasks("of1", WHOLE_LIST);
      vi.advanceTimersByTime(60_000);
      stamps.tasks = "zzzz";
      await listTasks("of1", WHOLE_LIST);
      vi.advanceTimersByTime(60_000);
      await listTasks("of1", WHOLE_LIST);
      expect(sent("list_tasks")).toBe(2);
    });

    it("does not read again because someone moved", async () => {
      await listTasks("of1", WHOLE_LIST);
      vi.advanceTimersByTime(60_000);
      stamps.person_locations = "zzzz";
      await listTasks("of1", WHOLE_LIST);
      expect(sent("list_tasks")).toBe(1);
    });

    it("reads again after an hour even when nothing seems to have changed", async () => {
      await listTasks("of1", WHOLE_LIST);
      vi.advanceTimersByTime(61 * 60_000);
      await listTasks("of1", WHOLE_LIST);
      expect(sent("list_tasks")).toBe(2);
    });

    it("shares one check among the reads of a page", async () => {
      await Promise.all([listTasks("of1", WHOLE_LIST), listAssets("of1", WHOLE_LIST)]);
      vi.advanceTimersByTime(60_000);
      await Promise.all([listTasks("of1", WHOLE_LIST), listAssets("of1", WHOLE_LIST)]);
      expect(sent("office_changes")).toBe(2);
      expect(sent("list_tasks") + sent("list_assets")).toBe(2);
    });

    it("goes by the clock for what the stamp cannot vouch for", async () => {
      await listPeople("of1", "", WHOLE_LIST);
      vi.advanceTimersByTime(4 * 60_000);
      await listPeople("of1", "", WHOLE_LIST);
      expect(sent("list_people")).toBe(1);
      vi.advanceTimersByTime(2 * 60_000);
      await listPeople("of1", "", WHOLE_LIST);
      expect(sent("list_people")).toBe(2);
      expect(sent("office_changes")).toBe(0);
    });
  });

  it("goes by the clock when the service has no stamp to give", async () => {
    vi.useFakeTimers({ now: new Date("2027-01-01T12:00:00Z") });
    try {
      await listTasks("of1", WHOLE_LIST);
      vi.advanceTimersByTime(4 * 60_000);
      await listTasks("of1", WHOLE_LIST);
      expect(sent("list_tasks")).toBe(1);
      vi.advanceTimersByTime(2 * 60_000);
      await listTasks("of1", WHOLE_LIST);
      expect(sent("list_tasks")).toBe(2);
      expect(sent("office_changes")).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads a calendar in one call, and keeps it", async () => {
    send.mockImplementation(async () => ({ success: true, bookings: [], tasks: [], sops: [], service_records: [], places: {} }));
    const span = { starts_on: "2027-01-01", timezone: "America/New_York" };
    await officeCalendar("of1", span);
    await officeCalendar("of1", span);
    expect(send.mock.calls.map(([tool]) => tool).filter((tool) => tool !== "office_changes")).toEqual(["office_calendar"]);
  });

  it("builds the calendar from the lists while the one read has no price", async () => {
    send.mockImplementation(async (tool: string) => (
      tool === "office_calendar" ? { success: false, error_code: "tool_not_priced", error: "not yet in the pricing model" }
        : tool === "list_properties" ? { success: true, total: 1, limit: 100, offset: 0, rows: [{ id: "p1", name: "Lake Lodge" }] }
          : { success: true, total: 0, limit: 100, offset: 0, rows: [] }
    ));
    const found = await officeCalendar("of1", { starts_on: "2027-01-01" });
    expect(found.places).toEqual({ "folio://office/of1/property/p1": "Lake Lodge" });
    expect(found.bookings).toEqual([]);
    expect(sent("list_bookings")).toBe(1);
  });

  it("never keeps a refusal or a failure", async () => {
    send.mockResolvedValueOnce({ success: false, error: "This property has no FieldData station." });
    await expect(propertyWeather("prp-1")).rejects.toThrow("no FieldData station");
    send.mockRejectedValueOnce(new Error("Failed to fetch"));
    await expect(propertyWeather("prp-1")).rejects.toThrow("Failed to fetch");
    send.mockResolvedValueOnce({ success: true, property_id: "prp-1", readings: [] });
    await expect(propertyWeather("prp-1")).resolves.toMatchObject({ success: true });
    await propertyWeather("prp-1");
    expect(sent("property_weather")).toBe(3);
  });
});
