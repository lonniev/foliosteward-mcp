import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarCheck, CalendarX, FileClock, ListChecks, RefreshCw, Wrench, type LucideIcon } from "lucide-react";
import { InfoTip, PageControls, TableShell, tourTarget } from "@tollbooth-dpyc/web/react";
import { ActionButton } from "./ActionButton.tsx";
import { BookAssetDialog, bookableFromAsset, type BookableAsset } from "./BookAssetDialog.tsx";
import { CalendarStepper, FolioCalendar } from "./FolioCalendar.tsx";
import { FilterSelect, type FilterOption } from "./FilterSelect.tsx";
import { FolioNotice } from "./FolioNotice.tsx";
import { FolioGhost } from "./FolioGhost.tsx";
import { PageHeader } from "./PageHeader.tsx";
import { TagSelect } from "./TagSelect.tsx";
import { TaskDialog, blankTask } from "./TaskDialog.tsx";
import {
  cancelBooking,
  confirmBooking,
  everyPage,
  listAssets,
  listBookings,
  listDocuments,
  listProperties,
  listSops,
  listTasks,
  listZones,
  type LiveTask,
} from "../lib/mcp.ts";
import { sopHref } from "../lib/folioLinks.ts";
import { longDay, todayIso } from "../lib/assetCalendar.ts";
import { coversDay, localTimeZone, parseIsoDate, spanLabel, visibleRange, type ScheduleView } from "../lib/schedule.ts";
import {
  NOBODY,
  NO_FILTERS,
  assetRenewalDay,
  bookingEntries,
  dayOf,
  entryMatches,
  workEntries,
  type EntryKind,
  type ScheduleEntry,
  type ScheduleFilters,
} from "../lib/scheduleEntries.ts";
import { PAGE_CONTROLS, TABLE_SHELL_COMPACT, pageFromOffset } from "../lib/tableUi.ts";
import { tagsFromRecord, tagsInUse, tagsMatch, type TagMatch } from "../lib/tags.ts";
import { rememberSectionCount } from "../lib/folioCounts.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { useFolioTour } from "../lib/useFolioTour.ts";
import { useLens } from "../lens.tsx";
import { OfficeBadge, canManageMembers, useOffice } from "../office.tsx";

const PAGE_SIZE = 20;
const BOOKING_TIP = "A Booking reserves an asset, a property or some of its rooms, for the people who will use it and their guests, over a span of days. It is requested first, then confirmed by a principal or steward.";
const KIND: Record<EntryKind, { icon: LucideIcon; word: string }> = {
  task: { icon: Wrench, word: "Task due" },
  sop: { icon: ListChecks, word: "SOP due" },
  renewal: { icon: RefreshCw, word: "Renewal" },
  document: { icon: FileClock, word: "File expires" },
  booking: { icon: CalendarCheck, word: "Booking" },
};

function EntryIcon({ entry, size = 12 }: { entry: ScheduleEntry; size?: number }) {
  const Icon = entry.conflict ? CalendarX : KIND[entry.kind].icon;
  return <Icon size={size} strokeWidth={1.9} aria-hidden="true" />;
}

/** A Task opens in its form, and an SOP on its page. */
const opens = (entry: ScheduleEntry) => entry.kind === "task" || entry.kind === "sop";

/** One entry in the lists under the calendar: what it is, then where, who and when beside it. */
function EntryRow({ entry, dates = false, edits = false, onOpen }: {
  entry: ScheduleEntry;
  dates?: boolean;
  /** Opening it is to change it, not only to read it. */
  edits?: boolean;
  onOpen?: () => void;
}) {
  const facts = [
    dates ? spanLabel(entry.starts_on, entry.ends_on) : "",
    entry.place === entry.title ? "" : entry.place,
    entry.who,
    entry.party ?? "",
    entry.status ?? "",
    entry.conflict ? "Conflict" : "",
  ].filter(Boolean);
  return (
    <li
      className={["schedule-entry", entry.conflict && "is-conflict", onOpen && "is-openable"].filter(Boolean).join(" ")}
      onClick={onOpen}
    >
      <span className="schedule-entry-icon" style={{ background: entry.color }} role="img" aria-label={KIND[entry.kind].word} title={KIND[entry.kind].word}>
        <EntryIcon entry={entry} size={14} />
      </span>
      <span className="schedule-entry-text">
        {onOpen ? <button type="button" className="holding-open"><strong>{entry.title}</strong></button> : <strong>{entry.title}</strong>} <OfficeBadge officeId={entry.officeId} />
        {facts.length ? <span className="muted schedule-entry-facts">{facts.join(" · ")}</span> : null}
      </span>
      {onOpen ? <ActionButton action={edits ? "edit" : "view"} label={`${edits ? "Edit" : "Open"} ${entry.title}`} /> : null}
    </li>
  );
}

/** The choices for one filter, each with how many of the entries in view it names. */
function choices(names: Map<string, string>, entries: ScheduleEntry[], of: (entry: ScheduleEntry) => string): FilterOption[] {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(of(entry), (counts.get(of(entry)) ?? 0) + 1);
  return [...names].map(([value, label]) => ({ value, label, count: counts.get(value) ?? 0 }))
    .sort((a, b) => Number(b.value === NOBODY) - Number(a.value === NOBODY) || a.label.localeCompare(b.label));
}

export function SchedulePanel() {
  const { scope, offices, officeRole, crossOffice } = useOffice();
  const { lens } = useLens();
  const navigate = useNavigate();
  const principal = lens !== "steward";
  const today = todayIso();
  const [view, setView] = useState<ScheduleView>("month");
  const [day, setDay] = useState(today);
  const [filters, setFilters] = useState<ScheduleFilters>(NO_FILTERS);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [match, setMatch] = useState<TagMatch>("all");
  const [booking, setBooking] = useState(false);
  const [task, setTask] = useState<LiveTask | null>(null);
  const [pendingOffset, setPendingOffset] = useState(0);
  const [actionError, setActionError] = useState("");
  const [overrideId, setOverrideId] = useState("");
  const officeId = scope;
  const range = visibleRange(parseIsoDate(day), view);
  const canConfirm = principal && (canManageMembers(officeRole(scope === "all" ? "" : scope)) || scope === "all");

  function clearFilters() {
    setFilters(NO_FILTERS);
    setSelectedTags([]);
    setPendingOffset(0);
  }

  function narrow(change: Partial<ScheduleFilters>) {
    setFilters((now) => ({ ...now, ...change }));
    setPendingOffset(0);
  }

  // What was picked in one office, or for one lens, names nothing in the next.
  useEffect(clearFilters, [scope, lens]);

  const catalog = useFolioLoad(true, `schedule-catalog:${officeId}`, async () => {
    const [assets, properties] = await Promise.all([
      everyPage((offset) => listAssets(officeId, { limit: 100, offset })),
      everyPage((offset) => listProperties(officeId, { limit: 100, offset })),
    ]);
    return { assets, properties };
  });
  const booked = useFolioLoad(true, `schedule-bookings:${officeId}:${range.start}:${range.end}`, () =>
    everyPage((offset) => listBookings(officeId, { starts_on: range.start, ends_on: range.end, timezone: localTimeZone(), limit: 100, offset })));
  const upkeep = useFolioLoad(!principal, `schedule-maintenance:${officeId}`, async () => {
    const [tasks, sops, documents] = await Promise.all([
      everyPage((offset) => listTasks(officeId, { limit: 100, offset })),
      everyPage((offset) => listSops(officeId, { limit: 100, offset })),
      everyPage((offset) => listDocuments(officeId, { limit: 100, offset })),
    ]);
    return { tasks, sops, documents };
  });
  // Work on a zone belongs to the property around it. Zones are read only when some work names one.
  const onZone = !principal && [...(upkeep.data?.tasks ?? []), ...(upkeep.data?.sops ?? [])].some((row) => row.subject_ref?.includes("/zone/"));
  const zones = useFolioLoad(onZone, `schedule-zones:${officeId}`, () => everyPage((offset) => listZones(officeId, { limit: 100, offset })));

  const parts = principal ? [catalog, booked] : [catalog, booked, upkeep];
  const failed = parts.find((part) => part.failed);
  const ready = parts.every((part) => part.data);
  const busy = parts.some((part) => part.fetching);
  const retry = () => parts.forEach((part) => part.retry());

  const { work, bookings, bookable, names } = useMemo(() => {
    const assets = catalog.data?.assets ?? [];
    const properties = catalog.data?.properties ?? [];
    const bookable: BookableAsset[] = [
      ...properties.map((row) => ({ id: row.id, officeId: row.office_id, name: row.name, tags: tagsFromRecord(row, "property"), kind: "property" as const })),
      ...assets.map(bookableFromAsset),
    ];
    const names = new Map(bookable.map((row) => [row.id, row.name]));
    const places = { names, zoneHomes: new Map((zones.data ?? []).map((row) => [row.id, row.property_id])) };
    const work = principal ? [] : workEntries({ assets, tasks: upkeep.data?.tasks ?? [], sops: upkeep.data?.sops ?? [], documents: upkeep.data?.documents ?? [] }, places);
    return { work, bookings: bookingEntries(booked.data ?? [], work, places, principal), bookable, names };
  }, [catalog.data, booked.data, upkeep.data, zones.data, principal]);

  useEffect(() => {
    if (!ready) return;
    rememberSectionCount(
      "schedule",
      principal
        ? bookings.length
        : (upkeep.data?.tasks ?? []).filter((row) => dayOf(row.due)).length
          + (upkeep.data?.sops ?? []).filter((row) => dayOf(row.next_due)).length
          + (catalog.data?.assets ?? []).filter((row) => assetRenewalDay(row)).length
          + (upkeep.data?.documents ?? []).filter((row) => dayOf(row.expires_at)).length,
    );
  }, [ready, principal, bookings, upkeep.data, catalog.data]);

  const inView = [...work, ...bookings].filter((row) => row.starts_on <= range.end && row.ends_on >= range.start);
  const tagged = new Set(bookable.filter((row) => tagsMatch(row.tags, selectedTags, match)).map((row) => row.id));
  const shown = inView.filter((row) => entryMatches(row, filters, principal ? "holder" : "work") && (!selectedTags.length || tagged.has(row.placeId)));
  const shownBookings = shown.filter((row) => row.kind === "booking").sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const onDay = shown.filter((row) => coversDay(row.starts_on, row.ends_on, day));
  const pending = shownBookings.filter((row) => row.status === "requested");
  const pendingPage = pending.slice(pendingOffset, pendingOffset + PAGE_SIZE);
  const narrowed = selectedTags.length > 0 || Object.values(filters).some((picked) => picked.length > 0);

  // A name stays on the list while it is ticked, even in a month that has nothing for it.
  const people = new Map(filters.who.map((name) => [name, name]));
  const given = principal ? bookings : work.filter((row) => row.kind === "task" || row.kind === "sop");
  for (const row of given) people.set(row.who, row.who);
  if (people.has(NOBODY)) people.set(NOBODY, principal ? "No name" : "Nobody yet");
  const offered = bookable.filter((row) => tagged.has(row.id)
    && (!filters.places.length || filters.places.includes(row.id))
    && (!filters.offices.length || filters.offices.includes(row.officeId)));

  function open(entry: ScheduleEntry) {
    if (entry.kind === "task") setTask(upkeep.data?.tasks.find((row) => row.id === entry.recordId) ?? null);
    if (entry.kind === "sop") navigate(sopHref(entry.officeId, entry.recordId));
  }

  async function confirm(id: string, override = false) {
    setActionError("");
    setOverrideId("");
    try {
      await confirmBooking(id, override);
      retry();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not confirm this booking.";
      setActionError(message);
      if (/maintenance/i.test(message)) setOverrideId(id);
    }
  }

  async function cancel(id: string) {
    setActionError("");
    try {
      await cancelBooking(id);
      retry();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not cancel this booking.");
    }
  }

  useFolioTour("schedule", ready && !failed);

  if (failed) {
    return (
      <>
        <PageHeader title="Schedule" />
        <FolioGhost lens={lens} banner={<FolioNotice fault={failed.fault} onRetry={retry} />} />
      </>
    );
  }

  const nothing = shown.length
    ? "Nothing on this day."
    : narrowed
      ? `Nothing this ${view} matches these filters.`
      : principal ? `No bookings this ${view}.` : `Nothing is scheduled this ${view}.`;

  return (
    <section className="stack schedule-panel" aria-label="Schedule">
      <div className="schedule-toolbar">
        <PageHeader title="Schedule" />
        <CalendarStepper view={view} day={day} today={today} onDay={setDay} />
        <div className="schedule-filters" role="group" aria-label="Filters" {...tourTarget("schedule.filters")}>
          {crossOffice && offices.length > 1 ? (
            <FilterSelect
              noun="family office"
              plural="offices"
              title="Family office"
              options={choices(new Map(offices.map((office) => [office.id, office.name])), inView, (row) => row.officeId)}
              selected={filters.offices}
              onSelected={(offices) => narrow({ offices })}
            />
          ) : null}
          <FilterSelect
            noun="asset"
            plural="assets"
            title="Asset"
            options={choices(names, inView, (row) => row.placeId)}
            selected={filters.places}
            onSelected={(places) => narrow({ places })}
          />
          <FilterSelect
            noun={principal ? "person" : "assigned person"}
            plural="people"
            title={principal ? "Person" : "Assigned to"}
            options={choices(people, inView.filter((row) => given.includes(row)), (row) => row.who)}
            selected={filters.who}
            onSelected={(who) => narrow({ who })}
          />
          {principal ? (
            <TagSelect
              tags={tagsInUse(bookable)}
              selected={selectedTags}
              match={match}
              onSelected={(tags) => { setSelectedTags(tags); setPendingOffset(0); }}
              onMatch={setMatch}
            />
          ) : null}
          {narrowed ? <button type="button" className="tag-select-clear" onClick={clearFilters}>Clear all</button> : null}
        </div>
        <div className="schedule-views" role="group" aria-label="Calendar view" {...tourTarget("schedule.views")}>
          {(["month", "week"] as const).map((item) => (
            <button key={item} type="button" className={view === item ? "chip chip-on" : "chip"} aria-pressed={view === item} onClick={() => setView(item)}>
              {item === "month" ? "Month" : "Week"}
            </button>
          ))}
          {principal ? (
            <button type="button" className="chip chip-accent" onClick={() => setBooking(true)}>Book</button>
          ) : null}
        </div>
      </div>
      {actionError ? (
        <p className="field-error" role="alert">
          {actionError}
          {overrideId ? (
            <button type="button" className="chip" onClick={() => void confirm(overrideId, true)}>
              Override
            </button>
          ) : null}
        </p>
      ) : null}
      {ready ? (
        <FolioCalendar entries={shown.filter((row) => !row.standing)} view={view} day={day} today={today} busy={busy} icon={(entry) => <EntryIcon entry={entry} />} opens={opens} onOpen={open} onDay={setDay} />
      ) : (
        <div className="schedule-ghost schedule-ghost-grid" aria-hidden="true">
          {Array.from({ length: 14 }, (_, index) => <span key={index} />)}
        </div>
      )}
      {ready ? (
        <div className="schedule-below">
          <section className="card panel stack" aria-label="Day" {...tourTarget("schedule.day")}>
            <h2 className="kicker">{longDay(day)}</h2>
            {onDay.length ? (
              <ul className="fact-list">
                {onDay.map((row) => (
                  <EntryRow
                    key={row.id}
                    entry={row}
                    edits={row.kind === "task" && canManageMembers(officeRole(row.officeId))}
                    onOpen={opens(row) ? () => open(row) : undefined}
                  />
                ))}
              </ul>
            ) : <p className="muted">{nothing}</p>}
          </section>
          {principal ? (
            <section className="card panel stack" aria-label="Pending">
              <h2 className="kicker">Pending Bookings <InfoTip label="About Bookings" text={BOOKING_TIP} /></h2>
              {pending.length === 0 ? <p className="muted">No pending requests.</p> : (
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
                    return (
                      <tr key={row.id}>
                        <td>{row.place || "Asset"}</td>
                        <td>{row.who}</td>
                        <td className="num">
                          {spanLabel(row.starts_on, row.ends_on)}
                        </td>
                        <td>
                          <div className="nav-row">
                            {canConfirm || canManageMembers(officeRole(row.officeId)) ? (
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
              )}
            </section>
          ) : (
            <section className="card panel stack" aria-label="Bookings">
              <h2 className="kicker">Bookings this {view} <InfoTip label="About Bookings" text={BOOKING_TIP} /></h2>
              {shownBookings.length ? (
                <ul className="fact-list">{shownBookings.map((row) => <EntryRow key={row.id} entry={row} dates />)}</ul>
              ) : (
                <p className="muted">{filters.who.length ? "Bookings are not assigned to anyone, so this filter leaves them out." : narrowed ? "No Bookings match these filters." : `No Bookings this ${view}.`}</p>
              )}
            </section>
          )}
        </div>
      ) : null}
      {task ? (
        <TaskDialog
          key={task.id}
          start={{ ...blankTask(task.office_id), ...task }}
          held={task}
          crews={[...new Set((upkeep.data?.tasks ?? []).map((row) => row.crew || "").filter(Boolean))].sort()}
          sopTitle={task.sop_id ? upkeep.data?.sops.find((row) => row.id === task.sop_id)?.title || "SOP" : ""}
          onSaved={() => { setTask(null); upkeep.retry(); }}
          onClose={() => setTask(null)}
        />
      ) : null}
      {booking && principal ? (
        <BookAssetDialog
          assets={offered.length ? offered : bookable}
          officeId={officeId === "all" ? bookable[0]?.officeId || "" : officeId}
          canConfirm={canConfirm || bookable.some((row) => canManageMembers(officeRole(row.officeId)))}
          onClose={() => setBooking(false)}
          onSaved={() => {
            setBooking(false);
            retry();
          }}
        />
      ) : null}
    </section>
  );
}
