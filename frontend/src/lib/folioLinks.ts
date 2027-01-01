import { safeUrl } from "@tollbooth-dpyc/web/markdown";
import { folioSectionHref } from "./folioSections.ts";
import { holdingHref } from "./openHolding.ts";

/** A record a piece of writing points at, read from its folio:// address. */
export interface FolioAddress {
  ref: string;
  officeId: string;
  kind: string;
  id: string;
}

const ADDRESS = /^folio:\/\/office\/([A-Za-z0-9._-]+)\/([a-z_]+)\/([A-Za-z0-9._-]+)$/;

export function readFolioAddress(url: string | undefined): FolioAddress | null {
  const match = ADDRESS.exec(url ?? "");
  return match ? { ref: match[0], officeId: match[1], kind: match[2], id: match[3] } : null;
}

/** What an SOP may link to: the web, email, and records in this folio. */
export function sopUrl(url: string): string {
  return readFolioAddress(url) ? url : safeUrl(url);
}

export function sopHref(officeId: string, sopId: string, edit = false): string {
  const params = new URLSearchParams({ sop: `${officeId}/${sopId}` });
  if (edit) params.set("edit", "1");
  return folioSectionHref("sops", params.toString());
}

export function readSopAddress(value: string | null): { officeId: string; id: string } | null {
  const [officeId, id, ...rest] = (value ?? "").split("/");
  return officeId && id && !rest.length ? { officeId, id } : null;
}

/** The page a record opens on, for the kinds that have one. */
export function folioPageHref({ officeId, kind, id }: FolioAddress): string {
  if (kind === "sop") return sopHref(officeId, id);
  if (kind === "property" || kind === "asset") return holdingHref({ kind, id });
  // The last two are what a Task was called in refs written before it was one record.
  if (["task", "work_order", "dispatch"].includes(kind)) return folioSectionHref("tasks");
  if (kind === "budget" || kind === "expense") return folioSectionHref("budgets");
  return "";
}

const ISO_DATE = /\b(\d{4}-\d{2}-\d{2})\b/g;

/** 2027-04-15 as a person says it: Thursday, April 15, 2027. Empty when it is no real day. */
export function longDate(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== iso) return "";
  return day.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

interface Node {
  type: string;
  value?: string;
  children?: Node[];
  data?: Record<string, unknown>;
}

/** A remark plugin: calendar dates in the prose become <time>, and code and links are left alone. */
export function remarkDates() {
  const walk = (node: Node) => {
    if (!node.children || node.type === "link") return;
    node.children = node.children.flatMap((child): Node[] => {
      if (child.type !== "text" || !child.value) {
        walk(child);
        return [child];
      }
      return child.value.split(ISO_DATE).filter(Boolean).map((part) => {
        const said = /^\d{4}-\d{2}-\d{2}$/.test(part) ? longDate(part) : "";
        return said
          ? { type: "isoDate", data: { hName: "time", hProperties: { dateTime: part } }, children: [{ type: "text", value: said }] }
          : { type: "text", value: part };
      });
    });
  };
  return walk;
}
