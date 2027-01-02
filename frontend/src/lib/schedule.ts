/** Calendar helpers for family asset bookings. Dates stay in local ISO form. */

import { displayTimeZone } from "@tollbooth-dpyc/web";
import { personText } from "./personName.ts";

export type ScheduleView = "month" | "week";

export function localTimeZone(): string {
  return displayTimeZone();
}

export function isoDate(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseIsoDate(value: string): Date {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function addDays(value: Date, days: number): Date {
  const next = new Date(value);
  next.setDate(next.getDate() + days);
  return next;
}

export function startOfMonth(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), 1);
}

export function startOfWeek(value: Date): Date {
  const next = new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const weekday = next.getDay();
  next.setDate(next.getDate() - weekday);
  return next;
}

export function monthLabel(value: Date): string {
  return value.toLocaleString("en-US", { month: "long", year: "numeric" });
}

export function weekLabel(value: Date): string {
  const start = startOfWeek(value);
  const end = addDays(start, 6);
  const sameMonth = start.getMonth() === end.getMonth();
  const startText = start.toLocaleString("en-US", { month: "short", day: "numeric" });
  const endText = end.toLocaleString("en-US", sameMonth ? { day: "numeric" } : { month: "short", day: "numeric" });
  return `${startText} – ${endText}`;
}

export function visibleRange(anchor: Date, view: ScheduleView): { start: string; end: string; days: Date[] } {
  if (view === "week") {
    const start = startOfWeek(anchor);
    const days = Array.from({ length: 7 }, (_, index) => addDays(start, index));
    return { start: isoDate(days[0]), end: isoDate(days[6]), days };
  }
  const first = startOfMonth(anchor);
  const gridStart = startOfWeek(first);
  const days = Array.from({ length: 42 }, (_, index) => addDays(gridStart, index));
  return { start: isoDate(days[0]), end: isoDate(days[41]), days };
}

/** A span of days as a person writes it: one day once, and the month once when both ends share it. */
export function spanLabel(startsOn: string, endsOn: string): string {
  const start = parseIsoDate(startsOn);
  const end = parseIsoDate(endsOn || startsOn);
  const text = start.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  if (isoDate(start) === isoDate(end)) return text;
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  return `${text} – ${end.toLocaleDateString("en-US", sameMonth ? { day: "numeric" } : { month: "short", day: "numeric" })}`;
}

/** The people who live there. It stands behind every other stay and takes no day away from one. */
export function isResidence(row: { kind?: string; booking_kind?: string }): boolean {
  return (row.booking_kind || row.kind) === "residence";
}

/** Everyone a booking is for, such as "Ada Ash and Bea Ash". */
export function holderText(row: { holder_name: string; co_holders?: string[] }): string {
  return [row.holder_name, ...(row.co_holders ?? [])].map(personText).filter(Boolean).join(" and ");
}

/** Who comes along and which rooms they hold, such as "with Bea · East Room, West Room". */
export function partyText(row: { guests?: string[]; rooms?: string[] }): string {
  return [row.guests?.length ? `with ${row.guests.join(", ")}` : "", (row.rooms ?? []).join(", ")].filter(Boolean).join(" · ");
}

export function bookingDay(value: string): string {
  return (value || "").slice(0, 10);
}

export function coversDay(startsOn: string, endsOn: string, day: string): boolean {
  const start = bookingDay(startsOn);
  const end = bookingDay(endsOn);
  return Boolean(start && end && start <= day && day <= end);
}

export function assetColor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const hue = hash % 360;
  return `hsl(${hue} 42% 42%)`;
}

export function subjectId(subjectRef: string): string {
  const parts = subjectRef.split("/");
  return parts[parts.length - 1] || subjectRef;
}
