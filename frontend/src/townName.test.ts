import { afterEach, describe, expect, it, vi } from "vitest";
import { townAt } from "./lib/townName.ts";

function answer(body: unknown, ok = true) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok, json: async () => body }));
}

afterEach(() => vi.unstubAllGlobals());

describe("townAt", () => {
  it.each([
    [{ city: "Panton", locality: "Panton", principalSubdivision: "Vermont", countryCode: "US" }, "Panton, Vermont"],
    [{ city: "", locality: "Charlotte", principalSubdivision: "Vermont", countryCode: "US" }, "Charlotte, Vermont"],
    [{ city: "Lyon", principalSubdivision: "Auvergne-Rhone-Alpes", countryCode: "FR" }, "Lyon, France"],
    [{ city: "Singapore", countryCode: "SG" }, "Singapore"],
    [{ city: "", principalSubdivision: "Vermont", countryCode: "US" }, "Vermont"],
    [{}, ""],
  ])("names a place the way a person would: %j", async (body, said) => {
    answer(body);
    expect(await townAt(44, -73)).toBe(said);
  });

  it("is blank when the lookup fails", async () => {
    answer({}, false);
    expect(await townAt(44, -73)).toBe("");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await townAt(44, -73)).toBe("");
  });
});
