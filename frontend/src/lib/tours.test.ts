import { lintTours } from "@tollbooth-dpyc/web";
import { describe, expect, it } from "vitest";
import { en } from "../i18n/en.ts";
import { PAGES, tours } from "./tours.ts";

// Every source file, as text: the pages that ask for a tour, and the controls that carry a name.
const source = Object.entries(import.meta.glob<string>("../**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }))
  .filter(([path]) => !/\.test\.|\/i18n\//.test(path))
  .map(([, text]) => text)
  .join("\n");
const named = (call: RegExp) => new Set([...source.matchAll(call)].map((found) => found[1]));

describe("tours", () => {
  const all = tours((key) => en[key]);

  it("speaks in one or two short sentences that say what a thing is", () => {
    expect(lintTours(all)).toEqual([]);
  });

  it("has a tour for every page that asks for one, and a page for every tour", () => {
    expect([...named(/useFolioTour\("([^"]+)"/g)].sort()).toEqual(Object.keys(all).sort());
  });

  it("points every step at a control a page draws", () => {
    const drawn = named(/tourTarget\("([^"]+)"\)/g);
    // The galleries' cards are the shared package's, found by class.
    const steps = ["account.tutorial", ...Object.values(PAGES).flat()].filter((name) => !name.endsWith(".gallery"));
    expect([...drawn].sort()).toEqual(steps.sort());
  });
});
