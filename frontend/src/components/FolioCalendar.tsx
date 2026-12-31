import { useCallback } from "react";
import { MonthCalendar } from "@tollbooth-dpyc/web/react";
import {
  addDays,
  bookingDay,
  coversDay,
  isoDate,
  localTimeZone,
  parseIsoDate,
  visibleRange,
  weekLabel,
  type ScheduleView,
} from "../lib/schedule.ts";

export interface FolioCalendarEvent {
  id: string;
  title: string;
  starts_on: string;
  ends_on: string;
  color?: string;
  detail?: string;
  flagged?: boolean;
}

export function FolioCalendar({
  events,
  view,
  anchor,
  empty,
  onView,
  onAnchor,
}: {
  events: FolioCalendarEvent[];
  view: ScheduleView;
  anchor: Date;
  empty: string;
  onView: (view: ScheduleView) => void;
  onAnchor: (next: Date) => void;
}) {
  const range = visibleRange(anchor, view);
  const onMonth = useCallback(
    (shown: { year: number; month: number }) => {
      onAnchor(new Date(shown.year, shown.month, 1));
    },
    [onAnchor],
  );

  function shift(delta: number) {
    const next = new Date(anchor);
    if (view === "week") next.setDate(next.getDate() + delta * 7);
    else next.setMonth(next.getMonth() + delta);
    onAnchor(next);
  }

  const dayEvents = events.flatMap((row) => {
    const days: Array<FolioCalendarEvent & { at: number }> = [];
    let cursor = parseIsoDate(row.starts_on);
    const end = parseIsoDate(row.ends_on || row.starts_on);
    while (cursor <= end) {
      days.push({ ...row, at: Math.floor(cursor.getTime() / 1000) + 12 * 3600 });
      cursor = addDays(cursor, 1);
    }
    return days;
  });

  return (
    <div className="stack">
      <div className="schedule-toolbar">
        <div className="nav-row wrap-row" role="group" aria-label="Calendar view">
          <button type="button" className={view === "month" ? "chip chip-on" : "chip"} aria-pressed={view === "month"} onClick={() => onView("month")}>
            Month
          </button>
          <button type="button" className={view === "week" ? "chip chip-on" : "chip"} aria-pressed={view === "week"} onClick={() => onView("week")}>
            Week
          </button>
        </div>
        {view === "week" ? (
          <div className="nav-row wrap-row">
            <button type="button" className="chip" onClick={() => shift(-1)} aria-label="Previous">
              Prev
            </button>
            <strong className="schedule-range">{weekLabel(anchor)}</strong>
            <button type="button" className="chip" onClick={() => shift(1)} aria-label="Next">
              Next
            </button>
          </div>
        ) : null}
      </div>
      {events.length === 0 ? <p className="muted">{empty}</p> : null}
      {view === "month" ? (
        <MonthCalendar
          events={dayEvents}
          at={(event) => event.at}
          now={Math.floor(Date.now() / 1000)}
          timeZone={localTimeZone()}
          marks={(rows) => rows.map((row) => row.title)}
          dayLabel={(rows) => rows.map((row) => row.detail || row.title)}
          words={{ nothing: empty }}
          classNames={{ title: "display" }}
          onMonth={onMonth}
          renderDay={(rows) => (
            <ul className="fact-list">
              {rows.map((row) => (
                <li key={`${row.id}-${row.at}`} className={row.flagged ? "meta-row is-conflict" : "meta-row"}>
                  <span>
                    {row.color ? <span className="schedule-swatch" style={{ background: row.color }} /> : null}
                    {row.title}
                    {row.flagged ? " · Conflict" : ""}
                  </span>
                  <span className="num">
                    {bookingDay(row.starts_on)}
                    {row.ends_on && bookingDay(row.ends_on) !== bookingDay(row.starts_on) ? ` – ${bookingDay(row.ends_on)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        />
      ) : (
        <div className="schedule-grid is-week" role="grid" aria-label="Week">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
            <div key={day} className="schedule-dow">
              {day}
            </div>
          ))}
          {range.days.map((day) => {
            const key = isoDate(day);
            const rows = events.filter((row) => coversDay(row.starts_on, row.ends_on || row.starts_on, key));
            return (
              <div key={key} className="schedule-day" role="gridcell">
                <div className="schedule-day-num num">{day.getDate()}</div>
                {rows.map((row) => (
                  <div
                    key={`${row.id}-${key}`}
                    className={row.flagged ? "schedule-chip is-requested" : "schedule-chip"}
                    style={{ background: row.color || "var(--sage)" }}
                    title={row.detail || row.title}
                  >
                    {row.title}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
