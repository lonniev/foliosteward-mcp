import { calendarWeeks, longDay, shiftMonth, type AssetEvent } from "../lib/assetCalendar.ts";
import { parseIsoDate } from "../lib/schedule.ts";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dayLabel(iso: string, events: AssetEvent[], known: boolean, today: string): string {
  const what = events.length
    ? events.map((event) => `${event.title}, ${event.care ? event.word ?? "maintenance" : event.standing ? "in residence" : event.pending ? "requested" : "reserved"}`).join("; ")
    : known ? "free" : "not read yet";
  return `${longDay(iso)}${iso === today ? ", today" : ""}, ${what}`;
}

/** One asset's or person's month, laid over its photo. */
export function AssetCalendar({
  month,
  today,
  events,
  known,
  onMonth,
  onDay,
}: {
  month: string;
  today: string;
  events: AssetEvent[];
  known: boolean;
  onMonth: (month: string) => void;
  onDay: (iso: string) => void;
}) {
  const first = parseIsoDate(`${month}-01`);
  return (
    <div className="spread-calendar" role="group" aria-label="Month">
      <div className="spread-calendar-head">
        <h3 aria-live="polite">
          {first.toLocaleDateString("en-US", { month: "long" })} <span>{first.getFullYear()}</span>
        </h3>
        <div>
          <button type="button" className="spread-icon" aria-label="Previous month" onClick={() => onMonth(shiftMonth(month, -1))}>
            <svg aria-hidden="true" width="22" height="14" viewBox="0 0 22 14"><path d="M22 7H1M7 1L1 7l6 6" /></svg>
          </button>
          <button type="button" className="spread-icon" aria-label="Next month" onClick={() => onMonth(shiftMonth(month, 1))}>
            <svg aria-hidden="true" width="22" height="14" viewBox="0 0 22 14"><path d="M0 7h21M15 1l6 6-6 6" /></svg>
          </button>
        </div>
      </div>
      <div className="spread-week spread-weekdays" aria-hidden="true">
        {WEEKDAYS.map((name) => <span key={name}>{name}</span>)}
      </div>
      {calendarWeeks(month, events).map((week) => (
        <div key={week.days[0].iso} className="spread-week">
          {week.bands.map((band) => (
            <span
              key={band.id}
              aria-hidden="true"
              className={`spread-band${band.care ? " is-care" : ""}${band.pending ? " is-pending" : ""}`}
              style={{ gridColumn: `${band.column} / span ${band.span}` }}
            />
          ))}
          {week.days.map((day) => {
            const reserved = day.events.some((event) => !event.care && !event.pending && !event.standing);
            const both = reserved && day.events.some((event) => event.care);
            return (
              <button
                key={day.iso}
                type="button"
                className={`spread-day${reserved ? " is-reserved" : ""}${both ? " is-both" : ""}`}
                style={{ gridColumn: day.column }}
                aria-label={dayLabel(day.iso, day.events, known, today)}
                aria-current={day.iso === today ? "date" : undefined}
                onClick={() => onDay(day.iso)}
              >
                <span>{day.number}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
