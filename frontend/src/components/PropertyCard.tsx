import { useState } from "react";
import type { SavedParcelProperty } from "../data/parcels.ts";
import { FolioError, humanError, locateProperty, savedPropertyFromLive } from "../lib/mcp.ts";
import { locatedLabel } from "../lib/places.ts";
import { CommissionsPanel } from "./CommissionsPanel.tsx";
import { HomeDataBadge } from "./HomeDataBadge.tsx";
import { LocationMap } from "./LocationMap.tsx";
import { ParcelOutline } from "./ParcelOutline.tsx";
import { PeerConnect } from "./PeerConnect.tsx";
import { PropertySite } from "./PropertySite.tsx";
import { PropertyWeather } from "./PropertyWeather.tsx";
import { ResidenceCard } from "./ResidenceCard.tsx";
import { SubjectFacts } from "./SubjectFacts.tsx";
import { AttachmentsPanel } from "./AttachmentsPanel.tsx";
import { folioRecordRef } from "../lib/mcp.ts";

/** A saved property: its record, where GoodEarth put it, and its HomeData home. */
export function PropertyCard({
  row,
  canLocate,
  onChange,
}: {
  row: SavedParcelProperty;
  canLocate: boolean;
  onChange: (row: SavedParcelProperty) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [connect, setConnect] = useState(false);
  const location = row.location;

  async function locate() {
    setBusy(true);
    setNote("");
    setConnect(false);
    try {
      const answer = await locateProperty(row.id);
      const located = savedPropertyFromLive(answer.property);
      onChange({ ...located, geometry: located.geometry ?? row.geometry });
      if (answer.status !== "located") setNote(answer.message || "GoodEarth could not place this property.");
    } catch (err) {
      if (err instanceof FolioError && err.code === "goodearth_connect") setConnect(true);
      else setNote(err instanceof FolioError ? err.message : humanError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card property-card" style={{ padding: "0.9rem" }} aria-label={row.name}>
      <div className="meta-row">
        <div>
          <div className="kicker">{row.town || "Property"}</div>
          <h2 className="display" style={{ fontSize: "1.15rem", margin: "0.15rem 0" }}>
            {row.name}
          </h2>
        </div>
        <span className="mono">{row.parcel_id || "—"}</span>
      </div>
      <div className="review-grid">
        <dl className="record-dl">
          <div><dt>Address</dt><dd>{row.address || "—"}</dd></div>
          <div><dt>County</dt><dd>{row.county || "—"}</dd></div>
          <div><dt>Acres</dt><dd className="num">{row.acreage ?? "—"}</dd></div>
          <div><dt>Listed value</dt><dd className="num">{row.assessed_total ?? "—"}</dd></div>
          <div><dt>Grand List</dt><dd className="num">{row.assessed_year ?? "—"}</dd></div>
          <div><dt>Deed</dt><dd className="mono">{row.deed_book && row.deed_page ? `${row.deed_book}/${row.deed_page}` : "—"}</dd></div>
          <div><dt>Owner</dt><dd>{row.owner_name || "—"}</dd></div>
          <div><dt>Plot</dt><dd className="mono">{row.goodearth_plot_id || "—"}</dd></div>
        </dl>
        <div className="property-place">
          {location ? (
            <LocationMap lat={location.lat} lon={location.lon} outline={row.geometry} label={`${row.name} on the map`} />
          ) : (
            <ParcelOutline geometry={row.geometry} label={`${row.name} parcel outline`} />
          )}
          <div className="meta-row">
            {location ? (
              <span className="badge badge-ok">{locatedLabel(location)}</span>
            ) : (
              <span className="muted">Not on the map yet.</span>
            )}
            {location ? (
              <span className="mono muted">
                {location.lat.toFixed(5)}, {location.lon.toFixed(5)}
              </span>
            ) : null}
            {canLocate ? (
              <button type="button" className="chip" onClick={() => void locate()} disabled={busy}>
                {location ? "Locate again" : "Locate"}
              </button>
            ) : null}
          </div>
          {connect ? (
            <PeerConnect
              peer="goodearth"
              officeId={row.officeId}
              onConnected={() => {
                setConnect(false);
                void locate();
              }}
            />
          ) : null}
          {note ? (
            <p role="status" className="muted" style={{ margin: 0 }}>
              {note}
            </p>
          ) : null}
        </div>
      </div>
      {row.boundary_description ? (
        <div className="property-note">
          <div className="kicker">Boundary</div>
          <p>{row.boundary_description}</p>
        </div>
      ) : null}
      {row.notes ? (
        <div className="property-note">
          <div className="kicker">Notes</div>
          <p>{row.notes}</p>
        </div>
      ) : null}
      <SubjectFacts
        officeId={row.officeId}
        kind="property"
        id={row.id}
        economics={{
          estimated_value_usd: row.estimated_value_usd,
          valuation_source: row.valuation_source,
          valuation_as_of: row.valuation_as_of,
          monthly_income_usd: row.monthly_income_usd,
          monthly_carrying_cost_usd: row.monthly_carrying_cost_usd,
        }}
      />
      <PropertyWeather propertyId={row.id} propertyName={row.name} />
      <PropertySite propertyId={row.id} officeId={row.officeId} plotId={row.goodearth_plot_id} />
      <ResidenceCard propertyId={row.id} homeId={row.homedata_home_id} canLink={canLocate} />
      <CommissionsPanel officeId={row.officeId} kind="property" id={row.id} name={row.name} />
      <HomeDataBadge propertyId={row.id} />
      <AttachmentsPanel
        officeId={row.officeId}
        subjectRef={folioRecordRef(row.officeId, "property", row.id)}
        kind="property"
        name={row.name}
        canWrite={canLocate}
      />
    </section>
  );
}
