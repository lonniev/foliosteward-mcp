import { useAppShell } from "@tollbooth-dpyc/web/react";
import { FOLIO_UNFUNDED, FolioError, propertySite } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { PeerConnect } from "./PeerConnect.tsx";

function cell(value: unknown): string {
  if (value == null || value === "") return "—";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value;
  return "—";
}

function siteCopy(fault: string | null, message: string): { text: string; connect: boolean } {
  if (fault === "unfunded") return { text: FOLIO_UNFUNDED, connect: false };
  const cleaned = message.replace(/^GoodEarth site could not be read\.\s*/, "");
  if (/connect goodearth/i.test(cleaned) || /connect goodearth/i.test(message)) {
    return { text: "Connect GoodEarth.", connect: true };
  }
  if (/no price yet/i.test(cleaned) || /pricing model/i.test(cleaned)) {
    return { text: "GoodEarth could not be read because that call has no price yet.", connect: false };
  }
  if (/not available|try later/i.test(cleaned)) {
    return { text: "GoodEarth is not available. Try later.", connect: false };
  }
  if (cleaned && !/^\s*[\{\[]/.test(cleaned)) return { text: cleaned, connect: false };
  return { text: "GoodEarth could not be read just now.", connect: false };
}

/** GoodEarth site data for a property: parcel, terrain, soil, climate. */
export function PropertySite({
  propertyId,
  officeId,
  plotId = "",
}: {
  propertyId: string;
  officeId: string;
  plotId?: string;
}) {
  const { session } = useAppShell();
  const load = useFolioLoad(
    session.signedIn,
    propertyId,
    () => propertySite(propertyId),
    "GoodEarth site could not be read.",
  );
  if (load.loading) return <p className="muted">Reading the site…</p>;
  if (load.failed) {
    const copy = siteCopy(load.fault, load.message);
    return (
      <div className="stack" style={{ marginTop: "0.7rem" }}>
        {plotId ? <p className="muted">GoodEarth plot {plotId} is linked.</p> : null}
        <p className="muted" role="alert">
          {copy.text}
        </p>
        {copy.connect ? <PeerConnect peer="goodearth" officeId={officeId} onConnected={load.retry} /> : null}
      </div>
    );
  }
  const site = load.data;
  if (!site) return null;
  const linkedPlot = plotId || site.plot_id || "";
  if ((site.site_code || site.error_code) === "goodearth_connect") {
    return (
      <div className="stack" style={{ marginTop: "0.7rem" }}>
        {linkedPlot ? <p className="muted">GoodEarth plot {linkedPlot} is linked.</p> : null}
        <PeerConnect peer="goodearth" officeId={officeId} onConnected={load.retry} />
      </div>
    );
  }
  const parcel = site.parcel ?? {};
  return (
    <section aria-label="Site" className="stack" style={{ marginTop: "0.7rem" }}>
      <div className="kicker">Site</div>
      {linkedPlot ? <p className="muted">GoodEarth plot {linkedPlot}</p> : null}
      <dl className="record-dl">
        <div><dt>Parcel</dt><dd className="mono">{cell(parcel.parcel_id)}</dd></div>
        <div><dt>Acres</dt><dd className="num">{cell(parcel.acreage)}</dd></div>
        <div><dt>Terrain</dt><dd>{site.terrain ? cell((site.terrain as { source?: string }).source) || "Read" : site.errors?.terrain || site.site_note || "—"}</dd></div>
        <div><dt>Soil</dt><dd>{site.soil ? cell((site.soil as { drainage?: string; coverage?: string }).drainage || (site.soil as { coverage?: string }).coverage) : site.errors?.soil || "—"}</dd></div>
        <div><dt>Climate</dt><dd>{site.climate ? "Read" : site.errors?.climate || "—"}</dd></div>
      </dl>
      {(site.site_code || site.error_code) === "insufficient_balance" ? (
        <p className="muted" role="alert">
          Not enough credits for this folio call.
        </p>
      ) : null}
      {site.errors?.parcel ? <p className="muted">{site.errors.parcel}</p> : null}
    </section>
  );
}

export function siteUnavailable(err: unknown): boolean {
  return err instanceof FolioError && (err.code === "goodearth_unavailable" || err.message.includes("Try later"));
}
