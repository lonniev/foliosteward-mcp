import { debugSeverity, type DebugEntry } from "@tollbooth-dpyc/web";
import { describe, expect, it } from "vitest";

function result(name: string, payload: unknown): DebugEntry {
  const preview = JSON.stringify(payload).slice(0, 220);
  return { ts: "12:00:00", type: "result", message: `${name} → ${preview}` };
}

describe("property page Debug classification", () => {
  it("does not count successful property answers as failures", () => {
    const answers = [
      result("foliosteward_property_site", {
        success: true,
        property_id: "prp-6e2a8d9aff3044dc",
        ref: "folio://office/of1/property/prp-6e2a8d9aff3044dc",
        parcel: { parcel_id: "652-148-10253", acreage: 21.3 },
        errors: {},
        site_code: undefined,
      }),
      result("foliosteward_residence_status", {
        success: true,
        linked: true,
        access: "none",
        message: "Ask an owner to add you in the HomeData app.",
      }),
      result("foliosteward_property_home_status", {
        success: true,
        linked: true,
        summary_error: "",
        summary_message: "",
      }),
      result("foliosteward_property_weather", {
        success: true,
        readings: [{ sensor_kind: "pressure", quantity: 1026.855, unit: "hPa" }],
      }),
      result("foliosteward_list_documents", { success: true, total: 0, rows: [] }),
      result("foliosteward_list_sops", { success: true, total: 0, rows: [] }),
      result("foliosteward_budget_summary", { success: true, rows: [] }),
      result("foliosteward_list_commissions", { success: true, total: 0, rows: [] }),
    ];
    for (const entry of answers) {
      expect(debugSeverity(entry), entry.message).toBe("ok");
    }
  });

  it("still flags a real refused call", () => {
    const failed: DebugEntry = {
      ts: "12:00:00",
      type: "result",
      message: 'foliosteward_list_commissions → {"success":false,"error":"Connect TaskBooth.","error_code":"taskbooth_connect"}',
    };
    expect(debugSeverity(failed)).toBe("failure");
  });
});
