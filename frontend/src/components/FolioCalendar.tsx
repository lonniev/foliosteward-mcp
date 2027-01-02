import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { tourTarget } from "@tollbooth-dpyc/web/react";
import { longDay } from "../lib/assetCalendar.ts";
import {
  addDays,
  coversDay,
  isoDate,
  monthLabel,
  parseIsoDate,
  visibleRange,
  weekLabel,
  type ScheduleView,
} from "../lib/schedule.ts";
import type { ScheduleEntry } from "../lib/scheduleEntries.ts";

/** A month's day shows this many entries, then "+n". A week has the height for all of them. */
const SHOWN_PER_DAY = 3;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The month or week in view, the steps to the next, and the way back to today. */
export function CalendarStepper({ view, day, today, onDay }: {
  view: ScheduleView;
  day: string;
  today: string;
  onDay: (day: string) => void;
}) {
  const at = parseIsoDate(day);

  function step(by: number) {
    const next = view === "week" ? addDays(at, by * 7) : new Date(at.getFullYear(), at.getMonth() + by, 1);
    const range = visibleRange(next, view);
    const first = view === "week" ? range.start : isoDate(next);
    const holdsToday = view === "week" ? coversDay(range.start, range.end, today) : today.slice(0, 7) === first.slice(0, 7);
    onDay(holdsToday ? today : first);
  }

  return (
    <div className="schedule-stepper" role="group" aria-label="Dates shown" {...tourTarget("schedule.dates")}>
      <button type="button" className="chip chip-icon" aria-label={`Previous ${view}`} title={`Previous ${view}`} onClick={() => step(-1)}>
        <ChevronLeft size={16} aria-hidden="true" />
      </button>
      <h2 className="display schedule-range" aria-live="polite">{view === "week" ? weekLabel(at) : monthLabel(at)}</h2>
      <button type="button" className="chip chip-icon" aria-label={`Next ${view}`} title={`Next ${view}`} onClick={() => step(1)}>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
      <button type="button" className="chip" disabled={day === today} onClick={() => onDay(today)}>Today</button>
    </div>
  );
}

/** A month or a week of days. Pressing a day picks it, and pressing work on it opens that work. */
export function FolioCalendar({ entries, view, day, today, busy, icon, opens, onOpen, onDay }: {
  entries: ScheduleEntry[];
  view: ScheduleView;
  day: string;
  today: string;
  /** The answer for these days is still on its way. */
  busy: boolean;
  icon: (entry: ScheduleEntry) => ReactNode;
  /** Whether an entry has something to open. */
  opens: (entry: ScheduleEntry) => boolean;
  onOpen: (entry: ScheduleEntry) => void;
  onDay: (day: string) => void;
}) {
  const month = day.slice(0, 7);
  return (
    <div className={view === "week" ? "schedule-grid is-week" : "schedule-grid"} role="group" aria-label={view === "week" ? "Week" : "Month"} aria-busy={busy} {...tourTarget("schedule.calendar")}>
      {WEEKDAYS.map((name) => <div key={name} className="schedule-dow" aria-hidden="true">{name}</div>)}
      {visibleRange(parseIsoDate(day), view).days.map((date) => {
        const key = isoDate(date);
        const rows = entries.filter((row) => coversDay(row.starts_on, row.ends_on, key));
        const shown = view === "week" || rows.length <= SHOWN_PER_DAY ? rows : rows.slice(0, SHOWN_PER_DAY - 1);
        const classes = ["schedule-day", view === "month" && key.slice(0, 7) !== month && "is-outside", key === today && "is-today"].filter(Boolean).join(" ");
        return (
          // The whole square takes the press. The number is its button, for the keyboard and screen readers.
          <div key={key} className={key === day ? `${classes} is-picked` : classes} onClick={() => onDay(key)}>
            <button
              type="button"
              className="schedule-day-num num"
              aria-pressed={key === day}
              aria-current={key === today ? "date" : undefined}
              aria-label={[longDay(key), ...rows.map((row) => `${row.title}${row.conflict ? ", conflict" : ""}`)].join("; ")}
            >
              {date.getDate()}
            </button>
            {shown.map((row) => {
              const look = {
                className: row.status === "requested" ? "schedule-chip is-requested" : "schedule-chip",
                style: { background: row.color },
                title: row.title,
              };
              const face = <>{icon(row)}<span>{row.title}</span></>;
              // The press reaches the day too, so the day behind the open work is the picked one.
              return opens(row)
                ? <button key={row.id} type="button" {...look} aria-label={`Open ${row.title}`} onClick={() => onOpen(row)}>{face}</button>
                : <span key={row.id} {...look}>{face}</span>;
            })}
            {rows.length > shown.length ? <span className="schedule-more">+{rows.length - shown.length}<span> more</span></span> : null}
          </div>
        );
      })}
    </div>
  );
}
