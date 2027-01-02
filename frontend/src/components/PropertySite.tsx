import { useAppShell } from "@tollbooth-dpyc/web/react";
import { FOLIO_UNFUNDED, FolioError, propertySite } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { LoadingQuotes } from "./LoadingQuotes.tsx";
import { PeerConnect } from "./PeerConnect.tsx";
import { climateFacts, soilFacts, terrainFacts } from "../lib/siteFacts.ts";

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
  preloaded,
  onRetry,
}: {
  propertyId: string;
  officeId: string;
  plotId?: string;
  preloaded?: Awaited<ReturnType<typeof propertySite>> | null;
  /** Reads the page's own answer again. Goes with `preloaded`. */
  onRetry?: () => void;
}) {
  const { session } = useAppShell();
  const fetched = useFolioLoad(
    session.signedIn && preloaded === undefined,
    `site-panel:${propertyId}`,
    () => propertySite(propertyId),
    "GoodEarth site could not be read.",
  );
  const load = preloaded !== undefined
    ? { data: preloaded, failed: false, fault: null, message: "", loading: false, retry: onRetry ?? fetched.retry }
    : fetched;
  if (load.loading) return <LoadingQuotes heading="Reading the site…" />;
  if (load.failed) {
    const copy = siteCopy(load.fault, load.message);
    return (
      <div className="stack" style={{ marginTop: "0.7rem" }}>
        {plotId ? <p className="muted">A GoodEarth plot is linked.</p> : null}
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
        {linkedPlot ? <p className="muted">A GoodEarth plot is linked.</p> : null}
        <PeerConnect peer="goodearth" officeId={officeId} onConnected={load.retry} />
      </div>
    );
  }
  const parcel = site.parcel ?? {};
  const facts = [
    { label: "Parcel", value: cell(parcel.parcel_id), mono: true },
    { label: "Acres", value: cell(parcel.acreage), num: true },
    ...terrainFacts(site.terrain).map((fact) => ({ ...fact, num: true })),
    ...soilFacts(site.soil),
    ...climateFacts(site.climate).map((fact) => ({ ...fact, num: true })),
  ];
  return (
    <section aria-label="Site" className="stack" style={{ marginTop: "0.7rem" }}>
      <div className="kicker">Site</div>
      <dl className="record-pairs">
        {facts.filter((fact) => fact.value !== "—").map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd className={"num" in fact && fact.num ? "num" : "mono" in fact && fact.mono ? "mono" : undefined}>{fact.value}</dd>
          </div>
        ))}
        {!terrainFacts(site.terrain).length ? <div><dt>Terrain</dt><dd>{site.errors?.terrain || site.site_note || "No terrain data yet"}</dd></div> : null}
        {!soilFacts(site.soil).length ? <div><dt>Soil</dt><dd>{site.errors?.soil || "No soil data yet"}</dd></div> : null}
        {!climateFacts(site.climate).length ? <div><dt>Climate</dt><dd>{site.errors?.climate || "No climate data yet"}</dd></div> : null}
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
