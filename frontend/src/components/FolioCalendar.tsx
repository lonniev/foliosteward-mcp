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

/** A month or a week of days. Pressing a day picks it. */
export function FolioCalendar({ entries, view, day, today, busy, icon, onDay }: {
  entries: ScheduleEntry[];
  view: ScheduleView;
  day: string;
  today: string;
  /** The answer for these days is still on its way. */
  busy: boolean;
  icon: (entry: ScheduleEntry) => ReactNode;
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
          <button
            key={key}
            type="button"
            className={classes}
            aria-pressed={key === day}
            aria-current={key === today ? "date" : undefined}
            aria-label={[longDay(key), ...rows.map((row) => `${row.title}${row.conflict ? ", conflict" : ""}`)].join("; ")}
            onClick={() => onDay(key)}
          >
            <span className="schedule-day-num num">{date.getDate()}</span>
            {shown.map((row) => (
              <span
                key={row.id}
                className={row.status === "requested" ? "schedule-chip is-requested" : "schedule-chip"}
                style={{ background: row.color }}
                title={row.title}
              >
                {icon(row)}
                <span>{row.title}</span>
              </span>
            ))}
            {rows.length > shown.length ? <span className="schedule-more">+{rows.length - shown.length}<span> more</span></span> : null}
          </button>
        );
      })}
    </div>
  );
}
