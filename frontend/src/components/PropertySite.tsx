import { useAppShell } from "@tollbooth-dpyc/web/react";
import { FolioError } from "../lib/mcp.ts";
import { propertySite } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { PeerConnect } from "./PeerConnect.tsx";

function cell(value: unknown): string {
  if (value == null || value === "") return "—";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value;
  return "—";
}

/** GoodEarth site data for a property: parcel, terrain, soil, climate. */
export function PropertySite({ propertyId, officeId }: { propertyId: string; officeId: string }) {
  const { session } = useAppShell();
  const load = useFolioLoad(session.signedIn, propertyId, () => propertySite(propertyId));
  if (load.loading) return <p className="muted">Reading the site…</p>;
  if (load.failed) {
    const connect = load.fault === "refused";
    return (
      <div>
        <p className="muted">{connect ? "Connect GoodEarth." : "GoodEarth is not available. Try later."}</p>
        {connect ? <PeerConnect peer="goodearth" officeId={officeId} onConnected={load.retry} /> : null}
      </div>
    );
  }
  const site = load.data;
  if (!site) return null;
  if (site.error_code === "goodearth_connect") {
    return <PeerConnect peer="goodearth" officeId={officeId} onConnected={load.retry} />;
  }
  const parcel = site.parcel ?? {};
  return (
    <section aria-label="Site" className="stack" style={{ marginTop: "0.7rem" }}>
      <div className="kicker">Site</div>
      <dl className="record-dl">
        <div><dt>Parcel</dt><dd className="mono">{cell(parcel.parcel_id)}</dd></div>
        <div><dt>Acres</dt><dd className="num">{cell(parcel.acreage)}</dd></div>
        <div><dt>Terrain</dt><dd>{site.terrain ? cell((site.terrain as { source?: string }).source) || "Read" : site.errors?.terrain || site.site_note || "—"}</dd></div>
        <div><dt>Soil</dt><dd>{site.soil ? cell((site.soil as { drainage?: string; coverage?: string }).drainage || (site.soil as { coverage?: string }).coverage) : site.errors?.soil || "—"}</dd></div>
        <div><dt>Climate</dt><dd>{site.climate ? "Read" : site.errors?.climate || "—"}</dd></div>
      </dl>
      {site.errors?.parcel ? <p className="muted">{site.errors.parcel}</p> : null}
    </section>
  );
}

export function siteUnavailable(err: unknown): boolean {
  return err instanceof FolioError && (err.code === "goodearth_unavailable" || err.message.includes("Try later"));
}
