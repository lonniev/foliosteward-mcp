import { describe, expect, it } from "vitest";
import { folioSectionFromPath, folioSectionHref, isFolioPath } from "./folioSections.ts";

describe("folio section paths", () => {
  it("treats / and /folio as the Properties default", () => {
    expect(folioSectionFromPath("/")).toBe("properties");
    expect(folioSectionFromPath("/folio")).toBe("properties");
    expect(folioSectionFromPath("/folio/tasks")).toBe("tasks");
    expect(isFolioPath("/folio/sops")).toBe(true);
    expect(isFolioPath("/people")).toBe(false);
  });

  it("keeps the lens query on a section href", () => {
    expect(folioSectionHref("tasks", "?lens=steward")).toBe("/folio/tasks?lens=steward");
  });
});
