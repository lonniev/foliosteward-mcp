import { useState } from "react";
import { PageControls, useAppShell } from "@tollbooth-dpyc/web/react";
import { clampPage } from "@tollbooth-dpyc/web";
import { PAGE_CONTROLS, pageFromOffset } from "../lib/tableUi.ts";
import { EmptyState } from "./FolioNotice.tsx";
import { LoadingQuotes } from "./LoadingQuotes.tsx";
import { PeerConnect } from "./PeerConnect.tsx";
import {
  FOLIO_UNFUNDED,
  FolioError,
  humanError,
  linkResidenceHome,
  listMyHomes,
  propertyHomeStatus,
  residenceStatus,
  type PropertyHome,
  type ResidenceStatus,
} from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { seenAt } from "../lib/places.ts";
import { formatHumidity, formatTemperatureRange } from "../lib/units.ts";
import { useUnits } from "../lib/useUnits.ts";

const PAGE = 20;

function fromHomeStatus(home: PropertyHome, homeId: string): ResidenceStatus {
  const summary = home.summary;
  return {
    success: true,
    linked: true,
    home: summary?.home || "Residence",
    home_id: homeId,
    publishing: home.presence?.state === "live" ? "live" : home.presence?.state === "quiet" ? "late" : "silent",
    publishing_label: home.presence?.state === "live" ? "Live" : home.presence?.state === "quiet" ? "Stale" : "Silent",
    last_snapshot_at: home.presence?.last_seen || summary?.taken_at || "",
    summary: summary
      ? {
          devices: summary.devices,
          reachable: summary.reachable,
          unreachable: summary.unreachable,
          battery_low: summary.low_battery,
        }
      : undefined,
    error: home.summary_message,
    error_code: home.summary_error,
  };
}

/** HomeData home_status for a residence linked by home.id. */
export function ResidenceCard({
  propertyId,
  assetId,
  homeId,
  canLink,
  preloaded,
}: {
  propertyId?: string;
  assetId?: string;
  homeId?: string;
  canLink: boolean;
  preloaded?: ResidenceStatus | null;
}) {
  const { session } = useAppShell();
  const units = useUnits();
  const key = propertyId || assetId || "";
  const [offset, setOffset] = useState(0);
  const fetched = useFolioLoad(session.signedIn && Boolean(key) && preloaded === undefined, `${key}:${homeId || ""}`, async () => {
    try {
      return await residenceStatus({ property_id: propertyId, asset_id: assetId });
    } catch (err) {
      if (!propertyId || !homeId) throw err;
      const home = await propertyHomeStatus(propertyId);
      if (home.linked) return fromHomeStatus(home, homeId);
      throw err;
    }
  }, "HomeData could not be read.");
  const load = preloaded !== undefined
    ? { data: preloaded, failed: false, fault: null, message: "", loading: false, retry: fetched.retry }
    : fetched;
  const homes = useFolioLoad(session.signedIn && canLink, `homes:${key}:${offset}`, () => listMyHomes(PAGE, offset));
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
    return <LoadingQuotes heading="Reading the home…" />;
  }
  if (load.failed) {
    const cleaned = load.message.replace(/^HomeData could not be read\.\s*/, "");
    const connect = /connect homedata/i.test(cleaned) || /connect homedata/i.test(load.message);
    const text =
      load.fault === "unfunded"
        ? FOLIO_UNFUNDED
        : connect
          ? "Connect HomeData."
          : /no price yet|pricing model/i.test(cleaned)
            ? "HomeData could not be read because that call has no price yet."
            : /not available|try later/i.test(cleaned)
              ? "HomeData is not available. Try later."
              : cleaned && !/^\s*[\{\[]/.test(cleaned)
                ? cleaned
                : "HomeData could not be read just now.";
    return (
      <div className="stack" style={{ marginTop: "0.7rem" }}>
        {homeId ? <p className="muted">HomeData home {homeId} is linked.</p> : null}
        <p className="muted" role="alert">
          {text}
        </p>
        {connect ? <PeerConnect peer="homedata" onConnected={load.retry} /> : null}
      </div>
    );
  }
  const status = load.data;
  if (!status) return null;
  if (status.error_code === "insufficient_balance") {
    return (
      <div className="stack" style={{ marginTop: "0.7rem" }}>
        {homeId || status.home_id ? <p className="muted">HomeData home {homeId || status.home_id} is linked.</p> : null}
        <p className="muted" role="alert">Not enough credits for this folio call.</p>
      </div>
    );
  }
  if (status.error_code === "homedata_unavailable" || status.error === "HomeData is not available. Try later.") {
    return (
      <div className="stack" style={{ marginTop: "0.7rem" }}>
        {homeId || status.home_id ? <p className="muted">HomeData home {homeId || status.home_id} is linked.</p> : null}
        <p className="muted">HomeData is not available. Try later.</p>
      </div>
    );
  }
  if (status.error_code === "homedata_connect") {
    return <PeerConnect peer="homedata" onConnected={load.retry} />;
  }
  const picker = canLink ? (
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
        <PageControls
          page={clampPage(pageFromOffset(offset, PAGE), total, PAGE)}
          pageSize={PAGE}
          total={total}
          onPage={(next) => setOffset(next * PAGE)}
          hideSinglePage
          classNames={PAGE_CONTROLS}
        />
      ) : null}
    </>
  ) : null;
  if (!status.linked) {
    if (homeId) {
      return (
        <section aria-label="Residence" className="stack" style={{ marginTop: "0.7rem" }}>
          <p className="muted">HomeData home {homeId} is linked.</p>
          {picker}
        </section>
      );
    }
    return (
      <section aria-label="Residence" className="stack" style={{ marginTop: "0.7rem" }}>
        <EmptyState scene="manor" title="No home is linked to this residence yet." />
        {picker}
        {note ? <p className="muted">{note}</p> : null}
      </section>
    );
  }
  const linkedHomes = status.homes?.length ? status.homes : [status];
  return (
    <section aria-label="Residence" className="stack" style={{ marginTop: "0.7rem" }}>
      {linkedHomes.map((item) => {
        if (item.access === "none" || item.error_code === "homedata_no_access") {
          return (
            <div key={item.home_id || item.home} className="stack">
              <EmptyState scene="manor" title="This npub cannot read that home." />
              <p className="muted">{item.message || item.error || "Ask an owner to add you in the HomeData app."}</p>
            </div>
          );
        }
        const summary = item.summary;
        const attention = item.role === "owner" ? summary?.attention ?? [] : [];
        return (
          <div key={item.home_id || item.home} className="stack">
            <div className="meta-row">
              <div className="kicker">{item.label || item.home || "Residence"}</div>
              <span className={item.publishing === "live" ? "badge badge-ok" : "badge badge-warn"}>
                {item.publishing_label || (item.publishing === "late" ? "Stale" : item.publishing === "live" ? "Live" : "Silent")}
              </span>
            </div>
            <p className="muted">
              {item.last_snapshot_at ? `Last snapshot ${seenAt(item.last_snapshot_at)}` : "No snapshot yet."}
              {item.role ? ` · ${item.role}` : ""}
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
                      {kind.toLowerCase().includes("temp")
                        ? formatTemperatureRange(range.min, range.max, range.unit || "C", units)
                        : kind.toLowerCase().includes("humid")
                          ? `${formatHumidity(range.min)}–${formatHumidity(range.max)}`
                          : `${Math.round(range.min * 10) / 10}–${Math.round(range.max * 10) / 10}${range.unit ? ` ${range.unit}` : ""}`}
                    </span>
                  </div>
                ))
              : null}
            {summary?.rooms?.length ? (
              <div className="home-rooms">
                {summary.rooms.map((room) => (
                  <section key={room.name} className="home-room">
                    <div className="kicker">{room.name}</div>
                    <ul className="home-device-list">
                      {room.devices.map((device) => (
                        <li key={`${room.name}-${device.name}`} className={device.reachable ? "" : "home-device-offline"}>
                          {device.name}
                          {device.reachable ? "" : " · Offline"}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            ) : attention.length ? (
              <ul className="home-device-list">
                {attention.map((row) => (
                  <li key={`${row.room}-${row.accessory}`} className="home-device-offline">
                    {row.accessory} · {row.room} · Offline
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        );
      })}
      {picker}
      {note ? <p className="muted">{note}</p> : null}
    </section>
  );
}
