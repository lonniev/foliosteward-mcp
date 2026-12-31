import { useEffect, useMemo, useState } from "react";
import { PageControls, TableShell } from "@tollbooth-dpyc/web/react";
import { BookAssetDialog, bookableFromAsset, type BookableAsset } from "./BookAssetDialog.tsx";
import { FolioCalendar, type FolioCalendarEvent } from "./FolioCalendar.tsx";
import { EmptyState, FolioNotice } from "./FolioNotice.tsx";
import { FolioGhost, LoadAction } from "./FolioGhost.tsx";
import { TagFilter } from "./TagFilter.tsx";
import {
  cancelBooking,
  confirmBooking,
  listAssets,
  listBookings,
  listDocuments,
  listProperties,
  listSops,
  listWorkOrders,
  type LiveAsset,
  type LiveBooking,
  type LiveDocument,
  type LiveWorkOrder,
} from "../lib/mcp.ts";
import {
  assetColor,
  bookingDay,
  coversDay,
  localTimeZone,
  subjectId,
  visibleRange,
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

function dayOf(value: string | undefined): string {
  const day = (value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "";
}

function assetRenewalDay(asset: LiveAsset): string {
  if (asset.renewal) return dayOf(asset.renewal);
  const payload = asset.payload || {};
  return dayOf(String(payload.renewal || payload.renewal_date || ""));
}

async function loadAllDocuments(officeId: string): Promise<LiveDocument[]> {
  const rows: LiveDocument[] = [];
  let offset = 0;
  while (true) {
    const page = await listDocuments(officeId, { limit: 100, offset });
    rows.push(...page.rows);
    offset += page.rows.length;
    if (offset >= page.total || page.rows.length === 0) return rows;
  }
}

function workOrderMatches(order: LiveWorkOrder, subjectRef: string, id: string, name: string): boolean {
  const asset = (order.asset || "").trim();
  if (!asset) return false;
  return asset === subjectRef || asset === id || asset.toLowerCase() === name.toLowerCase();
}

export function SchedulePanel() {
  const { scope, officeRole } = useOffice();
  const { lens } = useLens();
  const prices = usePriceSignals();
  const principal = lens !== "steward";
  const [asked, setAsked] = useState(false);
  const [view, setView] = useState<ScheduleView>("month");
  const [anchor, setAnchor] = useState(() => new Date());
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [match, setMatch] = useState<TagMatch>("all");
  const [booking, setBooking] = useState(false);
  const [pendingOffset, setPendingOffset] = useState(0);
  const [actionError, setActionError] = useState("");
  const [overrideId, setOverrideId] = useState("");
  const officeId = scope === "all" ? "all" : scope;
  const range = visibleRange(anchor, view);
  const tools = principal
    ? ["list_bookings", "list_assets", "list_properties"]
    : ["list_bookings", "list_assets", "list_properties", "list_work_orders", "list_sops", "list_documents"];
  const auto = tools.every((tool) => prices.mayAutoCall(tool));
  const canConfirm = principal && (canManageMembers(officeRole(scope === "all" ? "" : scope)) || scope === "all");

  const ready = prices.ready && (auto || asked);
  const bookingsLoad = useFolioLoad(
    ready,
    `schedule-bookings:${officeId}:${range.start}:${range.end}`,
    async () => {
      const [bookings, assets, properties] = await Promise.all([
        loadAllBookings(officeId, range.start, range.end),
        listAssets(officeId, { limit: 100, offset: 0 }),
        listProperties(officeId, { limit: 100, offset: 0 }),
      ]);
      return {
        bookings,
        assets: assets.rows,
        properties: properties.rows,
      };
    },
  );
  const maintenanceLoad = useFolioLoad(
    ready && !principal,
    `schedule-maintenance:${officeId}`,
    async () => {
      const [orders, sops, documents] = await Promise.all([
        listWorkOrders(officeId, { limit: 100, offset: 0 }),
        listSops(officeId, { limit: 100, offset: 0 }),
        loadAllDocuments(officeId),
      ]);
      return { orders: orders.rows, sops: sops.rows, documents };
    },
  );
  const load = {
    data: bookingsLoad.data && (principal || maintenanceLoad.data)
      ? {
          bookings: bookingsLoad.data.bookings,
          assets: bookingsLoad.data.assets,
          properties: bookingsLoad.data.properties,
          orders: maintenanceLoad.data?.orders ?? [],
          sops: maintenanceLoad.data?.sops ?? [],
          documents: maintenanceLoad.data?.documents ?? [],
        }
      : null,
    failed: bookingsLoad.failed || (!principal && maintenanceLoad.failed),
    fault: bookingsLoad.fault || maintenanceLoad.fault,
    loading: bookingsLoad.loading || (!principal && maintenanceLoad.loading),
    fetching: bookingsLoad.fetching || (!principal && maintenanceLoad.fetching),
    retry: () => {
      bookingsLoad.retry();
      if (!principal) maintenanceLoad.retry();
    },
  };

  useEffect(() => {
    if (!load.data) return;
    rememberSectionCount(
      "schedule",
      principal
        ? load.data.bookings.filter((row) => row.status !== "canceled").length
        : load.data.orders.filter((row) => dayOf(row.due)).length
          + load.data.sops.filter((row) => dayOf(row.next_due)).length
          + load.data.assets.filter((row) => assetRenewalDay(row)).length
          + load.data.documents.filter((row) => dayOf(row.expires_at)).length,
    );
  }, [load.data, principal]);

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

  const maintenance: FolioCalendarEvent[] = [];
  for (const order of load.data?.orders ?? []) {
    const due = dayOf(order.due);
    if (!due || order.status === "done") continue;
    maintenance.push({
      id: `wo-${order.id}`,
      title: order.task,
      starts_on: due,
      ends_on: due,
      detail: order.asset || order.task,
      color: "hsl(28 42% 42%)",
    });
  }
  for (const sop of load.data?.sops ?? []) {
    const due = dayOf(sop.next_due);
    if (!due || sop.archived) continue;
    maintenance.push({
      id: `sop-${sop.id}`,
      title: sop.title,
      starts_on: due,
      ends_on: due,
      detail: sop.title,
      color: "hsl(200 36% 38%)",
    });
  }
  for (const asset of load.data?.assets ?? []) {
    const due = assetRenewalDay(asset);
    if (!due) continue;
    maintenance.push({
      id: `renewal-${asset.id}`,
      title: `${asset.name} renewal`,
      starts_on: due,
      ends_on: due,
      detail: `${asset.name} · renewal`,
      color: "hsl(150 32% 36%)",
    });
  }
  for (const doc of load.data?.documents ?? []) {
    const due = dayOf(doc.expires_at);
    if (!due) continue;
    maintenance.push({
      id: `doc-${doc.id}`,
      title: doc.title || doc.filename,
      starts_on: due,
      ends_on: due,
      detail: `${doc.title || doc.filename} · ${doc.category || "document"}`,
      color: "hsl(150 32% 36%)",
    });
  }

  function bookingConflicts(row: LiveBooking): boolean {
    const id = subjectId(row.subject_ref);
    const name = names.get(id) || "";
    for (const order of load.data?.orders ?? []) {
      const due = dayOf(order.due);
      if (!due || order.status === "done") continue;
      if (!coversDay(row.starts_on, row.ends_on, due)) continue;
      if (workOrderMatches(order, row.subject_ref, id, name)) return true;
    }
    for (const sop of load.data?.sops ?? []) {
      const due = dayOf(sop.next_due);
      if (!due || sop.archived) continue;
      if (sop.subject_ref !== row.subject_ref) continue;
      if (coversDay(row.starts_on, row.ends_on, due)) return true;
    }
    return false;
  }

  const calendarEvents: FolioCalendarEvent[] = principal
    ? bookings.map((row) => {
        const id = subjectId(row.subject_ref);
        return {
          id: row.id,
          title: names.get(id) || row.holder_name,
          starts_on: row.starts_on,
          ends_on: row.ends_on,
          color: assetColor(id),
          detail: `${names.get(id) || id} · ${row.holder_name} · ${row.status}`,
        };
      })
    : [
        ...maintenance,
        ...bookings.map((row) => {
          const id = subjectId(row.subject_ref);
          const flagged = bookingConflicts(row);
          return {
            id: row.id,
            title: names.get(id) || row.holder_name,
            starts_on: row.starts_on,
            ends_on: row.ends_on,
            color: assetColor(id),
            detail: `${names.get(id) || id} · ${row.holder_name} · ${row.status}`,
            flagged,
          };
        }),
      ];

  async function confirm(id: string, override = false) {
    setActionError("");
    setOverrideId("");
    try {
      await confirmBooking(id, override);
      load.retry();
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

  const empty = principal
    ? selectedTags.length
      ? "No bookings match these tags."
      : "No bookings in this range."
    : "No maintenance in this range.";

  return (
    <section className="stack schedule-panel" aria-label="Schedule">
      <div className="schedule-toolbar">
        {principal ? (
          <button type="button" className="chip chip-accent" onClick={() => setBooking(true)}>
            Book
          </button>
        ) : (
          <span className="kicker">Maintenance</span>
        )}
      </div>
      {principal ? (
        <TagFilter
          tags={tagCatalog}
          selected={selectedTags}
          match={match}
          onSelected={setSelectedTags}
          onMatch={setMatch}
        />
      ) : null}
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
      {load.loading || load.fetching || !load.data ? (
        <div className="schedule-ghost schedule-ghost-grid" aria-hidden="true">
          {Array.from({ length: 14 }, (_, index) => (
            <span key={index} />
          ))}
        </div>
      ) : calendarEvents.length === 0 ? (
        <EmptyState scene="yacht" title={empty} action={principal ? { label: "Book", onClick: () => setBooking(true) } : undefined} />
      ) : (
        <FolioCalendar
          events={calendarEvents}
          view={view}
          anchor={anchor}
          empty={principal ? "No bookings this day." : "No maintenance this day."}
          onView={setView}
          onAnchor={setAnchor}
        />
      )}
      {principal ? (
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
      ) : (
        <section className="stack" aria-label="Occupancy">
          <div className="kicker">Bookings</div>
          {bookings.length === 0 ? (
            <p className="muted">No bookings in this range.</p>
          ) : (
            <ul className="fact-list">
              {bookings.map((row) => {
                const id = subjectId(row.subject_ref);
                const flagged = bookingConflicts(row);
                return (
                  <li key={row.id} className="meta-row">
                    <span>
                      {names.get(id) || id} · {row.holder_name} · {row.status}
                      {flagged ? " · Conflict" : ""}
                    </span>
                    <span className="num">
                      {bookingDay(row.starts_on)} – {bookingDay(row.ends_on)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
      {booking && principal ? (
        <BookAssetDialog
          assets={visibleAssets.length ? visibleAssets : bookable}
          officeId={officeId === "all" ? bookable[0]?.officeId || "" : officeId}
          canConfirm={canConfirm || bookable.some((row) => canManageMembers(officeRole(row.officeId)))}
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
