import { describe, expect, it } from "vitest";
import {
  formatTag,
  isPropertyTag,
  mergeTagCounts,
  parseTags,
  tagKey,
  tagsFromRecord,
  tagsMatch,
} from "./tags.ts";

describe("tag normalization", () => {
  it("strips hashes, folds case, and drops duplicates", () => {
    expect(parseTags("#Property, property,  Fine   art")).toEqual(["Property", "Fine art"]);
    expect(tagKey("#Yacht")).toBe("yacht");
    expect(formatTag("Vehicle")).toBe("#Vehicle");
    expect(isPropertyTag(["House", "#Property"])).toBe(true);
    expect(isPropertyTag(["Yacht"])).toBe(false);
  });

  it("derives legacy kinds when tags are missing", () => {
    expect(tagsFromRecord({}, "property")).toEqual(["Property"]);
    expect(tagsFromRecord({ category: "yacht" }, "asset")).toEqual(["Yacht"]);
    expect(tagsFromRecord({ category: "fine_art" }, "asset")).toEqual(["Fine art"]);
    expect(tagsFromRecord({ tags: ["Vehicle", "Auto"] }, "asset")).toEqual(["Vehicle", "Auto"]);
  });

  it("matches all or any selected tags", () => {
    const held = ["Property", "House"];
    expect(tagsMatch(held, ["property", "house"], "all")).toBe(true);
    expect(tagsMatch(held, ["Property", "Yacht"], "all")).toBe(false);
    expect(tagsMatch(held, ["Yacht", "House"], "any")).toBe(true);
    expect(tagsMatch(held, [], "all")).toBe(true);
  });

  it("merges tag counts from properties and assets", () => {
    expect(mergeTagCounts(
      [{ tag: "Property", count: 2 }],
      [{ tag: "Yacht", count: 1 }, { tag: "property", count: 1 }],
    )).toEqual([
      { tag: "Property", count: 3 },
      { tag: "Yacht", count: 1 },
    ]);
  });
});
