import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tollbooth-dpyc/web", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tollbooth-dpyc/web")>()),
  callTool: vi.fn(),
}));

import { callTool } from "@tollbooth-dpyc/web";
import {
  listAssets, listPeople, listTasks, propertyWeather, requestVaultTicket, saveTask, shareMyLocation, WHOLE_LIST,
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
