import { useState } from "react";
import { QuoteScroller } from "@tollbooth-dpyc/web/react";
import type { Quote } from "@tollbooth-dpyc/web";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState } from "./FolioNotice.tsx";
import { PeerConnect } from "./PeerConnect.tsx";
import { FolioError, humanError, linkResidenceHome, listMyHomes, residenceStatus } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { seenAt } from "../lib/places.ts";

const QUOTES: Quote[] = [
  { text: "A house is a machine for living in.", author: "Le Corbusier" },
  { text: "The home should be the treasure chest of living.", author: "Le Corbusier" },
];

const PAGE = 20;

/** HomeData home_status for a residence linked by home.id. */
export function ResidenceCard({
  propertyId,
  assetId,
  homeId,
  canLink,
}: {
  propertyId?: string;
  assetId?: string;
  homeId?: string;
  canLink: boolean;
}) {
  const { session } = useAppShell();
  const key = propertyId || assetId || "";
  const [offset, setOffset] = useState(0);
  const load = useFolioLoad(session.signedIn && Boolean(key), `${key}:${homeId || ""}`, () =>
    residenceStatus({ property_id: propertyId, asset_id: assetId }),
  );
  const homes = useFolioLoad(session.signedIn && canLink && !homeId, `homes:${key}:${offset}`, () => listMyHomes(PAGE, offset));
  const [note, setNote] = useState("");
  const homeRows = (homes.data?.rows ?? homes.data?.homes ?? []).filter((home) => home.home_id);
  const total = homes.data?.total ?? 0;

  async function link(next: string) {
    setNote("");
    try {
      await linkResidenceHome({ home_id: next, property_id: propertyId, asset_id: assetId });
      load.retry();
    } catch (err) {
      setNote(err instanceof FolioError ? err.message : humanError(err));
    }
  }

  if (!session.signedIn) return null;
  if (load.loading) {
    return <QuoteScroller quotes={QUOTES} heading="Reading the home…" spinner />;
  }
  if (load.failed) {
    return <p className="muted">HomeData is not available. Try later.</p>;
  }
  const status = load.data;
  if (!status) return null;
  if (status.error_code === "homedata_unavailable" || status.error === "HomeData is not available. Try later.") {
    return <p className="muted">HomeData is not available. Try later.</p>;
  }
  if (status.error_code === "homedata_connect") {
    return <PeerConnect peer="homedata" onConnected={load.retry} />;
  }
  if (!status.linked) {
    return (
      <section aria-label="Residence" className="stack" style={{ marginTop: "0.7rem" }}>
        <EmptyState scene="manor" scale="panel" title="No home is linked to this residence yet." />
        {canLink ? (
          <>
            {homeRows.length === 0 && homes.data ? (
              <p className="muted">No HomeData homes with a home.id for this npub yet.</p>
            ) : (
              <label>
                Home
                <select className="field" defaultValue="" onChange={(e) => e.target.value && void link(e.target.value)}>
                  <option value="">Choose a home</option>
                  {homeRows.map((home) => (
                    <option key={home.home_id} value={home.home_id}>
                      {home.label || home.home || home.home_id}
                      {home.role ? ` · ${home.role}` : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {total > PAGE ? (
              <div className="nav-row">
                <button type="button" className="chip" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
                  Previous
                </button>
                <span className="num">
                  {offset + 1}–{Math.min(offset + PAGE, total)} of {total}
                </span>
                <button type="button" className="chip" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>
                  Next
                </button>
              </div>
            ) : null}
          </>
        ) : null}
        {note ? <p className="muted">{note}</p> : null}
      </section>
    );
  }
  if (status.access === "none" || status.error_code === "homedata_no_access") {
    return (
      <section aria-label="Residence" className="stack" style={{ marginTop: "0.7rem" }}>
        <EmptyState scene="manor" scale="panel" title="This npub cannot read that home." />
        <p className="muted">{status.error || "Ask an owner to add you in the HomeData app."}</p>
      </section>
    );
  }
  const summary = status.summary;
  const attention = status.role === "owner" ? summary?.attention ?? [] : [];
  return (
    <section aria-label="Residence" className="stack" style={{ marginTop: "0.7rem" }}>
      <div className="meta-row">
        <div className="kicker">{status.home || "Residence"}</div>
        <span className={status.publishing === "live" ? "badge badge-ok" : "badge badge-warn"}>
          {status.publishing_label || (status.publishing === "late" ? "Stale" : status.publishing === "live" ? "Live" : "Silent")}
        </span>
      </div>
      <p className="muted">
        {status.last_snapshot_at ? `Last snapshot ${seenAt(status.last_snapshot_at)}` : "No snapshot yet."}
        {status.role ? ` · ${status.role}` : ""}
      </p>
      {summary ? (
        <p className="home-counts">
          <span className="num">{summary.devices}</span> devices · <span className="num">{summary.reachable}</span> reachable
          {summary.unreachable ? (
            <>
              {" "}
              · <span className="num">{summary.unreachable}</span> offline
            </>
          ) : null}
          {summary.battery_low ? (
            <>
              {" "}
              · <span className="num">{summary.battery_low}</span> low battery
            </>
          ) : null}
        </p>
      ) : null}
      {summary?.ranges
        ? Object.entries(summary.ranges).map(([kind, range]) => (
            <div key={kind} className="meta-row">
              <span className="muted">{kind}</span>
              <span className="num">
                {range.min}–{range.max}
                {range.unit ? ` ${range.unit}` : ""}
              </span>
            </div>
          ))
        : null}
      {attention.length ? (
        <ul className="home-sensors">
          {attention.map((row) => (
            <li key={`${row.room}-${row.accessory}`} className="chip">
              {row.accessory} · {row.room} · {(row.flags || []).join(", ")}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
