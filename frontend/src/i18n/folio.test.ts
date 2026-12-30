import { localeProblems } from "@tollbooth-dpyc/web";
import { describe, expect, it } from "vitest";
import { en } from "./en.ts";
import { es } from "./es.ts";
import { fr } from "./fr.ts";
import { hi } from "./hi.ts";
import { ja } from "./ja.ts";
import { zh } from "./zh.ts";

describe("folio locales", () => {
  it("keeps every reporting string in each supported language", () => {
    for (const locale of [es, fr, ja, zh, hi]) {
      expect(localeProblems(en, locale)).toEqual([]);
    }
  });
});
