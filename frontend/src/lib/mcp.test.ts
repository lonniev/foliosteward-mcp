import { ProofRequiredError } from "@tollbooth-dpyc/web";
import { describe, expect, it } from "vitest";
import {
  classifyFolioFault,
  FolioError,
  FOLIO_PROOF,
  FOLIO_UNFUNDED,
  FOLIO_UNREACHABLE,
  humanError,
} from "./mcp.ts";

describe("mcp errors", () => {
  it("classifies a transport failure as unreachable, never raw JSON", () => {
    expect(humanError(new Error("FieldData could not be reached. Try again shortly."))).toBe(
      "The folio could not answer just now.",
    );
    expect(humanError({ error: "nope" })).toBe(FOLIO_UNREACHABLE);
    expect(classifyFolioFault(new Error("foliosteward_list_assets: Streamable HTTP error: Error POSTing to endpoint:"))).toBe(
      "unreachable",
    );
    expect(humanError(new Error('{"error":"boom"}'))).toBe(FOLIO_UNREACHABLE);
    expect(humanError(new Error("preview: Horizon MCP is not connected"))).toBe(FOLIO_UNREACHABLE);
  });

  it("tells an unfunded refusal apart from a reachability failure", () => {
    const err = new FolioError(
      "insufficient_balance",
      "Insufficient balance: 0 sats available, 5 required for foliosteward_list_assets.",
    );
    expect(classifyFolioFault(err)).toBe("unfunded");
    expect(humanError(err)).toBe(FOLIO_UNFUNDED);
    expect(humanError(err)).not.toMatch(/Can't reach|insufficient_balance|foliosteward_/);
  });

  it("asks for Profile sign-in when the proof or npub is missing", () => {
    expect(classifyFolioFault(new FolioError("proof_required", "proof is required"))).toBe("proof");
    expect(classifyFolioFault(new FolioError("npub_invalid", "npub is required."))).toBe("proof");
    expect(classifyFolioFault(new ProofRequiredError("Sign-in required."))).toBe("proof");
    expect(humanError(new FolioError("proof_required", "proof is required"))).toBe(FOLIO_PROOF);
  });
});
