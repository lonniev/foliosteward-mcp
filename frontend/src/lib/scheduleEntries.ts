/** What the Schedule shows: dated work and bookings as one kind of entry, and the filters over them. */

import type { LiveAsset, LiveBooking, LiveDocument, LiveSop, LiveTask } from "./mcp.ts";
import { personText } from "./personName.ts";
import { assetColor, bookingDay, coversDay, holderText, isResidence, partyText, subjectId } from "./schedule.ts";

export type EntryKind = "task" | "sop" | "renewal" | "document" | "booking";

export interface ScheduleEntry {
  id: string;
  /** The id of the record behind it. */
  recordId: string;
  kind: EntryKind;
  title: string;
  starts_on: string;
  ends_on: string;
  officeId: string;
  /** The asset or property it is on. Work on a zone counts for the property around it. */
  placeId: string;
  place: string;
  /** Who does the work, or who a booking is for. */
  who: string;
  color: string;
  status?: string;
  /** A booking's guests and rooms. */
  party?: string;
  /** Someone lives there, so it is listed but not drawn on every day. */
  standing?: boolean;
  conflict?: boolean;
}

/** The choice that finds Tasks and SOPs nobody has been given yet. */
export const NOBODY = "";

export interface ScheduleFilters {
  offices: string[];
  places: string[];
  who: string[];
}

export const NO_FILTERS: ScheduleFilters = { offices: [], places: [], who: [] };

const COLOR = { task: "hsl(28 42% 42%)", sop: "hsl(200 36% 38%)", renewal: "hsl(150 32% 36%)", booking: "hsl(285 22% 42%)" };

export function dayOf(value: unknown): string {
  const day = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "";
}

export function assetRenewalDay(asset: LiveAsset): string {
  return dayOf(asset.renewal) || dayOf(asset.payload?.renewal || asset.payload?.renewal_date);
}

/** An SOP may hold a key where a name belongs; a whole key is never shown. */
function named(value: string | undefined): string {
  const text = personText(value);
  return /^npub1/i.test(text) ? `${text.slice(0, 9)}…${text.slice(-4)}` : text;
}

interface Places {
  names: Map<string, string>;
  /** The property each zone is in. */
  zoneHomes: Map<string, string>;
}

function placeOf(ref: string | undefined, places: Places, fallback = ""): { placeId: string; place: string } {
  const id = subjectId(ref || "");
  const placeId = places.zoneHomes.get(id) ?? id;
  return { placeId, place: fallback || places.names.get(placeId) || "" };
}

export function workEntries(
  held: { tasks: LiveTask[]; sops: LiveSop[]; assets: LiveAsset[]; documents: LiveDocument[] },
  places: Places,
): ScheduleEntry[] {
  const on = (day: string) => ({ starts_on: day, ends_on: day });
  return [
    ...held.tasks.filter((row) => dayOf(row.due) && row.status !== "done").map((row): ScheduleEntry => ({
      id: `task-${row.id}`, recordId: row.id, kind: "task", title: row.title, officeId: row.office_id, who: named(row.assignee), color: COLOR.task,
      ...on(dayOf(row.due)), ...placeOf(row.subject_ref, places, row.subject),
    })),
    ...held.sops.filter((row) => dayOf(row.next_due) && !row.archived).map((row): ScheduleEntry => ({
      id: `sop-${row.id}`, recordId: row.id, kind: "sop", title: row.title, officeId: row.office_id, who: named(row.assignee), color: COLOR.sop,
      ...on(dayOf(row.next_due)), ...placeOf(row.subject_ref, places),
    })),
    ...held.assets.filter((row) => assetRenewalDay(row)).map((row): ScheduleEntry => ({
      id: `renewal-${row.id}`, recordId: row.id, kind: "renewal", title: `${row.name} renewal`, officeId: row.office_id, who: "", color: COLOR.renewal,
      ...on(assetRenewalDay(row)), placeId: row.id, place: row.name,
    })),
    ...held.documents.filter((row) => dayOf(row.expires_at)).map((row): ScheduleEntry => ({
      id: `doc-${row.id}`, recordId: row.id, kind: "document", title: row.title || row.filename, officeId: row.office_id, who: "", color: COLOR.renewal,
      ...on(dayOf(row.expires_at)), ...placeOf(row.subject_ref, places),
    })),
  ];
}

/** Bookings that still stand. One that covers a day of work on the same asset is a conflict. */
export function bookingEntries(bookings: LiveBooking[], work: ScheduleEntry[], places: Places, byAsset: boolean): ScheduleEntry[] {
  return bookings.filter((row) => row.status !== "canceled").map((row) => {
    const where = placeOf(row.subject_ref, places);
    const who = holderText(row);
    return {
      id: row.id, recordId: row.id, kind: "booking", title: where.place || who, officeId: row.office_id, who, status: row.status, party: [isResidence(row) ? "In residence" : "", partyText(row)].filter(Boolean).join(" · "), standing: isResidence(row),
      starts_on: bookingDay(row.starts_on), ends_on: bookingDay(row.ends_on) || bookingDay(row.starts_on),
      color: byAsset ? assetColor(where.placeId) : COLOR.booking,
      conflict: !isResidence(row) && work.some((item) => (item.kind === "task" || item.kind === "sop")
        && item.placeId === where.placeId && coversDay(row.starts_on, row.ends_on, item.starts_on)),
      ...where,
    };
  });
}

/** Each filter narrows the rest. Who the work is given to says nothing of a booking, so `work` leaves bookings out. */
export function entryMatches(entry: ScheduleEntry, filters: ScheduleFilters, whoIs: "work" | "holder"): boolean {
  if (filters.offices.length && !filters.offices.includes(entry.officeId)) return false;
  if (filters.places.length && !filters.places.includes(entry.placeId)) return false;
  if (!filters.who.length) return true;
  const asked = whoIs === "holder" ? entry.kind === "booking" : entry.kind === "task" || entry.kind === "sop";
  return asked && filters.who.includes(entry.who);
}
