import type { SavedParcelProperty } from "../data/parcels.ts";
import { usd } from "../lib/money.ts";
import { locatedLabel } from "../lib/places.ts";
import type { WeatherFact } from "../lib/weatherFacts.ts";
import { tagsFromRecord } from "../lib/tags.ts";
import { formatArea } from "@tollbooth-dpyc/web";
import { useUnits } from "@tollbooth-dpyc/web/react";
import { LocationMap } from "./LocationMap.tsx";
import { ParcelOutline } from "./ParcelOutline.tsx";
import { PlotChip } from "./PlotChip.tsx";
import { PropertyPhoto } from "./PropertyPhoto.tsx";
import { TagList } from "./TagList.tsx";
import { WeatherStrip } from "./WeatherStrip.tsx";

export function PropertyHero({
  row,
  weather,
  lens,
}: {
  row: SavedParcelProperty;
  weather: WeatherFact[];
  lens: "principal" | "steward";
}) {
  const units = useUnits();
  const listed = row.estimated_value_usd ?? row.assessed_total;
  const place = [row.town, row.county].filter(Boolean).join(" · ");
  const hasPhoto = Boolean(row.display_photo_document_id || row.image_ref);
  return (
    <header className={`property-hero property-hero-${lens}`}>
      <div className="property-hero-media">
        {hasPhoto ? <PropertyPhoto row={row} alt="" className="property-hero-photo" /> : null}
        <div className="property-hero-map">
          {row.location ? (
            <LocationMap lat={row.location.lat} lon={row.location.lon} outline={row.geometry} label={`${row.name} on the map`} />
          ) : (
            <ParcelOutline geometry={row.geometry} label={`${row.name} parcel outline`} />
          )}
        </div>
      </div>
      <div className="property-hero-copy">
        <div className="kicker">{place || "Asset"}</div>
        <TagList tags={tagsFromRecord(row, "property")} />
        <h2 className="display property-hero-name">{row.name}</h2>
        <p className="muted property-hero-address">{row.address || "—"}</p>
        <ul className="property-chips">
          {row.acreage != null ? (
            <li>
              <span className="kicker">Area</span>
              <span className="num">{formatArea(row.acreage, units)}</span>
            </li>
          ) : null}
          {listed != null ? (
            <li>
              <span className="kicker">Value</span>
              <span className="num">{usd(listed)}</span>
            </li>
          ) : null}
          {row.owner_name ? (
            <li>
              <span className="kicker">Owner</span>
              <span>{row.owner_name}</span>
            </li>
          ) : null}
          {row.town || row.county ? (
            <li>
              <span className="kicker">Town</span>
              <span>{[row.town, row.state].filter(Boolean).join(", ")}</span>
            </li>
          ) : null}
          {row.location ? (
            <li>
              <span className="kicker">Map</span>
              <span className="mono property-coords">
                {row.location.lat.toFixed(5)}, {row.location.lon.toFixed(5)}
              </span>
            </li>
          ) : (
            <li>
              <span className="kicker">Map</span>
              <span className="muted">Not on the map yet.</span>
            </li>
          )}
        </ul>
        <WeatherStrip facts={weather} />
        {row.goodearth_plot_id ? <PlotChip plotId={row.goodearth_plot_id} /> : null}
        {row.location ? <span className="badge badge-ok">{locatedLabel(row.location)}</span> : null}
      </div>
    </header>
  );
}
