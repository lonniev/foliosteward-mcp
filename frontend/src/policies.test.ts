import { describe, expect, it } from "vitest";
import type { LivePolicy } from "./lib/mcp.ts";
import { openTerms } from "./lib/policies.ts";

const term = (id: string, expires_on: string, coverage = "physical_damage"): LivePolicy => ({
  id, office_id: "of1", policy_number: "P", coverage, carrier: "Sample Mutual", effective_on: "2025-01-01", expires_on,
});

describe("open terms", () => {
  it("keeps a policy that ran out until a later one of the same cover takes its place", () => {
    const ids = (rows: LivePolicy[]) => openTerms(rows, "2027-01-27").map((row) => row.id);
    expect(ids([term("old", "2027-01-27")])).toEqual(["old"]);
    expect(ids([term("old", "2027-01-27"), term("new", "2028-01-27")])).toEqual(["new"]);
    expect(ids([term("old", "2027-01-27"), term("other", "2028-01-27", "liability")])).toEqual(["old", "other"]);
  });
});
