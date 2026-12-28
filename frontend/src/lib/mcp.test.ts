import { describe, expect, it } from "vitest";
import { humanError } from "./mcp.ts";

describe("mcp errors", () => {
  it("turns a thrown error into a sentence, never raw JSON", () => {
    expect(humanError(new Error("FieldData could not be reached. Try again shortly."))).toBe(
      "FieldData could not be reached. Try again shortly.",
    );
    expect(humanError({ error: "nope" })).toBe("The folio service could not answer just now. Try again shortly.");
  });
});
