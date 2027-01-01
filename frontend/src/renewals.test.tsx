import { describe, expect, it } from "vitest";
import { openTerms } from "./components/RenewalsPanel.tsx";
import type { LivePolicy } from "./lib/mcp.ts";

const term = (id: string, expires_on: string, ref = "tractor"): LivePolicy => ({
  id, office_id: "of1", policy_number: "P", coverage: "physical_damage", carrier: "Sample Mutual", effective_on: "2025-01-01", expires_on, covers: [{ subject_ref: ref }],
});

describe("renewals", () => {
  it("keeps a policy that ran out until a later one covers the same things", () => {
    const ids = (rows: LivePolicy[]) => openTerms(rows, "2027-01-27").map((row) => row.id);
    expect(ids([term("old", "2027-01-27")])).toEqual(["old"]);
    expect(ids([term("old", "2027-01-27"), term("new", "2028-01-27")])).toEqual(["new"]);
    expect(ids([term("old", "2027-01-27"), term("other", "2028-01-27", "barn")])).toEqual(["old", "other"]);
  });
});
