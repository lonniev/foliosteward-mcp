import { useCallback, useMemo, useState } from "react";
import { MonthCalendar, PageControls, TableShell } from "@tollbooth-dpyc/web/react";
import { BookAssetDialog, bookableFromAsset, type BookableAsset } from "./BookAssetDialog.tsx";
import { EmptyState, FolioNotice } from "./FolioNotice.tsx";
import { FolioGhost, LoadAction } from "./FolioGhost.tsx";
import { TagFilter } from "./TagFilter.tsx";
import {
  cancelBooking,
  confirmBooking,
  listAssets,
  listBookings,
  listProperties,
  type LiveBooking,
} from "../lib/mcp.ts";
import {
  addDays,
  assetColor,
  bookingDay,
  coversDay,
  isoDate,
  localTimeZone,
  parseIsoDate,
  subjectId,
  visibleRange,
  weekLabel,
  type ScheduleView,
} from "../lib/schedule.ts";
import { PAGE_CONTROLS, TABLE_SHELL_COMPACT, pageFromOffset } from "../lib/tableUi.ts";
import { tagsFromRecord, tagsInUse, tagsMatch, type TagMatch } from "../lib/tags.ts";
import { rememberSectionCount } from "../lib/folioCounts.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { usePriceSignals } from "../lib/usePriceSignals.ts";
import { useLens } from "../lens.tsx";
import { canManageMembers, useOffice } from "../office.tsx";

const PAGE_SIZE = 20;

async function loadAllBookings(officeId: string, startsOn: string, endsOn: string): Promise<LiveBooking[]> {
  const rows: LiveBooking[] = [];
  let offset = 0;
  while (true) {
    const page = await listBookings(officeId, {
      starts_on: startsOn,
      ends_on: endsOn,
      timezone: localTimeZone(),
      limit: 100,
      offset,
    });
    rows.push(...page.rows);
    offset += page.rows.length;
    if (offset >= page.total || page.rows.length === 0) return rows;
  }
}

export function SchedulePanel() {
  const { scope, officeRole } = useOffice();
  const { lens } = useLens();
  const prices = usePriceSignals();
  const [asked, setAsked] = useState(false);
  const [view, setView] = useState<ScheduleView>("month");
  const [anchor, setAnchor] = useState(() => new Date());
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [match, setMatch] = useState<TagMatch>("all");
  const [booking, setBooking] = useState(false);
  const [pendingOffset, setPendingOffset] = useState(0);
  const [actionError, setActionError] = useState("");
  const officeId = scope === "all" ? "all" : scope;
  const range = visibleRange(anchor, view);
  const tools = ["list_bookings", "list_assets", "list_properties"];
  const auto = tools.every((tool) => prices.mayAutoCall(tool));
  const canConfirm = canManageMembers(officeRole(scope === "all" ? "" : scope)) || (scope === "all" && lens === "steward");

  const load = useFolioLoad(
    prices.ready && (auto || asked),
    `schedule:${officeId}:${range.start}:${range.end}`,
    async () => {
      const [bookings, assets, properties] = await Promise.all([
        loadAllBookings(officeId, range.start, range.end),
        listAssets(officeId, { limit: 100, offset: 0 }),
        listProperties(officeId, { limit: 100, offset: 0 }),
      ]);
      rememberSectionCount("schedule", bookings.filter((row) => row.status !== "canceled").length);
      return { bookings, assets: assets.rows, properties: properties.rows };
    },
  );

  const bookable: BookableAsset[] = useMemo(() => {
    if (!load.data) return [];
    const assets = load.data.assets.map(bookableFromAsset);
    const properties = load.data.properties.map((row) => ({
      id: row.id,
      officeId: row.office_id,
      name: row.name,
      tags: tagsFromRecord(row, "property"),
      kind: "property" as const,
    }));
    return [...properties, ...assets];
  }, [load.data]);

  const tagCatalog = tagsInUse(bookable.map((row) => ({ tags: row.tags })));
  const visibleAssets = bookable.filter((row) => tagsMatch(row.tags, selectedTags, match));
  const visibleIds = new Set(visibleAssets.map((row) => row.id));
  const names = new Map(bookable.map((row) => [row.id, row.name]));
  const bookings = (load.data?.bookings ?? []).filter((row) => {
    if (row.status === "canceled") return false;
    if (!selectedTags.length) return true;
    return visibleIds.has(subjectId(row.subject_ref));
  });
  const pending = bookings.filter((row) => row.status === "requested");
  const pendingPage = pending.slice(pendingOffset, pendingOffset + PAGE_SIZE);

  const onMonth = useCallback((shown: { year: number; month: number }) => {
    setAnchor(new Date(shown.year, shown.month, 1));
  }, []);

  function shift(delta: number) {
    const next = new Date(anchor);
    if (view === "week") next.setDate(next.getDate() + delta * 7);
    else next.setMonth(next.getMonth() + delta);
    setAnchor(next);
  }

  async function confirm(id: string) {
    setActionError("");
    try {
      await confirmBooking(id);
      load.retry();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not confirm this booking.");
    }
  }

  async function cancel(id: string) {
    setActionError("");
    try {
      await cancelBooking(id);
      load.retry();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not cancel this booking.");
    }
  }

  if (load.failed) {
    return <FolioGhost lens={lens} banner={<FolioNotice fault={load.fault} onRetry={load.retry} />} />;
  }
  if (!auto && !asked && !load.data) {
    return <FolioGhost lens={lens} banner={<LoadAction label="Load schedule" onClick={() => setAsked(true)} />} />;
  }

  return (
    <section className="stack schedule-panel" aria-label="Schedule">
      <div className="schedule-toolbar">
        <div className="nav-row wrap-row" role="group" aria-label="Calendar view">
          <button type="button" className={view === "month" ? "chip chip-on" : "chip"} aria-pressed={view === "month"} onClick={() => setView("month")}>
            Month
          </button>
          <button type="button" className={view === "week" ? "chip chip-on" : "chip"} aria-pressed={view === "week"} onClick={() => setView("week")}>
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
        <button type="button" className="chip chip-accent" onClick={() => setBooking(true)}>
          Book
        </button>
      </div>
      <TagFilter
        tags={tagCatalog}
        selected={selectedTags}
        match={match}
        onSelected={setSelectedTags}
        onMatch={setMatch}
      />
      {actionError ? (
        <p className="field-error" role="alert">
          {actionError}
        </p>
      ) : null}
      {load.loading || load.fetching || !load.data ? (
        <div className="schedule-ghost schedule-ghost-grid" aria-hidden="true">
          {Array.from({ length: 14 }, (_, index) => (
            <span key={index} />
          ))}
        </div>
      ) : (
        <>
          {bookings.length === 0 ? (
            <EmptyState
              scene="yacht"
              title={selectedTags.length ? "No bookings match these tags." : "No bookings in this range."}
              action={{ label: "Book", onClick: () => setBooking(true) }}
            />
          ) : null}
          {view === "month" ? (
            <MonthCalendar
              events={bookings.flatMap((row) => {
                const days: Array<LiveBooking & { at: number }> = [];
                let cursor = parseIsoDate(row.starts_on);
                const end = parseIsoDate(row.ends_on);
                while (cursor <= end) {
                  days.push({ ...row, at: Math.floor(cursor.getTime() / 1000) + 12 * 3600 });
                  cursor = addDays(cursor, 1);
                }
                return days;
              })}
              at={(event) => event.at}
              now={Math.floor(Date.now() / 1000)}
              timeZone={localTimeZone()}
              marks={(events) => events.map((event) => names.get(subjectId(event.subject_ref)) || event.holder_name)}
              dayLabel={(events) => events.map((event) => `${names.get(subjectId(event.subject_ref)) || event.holder_name} ${event.holder_name}`)}
              words={{ nothing: "No bookings this day." }}
              classNames={{ title: "display" }}
              onMonth={onMonth}
              renderDay={(events) => (
                <ul className="fact-list">
                  {events.map((row) => {
                    const id = subjectId(row.subject_ref);
                    return (
                      <li key={`${row.id}-${row.at}`} className="meta-row">
                        <span>
                          <span className="schedule-swatch" style={{ background: assetColor(id) }} />
                          {names.get(id) || id} · {row.holder_name} · {row.status}
                        </span>
                        <span className="num">
                          {bookingDay(row.starts_on)} – {bookingDay(row.ends_on)}
                        </span>
                      </li>
                    );
                  })}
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
                const dayBookings = bookings.filter((row) => coversDay(row.starts_on, row.ends_on, key));
                return (
                  <div key={key} className="schedule-day" role="gridcell">
                    <div className="schedule-day-num num">{day.getDate()}</div>
                    {dayBookings.map((row) => {
                      const id = subjectId(row.subject_ref);
                      return (
                        <div
                          key={`${row.id}-${key}`}
                          className={row.status === "requested" ? "schedule-chip is-requested" : "schedule-chip"}
                          style={{ background: assetColor(id) }}
                          title={`${names.get(id) || id} · ${row.holder_name}`}
                        >
                          {names.get(id) || row.holder_name}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
      {lens === "steward" ? (
        <section className="stack" aria-label="Pending">
          <div className="kicker">Pending</div>
          {load.data && pending.length === 0 ? (
            <p className="muted">No pending requests.</p>
          ) : load.data ? (
            <>
              <TableShell classNames={TABLE_SHELL_COMPACT}>
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th>Person</th>
                    <th>Dates</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {pendingPage.map((row) => {
                    const id = subjectId(row.subject_ref);
                    return (
                      <tr key={row.id}>
                        <td>{names.get(id) || id}</td>
                        <td>{row.holder_name}</td>
                        <td className="num">
                          {bookingDay(row.starts_on)} – {bookingDay(row.ends_on)}
                        </td>
                        <td>
                          <div className="nav-row">
                            {canConfirm || canManageMembers(officeRole(row.office_id)) ? (
                              <button type="button" className="chip chip-accent" onClick={() => void confirm(row.id)}>
                                Confirm
                              </button>
                            ) : null}
                            <button type="button" className="chip" onClick={() => void cancel(row.id)}>
                              Cancel
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </TableShell>
              <PageControls
                page={pageFromOffset(pendingOffset, PAGE_SIZE)}
                pageSize={PAGE_SIZE}
                total={pending.length}
                onPage={(next) => setPendingOffset(next * PAGE_SIZE)}
                hideSinglePage
                classNames={PAGE_CONTROLS}
              />
            </>
          ) : null}
        </section>
      ) : null}
      {booking ? (
        <BookAssetDialog
          assets={visibleAssets.length ? visibleAssets : bookable}
          officeId={officeId === "all" ? bookable[0]?.officeId || "" : officeId}
          canConfirm={lens === "steward" && (canConfirm || bookable.some((row) => canManageMembers(officeRole(row.officeId))))}
          onClose={() => setBooking(false)}
          onSaved={() => {
            setBooking(false);
            load.retry();
          }}
        />
      ) : null}
    </section>
  );
}
