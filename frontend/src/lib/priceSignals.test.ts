import { describe, expect, it } from "vitest";
import { mayAutoCallTool, priceSatsForTool } from "./priceSignals.ts";

const model = {
  status: "ok",
  tools: [
    { tool_id: "a", tool_name: "foliosteward_list_playbooks", price_sats: 0, category: "free", intent: "", priced: true },
    { tool_id: "b", tool_name: "foliosteward_list_properties", price_sats: 5, category: "read", intent: "", priced: true },
  ],
};

describe("price signals", () => {
  it("lets free tools run on load and holds priced tools for a click", () => {
    expect(mayAutoCallTool(model, "list_playbooks")).toBe(true);
    expect(mayAutoCallTool(model, "list_properties")).toBe(false);
  });

  it("treats a missing price list as priced", () => {
    expect(priceSatsForTool(null, "list_properties")).toBeNull();
    expect(mayAutoCallTool({ status: "error" }, "list_playbooks")).toBe(false);
  });
});
