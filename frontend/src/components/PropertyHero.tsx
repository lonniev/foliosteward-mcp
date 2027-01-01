import type { ReactNode } from "react";
import type { SavedParcelProperty } from "../data/parcels.ts";
import { placeText, polygonRings } from "../lib/places.ts";
import { LocationMap } from "./LocationMap.tsx";
import { ParcelOutline } from "./ParcelOutline.tsx";
import { PropertyPhoto } from "./PropertyPhoto.tsx";

/** The whole location in one line, street first. A part the street address already says is not said twice. */
function whereIs(row: SavedParcelProperty): string {
  const address = placeText(row.address);
  const said = ` ${address.toLowerCase().replace(/[^\p{L}\d]+/gu, " ")} `;
  const rest = [row.town, row.state].filter((part) => part && !said.includes(` ${part.toLowerCase()} `)).map(placeText);
  return [[address, ...rest].filter(Boolean).join(", "), placeText(row.county)].filter(Boolean).join(" · ");
}

/** The place itself: its photograph with its name on it, beside its ground seen from above. */
export function PropertyHero({ row, mapAction }: { row: SavedParcelProperty; mapAction?: ReactNode }) {
  const where = whereIs(row);
  const hasPhoto = Boolean(row.display_photo_document_id || row.image_ref);
  const caption = (
    <figcaption className="property-caption">
      <h2 className="display property-hero-name">{row.name}</h2>
      {where ? <span>{where}</span> : null}
      {!hasPhoto && row.parcel_id ? <span>Parcel <span className="mono">{row.parcel_id}</span></span> : null}
    </figcaption>
  );
  return (
    <header className={`property-hero${hasPhoto ? " has-photo" : ""}`}>
      {hasPhoto ? (
        <figure className="property-view-photo">
          <PropertyPhoto row={row} alt="" className="property-hero-photo" />
          {caption}
        </figure>
      ) : null}
      <figure className="property-view-map">
        {row.location ? (
          <LocationMap lat={row.location.lat} lon={row.location.lon} outline={row.geometry} label={`${row.name} on the map`} />
        ) : (
          <>
            {polygonRings(row.geometry).length ? <ParcelOutline geometry={row.geometry} label={`${row.name} parcel outline`} />
              : hasPhoto ? null : <PropertyPhoto row={row} alt="" className="property-hero-photo is-ghost" />}
            <span className="property-unmapped">Not on the map yet.</span>
          </>
        )}
        {hasPhoto && row.parcel_id ? (
          <figcaption className="property-parcel">Parcel <span className="mono">{row.parcel_id}</span></figcaption>
        ) : null}
        {mapAction ? <div className="property-map-action">{mapAction}</div> : null}
        {hasPhoto ? null : caption}
      </figure>
    </header>
  );
}
