import { describe, expect, it } from "vitest";
import { FOLIO_UNREACHABLE, humanError } from "./mcp.ts";

describe("mcp errors", () => {
  it("turns a thrown error into a sentence, never raw JSON", () => {
    expect(humanError(new Error("FieldData could not be reached. Try again shortly."))).toBe(
      "FieldData could not be reached. Try again shortly.",
    );
    expect(humanError({ error: "nope" })).toBe(FOLIO_UNREACHABLE);
  });

  it("hides transport and tool-prefixed failures behind a friendly folio sentence", () => {
    expect(humanError(new Error("foliosteward_list_assets: Streamable HTTP error: Error POSTing to endpoint:"))).toBe(
      FOLIO_UNREACHABLE,
    );
    expect(humanError(new Error('{"error":"boom"}'))).toBe(FOLIO_UNREACHABLE);
    expect(humanError(new Error("preview: Horizon MCP is not connected"))).toBe(FOLIO_UNREACHABLE);
  });
});
