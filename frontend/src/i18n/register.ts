import { registerNamespace } from "@tollbooth-dpyc/web";
import { en } from "./en.ts";

export const FOLIO_NS = "folio";

let started: Promise<void> | null = null;

export function registerFolioI18n(): Promise<void> {
  if (!started) {
    started = registerNamespace(FOLIO_NS, en, {
      es: () => import("./es.ts").then((mod) => mod.es),
      fr: () => import("./fr.ts").then((mod) => mod.fr),
      ja: () => import("./ja.ts").then((mod) => mod.ja),
      zh: () => import("./zh.ts").then((mod) => mod.zh),
      hi: () => import("./hi.ts").then((mod) => mod.hi),
    });
  }
  return started;
}

void registerFolioI18n();
