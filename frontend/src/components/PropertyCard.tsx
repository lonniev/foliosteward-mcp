import type { SavedParcelProperty } from "../data/parcels.ts";
import { PropertyDetail } from "./PropertyDetail.tsx";

/** A saved property: hero, connected data tiles, and drawers. */
export function PropertyCard({
  row,
  canLocate,
  onChange,
}: {
  row: SavedParcelProperty;
  canLocate: boolean;
  onChange: (row: SavedParcelProperty) => void;
}) {
  return <PropertyDetail row={row} canWrite={canLocate} onChange={onChange} />;
}
