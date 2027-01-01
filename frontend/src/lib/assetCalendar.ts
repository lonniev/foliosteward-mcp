/** One asset's month: the days it is reserved, and the days it is being cared for. */

import type { LiveAsset, LiveBooking, LiveServiceRecord, LiveSop, LiveWorkOrder } from "./mcp.ts";
import { personText } from "./personName.ts";
import { bookingDay, isoDate, localTimeZone, parseIsoDate } from "./schedule.ts";

export interface AssetEvent {
  id: string;
  start: string;
  end: string;
  care: boolean;
  pending: boolean;
  title: string;
  kind: string;
  note: string;
}

export interface CalendarDay {
  iso: string;
  number: number;
  column: number;
  events: AssetEvent[];
}

export interface CalendarBand {
  id: string;
  column: number;
  span: number;
  care: boolean;
  pending: boolean;
}

export interface CalendarWeek {
  days: CalendarDay[];
  bands: CalendarBand[];
}

const KIND: Record<string, string> = {
  family_stay: "Family stay",
  guest: "Guest stay",
  charter: "Charter",
  blackout: "Unavailable",
  maintenance_hold: "Maintenance",
};

function day(value: string | undefined): string {
  const text = (value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

/** Today in the patron's chosen time zone, as YYYY-MM-DD. */
export function todayIso(now = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: localTimeZone(), year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(now);
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  } catch {
    return isoDate(now);
  }
}

export function longDay(iso: string): string {
  return parseIsoDate(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

export function bookingEvents(rows: LiveBooking[]): AssetEvent[] {
  return rows
    .filter((row) => row.status !== "canceled" && day(row.starts_on) && day(row.ends_on))
    .map((row) => {
      const care = row.kind === "maintenance_hold";
      const kind = KIND[row.kind] || "Reserved";
      const holder = personText(row.holder_name);
      return {
        id: `booking-${row.id}`,
        start: bookingDay(row.starts_on),
        end: bookingDay(row.ends_on),
        care,
        pending: row.status === "requested",
        title: (care ? row.purpose || holder : holder || row.purpose) || kind,
        kind,
        note: [...new Set([row.purpose, row.notes])].filter(Boolean).join(" "),
      };
    });
}

export function workOrderMatches(order: LiveWorkOrder, subjectRef: string, id: string, name: string): boolean {
  const asset = (order.asset || "").trim();
  if (!asset) return false;
  return asset === subjectRef || asset === id || asset.toLowerCase() === name.toLowerCase();
}

function careDay(id: string, due: string, title: string, kind: string, note = ""): AssetEvent {
  return { id, start: due, end: due, care: true, pending: false, title, kind, note };
}

export function careEvents(
  orders: LiveWorkOrder[],
  sops: LiveSop[],
  subject: CareSubject,
): AssetEvent[] {
  const events: AssetEvent[] = [];
  for (const order of orders) {
    const due = day(order.due);
    if (!due || order.status === "done" || order.office_id !== subject.officeId) continue;
    if (!workOrderMatches(order, subject.ref, subject.id, subject.name)) continue;
    events.push(careDay(`work-${order.id}`, due, order.task, "Maintenance"));
  }
  for (const sop of sops) {
    const due = day(sop.next_due);
    if (!due || sop.archived || sop.subject_ref !== subject.ref) continue;
    events.push(careDay(`sop-${sop.id}`, due, sop.title, "Scheduled care", sop.zone || ""));
  }
  return events;
}

export interface Upkeep {
  title: string;
  /** The day it was finished, or the day it was due when nobody recorded the finish. */
  day: string;
  recorded: boolean;
}

interface CareSubject {
  ref: string;
  id: string;
  name: string;
  officeId: string;
}

/** Finished care for one asset, latest first. A work order keeps no finish date, so it carries its due date. */
export function doneCare(orders: LiveWorkOrder[], sops: LiveSop[], subject: CareSubject, services: LiveServiceRecord[] = []): Upkeep[] {
  const done: Upkeep[] = services
    .filter((row) => day(row.serviced_on) && row.subject_ref === subject.ref)
    .map((row) => ({ title: row.title, day: day(row.serviced_on), recorded: true }));
  for (const sop of sops) {
    const at = sop.last_completed_at || "";
    if (!day(at) || sop.subject_ref !== subject.ref) continue;
    const moment = new Date(at);
    done.push({ title: sop.title, day: at.length > 10 && !Number.isNaN(moment.getTime()) ? todayIso(moment) : day(at), recorded: true });
  }
  // Completing a routine can also file a finished work order under the same name.
  const routines = new Set(done.map((item) => item.title));
  for (const order of orders) {
    const due = day(order.due);
    if (!due || order.status !== "done" || order.office_id !== subject.officeId || routines.has(order.task)) continue;
    if (workOrderMatches(order, subject.ref, subject.id, subject.name)) done.push({ title: order.task, day: due, recorded: false });
  }
  return done.sort((a, b) => b.day.localeCompare(a.day) || a.title.localeCompare(b.title));
}

/** Care still to come, soonest first. Work past its day stays until it is done; a held day simply passes. */
export function careAhead(events: AssetEvent[], today: string): AssetEvent[] {
  return events
    .filter((event) => event.care && event.kind !== "Renewal" && (event.end >= today || !event.id.startsWith("booking-")))
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}

/** A renewal the asset record itself carries, such as a registration. */
export function renewalEvents(asset: LiveAsset | undefined): AssetEvent[] {
  if (!asset) return [];
  const payload = asset.payload || {};
  const due = day(asset.renewal || String(payload.renewal || payload.renewal_date || ""));
  return due ? [careDay(`renewal-${asset.id}`, due, "Renewal due", "Renewal")] : [];
}

export function eventsOn(events: AssetEvent[], iso: string): AssetEvent[] {
  return events.filter((event) => event.start <= iso && iso <= event.end);
}

/** The event under way today, or the next to begin. */
export function nextEvent(events: AssetEvent[], today: string): AssetEvent | null {
  return events
    .filter((event) => event.end >= today)
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id))[0] ?? null;
}

export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split("-").map(Number);
  return monthOf(isoDate(new Date(year, number - 1 + by, 1)));
}

export function monthDays(month: string): { first: string; last: string } {
  const [year, number] = month.split("-").map(Number);
  return { first: `${month}-01`, last: isoDate(new Date(year, number, 0)) };
}

export function calendarWeeks(month: string, events: AssetEvent[]): CalendarWeek[] {
  const { first, last } = monthDays(month);
  const lead = parseIsoDate(first).getDay();
  const count = Number(last.slice(8));
  const weeks: CalendarWeek[] = [];
  for (let start = 1 - lead; start <= count; start += 7) {
    const days: CalendarDay[] = [];
    for (let column = 1; column <= 7; column += 1) {
      const number = start + column - 1;
      if (number < 1 || number > count) continue;
      const iso = `${month}-${String(number).padStart(2, "0")}`;
      days.push({ iso, number, column, events: eventsOn(events, iso) });
    }
    const bands = events
      .map((event) => {
        const hit = days.filter((item) => event.start <= item.iso && item.iso <= event.end);
        return hit.length
          ? { id: event.id, column: hit[0].column, span: hit.length, care: event.care, pending: event.pending }
          : null;
      })
      .filter((band): band is CalendarBand => band != null)
      .sort((a, b) => Number(a.care) - Number(b.care));
    weeks.push({ days, bands });
  }
  return weeks;
}
