import { useState } from "react";
import { BookAssetDialog, type BookableAsset } from "./BookAssetDialog.tsx";
import { FolioGhost } from "./FolioGhost.tsx";
import { FolioNotice } from "./FolioNotice.tsx";
import {
  folioSubjectRef,
  listBookings,
  type LiveBooking,
} from "../lib/mcp.ts";
import { bookingDay, holderText, isResidence, partyText } from "../lib/schedule.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { useLens, type FolioLens } from "../lens.tsx";
import { canManageMembers, useOffice } from "../office.tsx";

function useBookingLens(): FolioLens {
  try {
    return useLens().lens;
  } catch {
    return "principal";
  }
}

function useBookingRole(officeId: string): string {
  try {
    return useOffice().officeRole(officeId);
  } catch {
    return "";
  }
}

function upcoming(rows: LiveBooking[]): LiveBooking[] {
  const today = new Date().toISOString().slice(0, 10);
  return rows
    .filter((row) => row.status !== "canceled" && bookingDay(row.ends_on) >= today)
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on) || a.id.localeCompare(b.id));
}

export function UpcomingBookings({
  officeId,
  kind,
  id,
  name,
  tags = [],
}: {
  officeId: string;
  kind: "property" | "asset";
  id: string;
  name: string;
  tags?: string[];
}) {
  const role = useBookingRole(officeId);
  const lens = useBookingLens();
  const [booking, setBooking] = useState(false);
  const subjectRef = folioSubjectRef(officeId, kind, id);
  const load = useFolioLoad(true, `upcoming:${subjectRef}`, async () => {
    const page = await listBookings(officeId, subjectRef, { limit: 20, offset: 0 });
    return upcoming(page.rows);
  });
  const canBook = lens !== "steward";
  const canConfirm = canBook && canManageMembers(role);
  const assets: BookableAsset[] = [{ id, officeId, name, tags, kind }];

  return (
    <section className="upcoming-bookings" aria-label="Upcoming bookings">
      <div className="meta-row">
        <div className="kicker">Upcoming</div>
        {canBook ? (
          <button type="button" className="chip chip-accent" onClick={() => setBooking(true)}>
            Book
          </button>
        ) : null}
      </div>
      {load.failed ? (
        <FolioGhost lens={lens} banner={<FolioNotice fault={load.fault} onRetry={load.retry} />} />
      ) : load.loading || load.fetching ? (
        <div className="schedule-ghost" aria-hidden="true">
          <span />
          <span />
        </div>
      ) : load.data && load.data.length === 0 ? (
        <p className="muted">No upcoming bookings.</p>
      ) : (
        <ul className="fact-list">
          {(load.data ?? []).map((row) => (
            <li key={row.id} className="meta-row">
              <span>
                {[holderText(row), isResidence(row) ? "in residence" : "", partyText(row), row.status].filter(Boolean).join(" · ")}
              </span>
              <span className="num">
                {bookingDay(row.starts_on)} – {bookingDay(row.ends_on)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {booking ? (
        <BookAssetDialog
          assets={assets}
          officeId={officeId}
          initialAssetId={id}
          canConfirm={canConfirm}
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
